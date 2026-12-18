import {
  GaianClient,
  GaianError,
  MarketApproved,
  MarketNotStarted,
  MarketPending,
  MarketRejected,
  OrderAwaitingDeposit,
  OrderCancelled,
  OrderCompleted,
  OrderExpired,
  OrderFailed,
  OrderPaymentReceived,
  OrderPending,
  OrderProcessing,
  OrderQueued,
  OrderUnknown,
  VerifyFailed,
  VerifyPending,
  VerifyVerified,
  isTerminal,
  type CreateUserResponse,
  type GenerateKycLinkRequest,
  type GenerateKycLinkResponse,
  type GetMarketsResponse,
  type GetOrderStatusResponse,
  type ListWalletsResponse,
  type PaymentResponse,
  type QRInfo,
  type SubmitKycRequest,
  type SubmitKycResponse,
  type User,
  type UserResponse,
  type VerifyOrderResponse,
  type WalletInfo,
} from '@gaian-network/sdk';

import { GAIAN_SANDBOX_BASE_URL, assertSandboxAndTestnetOnly, type GaianServerConfig } from './env';

export const CHAIN_ID_STELLAR = 148;
export const STELLAR_SETTLEMENT_CURRENCY = 'USDC';
export const STELLAR_TESTNET_USDC_CODE = 'USDC';
export const STELLAR_TESTNET_USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';

export {
  GaianError,
  MarketApproved,
  MarketNotStarted,
  MarketPending,
  MarketRejected,
  OrderAwaitingDeposit,
  OrderCancelled,
  OrderCompleted,
  OrderExpired,
  OrderFailed,
  OrderPaymentReceived,
  OrderPending,
  OrderProcessing,
  OrderQueued,
  OrderUnknown,
  VerifyFailed,
  VerifyPending,
  VerifyVerified,
  isTerminal,
};

export interface ParseQrInput {
  qrString: string;
  country?: string | undefined;
  network?: 'YAPE' | 'PLIN' | undefined;
  userId?: string | undefined;
  email?: string | undefined;
  walletAddress?: string | undefined;
}

export interface ParsedQrData extends QRInfo {
  bankName?: string | null;
}

export interface QuoteStellarInput {
  qrString: string;
  amount: number;
  country?: string | undefined;
  network?: 'YAPE' | 'PLIN' | undefined;
  fromAddress: string;
  userId?: string | undefined;
  email?: string | undefined;
  walletAddress?: string | undefined;
}

export interface StellarQuoteData {
  quoteId: string;
  route: { routeId: number };
  fiatAmount: number;
  fiatCurrency: string;
  settlementAmount: string;
  settlementCurrency: string;
  chainId: number;
  exchangeRate: string;
  protocolFeeUsd: string;
  minimumFeeUsd: string;
  settlementBaseUsd?: string;
  tenantFeeUsd?: string;
  qrInfo: ParsedQrData;
  expiresAt: string;
}

export interface PlaceStellarOrderInput {
  quoteId: string;
  sourceAsset?: 'USDC' | 'XLM' | undefined;
}

export interface PlaceStellarOrderData {
  orderId: string;
  status: number;
  statusLabel: string;
  chainId: number;
  depositAddress: string;
  encodedTransaction: string;
  expiresAt: string;
  memo?: string;
  sourceAsset?: 'XLM';
  sendMax?: string;
  settlementAmount: string;
  settlementCurrency: string;
  tokenAddress: string;
  settlementAmountBaseUnits: string;
}

export interface VerifyStellarOrderData extends VerifyOrderResponse {
  reasonCode?: string;
}

export interface UserCountryLimit {
  country: string;
  supported: boolean;
  kycVerified: boolean;
  maxPerDayUsd: number | null;
  dailyRemainingUsd: number | null;
  weekly: {
    capUsd: number;
    spentUsd: number;
    remainingUsd: number;
    windowStart: string;
    windowEnd: string;
  } | null;
  maxNextTransactionUsd: number;
  canTransact: boolean;
}

