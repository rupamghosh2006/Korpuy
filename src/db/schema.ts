import {
  bigint,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const BILL_STATUSES = ['open', 'complete', 'cancelled'] as const;
export type BillStatus = (typeof BILL_STATUSES)[number];

export const PAYMENT_STATUSES = [
  'reserved',
  'awaiting_signature',
  'submitted',
  'processing',
  'completed',
  'failed',
  'expired',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const bills = pgTable(
  'bills',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    token: varchar('token', { length: 64 }).notNull(),
    title: varchar('title', { length: 140 }).notNull(),
    note: text('note'),
    // Kept strictly server-side; never returned in public API payloads.
    qrString: text('qr_string'),
    merchantName: varchar('merchant_name', { length: 140 }).notNull(),
    merchantAddress: varchar('merchant_address', { length: 56 }).notNull(),
    fystackWalletId: varchar('fystack_wallet_id', { length: 64 }).notNull(),
    depositAddress: varchar('deposit_address', { length: 56 }).notNull(),
    country: varchar('country', { length: 8 }).notNull().default('US'),
    currency: varchar('currency', { length: 8 }).notNull().default('USD'),
    totalMinor: bigint('total_minor', { mode: 'bigint' }).notNull(),
    targetShares: integer('target_shares').notNull().default(2),
    status: varchar('status', { length: 16 }).$type<BillStatus>().notNull().default('open'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('bills_token_uq').on(table.token),
    index('bills_status_created_idx').on(table.status, table.createdAt),
  ],
);

export const payments = pgTable(
  'payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bills.id, { onDelete: 'cascade' }),
    payerName: varchar('payer_name', { length: 100 }).notNull(),
    payerAddress: varchar('payer_address', { length: 56 }).notNull(),
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    usdcAmount: varchar('usdc_amount', { length: 32 }).notNull(),
    quoteId: varchar('quote_id', { length: 128 }).notNull(),
    // Stores Fystack withdrawal ID once payout is created.
    orderId: varchar('order_id', { length: 128 }),
    // Reused across retries so Fystack payout creation is idempotent.
    idempotencyKey: uuid('idempotency_key').defaultRandom().notNull(),
    memo: varchar('memo', { length: 28 }).notNull(),
    // Payer's deposit transaction hash on Stellar Testnet.
    txHash: varchar('tx_hash', { length: 64 }),
    // Fystack MPC payout transaction hash to the merchant on Stellar Testnet.
    payoutTxHash: varchar('payout_tx_hash', { length: 64 }),
    unsignedXdr: text('unsigned_xdr'),
    status: varchar('status', { length: 32 }).$type<PaymentStatus>().notNull().default('reserved'),
    errorMessage: text('error_message'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('payments_memo_uq').on(table.memo),
    uniqueIndex('payments_tx_hash_uq').on(table.txHash),
    index('payments_bill_status_idx').on(table.billId, table.status),
    index('payments_order_id_idx').on(table.orderId),
  ],
);

export type BillRow = typeof bills.$inferSelect;
export type PaymentRow = typeof payments.$inferSelect;
