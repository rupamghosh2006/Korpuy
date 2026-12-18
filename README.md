<p align="center">
  <img src="public/logo.png" alt="Korpuy Logo" width="140" />
</p>

<h1 align="center">Korpuy</h1>

<p align="center">
  <strong>Every share builds the bridge home.</strong>
</p>

<p align="center">
  <a href="https://github.com/rupamghosh2006/Korpuy/actions/workflows/ci.yml">
    <img src="https://github.com/rupamghosh2006/Korpuy/actions/workflows/ci.yml/badge.svg" alt="CI &amp; Live Verification" />
  </a>
  <a href="https://korpuy.vercel.app">
    <img src="https://img.shields.io/badge/Live%20Demo-korpuy.vercel.app-000000?logo=vercel&amp;logoColor=white" alt="Live Demo on Vercel" />
  </a>
  <a href="https://youtu.be/2bAyUXEHisc">
    <img src="https://img.shields.io/badge/Demo%20Video-03%3A23-FF0000?logo=youtube&amp;logoColor=white" alt="Watch Demo Video on YouTube" />
  </a>
  <a href="#architecture--stellar-ecosystem-tools">
    <img src="https://img.shields.io/badge/Stellar-Testnet%20USDC-7D00FF?logo=stellar&amp;logoColor=white" alt="Stellar Testnet Circle USDC" />
  </a>
  <a href="package.json">
    <img src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&amp;logoColor=white" alt="Next.js 16" />
  </a>
  <a href="tsconfig.json">
    <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?logo=typescript&amp;logoColor=white" alt="TypeScript Strict" />
  </a>
  <a href="SECURITY.md">
    <img src="https://img.shields.io/badge/Security-Policy-0F766E" alt="Security Policy" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-10B981" alt="MIT License" />
  </a>
</p>

<p align="center">
  <strong>Quick Navigation:</strong>
  <a href="#demo-video">Demo Video</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#what-it-solves">What It Solves</a> ·
  <a href="#architecture--stellar-ecosystem-tools">Architecture</a> ·
  <a href="#routes--screens">Routes &amp; Screens</a> ·
  <a href="#local-setup--quickstart">Quickstart</a> ·
  <a href="#tests--verification-scripts">Tests</a> ·
  <a href="#safety--security-guardrails">Security</a>
</p>

Korpuy is a calm, mobile-first web app where relatives abroad split and settle one bill back home together in Circle Testnet USDC on Stellar. Someone at home scans a clinic or school QR code and shares a link on WhatsApp; relatives open the link, see live bridge progress, reserve a share under a database lock, and settle transparently on Stellar Testnet.

Built for the **Build Your Bridge** hackathon (**Payments & Remittances** & **Stellar Payments with Fystack & Gaian** tracks).

