'use client';

import {
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk';

const HORIZON_TESTNET_URL = 'https://horizon-testnet.stellar.org';
const USDC_TESTNET = new Asset(
  'USDC',
  'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
);

const SK_STORAGE_KEY = 'korpuy_instant_testnet_sk_v1';
const PASSKEY_ID_STORAGE_KEY = 'korpuy_instant_passkey_id_v1';

function randomChallenge(): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(32);
  const view = new Uint8Array(buf);
  crypto.getRandomValues(view);
  return view;
}

function base64UrlToBuffer(b64u: string): ArrayBuffer {
  const pad = '='.repeat((4 - (b64u.length % 4)) % 4);
  const b64 = (b64u + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const buf = new ArrayBuffer(bin.length);
  const view = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i += 1) view[i] = bin.charCodeAt(i);
  return buf;
}

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function getSavedInstantWalletAddress(): {
  address: string;
  passkeyProtected: boolean;
} | null {
  if (typeof window === 'undefined') return null;
  const sk = sessionStorage.getItem(SK_STORAGE_KEY);
  if (!sk) return null;
  try {
    const kp = Keypair.fromSecret(sk);
    return {
      address: kp.publicKey(),
      passkeyProtected: Boolean(sessionStorage.getItem(PASSKEY_ID_STORAGE_KEY)),
    };
  } catch {
    return null;
  }
}

export function clearInstantWallet(): void {
  if (typeof window === 'undefined') return;
  sessionStorage.removeItem(SK_STORAGE_KEY);
  sessionStorage.removeItem(PASSKEY_ID_STORAGE_KEY);
}

export async function createAndFundInstantTestnetWallet(options?: {
  enablePasskey?: boolean;
}): Promise<{ address: string; swapTxHash: string; passkeyProtected: boolean }> {
  let passkeyProtected = false;

  // Optional WebAuthn passkey registration on supported browsers
  if (
    options?.enablePasskey &&
    typeof window !== 'undefined' &&
    window.PublicKeyCredential &&
    navigator.credentials?.create
  ) {
    try {
      const userId = new ArrayBuffer(16);
      crypto.getRandomValues(new Uint8Array(userId));
      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge: randomChallenge(),
          rp: { name: 'Korpuy Testnet Demo' },
          user: {
            id: userId,
            name: 'korpuy-testnet@demo.local',
            displayName: 'Korpuy Testnet Payer',
          },
          pubKeyCredParams: [{ alg: -7, type: 'public-key' }],
          authenticatorSelection: { userVerification: 'preferred' },
          timeout: 30_000,
        },
      })) as PublicKeyCredential | null;
      if (cred?.rawId) {
        sessionStorage.setItem(PASSKEY_ID_STORAGE_KEY, bufferToBase64Url(cred.rawId));
        passkeyProtected = true;
      }
    } catch {
      // Fallback smoothly to session keypair if user cancels or platform has no passkey hardware
      passkeyProtected = false;
    }
  }

  const kp = Keypair.random();

  // 1. Fund with 10,000 Testnet XLM via Friendbot
  const fbRes = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(kp.publicKey())}`);
  if (!fbRes.ok) {
    throw new Error('Stellar Testnet Friendbot could not fund the new account right now.');
  }

  // 2. Add Circle Testnet USDC trustline and swap XLM -> 25.00 USDC on Stellar Testnet DEX
  const server = new Horizon.Server(HORIZON_TESTNET_URL);
  const paths = await server
    .strictReceivePaths([Asset.native()], USDC_TESTNET, '25.0000000')
    .call();
  const best = paths.records[0];
  if (!best) {
    throw new Error('No Stellar Testnet DEX liquidity path found for 25 USDC right now.');
  }

  const account = await server.loadAccount(kp.publicKey());
  const sendMax = (Number(best.source_amount) * 1.2).toFixed(7);
  const tx = new TransactionBuilder(account, {
    fee: String(Number(BASE_FEE) * 2),
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.changeTrust({ asset: USDC_TESTNET }))
    .addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax,
        destination: kp.publicKey(),
        destAsset: USDC_TESTNET,
        destAmount: '25.0000000',
        path: best.path.map((p) =>
          p.asset_type === 'native' || !p.asset_code || !p.asset_issuer
            ? Asset.native()
            : new Asset(p.asset_code, p.asset_issuer),
        ),
      }),
    )
    .setTimeout(60)
    .build();

  tx.sign(kp);
  const submitted = await server.submitTransaction(tx);

  sessionStorage.setItem(SK_STORAGE_KEY, kp.secret());
  return {
    address: kp.publicKey(),
    swapTxHash: submitted.hash,
    passkeyProtected,
  };
}

export async function signWithInstantTestnetWallet(unsignedXdr: string): Promise<string> {
  if (typeof window === 'undefined') {
    throw new Error('Instant Testnet signing requires a browser session.');
  }
  const sk = sessionStorage.getItem(SK_STORAGE_KEY);
  if (!sk) {
    throw new Error('Instant Testnet account expired. Create a new one above.');
  }

  const credId = sessionStorage.getItem(PASSKEY_ID_STORAGE_KEY);
  if (credId && window.PublicKeyCredential && navigator.credentials?.get) {
    await navigator.credentials.get({
      publicKey: {
        challenge: randomChallenge(),
        allowCredentials: [{ id: base64UrlToBuffer(credId), type: 'public-key' }],
        userVerification: 'preferred',
        timeout: 30_000,
      },
    });
  }

  const kp = Keypair.fromSecret(sk);
  const tx = TransactionBuilder.fromXDR(unsignedXdr, Networks.TESTNET);
  tx.sign(kp);
  return tx.toXDR();
}
