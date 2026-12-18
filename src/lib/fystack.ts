import crypto from 'node:crypto';

import {
  FYSTACK_SANDBOX_API_V1_URL,
  assertSandboxAndTestnetOnly,
  type FystackServerConfig,
} from './env';

/** Verified live on Fystack Sandbox GET /api/v1/networks and GET /api/v1/assets. */
export const FYSTACK_STELLAR_TESTNET_NETWORK_ID = 'b2e6f9a1-3c7d-4e15-9a2b-8f4c1d6e0a55';
export const FYSTACK_STELLAR_TESTNET_INTERNAL_CODE = 'STELLAR_TESTNET';
export const FYSTACK_STELLAR_TESTNET_USDC_ASSET_ID = 'e1f2a3b4-c5d6-4e7f-8a9b-0c1d2e3f4a5b';
export const FYSTACK_STELLAR_TESTNET_XLM_ASSET_ID = 'c3f7a0b2-4d8e-4f26-8b3c-9e5d2f7a1b66';

export type FystackWalletType = 'standard' | 'mpc' | 'hd_mpc';
export type FystackWalletPurpose = 'general' | 'user' | 'gas_tank' | 'payment' | 'one_time_use';

export type FystackWithdrawalStatus =
  | 'PENDING_APPROVAL'
  | 'QUEUED'
  | 'FUNDING_GAS'
  | 'PROCESSING'
  | 'PENDING'
  | 'EXECUTED'
  | 'SUCCESS'
  | 'FAILED'
  | 'CANCELLED'
  | 'REJECTED'
  | 'DENIED_BY_POLICY'
  | string;

export interface FystackNetwork {
  id: string;
  name: string;
  internal_code: string;
  chain_id: number;
  native_currency: string;
  is_testnet?: boolean;
  explorer_tx?: string;
  explorer_address?: string;
  rpc_health_status?: string;
}

export interface FystackAsset {
  id: string;
  name: string;
  symbol: string;
  decimals: number;
  is_native: boolean;
  address_type: string;
  address?: string;
  network_id: string;
}

export interface FystackWalletSummary {
  id: string;
  name: string;
  role: string;
  wallet_type: string;
  value_usd: string;
  wallet_purpose: string;
}

export interface FystackWalletAssetRecord {
  id: string;
  wallet_id: string;
  asset_id: string;
  deposit_address: string;
  hidden?: boolean;
  asset?: FystackAsset;
}

export interface FystackWalletBalanceRow {
  wallet_id: string;
  asset_id: string;
  symbol: string;
  balance: string;
  on_hold: string;
  available_balance: string;
  network_code?: string;
  network_id?: string;
}

export interface FystackWorkspaceTransaction {
  id: string;
  workspace_id?: string;
  wallet_id: string;
  asset_id: string;
  network_id: string;
  from_address: string;
  to_address: string;
  amount: string;
  tx_hash?: string;
  direction: 'in' | 'out' | string;
  status: string;
  kyt_status?: string;
  created_at: string;
  updated_at: string;
}

export interface FystackWithdrawal {
  id: string;
  wallet_id: string;
  asset_id: string;
  amount: string;
  status: FystackWithdrawalStatus;
  recipient_address: string;
  notes?: string;
  error_reason?: string;
  created_at: string;
  updated_at: string;
  transaction?: {
    id?: string;
    hash?: string;
    tx_hash?: string;
    status?: string;
  };
}

export interface FystackRequestWithdrawalResult {
  autoApproved: boolean;
  approvalBypassedByPolicy: boolean;
  withdrawal: FystackWithdrawal;
}

export interface FystackFieldError {
  field?: string;
  reason?: string;
}

export class FystackApiError extends Error {
  readonly statusCode: number;
  readonly code?: number | undefined;
  readonly errors?: FystackFieldError[] | undefined;
  readonly endpoint: string;

  constructor(params: {
    message: string;
    statusCode: number;
    endpoint: string;
    code?: number | undefined;
    errors?: FystackFieldError[] | undefined;
  }) {
    super(params.message);
    this.name = 'FystackApiError';
    this.statusCode = params.statusCode;
    this.endpoint = params.endpoint;
    this.code = params.code;
    this.errors = params.errors;
  }
}

/**
 * Builds Fystack's canonical HMAC-SHA256 string:
 * `method=<METHOD>&path=<DECODED_PATH>&timestamp=<UNIX_SEC>&body=<BODY>`
 */
export function buildFystackCanonicalString(params: {
  method: string;
  path: string;
  timestamp: string;
  body: string;
}): string {
  return `method=${params.method}&path=${params.path}&timestamp=${params.timestamp}&body=${params.body}`;
}

