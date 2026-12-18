# Korpuy Architecture

This document details Korpuy's system topology, live payment and settlement sequence, payment state machine, database schema, and core runtime invariants. All components operate strictly on **Stellar Testnet**, **Fystack Enterprise Sandbox**, and **Gaian Sandbox** (`src/lib/env.ts`).

---

## 1. System Context & Component Topology

```mermaid
flowchart TB
    subgraph Client["Browser Client (Next.js App Router)"]
        UI["Pages & Components\n/, /new, /bills, /b/[slug], /r/[paymentId]\nBridgeProgress & PaySheet"]
        Freighter["Freighter Extension\n@stellar/freighter-api"]
        Instant["Instant Testnet Account\nsrc/lib/instant-wallet.ts\nsessionStorage + WebAuthn"]
    end

    subgraph Server["Next.js Server & API Routes (src/app/api/**)"]
        API["REST Endpoints\n/api/bills, /api/bills/[token]/payments\n/api/payments/[id], /submitted\n/api/qr/parse, /api/rates, /api/health"]
        Guard["Validation & Protection\nZod Schemas + Rate Limiter\nsrc/lib/api-utils.ts, rate-limit.ts"]
        Service["Domain Orchestrator\nsrc/lib/korpuy-service.ts\nqr-parser.ts, bill-math.ts, money.ts"]
        Env["Sandbox & Testnet Guard\nassertSandboxAndTestnetOnly\nsrc/lib/env.ts"]
    end

    subgraph Data["Persistence & Oracles"]
        Neon[("Neon Postgres\nDrizzle ORM\nsrc/db/schema.ts")]
        Reflector["Reflector SEP-40 Oracle\nSoroban Testnet Contract\nsrc/lib/reflector.ts"]
    end

    subgraph Rails["Custody, Settlement & QR Rails"]
        Horizon["Stellar Testnet Horizon\nCircle Testnet USDC + Friendbot\nsrc/lib/stellar.ts, horizon-verify.ts"]
        Fystack["Fystack Enterprise Sandbox\nMPC Escrow Vault & Payouts\nsrc/lib/fystack.ts"]
        Gaian["Gaian Sandbox SDK\nVietQR / QR Ph Local Rail\nsrc/lib/gaian.ts"]
    end

    UI --> API
    UI --> Freighter
    UI --> Instant
    Freighter -->|Sign XDR / Submit| Horizon
    Instant -->|Friendbot + DEX Swap + Sign| Horizon
    API --> Guard --> Service
    Service --> Env
    Service -->|FOR UPDATE & State| Neon
    Service -->|USDC Peg Check| Reflector
    Service -->|Readiness, XDR & Tx Verify| Horizon
    Service -->|Escrow Vault & Withdrawals| Fystack
    Service -->|EMVCo Parse, FX & Local Order| Gaian
    Fystack -->|MPC Settlement Tx| Horizon
```

---

## 2. Share Reservation & Settlement Sequence (Live Mode)

Concurrent relatives can reserve and pay remaining portions of one shared bill without double-spending the final balance. Reservations hold a pessimistic row lock in Postgres only during accounting, then perform network calls (Reflector, Horizon, Fystack, Gaian) outside the database lock.