| Resource | Link | Details |
| --- | --- | --- |
| **Live Demo** | [korpuy.vercel.app](https://korpuy.vercel.app) | Hosted demo running on Stellar Testnet & Fystack Sandbox |
| **Demo Video** | [youtu.be/2bAyUXEHisc](https://youtu.be/2bAyUXEHisc) | 3:23 English walkthrough of Korpuy |
| **Live Settled USD Receipt** | [San Mateo Clinic Receipt](https://korpuy.vercel.app/b/san-mateo-clinic/receipt/ee6b3446-f424-4ad7-ad14-1055961feb23) | On-chain USD receipt proof on Stellar Testnet |
| **Live Settled VND VietQR Receipt** | [Hanoi VietQR Receipt](https://korpuy.vercel.app/b/hanoi-vietqr/receipt/bb76b1c9-ed21-440b-9735-f3c79961afc8) | On-chain VND VietQR receipt proof (EMVCo + Reflector + Fystack) |
| **Architecture** | [ARCHITECTURE.md](ARCHITECTURE.md) | System topology, sequence flow, state machine, and ER diagrams |
| **Security Policy** | [SECURITY.md](SECURITY.md) | Private vulnerability reporting and runtime guardrails |
| **License** | [LICENSE](LICENSE) | MIT License |

---

## Demo Video

<p align="center">
  <a href="https://youtu.be/2bAyUXEHisc">
    <img src="https://img.youtube.com/vi/2bAyUXEHisc/maxresdefault.jpg" alt="Watch the Korpuy 3:23 English Walkthrough on YouTube" width="760" />
  </a><br />
  <sub><strong>▶ Watch on YouTube (03:23): <a href="https://youtu.be/2bAyUXEHisc">https://youtu.be/2bAyUXEHisc</a></strong></sub>
</p>

---

## Screenshots

<table>
  <tr>
    <td align="center">
      <img src="docs/screenshots/01-home.png" alt="Korpuy Home screen in light mode" width="220" /><br />
      <sub><strong>1. Home &amp; Bridge Preview</strong></sub>
    </td>
    <td align="center">
      <img src="docs/screenshots/02-scan-qr.png" alt="Scan clinic or shop QR code flow" width="220" /><br />
      <sub><strong>2. Scan / Upload VietQR</strong></sub>
    </td>
    <td align="center">
      <img src="docs/screenshots/03-bill-bridge.png" alt="Live Hanoi VietQR 10-stone bridge progress" width="220" /><br />
      <sub><strong>3. Shared 10-Stone Bridge</strong></sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="docs/screenshots/04-paysheet-account.png" alt="PaySheet zero-extension Instant Testnet account setup" width="220" /><br />
      <sub><strong>4. Instant 25 USDC Account</strong></sub>
    </td>
    <td align="center">
      <img src="docs/screenshots/05-paysheet-reflector.png" alt="Live Reflector SEP-40 oracle check and 120s quote ring" width="220" /><br />
      <sub><strong>5. Reflector SEP-40 &amp; Lock</strong></sub>
    </td>
    <td align="center">
      <img src="docs/screenshots/06-receipt-dark.png" alt="Dark mode settled receipt with Deposit and Fystack MPC Payout Stellar Expert links" width="220" /><br />
      <sub><strong>6. Receipt &amp; Fystack Proof (Dark)</strong></sub>
    </td>
  </tr>
</table>

### Fystack MPC Custody Proof (Enterprise Sandbox)

Live `Confirmed` Stellar Testnet USDC deposit (`GAJDI3UZ... -> GCOQOKL6...25XMY`) and policy auto-approved `API key` payout (`GCOQOKL6...25XMY -> GB6FRXPU...SKSDRHTE`) pairs inside `Korpuy Phase 1 Bridge Wallet`:

<p align="center">
  <img src="docs/screenshots/07-fystack-transactions.png" alt="Fystack Enterprise Sandbox transactions showing confirmed Stellar Testnet USDC deposits and API key payouts" width="860" />
</p>

---

## What It Solves

Cross-border family support is usually fragmented across separate bank transfers, opaque FX spreads, and awkward coordination in group chats ("did anyone pay Aunt Maria's clinic bill yet?").

Korpuy turns one bill into a single shared link:
1. **No wallet required at home:** The bill creator enters or scans the recipient once and shares a link.
2. **Visual shared progress (`BridgeProgress`):** An SVG 10-stone arch bridge fills proportionally in each relative's color as shares settle—even partial segments—until the final stone locks in at 100%.
3. **Race-condition safe share locking:** Concurrent relatives cannot double-pay the final remaining balance; reservations lock the bill row in Neon Postgres (`FOR UPDATE`) with a 120-second quote TTL.
4. **Custodial & verifiable settlement:** Payer Testnet USDC deposits route into a shared **Fystack MPC** escrow vault and settle to the recipient with verifiable `stellar.expert` transaction links.

---

## Architecture & Stellar Ecosystem Tools

> See **[ARCHITECTURE.md](ARCHITECTURE.md)** for full Mermaid system topology, live payment sequence diagrams, reservation state machine, ER database schema, and API reference.

| Layer | Technology | Role in Korpuy |
| --- | --- | --- |
| **Network & Asset** | **Stellar Testnet** + **Circle Testnet USDC** (`@stellar/stellar-sdk`) | Unsigned XDR construction & verification (`src/lib/stellar.ts`), Ed25519 signature ownership checks & Horizon Testnet verification (`src/lib/horizon-verify.ts`). |
| **MPC Custody** | **Fystack Enterprise Sandbox** (`src/lib/fystack.ts`) | Ed25519 Client Key Pair + HMAC-SHA256 authentication, replay-safe timestamp pacing, shared Stellar Testnet escrow vault, deposit indexing, and policy auto-approved merchant withdrawal payouts (`ALLOW` rule). |
| **Local QR / Fiat Bridge** | **Gaian Network SDK** (`@gaian-network/sdk`, `src/lib/gaian.ts`) + EMVCo Parser (`src/lib/qr-parser.ts`) | Wired into `/api/qr/parse`, `/api/rates`, `getPaymentStatusWithSync`, and `npm run phase1:gaian` for VietQR / QR Ph parsing, quoting, and local settlement (with deterministic EMVCo + Fystack fallback if Gaian Sandbox is degraded). |
| **Price Oracle** | **Reflector SEP-40 (Stellar Testnet)** (`src/lib/reflector.ts`) | Live on-chain Soroban contract query (`CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63`) via `/api/rates` and `/api/bills/[token]/payments` verifying `USDC`, `XLM`, and `EURC` prices and confirming peg spread `< 0.4%`. |
| **Zero-Extension Payer & Passkey** | **Instant Testnet Account + WebAuthn Passkey** (`src/lib/instant-wallet.ts`) & **Freighter** (`@stellar/freighter-api`) | Judges without Freighter can create a real `G...` Stellar Testnet account in 1 click (Friendbot 10,000 XLM + Stellar DEX swap to 25 Circle Testnet USDC + optional WebAuthn passkey lock) or sign directly with Freighter. |
| **Database & Locking** | **Neon Postgres** + **Drizzle ORM** (`src/db/schema.ts`) | Persists `bills` and `payments`, keeps raw `qrString` strictly server-side, enforces pessimistic row locks (`FOR UPDATE`) on reservations, and expires untouched quotes after 120s. |
| **Frontend** | **Next.js 16 App Router**, TypeScript, Tailwind CSS, Lucide Icons, Framer Motion | Mobile-first `390px` layout, Fraunces + Inter typography, WCAG AA contrast, `prefers-reduced-motion`, and i18n-ready copy in `messages/en.json`. |

### Payment & Settlement Flow (Live Mode)

```text
Home / New Bill (/new)
  └─ POST /api/bills ──► Verify merchant Testnet USDC trustline & resolve Fystack escrow vault
                              └─ Store bill in Neon Postgres -> share /b/[slug]
Bill Page (/b/[slug])
  └─ POST /api/bills/[token]/payments
       └─ Postgres FOR UPDATE lock -> reserve remaining share (120s TTL)
       └─ Build & verify unsigned Stellar Testnet USDC XDR -> Fystack escrow address
  └─ User signs in Freighter & submits to Stellar Horizon Testnet
  └─ POST /api/payments/[id]/submitted
       └─ Verify signed XDR + Horizon tx hash/source/destination/amount/memo
       └─ Trigger idempotent Fystack MPC withdrawal payout to merchant
Receipt (/b/[slug]/receipt/[shareId] & /r/[paymentId])
  └─ Live polling via getPaymentStatusWithSync -> deposit + payout links on stellar.expert
```

---

## Routes & Screens

- **`/`** — Home landing page with live bridge preview, 3-step explainer (*Scan, Share, Pay together*), and links to the Hanoi VND demo and live Fystack Testnet bill.
- **`/new`** — 3-step bill creation flow with QR camera scanner (`jsQR`) + paste QR text + fixed-amount QR rejection error state, mode toggle (*Live Stellar Testnet + Fystack* vs *Simulated local currency*), and Copy/WhatsApp sharing.
- **`/bills`** — List of live Neon Postgres bills and simulated demo bills with compact `BridgeProgress` thumbnails and status chips.
- **`/b/[slug]`** — Main shared bill screen: `MerchantCard`, 10-stone `BridgeProgress`, remaining balance, quick-pick chips (*Quarter, Half, The rest, Custom*), payer contribution rows, and `PaySheet` bottom sheet.
  - Live USD clinic bill: `/b/san-mateo-clinic` (`$12.00 USD`, created via `npm run seed:demo`).
  - Live VND VietQR bill: `/b/hanoi-vietqr` (`250,000 ₫ VND`, ~`9.84 USDC`, backed by EMVCo VietQR + Reflector + Fystack).
  - Static UI bridge showcase: `/b/hanoi-clinic` (`4,200,000 ₫` mock visual preview).
- **`/b/[slug]/receipt/[shareId]`** (plus `/r/[paymentId]` for live DB payment IDs) — Receipt with 4-step `StatusStepper`, shortened transaction ID, `stellar.expert` link, and receipt sharing.
- **Dev State Switcher**: Available in development (`npm run dev`) or via `?dev=1` to preview `loading`, `empty`, `offline`, `fully_paid`, `quote_expired`, `insufficient_usdc`, `kyc_pending`, `payment_failed`, and `qr_unsupported`.

---

## Local Setup & Quickstart

### Prerequisites
- Node.js 20+ (tested on Node 24)
- A **Neon Postgres** database URL
- **Fystack Enterprise Sandbox** API credentials (`https://enterprise-sandbox.fystack.io/`)
- *(Optional for live browser payments)* **Freighter** browser extension switched to **Stellar Testnet** with Testnet XLM and Circle Testnet USDC (`GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`)

### 1. Install dependencies & configure environment

```bash
npm install
cp .env.local.example .env.local
```

Fill in `.env.local` (sandbox/testnet only — production/mainnet values are rejected by `assertSandboxAndTestnetOnly` in `src/lib/env.ts`):

- `DATABASE_URL` & `DATABASE_URL_UNPOOLED` (Neon Postgres)
- `FYSTACK_API_KEY`, `FYSTACK_WORKSPACE_ID`, and either `FYSTACK_PRIVATE_KEY` / `FYSTACK_PRIVATE_KEY_PATH` (Ed25519) or `FYSTACK_API_SECRET` (HMAC)
- `FYSTACK_ENV=sandbox`, `FYSTACK_BASE_URL=https://api.enterprise-sandbox.fystack.io`
- `STELLAR_NETWORK=testnet`, `STELLAR_HORIZON_URL=https://horizon-testnet.stellar.org`
- *(Optional CLI scripts only)* `STELLAR_TESTNET_SECRET_KEY`, `GAIAN_API_KEY`, `GAIAN_API_SECRET`, `GAIAN_ENV=sandbox`

### 2. Push schema & seed the live demo bill

```bash
npm run db:push
npm run seed:demo
```

### 3. Run locally

```bash
npm run dev
```

Open `http://localhost:3000`:
- Visit `/b/san-mateo-clinic` to test a live Neon Postgres + Fystack MPC bill with Freighter on Stellar Testnet.
- Visit `/b/hanoi-clinic?dev=1` to explore the VND clinic bridge demo and all preview states.

---

## Tests & Verification Scripts

```bash
# TypeScript strict check
npm run typecheck

# Offline unit & domain tests (env guards, integer BigInt money math, XDR tampering, Fystack Ed25519/HMAC parity, concurrency summary)
npm run test:phase1
npm run test:phase2

# Production build
npm run build

# End-to-end verification against Neon Postgres & Fystack Sandbox
npx tsx scripts/verify-neon-e2e.ts

# Phase 1 standalone CLI proofs (requires funded Testnet secret key in .env.local)
npm run phase1:proof   # Stellar Testnet USDC deposit -> Fystack MPC withdrawal payout
npm run phase1:gaian   # Gaian Sandbox VietQR -> Stellar XDR proof
```

---

## Safety & Security Guardrails

- **Strict Testnet/Sandbox Enforcement:** `assertSandboxAndTestnetOnly` rejects any mainnet Stellar passphrase, Horizon URL, or production Fystack/Gaian endpoint.
- **Exact Money Math:** All fiat and Stellar stroop conversions use integer `BigInt` helpers in `src/lib/money.ts` and `src/lib/bill-math.ts` (never floating-point currency math).
- **Zero Private Key Storage:** Signing keys never leave Freighter (in the web app) or server environment variables (for CLI proofs). Raw payment QR strings (`bills.qr_string`) are stored server-side and excluded from public API payloads.
