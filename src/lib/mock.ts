export const PAYER_COLORS = [
  '#0E7C86', // 1. River teal
  '#F2A93B', // 2. Marigold
  '#C8553D', // 3. Terracotta
  '#2E8B57', // 4. Sage green
  '#4A6FA5', // 5. Slate blue
] as const;

export type SupportedCurrency = 'VND' | 'USD' | 'PHP' | 'TRY';

export type ShareStatus = 'completed' | 'processing' | 'pending' | 'failed';

export interface BillShare {
  id: string;
  name: string;
  amount: number;
  usdcAmount: string;
  color: string;
  timeLabel: string;
  createdAtIso: string;
  status: ShareStatus;
  txHash: string;
  depositExplorerUrl: string;
  depositHorizonUrl?: string | undefined;
  payoutExplorerUrl?: string | undefined;
  payoutHorizonUrl?: string | undefined;
  memo?: string | undefined;
  errorMessage?: string | undefined;
}

export interface BillQrRail {
  format: string;
  label: string;
  country: string;
  currency: string;
  hasFixedAmount: boolean;
}

export interface BillViewModel {
  slug: string;
  source: 'mock' | 'live';
  title: string;
  merchantName: string;
  merchantCity: string;
  merchantAddress?: string | undefined;
  country: string;
  currency: SupportedCurrency;
  totalAmount: number;
  usdcRate: number; // local units per 1 USDC
  note?: string | undefined;
  qrRail?: BillQrRail | null | undefined;
  targetShares: number;
  status: 'open' | 'complete';
  verifiedMerchant: boolean;
  createdAtIso: string;
  shares: BillShare[];
}

export interface ReceiptViewModel {
  shareId: string;
  billSlug: string;
  billTitle: string;
  merchantName: string;
  merchantCity: string;
  currency: SupportedCurrency;
  totalAmount: number;
  payerName: string;
  payerColor: string;
  amountPaid: number;
  usdcAmount: string;
  sharePercent: number;
  status: ShareStatus;
  txHash: string;
  depositExplorerUrl: string;
  depositHorizonUrl?: string | undefined;
  payoutExplorerUrl?: string | undefined;
  payoutHorizonUrl?: string | undefined;
  memo?: string | undefined;
  updatedAtLabel: string;
  errorMessage?: string | undefined;
  fystackWithdrawalStatus?: string | null | undefined;
}

export const CURRENCY_META: Record<
  SupportedCurrency,
  { symbol: string; decimals: number; defaultRatePerUsdc: number; cityDefault: string }
> = {
  VND: { symbol: '₫', decimals: 0, defaultRatePerUsdc: 25400, cityDefault: 'Hanoi, Vietnam' },
  USD: { symbol: '$', decimals: 2, defaultRatePerUsdc: 1, cityDefault: 'San Mateo, US' },
  PHP: { symbol: '₱', decimals: 2, defaultRatePerUsdc: 57.2, cityDefault: 'Manila, Philippines' },
  TRY: { symbol: '₺', decimals: 2, defaultRatePerUsdc: 34.8, cityDefault: 'Istanbul, Turkey' },
};

export function getPayerColor(index: number): string {
  return PAYER_COLORS[index % PAYER_COLORS.length] ?? PAYER_COLORS[0];
}