```mermaid
sequenceDiagram
    autonumber
    actor Payer as Relative (Browser + Wallet)
    participant API as Korpuy Service (korpuy-service.ts)
    participant DB as Neon Postgres (FOR UPDATE)
    participant Oracle as Reflector SEP-40 (Soroban)
    participant Stellar as Stellar Testnet Horizon
    participant Fystack as Fystack MPC Sandbox
    participant Gaian as Gaian Sandbox (Optional EMVCo)

    Payer->>API: POST /api/bills/[token]/payments (payerName, payerAddress, amount)
    API->>DB: BEGIN TX -> SELECT bill FOR UPDATE
    DB-->>API: Bill + active/completed payments
    API->>API: Check remainingMinor & validateShareReservationAmount()
    API->>DB: INSERT payment (status=reserved, 120s TTL, unique memo)
    DB-->>API: COMMIT TX (release row lock)

    API->>Oracle: Simulate lastprice(USDC, XLM, EURC)
    Oracle-->>API: Price snapshot
    API->>API: evaluateReflectorMarketGuard() (fail HTTP 422 if spread > 0.4%)

    API->>Stellar: checkTestnetWalletReadiness() & buildUnsignedStellarUsdcPaymentXdr()
    Stellar-->>API: Sequence & unsigned XDR
    API->>API: verifyStellarDepositXdr()
    API->>DB: UPDATE payment -> status=awaiting_signature, unsignedXdr
    API-->>Payer: 201 Created (unsignedXdr, depositAddress, memo, expiresAt)

    Payer->>Payer: Sign XDR (Freighter or Instant Testnet Wallet)
    alt Browser submits directly to Horizon
        Payer->>Stellar: Submit signed XDR
        Stellar-->>Payer: txHash
        Payer->>API: POST /api/payments/[id]/submitted (payerAddress, txHash)
        API->>Stellar: verifySubmittedHorizonDepositTx()
    else Server submits signed XDR
        Payer->>API: POST /api/payments/[id]/submitted (payerAddress, signedXdr)
        API->>API: verifySignedDepositXdrOwnership()
        API->>Stellar: submitSignedXdrToTestnet()
    end

    API->>DB: UPDATE payment -> status=submitted, txHash
    API-->>Payer: Receipt payload (depositExplorerUrl)

    loop Receipt Polling (GET /api/payments/[id] via getPaymentStatusWithSync)
        API->>Fystack: listWorkspaceTransactions(txHash) & getWalletBalances()
        Fystack-->>API: Deposit confirmed & available_balance >= neededStroops
        API->>DB: Atomic claim: UPDATE status=processing WHERE status=submitted

        opt Bill has EMVCo qrString and Gaian keys configured
            API->>Gaian: quoteStellar() & placeOrderStellar()
            Gaian-->>API: Local corridor depositAddress (falls back to merchantAddress on error)
        end

        API->>Fystack: requestWithdrawal(walletId, amount, recipient, idempotencyKey)
        Fystack-->>API: withdrawal.id (orderId)
        API->>DB: UPDATE payment -> orderId

        API->>Fystack: getWithdrawalStatus(walletId, orderId)
        Fystack-->>API: status=SUCCESS, transaction.tx_hash
        API->>DB: TX -> payment=completed (payoutTxHash) & bill=complete if 100% funded
        API-->>Payer: Completed receipt (deposit + payout stellar.expert URLs)
    end
```

---

## 3. Payment Reservation State Machine

Payment rows track exact lifecycle states (`PAYMENT_STATUSES` in `src/db/schema.ts`) enforced across `reserveAndBuildPayment`, `recordSubmittedPayment`, and `getPaymentStatusWithSync`:

```mermaid
stateDiagram-v2
    [*] --> reserved: Postgres FOR UPDATE tx reserves remaining share
    reserved --> awaiting_signature: Reflector <= 0.4% & wallet ready & XDR verified
    reserved --> failed: Reflector spread > 0.4%, missing XLM/USDC, or XDR error
    reserved --> expired: expiresAt elapsed before XDR creation

    awaiting_signature --> submitted: Ed25519 signature & Horizon deposit verified
    awaiting_signature --> expired: 120s TTL elapsed without submission
    awaiting_signature --> failed: Reservation build failure

    submitted --> processing: Fystack deposit confirmed & balance sufficient
    processing --> submitted: Transient requestWithdrawal error before orderId
    processing --> completed: Fystack withdrawal status == SUCCESS
    processing --> failed: Fystack status FAILED, CANCELLED, REJECTED, or DENIED_BY_POLICY

    completed --> [*]
    failed --> [*]
    expired --> [*]
```

---

## 4. Database Schema (`src/db/schema.ts`)

Korpuy uses two relational tables in Neon Postgres managed with Drizzle ORM. Raw merchant QR strings (`bills.qr_string`) are persisted strictly server-side and excluded from public bill API responses.

```mermaid
erDiagram
    bills {
        uuid id PK
        varchar token UK "Unique share slug (/b/[slug])"
        varchar title
        text note
        text qr_string "Server-only raw QR payload"
        varchar merchant_name
        varchar merchant_address "Stellar G... address"
        varchar fystack_wallet_id
        varchar deposit_address "Fystack MPC escrow G... address"
        varchar country
        varchar currency "USD / VND / PHP"
        bigint total_minor "Integer minor units"
        integer target_shares
        varchar status "open | complete | cancelled"
        timestamptz created_at
    }

    payments {
        uuid id PK
        uuid bill_id FK "ON DELETE CASCADE"
        varchar payer_name
        varchar payer_address
        bigint amount_minor "Integer minor units"
        varchar usdc_amount "7-decimal Stellar USDC string"
        varchar quote_id
        varchar order_id "Fystack withdrawal ID"
        uuid idempotency_key "Reused across withdrawal retries"
        varchar memo UK "Unique kp_* Stellar memo"
        varchar tx_hash UK "Stellar Testnet deposit tx"
        varchar payout_tx_hash "Fystack MPC payout tx"
        text unsigned_xdr
        varchar status "PAYMENT_STATUSES"
        text error_message
        timestamptz expires_at "120s quote TTL"
        timestamptz created_at
        timestamptz updated_at
    }

    bills ||--o{ payments : "tracks shares for"
```