export interface UserLimitsData {
  userId: string | null;
  daily: {
    spentUsd: number;
    windowStart: string;
    windowEnd: string;
  };
  velocity: {
    enabled: boolean;
    maxPerWindow: number;
    windowSeconds: number;
    usedInWindow: number;
    remaining: number;
    retryAfterSeconds: number;
  };
  countries: UserCountryLimit[];
}

export interface ExchangeRateEntry {
  country: string;
  fiatCurrency: string;
  settlementCurrency: string;
  routeId: number;
  exchangeRate: string;
  capturedAt: string;
}

export interface ExchangeRatesData {
  indicativeOnly: true;
  rates: ExchangeRateEntry[];
}

function compactObject<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

function unwrapData<T>(envelope: { data: T | null; requestId: string }, label: string): T {
  if (envelope.data === null || envelope.data === undefined) {
    throw new Error(`Gaian ${label} returned null data (requestId: ${envelope.requestId})`);
  }
  return envelope.data;
}

/**
 * Server-side wrapper around @gaian-network/sdk with Stellar (chainId 148)
 * v2 fields and strict sandbox enforcement.
 */
export class KorpuyGaianClient {
  private readonly sdk: GaianClient;

  constructor(config: GaianServerConfig) {
    assertSandboxAndTestnetOnly({
      gaianEnv: 'sandbox',
      gaianBaseUrl: config.gaianBaseUrl,
      stellarNetwork: 'testnet',
      horizonUrl: config.horizonUrl,
    });

    this.sdk = new GaianClient({
      apiKey: config.apiKey,
      secretKey: config.secretKey,
      environment: 'sandbox',
      baseUrl: GAIAN_SANDBOX_BASE_URL,
    });
  }

  /** Decodes a local payment QR without creating a quote or reserving routing. */
  async parseQr(input: ParseQrInput): Promise<ParsedQrData> {
    const resp = await this.sdk.execute<PaymentResponse<ParsedQrData>>({
      method: 'POST',
      endpoint: '/api/v2/parseQr',
      params: compactObject({ ...input }),
    });
    return unwrapData(resp, 'parseQr');
  }

  /** Creates a single-use Stellar USDC quote (~120s TTL) with explicit payer G... address. */
  async quoteStellar(input: QuoteStellarInput): Promise<StellarQuoteData> {
    const identities = [input.userId, input.email, input.walletAddress].filter(Boolean);
    if (identities.length !== 1) {
      throw new Error('quoteStellar requires exactly one of userId, email, or walletAddress');
    }

    const resp = await this.sdk.execute<PaymentResponse<StellarQuoteData>>({
      method: 'POST',
      endpoint: '/api/v2/quote',
      params: compactObject({
        qrString: input.qrString,
        amount: input.amount,
        country: input.country,
        network: input.network,
        chainId: CHAIN_ID_STELLAR,
        settlementCurrency: STELLAR_SETTLEMENT_CURRENCY,
        fromAddress: input.fromAddress,
        userId: input.userId,
        email: input.email,
        walletAddress: input.walletAddress,
      }),
    });
    return unwrapData(resp, 'quote');
  }

  /** Consumes a Stellar quote and returns the unsigned Stellar XDR + order memo. */
  async placeOrderStellar(input: PlaceStellarOrderInput): Promise<PlaceStellarOrderData> {
    const resp = await this.sdk.execute<PaymentResponse<PlaceStellarOrderData>>({
      method: 'POST',
      endpoint: '/api/v2/orders',
      params: compactObject({
        quoteId: input.quoteId,
        sourceAsset: input.sourceAsset,
      }),
    });
    return unwrapData(resp, 'placeOrder');
  }