export function formatCurrencyAmount(amount: number, currency: SupportedCurrency | string): string {
  const upper = currency.toUpperCase() as SupportedCurrency;
  const meta = CURRENCY_META[upper];

  if (upper === 'VND') {
    const rounded = Math.round(amount);
    return `${rounded.toLocaleString('en-US')} ₫`;
  }
  if (upper === 'PHP') {
    const hasFraction = Math.abs(amount - Math.round(amount)) >= 0.005;
    return `₱${amount.toLocaleString('en-US', {
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: 2,
    })}`;
  }
  if (upper === 'TRY') {
    return `₺${amount.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (upper === 'USD' || !meta) {
    return `$${amount.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `${meta.symbol}${amount.toLocaleString('en-US')}`;
}

export function localToUsdc(localAmount: number, usdcRate: number): number {
  if (!Number.isFinite(localAmount) || localAmount <= 0 || usdcRate <= 0) return 0;
  return localAmount / usdcRate;
}

export function formatUsdc(usdc: number): string {
  return usdc.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function shortenTxId(txHash: string): string {
  if (txHash.length <= 12) return txHash;
  return `${txHash.slice(0, 6)}...${txHash.slice(-6)}`;
}

export function stellarTestnetTxUrl(txHash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${txHash}`;
}

export function stellarHorizonTestnetTxUrl(txHash: string): string {
  return `https://horizon-testnet.stellar.org/transactions/${txHash}`;
}

export const VERIFIED_DEMO_STELLAR_ADDRESS =
  'GB6FRXPUBOCD4TTZWNWOYATPGPDBLPUUKBGQVIVYEEMA65OPSKSDRHTE';

const TX_HASH_MINH = '9f3c2a1b4d8e7f6a0c2e4b8d1a3f5c7e9b2d4f6a8c0e1b3d5f7a9c2e4b6d81a4';
const TX_HASH_LAN = '4a8c1e3b7d9f02a4c6e8b1d3f5a7c9e2b4d6f8a0c1e3b5d7f9a2c4e6b8d03f91';
const TX_HASH_AISHA = '7e2b9d4f1a6c8e0b3d5f7a9c2e4b6d8f0a1c3e5b7d9f2a4c6e8b0d1f3a5c7e20';

export const MOCK_BILLS: BillViewModel[] = [
  {
    slug: 'hanoi-clinic',
    source: 'mock',
    title: "Mum's hospital bill",
    merchantName: 'Hanoi Family Clinic',
    merchantCity: 'Hanoi, Vietnam',
    merchantAddress: VERIFIED_DEMO_STELLAR_ADDRESS,
    country: 'VN',
    currency: 'VND',
    totalAmount: 4_200_000,
    usdcRate: 25_400,
    note: "Mum's clinic visit, blood test, and medicine. Thank you all for pitching in together.",
    targetShares: 4,
    status: 'open',
    verifiedMerchant: true,
    createdAtIso: '2026-12-18T07:10:00.000Z',
    shares: [
      {
        id: 'minh-share',
        name: 'Minh',
        amount: 1_050_000,
        usdcAmount: '41.34',
        color: PAYER_COLORS[0],
        timeLabel: '2 hours ago',
        createdAtIso: '2026-12-18T08:00:00.000Z',
        status: 'completed',
        txHash: TX_HASH_MINH,
        depositExplorerUrl: stellarTestnetTxUrl(TX_HASH_MINH),
        memo: 'kp_hanoi_minh1',
      },
      {
        id: 'lan-share',
        name: 'Lan',
        amount: 630_000,
        usdcAmount: '24.80',
        color: PAYER_COLORS[1],
        timeLabel: '54 mins ago',
        createdAtIso: '2026-12-18T09:12:00.000Z',
        status: 'completed',
        txHash: TX_HASH_LAN,
        depositExplorerUrl: stellarTestnetTxUrl(TX_HASH_LAN),
        memo: 'kp_hanoi_lan02',
      },
      {
        id: 'aisha-share',
        name: 'Aisha',
        amount: 420_000,
        usdcAmount: '16.54',
        color: PAYER_COLORS[2],
        timeLabel: '12 mins ago',
        createdAtIso: '2026-12-18T09:54:00.000Z',
        status: 'completed',
        txHash: TX_HASH_AISHA,
        depositExplorerUrl: stellarTestnetTxUrl(TX_HASH_AISHA),
        memo: 'kp_hanoi_ais03',
      },
    ],
  },
  {
    slug: 'saigon-tuition',
    source: 'mock',
    title: 'Spring semester tuition',
    merchantName: 'Saigon Primary School',
    merchantCity: 'Ho Chi Minh City, Vietnam',
    merchantAddress: VERIFIED_DEMO_STELLAR_ADDRESS,
    country: 'VN',
    currency: 'VND',
    totalAmount: 6_000_000,
    usdcRate: 25_400,
    note: 'Little Linh school fees and books for next term.',
    targetShares: 4,
    status: 'complete',
    verifiedMerchant: true,
    createdAtIso: '2026-12-15T06:00:00.000Z',
    shares: [
      {
        id: 'tuition-1',
        name: 'Minh',
        amount: 1_500_000,
        usdcAmount: '59.06',
        color: PAYER_COLORS[0],
        timeLabel: '3 days ago',
        createdAtIso: '2026-12-15T08:00:00.000Z',
        status: 'completed',
        txHash: '1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f809',
        depositExplorerUrl: stellarTestnetTxUrl(
          '1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f809',
        ),
      },
      {
        id: 'tuition-2',
        name: 'Lan',
        amount: 1_500_000,
        usdcAmount: '59.06',
        color: PAYER_COLORS[1],
        timeLabel: '2 days ago',
        createdAtIso: '2026-12-16T08:00:00.000Z',
        status: 'completed',
        txHash: '2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a',
        depositExplorerUrl: stellarTestnetTxUrl(
          '2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a',
        ),
      },
      {
        id: 'tuition-3',
        name: 'Aisha',
        amount: 1_500_000,
        usdcAmount: '59.06',
        color: PAYER_COLORS[2],
        timeLabel: '2 days ago',
        createdAtIso: '2026-12-16T14:00:00.000Z',
        status: 'completed',
        txHash: '3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a2b',
        depositExplorerUrl: stellarTestnetTxUrl(
          '3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a2b',
        ),
      },
      {
        id: 'tuition-4',
        name: 'Tuan',
        amount: 1_500_000,
        usdcAmount: '59.06',
        color: PAYER_COLORS[3],
        timeLabel: 'Yesterday',
        createdAtIso: '2026-12-17T10:00:00.000Z',
        status: 'completed',
        txHash: '4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c',
        depositExplorerUrl: stellarTestnetTxUrl(
          '4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c',
        ),
      },
    ],
  },
  {
    slug: 'manila-pharmacy',
    source: 'mock',
    title: "Dad's monthly medicine",
    merchantName: 'Cebu Care Pharmacy',
    merchantCity: 'Manila, Philippines',
    merchantAddress: VERIFIED_DEMO_STELLAR_ADDRESS,
    country: 'PH',
    currency: 'PHP',
    totalAmount: 8_000,
    usdcRate: 57.2,
    note: 'Blood pressure refill for 3 months.',
    targetShares: 4,
    status: 'open',
    verifiedMerchant: true,
    createdAtIso: '2026-12-18T05:30:00.000Z',
    shares: [
      {
        id: 'manila-1',
        name: 'Carlo',
        amount: 2_000,
        usdcAmount: '34.97',
        color: PAYER_COLORS[0],
        timeLabel: '4 hours ago',
        createdAtIso: '2026-12-18T06:00:00.000Z',
        status: 'completed',
        txHash: '5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d',
        depositExplorerUrl: stellarTestnetTxUrl(
          '5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d',
        ),
      },
    ],
  },
];

export const MOCK_QR_PRESETS = {
  validShopQr: {
    rawText: `korpuy://merchant?name=Hanoi%20Family%20Clinic&city=Hanoi%2C%20Vietnam&currency=VND&dest=${VERIFIED_DEMO_STELLAR_ADDRESS}`,
    merchantName: 'Hanoi Family Clinic',
    city: 'Hanoi, Vietnam',
    currency: 'VND' as SupportedCurrency,
    stellarAddress: VERIFIED_DEMO_STELLAR_ADDRESS,
    hasFixedAmount: false,
  },
  fixedAmountQr: {
    rawText: `web+stellar:pay?destination=${VERIFIED_DEMO_STELLAR_ADDRESS}&amount=165.35&memo=INVOICE-992`,
    hasFixedAmount: true,
  },
};

export function getMockBillBySlug(slug: string): BillViewModel | null {
  return MOCK_BILLS.find((b) => b.slug === slug) ?? null;
}

export function getMockReceipt(slug: string, shareId: string): ReceiptViewModel | null {
  const bill = getMockBillBySlug(slug);
  if (!bill) return null;
  const share = bill.shares.find((s) => s.id === shareId);
  if (!share) return null;
  const sharePercent = bill.totalAmount > 0 ? Math.round((share.amount / bill.totalAmount) * 100) : 0;

  return {
    shareId: share.id,
    billSlug: bill.slug,
    billTitle: bill.title,
    merchantName: bill.merchantName,
    merchantCity: bill.merchantCity,
    currency: bill.currency,
    totalAmount: bill.totalAmount,
    payerName: share.name,
    payerColor: share.color,
    amountPaid: share.amount,
    usdcAmount: share.usdcAmount,
    sharePercent,
    status: share.status,
    txHash: share.txHash,
    depositExplorerUrl: share.depositExplorerUrl,
    payoutExplorerUrl: share.payoutExplorerUrl,
    memo: share.memo,
    updatedAtLabel: share.timeLabel,
    errorMessage: share.errorMessage,
  };
}

export function createFullyPaidMockBill(bill: BillViewModel): BillViewModel {
  const paidAlready = bill.shares.reduce((sum, s) => sum + s.amount, 0);
  const remaining = Math.max(0, bill.totalAmount - paidAlready);
  if (remaining <= 0) {
    return { ...bill, status: 'complete' };
  }
  const extraColor = getPayerColor(bill.shares.length);
  const extraUsdc = formatUsdc(localToUsdc(remaining, bill.usdcRate));
  const closingHash = '8f4a2c6e1b9d3f5a7c0e2b4d6f8a1c3e5b7d9f0a2c4e6b8d1f3a5c7e9b2d4f60';
  return {
    ...bill,
    status: 'complete',
    shares: [
      ...bill.shares,
      {
        id: 'tuan-closing-share',
        name: 'Tuan',
        amount: remaining,
        usdcAmount: extraUsdc,
        color: extraColor,
        timeLabel: 'Just now',
        createdAtIso: new Date().toISOString(),
        status: 'completed',
        txHash: closingHash,
        depositExplorerUrl: stellarTestnetTxUrl(closingHash),
        memo: 'kp_hanoi_final',
      },
    ],
  };
}

const LOCAL_BILLS_STORAGE_KEY = 'korpuy_local_mock_bills_v1';
const LOCAL_SHARES_STORAGE_KEY = 'korpuy_local_mock_shares_v1';

export function readStoredMockBills(): BillViewModel[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_BILLS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as BillViewModel[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredMockBill(bill: BillViewModel): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = readStoredMockBills().filter((b) => b.slug !== bill.slug);
    window.localStorage.setItem(LOCAL_BILLS_STORAGE_KEY, JSON.stringify([bill, ...existing]));
  } catch {
    // Ignore storage quota issues
  }
}

export function readStoredSharesForBill(slug: string): BillShare[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_SHARES_STORAGE_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw) as Record<string, BillShare[]>;
    return Array.isArray(map[slug]) ? map[slug] : [];
  } catch {
    return [];
  }
}

export function appendStoredShareForBill(slug: string, share: BillShare): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(LOCAL_SHARES_STORAGE_KEY);
    const map = (raw ? JSON.parse(raw) : {}) as Record<string, BillShare[]>;
    const existing = Array.isArray(map[slug]) ? map[slug] : [];
    const deduped = [...existing.filter((s) => s.id !== share.id), share];
    map[slug] = deduped;
    window.localStorage.setItem(LOCAL_SHARES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota issues
  }
}