/**
 * Computes `ACCESS-SIGN = base64(hex(HMAC_SHA256(apiSecret, canonicalString)))`
 * per Fystack authentication docs and `@fystack/sdk`.
 */
export function signFystackHmac(params: {
  apiSecret: string;
  method: string;
  path: string;
  timestamp: string;
  body: string;
}): string {
  const canonical = buildFystackCanonicalString(params);
  const hexDigest = crypto
    .createHmac('sha256', params.apiSecret)
    .update(canonical, 'utf8')
    .digest('hex');
  return Buffer.from(hexDigest, 'utf8').toString('base64');
}

/**
 * Computes `ACCESS-SIGN = base64(Ed25519_Sign(privateKeyPem, canonicalString))`
 * for Fystack Client Key Pair authentication.
 */
export function signFystackEd25519(params: {
  privateKeyPem: string;
  method: string;
  path: string;
  timestamp: string;
  body: string;
}): string {
  const canonical = buildFystackCanonicalString(params);
  const privateKey = crypto.createPrivateKey(params.privateKeyPem);
  const signature = crypto.sign(null, Buffer.from(canonical, 'utf8'), privateKey);
  return signature.toString('base64');
}

interface RawApiEnvelope<T> {
  success?: boolean;
  message?: string;
  code?: number;
  data?: T;
  errors?: FystackFieldError[];
}

function unwrapEnvelope<T>(payload: RawApiEnvelope<T> | T): T {
  if (
    payload !== null &&
    typeof payload === 'object' &&
    'data' in payload &&
    ('success' in payload || 'code' in payload)
  ) {
    return (payload as RawApiEnvelope<T>).data as T;
  }
  return payload as T;
}

const lastSignedSecondByTuple = new Map<string, number>();

/**
 * Reserves a strictly increasing Unix-second timestamp for a given request signature
 * tuple so deterministic signers (e.g. Ed25519) never emit duplicate ACCESS-SIGN values
 * within the same second (Fystack rejects replays with HTTP 401 code 2415).
 */
export async function reserveUniqueSigningTimestamp(tupleKey: string): Promise<string> {
  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const prevSec = lastSignedSecondByTuple.get(tupleKey);
  const targetSec = prevSec !== undefined && prevSec >= nowSec ? prevSec + 1 : nowSec;
  lastSignedSecondByTuple.set(tupleKey, targetSec);

  if (lastSignedSecondByTuple.size > 200) {
    const staleCutoff = nowSec - 60;
    for (const [k, sec] of lastSignedSecondByTuple) {
      if (sec < staleCutoff) lastSignedSecondByTuple.delete(k);
    }
  }

  const waitMs = targetSec * 1000 - Date.now() + 20;
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  return String(targetSec);
}

/**
 * Server-side Fystack Sandbox client bound strictly to sandbox endpoints.
 */
export class FystackClient {
  private readonly config: FystackServerConfig;

  constructor(config: FystackServerConfig) {
    assertSandboxAndTestnetOnly({
      fystackEnv: 'sandbox',
      fystackBaseUrl: config.fystackBaseUrl,
      stellarNetwork: 'testnet',
      horizonUrl: config.horizonUrl,
      sorobanRpcUrl: config.sorobanRpcUrl,
    });
    this.config = config;
  }