  /** Submits the broadcasted Stellar transaction hash for on-chain verification. */
  async verifyOrder(orderId: string, transactionHash: string): Promise<VerifyStellarOrderData> {
    const resp = await this.sdk.execute<PaymentResponse<VerifyStellarOrderData>>({
      method: 'POST',
      endpoint: `/api/v2/orders/${encodeURIComponent(orderId)}/verify`,
      params: { transactionHash },
    });
    return unwrapData(resp, 'verifyOrder');
  }

  /** Fetches the canonical order status for polling until a terminal state. */
  async getOrderStatus(orderId: string): Promise<GetOrderStatusResponse> {
    const resp = await this.sdk.getOrderStatus({ orderId });
    return unwrapData(resp, 'getOrderStatus');
  }

  /** Returns remaining per-country transaction limits and KYC eligibility for a user. */
  async getUserLimits(userId: string, country?: string): Promise<UserLimitsData> {
    const resp = await this.sdk.execute<PaymentResponse<UserLimitsData>>({
      method: 'GET',
      endpoint: '/api/v2/limits/user',
      params: compactObject({ userId, country }),
    });
    return unwrapData(resp, 'getUserLimits');
  }

  /** Fetches indicative fiat-per-USDC exchange rates across supported corridors. */
  async getExchangeRates(country?: string): Promise<ExchangeRatesData> {
    const resp = await this.sdk.execute<PaymentResponse<ExchangeRatesData>>({
      method: 'GET',
      endpoint: '/api/v2/exchange-rate',
      params: compactObject({ country, settlementCurrency: STELLAR_SETTLEMENT_CURRENCY }),
    });
    return unwrapData(resp, 'getExchangeRates');
  }

  /** Creates a new Gaian user under the tenant. */
  async createUser(): Promise<CreateUserResponse> {
    const resp = await this.sdk.createUser();
    return unwrapData(resp, 'createUser');
  }

  /** Fetches a Gaian user by userId. */
  async getUserById(userId: string): Promise<User> {
    const resp = await this.sdk.getUserById({ userId });
    return unwrapData(resp, 'getUserById');
  }

  /** Looks up a Gaian user by a linked wallet address; returns null when not found. */
  async findUserByWallet(walletAddress: string): Promise<User | null> {
    try {
      const resp = await this.sdk.getUserByWallet({ walletAddress });
      return resp.data;
    } catch (err) {
      if (err instanceof GaianError && err.code === 'NOT_FOUND') {
        return null;
      }
      throw err;
    }
  }

  /** Links a Stellar wallet address to a Gaian user. */
  async createWallet(userId: string, address: string): Promise<WalletInfo> {
    const resp = await this.sdk.createWallet({ userId, address, chain: 'stellar' });
    // Docs note POST /wallets may return bare WalletInfo or wrapped UserResponse<WalletInfo>
    const raw = resp as UserResponse<WalletInfo> | WalletInfo;
    if ('data' in raw) {
      return unwrapData(raw, 'createWallet');
    }
    return raw;
  }

  /** Lists wallets linked to a Gaian user. */
  async listWallets(userId: string): Promise<ListWalletsResponse> {
    const resp = await this.sdk.listWallets({ userId });
    return resp.data ?? [];
  }

  /** Returns per-market KYC/eligibility status for a user. */
  async getMarkets(userId: string): Promise<GetMarketsResponse> {
    const resp = await this.sdk.getMarkets({ userId });
    return unwrapData(resp, 'getMarkets');
  }

  /** Submits KYC information directly (used with test data in sandbox). */
  async submitKyc(input: SubmitKycRequest): Promise<SubmitKycResponse> {
    const resp = await this.sdk.submitKyc(input);
    return unwrapData(resp, 'submitKyc');
  }

  /** Generates a time-limited hosted Didit KYC URL for a user. */
  async generateKycLink(input: GenerateKycLinkRequest): Promise<GenerateKycLinkResponse> {
    const resp = await this.sdk.generateKycLink(input);
    return unwrapData(resp, 'generateKycLink');
  }
}