---

## 5. API Routes & Module Reference

### REST API Endpoints (`src/app/api/**`)

| Endpoint | Method | Rate Limit | Responsibility |
| --- | --- | --- | --- |
| `/api/bills` | `POST` | `15 / min` | Validates input, checks merchant Testnet USDC trustline, resolves Fystack escrow vault, persists bill. |
| `/api/bills/[token]` | `GET` | — | Returns serialized public bill state, reservation summary, and non-sensitive QR rail metadata (`summarizeQrRail`). |
| `/api/bills/[token]/payments` | `POST` | `20 / min` | Locks bill (`FOR UPDATE`), reserves share, runs Reflector market guard, builds/verifies unsigned deposit XDR. |
| `/api/payments/[id]` | `GET` | — | Runs `getPaymentStatusWithSync` to expire stale quotes, trigger idempotent Fystack payouts, and poll completion. |
| `/api/payments/[id]/submitted` | `POST` | `25 / min` | Verifies payer ownership (`signedXdr` Ed25519 signature or Horizon `txHash` inspection) and marks `submitted`. |
| `/api/qr/parse` | `POST` | `30 / min` | Parses EMVCo (VietQR / QR Ph / PIX) or SEP-0007 locally (`qr-parser.ts`) and optionally enriches via Gaian Sandbox. |
| `/api/rates` | `GET` | — | Returns Reflector SEP-40 Testnet rates (`USDC`, `XLM`, `EURC`) plus Gaian corridor rate telemetry/fallback status. |
| `/api/wallet-check` | `GET` | — | Checks Stellar Testnet account existence, XLM reserve, and Circle Testnet USDC trustline/balance. |
| `/api/health` | `GET` | — | Verifies Neon Postgres connectivity, row counts, and Fystack MPC escrow vault readiness on Horizon Testnet. |

### Core Modules (`src/lib/**`)

| Module | Key Responsibilities |
| --- | --- |
| `src/lib/env.ts` | `assertSandboxAndTestnetOnly` blocks any mainnet Stellar URL/network or production Fystack/Gaian host before outbound requests execute. |
| `src/lib/money.ts` | `parseDecimalToMinorUnits`, `formatMinorUnits`, `minorUnitsToMajorNumber`, and `majorAmountToMinorUnits` using integer `BigInt` math. |
| `src/lib/bill-math.ts` | Exact minor-unit to 7-decimal USDC stroop conversion (`billMinorToUsdcStroops`), reservation totals (`summarizeBillPayments`), and dust-remainder checks (`validateShareReservationAmount`). |
| `src/lib/stellar.ts` | Horizon Testnet client, Friendbot funding, Circle Testnet USDC trustline checks, unsigned XDR construction (`buildUnsignedStellarUsdcPaymentXdr`), and XDR field/fee bounds verification (`verifyStellarDepositXdr`). |
| `src/lib/horizon-verify.ts` | Cryptographic Ed25519 signature check (`verifySignedDepositXdrOwnership`) and confirmed Horizon ledger audit (`verifySubmittedHorizonDepositTx`). |
| `src/lib/fystack.ts` | Fystack Enterprise Sandbox REST client supporting Ed25519 client-key and HMAC-SHA256 signing, replay-safe timestamp spacing, wallet resolution, and idempotent withdrawals. |
| `src/lib/gaian.ts` | Gaian Network v2 Sandbox SDK wrapper (`KorpuyGaianClient`) for QR parsing, FX rates, quoting, and order placement on Stellar (`CHAIN_ID_STELLAR = 148`). |
| `src/lib/reflector.ts` | Read-only Soroban RPC simulation against Reflector SEP-40 contract `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63` enforcing `MAX_USDC_PEG_SPREAD_PCT = 0.4`. |
| `src/lib/qr-parser.ts` | Deterministic EMVCo TLV, SEP-0007 (`web+stellar:`), and `korpuy://` QR parser used directly and as fallback if Gaian Sandbox is unavailable. |
| `src/lib/instant-wallet.ts` | Browser-only demo utility creating a Friendbot-funded Testnet keypair swapped to 25 Circle Testnet USDC on Stellar DEX with optional WebAuthn passkey gating. |
| `src/lib/rate-limit.ts` | Sliding-window per-IP/route rate limiter (`checkWriteRateLimit`) for write endpoints. |