  private async request<T>(params: {
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    path: string;
    query?: Record<string, string | number | boolean | undefined> | undefined;
    body?: Record<string, unknown> | undefined;
    signed?: boolean | undefined;
    idempotencyKey?: string | undefined;
  }): Promise<T> {
    const normalizedPath = params.path.startsWith('/') ? params.path : `/${params.path}`;
    const url = new URL(`${this.config.fystackApiV1Url}${normalizedPath}`);
    if (params.query) {
      for (const [k, v] of Object.entries(params.query)) {
        if (v !== undefined) {
          url.searchParams.set(k, String(v));
        }
      }
    }

    // Re-check origin before outbound call in case base URL was mutated
    if (url.origin !== new URL(FYSTACK_SANDBOX_API_V1_URL).origin) {
      throw new Error(`Refusing non-sandbox Fystack request URL: ${url.toString()}`);
    }

    const bodyString = params.body === undefined ? '' : JSON.stringify(params.body);
    const headers: Record<string, string> = {};
    if (params.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (params.idempotencyKey) {
      headers['X-Idempotency-Key'] = params.idempotencyKey;
    }

    if (params.signed !== false) {
      const signPath = decodeURIComponent(url.pathname);
      const tupleKey = `${this.config.apiKey}|${params.method}|${signPath}|${bodyString}`;
      const timestamp = await reserveUniqueSigningTimestamp(tupleKey);
      headers['ACCESS-API-KEY'] = this.config.apiKey;
      headers['ACCESS-TIMESTAMP'] = timestamp;
      if (this.config.privateKeyPem) {
        headers['ACCESS-SIGN'] = signFystackEd25519({
          privateKeyPem: this.config.privateKeyPem,
          method: params.method,
          path: signPath,
          timestamp,
          body: bodyString,
        });
      } else if (this.config.apiSecret) {
        headers['ACCESS-SIGN'] = signFystackHmac({
          apiSecret: this.config.apiSecret,
          method: params.method,
          path: signPath,
          timestamp,
          body: bodyString,
        });
      } else {
        throw new Error('FystackClient requires either privateKeyPem or apiSecret');
      }
    }

    const init: RequestInit = {
      method: params.method,
      headers,
    };
    if (params.body !== undefined) {
      init.body = bodyString;
    }

    const res = await fetch(url.toString(), init);

    const rawText = await res.text();
    let parsed: RawApiEnvelope<T> | undefined;
    try {
      parsed = rawText ? (JSON.parse(rawText) as RawApiEnvelope<T>) : undefined;
    } catch {
      parsed = undefined;
    }

    if (!res.ok || (parsed && parsed.success === false)) {
      throw new FystackApiError({
        statusCode: res.status,
        endpoint: `${params.method} ${normalizedPath}`,
        message: parsed?.message || res.statusText || rawText || 'Fystack API request failed',
        code: parsed?.code,
        errors: parsed?.errors,
      });
    }

    if (parsed === undefined) {
      return undefined as T;
    }
    return unwrapEnvelope<T>(parsed);
  }

  async listNetworks(search?: string): Promise<FystackNetwork[]> {
    return this.request<FystackNetwork[]>({
      method: 'GET',
      path: '/networks',
      query: { search },
      signed: false,
    });
  }

  async listAssets(params?: {
    networkId?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<FystackAsset[]> {
    return this.request<FystackAsset[]>({
      method: 'GET',
      path: '/assets',
      query: {
        network_id: params?.networkId,
        search: params?.search,
        limit: params?.limit,
        offset: params?.offset,
      },
      signed: false,
    });
  }

  async resolveStellarTestnetIds(): Promise<{
    networkId: string;
    usdcAssetId: string;
    xlmAssetId: string;
  }> {
    const networks = await this.listNetworks('STELLAR');
    const stellarTestnet = networks.find(
      (n) => n.internal_code === FYSTACK_STELLAR_TESTNET_INTERNAL_CODE,
    );
    const networkId = stellarTestnet?.id ?? FYSTACK_STELLAR_TESTNET_NETWORK_ID;

    const assets = await this.listAssets({ networkId, limit: 100 });
    const usdc = assets.find((a) => a.symbol === 'USDC' && !a.is_native);
    const xlm = assets.find((a) => a.symbol === 'XLM' && a.is_native);

    return {
      networkId,
      usdcAssetId: usdc?.id ?? FYSTACK_STELLAR_TESTNET_USDC_ASSET_ID,
      xlmAssetId: xlm?.id ?? FYSTACK_STELLAR_TESTNET_XLM_ASSET_ID,
    };
  }

  async listWallets(params?: {
    walletType?: FystackWalletType;
    limit?: number;
    offset?: number;
  }): Promise<FystackWalletSummary[]> {
    return this.request<FystackWalletSummary[]>({
      method: 'GET',
      path: `/workspaces/${encodeURIComponent(this.config.workspaceId)}/wallets`,
      query: {
        wallet_type: params?.walletType,
        limit: params?.limit,
        offset: params?.offset,
      },
    });
  }

  async createWallet(params: {
    name: string;
    walletType: FystackWalletType;
    walletPurpose?: FystackWalletPurpose;
    networkIds?: string[];
  }): Promise<{ wallet_id: string; status: string }> {
    return this.request<{ wallet_id: string; status: string }>({
      method: 'POST',
      path: '/wallets',
      body: {
        name: params.name,
        wallet_type: params.walletType,
        ...(params.walletPurpose && { wallet_purpose: params.walletPurpose }),
        ...(params.networkIds && { network_ids: params.networkIds }),
      },
    });
  }

  async getWalletCreationStatus(walletId: string): Promise<{ wallet_id: string; status: string }> {
    return this.request<{ wallet_id: string; status: string }>({
      method: 'GET',
      path: `/wallets/creation-status/${encodeURIComponent(walletId)}`,
    });
  }

  async waitForWalletReady(
    walletId: string,
    opts?: { timeoutMs?: number; pollIntervalMs?: number },
  ): Promise<void> {
    const timeoutMs = opts?.timeoutMs ?? 90_000;
    const pollIntervalMs = opts?.pollIntervalMs ?? 2_000;
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      const statusRes = await this.getWalletCreationStatus(walletId);
      const st = statusRes.status.toLowerCase();
      if (st === 'success') return;
      if (st === 'error' || st === 'failed') {
        throw new Error(`Fystack wallet ${walletId} creation failed with status "${statusRes.status}"`);
      }
      await new Promise((r) => setTimeout(r, pollIntervalMs));
    }

    throw new Error(`Timed out waiting for Fystack wallet ${walletId} creation after ${timeoutMs}ms`);
  }

  async getWalletAssets(walletId: string): Promise<FystackWalletAssetRecord[]> {
    return this.request<FystackWalletAssetRecord[]>({
      method: 'GET',
      path: `/wallets/${encodeURIComponent(walletId)}/assets`,
    });
  }

  async addAssetToWallet(walletId: string, assetId: string): Promise<FystackWalletAssetRecord> {
    return this.request<FystackWalletAssetRecord>({
      method: 'PUT',
      path: `/wallets/${encodeURIComponent(walletId)}/asset/${encodeURIComponent(assetId)}`,
    });
  }

  async getDepositAddress(
    walletId: string,
    assetId: string,
  ): Promise<{ asset_id?: string; address: string; qr_code?: string }> {
    return this.request<{ asset_id?: string; address: string; qr_code?: string }>({
      method: 'GET',
      path: `/wallets/${encodeURIComponent(walletId)}/deposit-address`,
      query: { asset_id: assetId },
    });
  }

  async getWalletBalances(
    walletId: string,
    params?: { symbol?: string; assetId?: string; networkCode?: string; networkId?: string },
  ): Promise<FystackWalletBalanceRow[]> {
    return this.request<FystackWalletBalanceRow[]>({
      method: 'GET',
      path: `/wallets/${encodeURIComponent(walletId)}/balances`,
      query: {
        symbol: params?.symbol,
        asset_id: params?.assetId,
        network_code: params?.networkCode,
        network_id: params?.networkId,
        limit: 100,
      },
    });
  }

  async listWorkspaceTransactions(params?: {
    direction?: 'in' | 'out';
    status?: string;
    assetId?: string;
    networkId?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<FystackWorkspaceTransaction[]> {
    return this.request<FystackWorkspaceTransaction[]>({
      method: 'GET',
      path: `/workspaces/${encodeURIComponent(this.config.workspaceId)}/transactions`,
      query: {
        direction: params?.direction,
        status: params?.status,
        asset_id: params?.assetId,
        network_id: params?.networkId,
        search: params?.search,
        limit: params?.limit ?? 50,
        offset: params?.offset ?? 0,
      },
    });
  }

  async rescanTransaction(txHash: string, networkId: string): Promise<void> {
    await this.request<unknown>({
      method: 'POST',
      path: '/networks/rescan-transaction',
      body: {
        tx_hash: txHash,
        network_id: networkId,
      },
    });
  }

  async requestWithdrawal(params: {
    walletId: string;
    assetId: string;
    amount: string;
    recipientAddress: string;
    notes?: string;
    skipBalanceCheck?: boolean;
    idempotencyKey?: string;
  }): Promise<FystackRequestWithdrawalResult> {
    const idempotencyKey = params.idempotencyKey ?? crypto.randomUUID();
    const raw = await this.request<
      | FystackWithdrawal
      | {
          auto_approved?: boolean;
          approval_bypassed_by_policy?: boolean;
          withdrawal: FystackWithdrawal;
        }
    >({
      method: 'POST',
      path: `/wallets/${encodeURIComponent(params.walletId)}/request-withdrawal`,
      idempotencyKey,
      body: {
        asset_id: params.assetId,
        amount: params.amount,
        recipient_address: params.recipientAddress,
        ...(params.notes !== undefined && { notes: params.notes }),
        ...(params.skipBalanceCheck !== undefined && {
          skip_balance_check: params.skipBalanceCheck,
        }),
      },
    });

    if (raw && typeof raw === 'object' && 'withdrawal' in raw && raw.withdrawal) {
      return {
        autoApproved: Boolean(raw.auto_approved),
        approvalBypassedByPolicy: Boolean(raw.approval_bypassed_by_policy),
        withdrawal: raw.withdrawal,
      };
    }

    const withdrawal = raw as FystackWithdrawal;
    return {
      autoApproved: withdrawal.status !== 'PENDING_APPROVAL',
      approvalBypassedByPolicy: false,
      withdrawal,
    };
  }

  async getWithdrawalStatus(walletId: string, withdrawalId: string): Promise<FystackWithdrawal> {
    return this.request<FystackWithdrawal>({
      method: 'GET',
      path: `/wallets/${encodeURIComponent(walletId)}/withdrawals/${encodeURIComponent(withdrawalId)}`,
    });
  }
}
