# Security Policy

Korpuy (`v0.1.0`) is a **Stellar Testnet**, **Fystack Enterprise Sandbox**, and **Gaian Sandbox** demonstration application. It is not configured for Stellar Mainnet or real-money production transfers.

## Supported Versions & Environments

| Target | Supported | Notes |
| --- | --- | --- |
| `master` branch (`v0.1.0`) | Yes | Active branch for security fixes (Testnet & Sandbox only) |
| Stellar Mainnet / Production Fystack or Gaian | No | Intentionally blocked at runtime by `assertSandboxAndTestnetOnly` |

## Reporting a Vulnerability

Please **do not** disclose security vulnerabilities, exposed credentials, or exploit payloads in public GitHub issues or pull requests.

Report vulnerabilities privately using either of the following channels:

1. **GitHub Security Advisories (Preferred):** [Open a private advisory](https://github.com/rupamghosh2006/Korpuy/security/advisories/new) on `rupamghosh2006/Korpuy`.
2. **Email:** Send details to `rupamgh2006@gmail.com` with the subject `[SECURITY] Korpuy: <brief summary>`.

Please include:
- The affected route, module, or script.
- Clear reproduction steps or a minimal proof-of-concept (tested strictly against a local instance or Testnet/Sandbox).
- Potential security impact and any suggested remediation.

### Disclosure Guidelines
- Target initial acknowledgment: within **72 hours**.
- Please allow reasonable time to investigate, patch, and verify a fix on `master` before public disclosure.

## Scope & Testing Rules

### In Scope
- Next.js API routes (`src/app/api/**`) and Zod input validation (`src/lib/api-utils.ts`).
- Database locking, reservation accounting, and bill/payment state transitions (`src/db/schema.ts`, `src/lib/korpuy-service.ts`).
- Stellar Testnet XDR construction, Ed25519 signature ownership verification, and Horizon confirmation checks (`src/lib/stellar.ts`, `src/lib/horizon-verify.ts`).
- Fystack Sandbox, Gaian Sandbox, Reflector SEP-40 oracle, and EMVCo QR integrations (`src/lib/fystack.ts`, `src/lib/gaian.ts`, `src/lib/reflector.ts`, `src/lib/qr-parser.ts`).
- Client-side Testnet instant wallet and WebAuthn passkey handling (`src/lib/instant-wallet.ts`).

### Out of Scope
- Automated vulnerability scanning, fuzzing, or denial-of-service traffic against the hosted demo (`https://korpuy.vercel.app`).
- Vulnerabilities in third-party services (Stellar Testnet Horizon/Soroban RPC, Friendbot, Fystack Enterprise Sandbox, Gaian Sandbox, Neon Postgres, or Vercel).
- Attacks requiring physical access to an unlocked browser session holding an ephemeral Testnet demo key.

## Security Architecture & Guardrails

- **Strict Testnet & Sandbox Enforcement (`src/lib/env.ts`):** `assertSandboxAndTestnetOnly` validates environment flags and endpoint URLs before requests leave the server, rejecting mainnet Stellar Horizon URLs (`horizon.stellar.org`, `mainnet`, `pubnet`) and production Fystack/Gaian hosts (`api.fystack.io`, `app.fystack.io`, `api.gaian.network`).
- **Deposit & Signature Verification (`src/lib/stellar.ts`, `src/lib/horizon-verify.ts`):** `verifySignedDepositXdrOwnership` validates Ed25519 signatures against the reserved payer wallet, and `verifySubmittedHorizonDepositTx` confirms on-chain inclusion on Stellar Testnet Horizon (source account, Fystack escrow destination, Circle Testnet USDC asset, exact amount, and unique payment memo).
- **Race-Condition & Idempotency Controls (`src/lib/korpuy-service.ts`):** Share reservations execute inside Neon Postgres transactions using `FOR UPDATE` row locks on the bill with a 120-second quote TTL (`QUOTE_TTL_SECONDS = 120`), and Fystack payout requests use per-payment `idempotencyKey` UUIDs.
- **Exact Money Math (`src/lib/money.ts`, `src/lib/bill-math.ts`):** Fiat minor units and Stellar stroop conversions use integer `BigInt` arithmetic to avoid floating-point rounding discrepancies.
- **Oracle Peg Guard (`src/lib/reflector.ts`):** `evaluateReflectorMarketGuard` checks the Reflector SEP-40 Testnet contract (`CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63`) and pauses checkout (`HTTP 422`) if USDC deviates beyond `0.4%` (`MAX_USDC_PEG_SPREAD_PCT`).
- **Data Minimization & Rate Limiting (`src/db/schema.ts`, `src/lib/rate-limit.ts`):** Raw merchant `qrString` payloads are stored server-side and excluded from public bill responses. Write API routes enforce per-route sliding-window rate limits (currently in-memory per runtime instance).
- **Signing Key Boundaries (`src/lib/instant-wallet.ts`):** Freighter (`@stellar/freighter-api`) keeps user keys inside the extension. The optional zero-extension Instant Testnet Account generates an ephemeral Testnet-only keypair stored in `sessionStorage` with optional WebAuthn passkey gating solely for Testnet demos.

## Secret Hygiene for Contributors

- **Never commit** `.env`, `.env.local`, `.env.*`, `*.pem`, `*.key`, `*.pub`, `.neon`, or any funded `STELLAR_TESTNET_SECRET_KEY`. Only `.env.local.example` with blank credential fields belongs in version control.
- Verify `git status` and `git diff --cached` before pushing changes.
- If a sandbox API key, PEM private key, or database URL is ever exposed in git history or logs, rotate/revoke it immediately in the Fystack, Gaian, or Neon dashboard.
