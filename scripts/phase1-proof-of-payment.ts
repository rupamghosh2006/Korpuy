import { config as loadDotenv } from 'dotenv';
import { Keypair, StrKey } from '@stellar/stellar-sdk';

import { loadGaianServerConfig } from '../src/lib/env';
import {
  GaianError,
  KorpuyGaianClient,
  MarketApproved,
  MarketNotStarted,
  MarketPending,
  MarketRejected,
  OrderCompleted,
  VerifyFailed,
  VerifyPending,
  VerifyVerified,
  isTerminal,
} from '../src/lib/gaian';
import { getCurrencyDecimals, majorAmountToMinorUnits } from '../src/lib/money';
import {
  checkTestnetWalletReadiness,
  stellarExpertTestnetTxUrl,
  submitSignedXdrToTestnet,
  verifyAndDecodeStellarOrderXdr,
} from '../src/lib/stellar';

const DEFAULT_SANDBOX_VIETQR =
  '00020101021238600010A00000072701300006970407011697040000000000180208QRIBFTTA53037045802VN63047A5B';
const DEFAULT_SANDBOX_AMOUNT = 125000; // Half of 250,000 VND to verify partial-amount splitting

interface CliArgs {
  qrString: string;
  amount: number;
  country?: string | undefined;
  userId?: string | undefined;
  sourceAsset: 'USDC' | 'XLM';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseCliArgs(argv: string[]): CliArgs {
  const args = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token?.startsWith('--') && i + 1 < argv.length) {
      const next = argv[i + 1];
      if (next !== undefined) {
        args.set(token.slice(2), next);
        i += 1;
      }
    }
  }

  const qrString = args.get('qr') ?? process.env.SANDBOX_QR_STRING ?? DEFAULT_SANDBOX_VIETQR;
  const rawAmount = args.get('amount') ?? process.env.SANDBOX_AMOUNT ?? String(DEFAULT_SANDBOX_AMOUNT);
  const amount = Number(rawAmount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error(`Invalid amount "${rawAmount}". Must be a positive number.`);
  }

  const rawAsset = (args.get('source-asset') ?? process.env.GAIAN_SOURCE_ASSET ?? 'USDC')
    .trim()
    .toUpperCase();
  if (rawAsset !== 'USDC' && rawAsset !== 'XLM') {
    throw new Error(`Invalid source asset "${rawAsset}". Expected USDC or XLM.`);
  }

  const country = args.get('country')?.trim().toUpperCase();
  const userId = args.get('user-id')?.trim() || process.env.GAIAN_USER_ID?.trim() || undefined;

  return {
    qrString,
    amount,
    country,
    userId,
    sourceAsset: rawAsset,
  };
}

function buildSandboxKycIdentity(userId: string, country: string) {
  const cleanId = userId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12).toUpperCase() || 'TESTUSER01';
  const nationalId = `KP${cleanId}`.slice(0, 20).padEnd(8, '0');
  const email = `korpuy.${cleanId.toLowerCase()}@example.com`;
  const phoneDigits = String(Math.abs(hashString(userId))).slice(0, 9).padStart(9, '1');

  return {
    userId,
    firstName: 'Korpuy',
    lastName: `Sandbox ${cleanId.slice(0, 6)}`,
    email,
    gender: 'male' as const,
    dateOfBirth: '1992-05-15',
    nationality: country,
    nationalId,
    type: 'ID_CARD' as const,
    issueDate: '2022-01-10',
    expiryDate: '2032-01-10',
    addressLine1: '123 Testnet Bridge Road',
    city: 'Sandbox City',
    countryOfResidence: country,
    occupation: 'OCC9' as const,
    phoneCountryCode: country === 'VN' ? '+84' : '+1',
    phoneNumber: phoneDigits,
  };
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h;
}

async function ensureSandboxApprovedUser(
  gaian: KorpuyGaianClient,
  publicKey: string,
  country: string,
  explicitUserId?: string,
): Promise<string> {
  let userId = explicitUserId;
  let kycStatus = 'NOT_STARTED';

  if (userId) {
    const existing = await gaian.getUserById(userId);
    kycStatus = existing.kycStatus || 'NOT_STARTED';
    console.log(`[Gaian] Using explicit GAIAN_USER_ID=${userId} (kycStatus=${kycStatus})`);
  } else {
    const byWallet = await gaian.findUserByWallet(publicKey);
    if (byWallet) {
      userId = byWallet.id;
      kycStatus = byWallet.kycStatus || 'NOT_STARTED';
      console.log(`[Gaian] Found existing user for wallet ${publicKey}: ${userId} (kycStatus=${kycStatus})`);
    } else {
      const created = await gaian.createUser();
      userId = created.userId;
      console.log(`[Gaian] Created sandbox user: ${userId}`);
      const wallet = await gaian.createWallet(userId, publicKey);
      console.log(`[Gaian] Linked Stellar wallet ${wallet.address} (primary=${String(wallet.isPrimary)})`);
    }
  }

  let marketsResp = await gaian.getMarkets(userId);
  let market = marketsResp.markets[country];
  console.log(`[Gaian] Initial market status for ${country}:`, market ?? 'missing');

  if (market?.status === MarketApproved) {
    return userId;
  }

  if (market?.status === MarketRejected) {
    throw new Error(
      `Gaian market ${country} is REJECTED for user ${userId}: ${market?.rejectReason ?? market?.action ?? 'no reason'}`,
    );
  }

  if (market?.status === MarketNotStarted && market?.action !== 'contact_support') {
    if (kycStatus === 'NOT_STARTED' || kycStatus === '' || kycStatus === 'none') {
      const kycPayload = buildSandboxKycIdentity(userId, country);
      console.log(`[Gaian] Submitting sandbox test KYC for ${userId} (email=${kycPayload.email})...`);
      const kycResp = await gaian.submitKyc(kycPayload);
      console.log(`[Gaian] KYC submitted: status=${kycResp.kycStatus}`);
    }
  }

  if (market?.action === 'contact_support') {
    throw new Error(
      `User ${userId} has market ${country} in ${market.status} with action=contact_support.`,
    );
  }

  // Poll getMarkets until APPROVED (docs: sandbox approves within seconds)
  for (let attempt = 1; attempt <= 15; attempt += 1) {
    await sleep(2000);
    marketsResp = await gaian.getMarkets(userId);
    market = marketsResp.markets[country];
    console.log(`[Gaian] Market poll #${attempt} (${country}): ${market?.status ?? 'unknown'}`);
    if (market?.status === MarketApproved) {
      return userId;
    }
    if (market?.status === MarketRejected) {
      throw new Error(
        `Sandbox KYC rejected for ${country}: ${market?.rejectReason ?? market?.action ?? 'contact_support'}`,
      );
    }
    if (market?.status !== MarketPending && market?.status !== MarketNotStarted) {
      break;
    }
  }

  const kycLink = await gaian.generateKycLink({ userId }).catch(() => null);
  throw new Error(
    `User ${userId} is not APPROVED for market ${country} after polling (current=${market?.status ?? 'unknown'}).` +
      (kycLink ? ` Hosted KYC link: ${kycLink.url}` : ''),
  );
}

async function main(): Promise<void> {
  loadDotenv({ path: '.env.local' });
  loadDotenv();

  console.log('=== Korpuy Phase 1: Proof of Payment (Stellar Testnet + Gaian Sandbox) ===');

  const config = loadGaianServerConfig();
  const cli = parseCliArgs(process.argv.slice(2));

  const secretKey = process.env.STELLAR_TESTNET_SECRET_KEY?.trim();
  if (!secretKey || !StrKey.isValidEd25519SecretSeed(secretKey)) {
    throw new Error(
      'STELLAR_TESTNET_SECRET_KEY is missing or not a valid Stellar S... secret seed in .env.local',
    );
  }
  const keypair = Keypair.fromSecret(secretKey);
  const publicKey = keypair.publicKey();
  console.log(`[Stellar] Signer public key: ${publicKey}`);
  console.log(`[Stellar] Horizon URL: ${config.horizonUrl}`);
  console.log(`[Gaian] Base URL: ${config.gaianBaseUrl}`);

  // Pre-flight check on Stellar Testnet account readiness
  const initialReadiness = await checkTestnetWalletReadiness({
    address: publicKey,
    sourceAsset: cli.sourceAsset,
    horizonUrl: config.horizonUrl,
  });
  console.log(
    `[Stellar] Account exists=${initialReadiness.accountExists}, XLM=${initialReadiness.xlmBalance}, USDC trustline=${initialReadiness.hasUsdcTrustline}, USDC=${initialReadiness.usdcBalance}`,
  );
  if (!initialReadiness.isReady) {
    console.error('[Stellar] Wallet setup incomplete:');
    for (const item of initialReadiness.missingItems) console.error(`  - Missing: ${item}`);
    for (const step of initialReadiness.fixSteps) console.error(`  - Fix: ${step}`);
    process.exitCode = 1;
    return;
  }

  const gaian = new KorpuyGaianClient(config);

  // 1. Parse QR
  console.log('\n[Step 1] Parsing QR code with Gaian...');
  const parsedQr = await gaian.parseQr({
    qrString: cli.qrString,
    country: cli.country,
  });
  console.log('[Gaian] Parsed QR:', {
    isValid: parsedQr.isValid,
    country: parsedQr.country,
    qrProvider: parsedQr.qrProvider,
    bankBin: parsedQr.bankBin,
    bankName: parsedQr.bankName ?? null,
    accountNumber: parsedQr.accountNumber,
    beneficiaryName: parsedQr.beneficiaryName,
    qrAmount: parsedQr.amount ?? null,
    currency: parsedQr.currency ?? null,
  });
  if (!parsedQr.isValid) {
    throw new Error('Gaian reported QR as invalid');
  }

  const targetCountry = (cli.country ?? parsedQr.country).toUpperCase();
  const fiatCurrency = (parsedQr.currency ?? (targetCountry === 'VN' ? 'VND' : 'USD')).toUpperCase();
  const requestedMinor = majorAmountToMinorUnits(cli.amount, fiatCurrency);
  console.log(
    `[Bill] Requested share: ${cli.amount} ${fiatCurrency} (${requestedMinor.toString()} minor units, ${getCurrencyDecimals(fiatCurrency)} decimals)`,
  );
  if (parsedQr.amount != null && parsedQr.amount !== cli.amount) {
    console.warn(
      `[Warning] This QR encodes a fixed amount (${parsedQr.amount} ${fiatCurrency}), which differs from requested ${cli.amount}.`,
    );
  }

  // 2. Ensure sandbox user + KYC approval for target market
  console.log('\n[Step 2] Verifying sandbox user and market KYC eligibility...');
  const userId = await ensureSandboxApprovedUser(gaian, publicKey, targetCountry, cli.userId);
  const limits = await gaian.getUserLimits(userId, targetCountry);
  const countryLimit = limits.countries.find((c) => c.country === targetCountry);
  console.log('[Gaian] User market limit:', countryLimit ?? limits.countries);

  // 3. Create Quote
  console.log('\n[Step 3] Creating Stellar USDC quote (chainId=148)...');
  const quote = await gaian.quoteStellar({
    qrString: cli.qrString,
    amount: cli.amount,
    country: targetCountry,
    fromAddress: publicKey,
    userId,
  });
  const ttlSec = Math.max(0, Math.floor((Date.parse(quote.expiresAt) - Date.now()) / 1000));
  console.log('[Gaian] Quote:', {
    quoteId: quote.quoteId,
    fiatAmount: quote.fiatAmount,
    fiatCurrency: quote.fiatCurrency,
    settlementAmount: quote.settlementAmount,
    settlementCurrency: quote.settlementCurrency,
    exchangeRate: quote.exchangeRate,
    protocolFeeUsd: quote.protocolFeeUsd,
    minimumFeeUsd: quote.minimumFeeUsd,
    expiresAt: quote.expiresAt,
    ttlSeconds: ttlSec,
  });

  // Confirm wallet has enough balance for this exact quoted settlementAmount
  const fundedCheck = await checkTestnetWalletReadiness({
    address: publicKey,
    requiredUsdc: quote.settlementAmount,
    sourceAsset: cli.sourceAsset,
    horizonUrl: config.horizonUrl,
  });
  if (!fundedCheck.isReady) {
    console.error('[Stellar] Insufficient balance for quoted order:');
    for (const item of fundedCheck.missingItems) console.error(`  - Missing: ${item}`);
    for (const step of fundedCheck.fixSteps) console.error(`  - Fix: ${step}`);
    process.exitCode = 1;
    return;
  }

  // 4. Place Order
  console.log('\n[Step 4] Placing Stellar order...');
  const order = await gaian.placeOrderStellar({
    quoteId: quote.quoteId,
    sourceAsset: cli.sourceAsset,
  });
  console.log('[Gaian] Order created:', {
    orderId: order.orderId,
    status: order.status,
    statusLabel: order.statusLabel,
    chainId: order.chainId,
    depositAddress: order.depositAddress,
    tokenAddress: order.tokenAddress,
    settlementAmount: order.settlementAmount,
    settlementAmountBaseUnits: order.settlementAmountBaseUnits,
    memo: order.memo,
    sourceAsset: order.sourceAsset ?? 'USDC',
    sendMax: order.sendMax ?? null,
    expiresAt: order.expiresAt,
  });

  // 5. Decode and verify XDR BEFORE signing
  console.log('\n[Step 5] Decoding and validating XDR before signing...');
  const verifiedXdr = verifyAndDecodeStellarOrderXdr({
    order,
    expectedFromAddress: publicKey,
  });
  console.log('[Stellar] XDR verified OK:', {
    networkPassphrase: verifiedXdr.networkPassphrase,
    source: verifiedXdr.source,
    destination: verifiedXdr.destination,
    operationType: verifiedXdr.operationType,
    asset: `${verifiedXdr.assetCode}:${verifiedXdr.assetIssuer}`,
    amountStroops: verifiedXdr.amountStroops.toString(),
    memo: verifiedXdr.memo,
    maxTime: verifiedXdr.maxTime,
    feeStroops: verifiedXdr.feeStroops,
  });

  // 6. Sign with testnet key and submit to Stellar Testnet
  console.log('\n[Step 6] Signing and submitting transaction to Stellar Testnet...');
  verifiedXdr.tx.sign(keypair);
  const submitRes = await submitSignedXdrToTestnet(verifiedXdr.tx, config.horizonUrl);
  const txHash = submitRes.hash;
  console.log(`[Stellar] Submitted! txHash=${txHash}, ledger=${String(submitRes.ledger ?? 'pending')}`);
  console.log(`[Stellar] Explorer: ${stellarExpertTestnetTxUrl(txHash)}`);

  // 7. Call Gaian verify
  console.log('\n[Step 7] Calling Gaian verify...');
  let verified = false;
  for (let attempt = 1; attempt <= 12; attempt += 1) {
    const verifyRes = await gaian.verifyOrder(order.orderId, txHash);
    console.log(`[Gaian] Verify attempt #${attempt}:`, verifyRes);
    if (verifyRes.status === VerifyVerified) {
      verified = true;
      break;
    }
    if (verifyRes.status === VerifyFailed) {
      throw new Error(
        `Gaian verify failed (${verifyRes.reasonCode ?? 'NO_REASON_CODE'}): ${verifyRes.message}`,
      );
    }
    if (verifyRes.status === VerifyPending) {
      await sleep(2500);
      continue;
    }
    throw new Error(`Unexpected VerifyStatus: ${String(verifyRes.status)}`);
  }
  if (!verified) {
    throw new Error(`Gaian verification stayed pending for order ${order.orderId}`);
  }

  // 8. Poll order status until terminal
  console.log('\n[Step 8] Polling Gaian order status until terminal...');
  for (let poll = 1; poll <= 30; poll += 1) {
    const status = await gaian.getOrderStatus(order.orderId);
    console.log(
      `[Gaian] Poll #${poll}: status=${status.status} (${status.statusLabel}) updatedAt=${status.updatedAt}`,
    );
    if (isTerminal(status.status)) {
      console.log('\n=== Final Receipt ===');
      console.log({
        orderId: status.orderId,
        status: status.status,
        statusLabel: status.statusLabel,
        fiatAmount: status.fiatAmount,
        fiatCurrency: status.fiatCurrency,
        settlementAmount: status.settlementAmount,
        settlementCurrency: status.settlementCurrency,
        exchangeRate: status.exchangeRate,
        txHash: status.transactionHash ?? txHash,
        explorerUrl: stellarExpertTestnetTxUrl(status.transactionHash ?? txHash),
      });
      if (status.status !== OrderCompleted) {
        throw new Error(`Order ended in non-completed terminal state: ${status.statusLabel}`);
      }
      console.log('\nPhase 1 Proof of Payment PASSED!');
      return;
    }
    await sleep(3000);
  }

  throw new Error(`Timed out waiting for order ${order.orderId} to reach a terminal state`);
}

main().catch((err) => {
  if (err instanceof GaianError) {
    console.error(`[GaianError] code=${err.code} status=${String(err.statusCode ?? '?')} message=${err.message}`);
    if (err.details !== undefined) {
      console.error('[GaianError details]', JSON.stringify(err.details));
    }
  } else {
    console.error('[Phase 1 Error]', err instanceof Error ? err.message : err);
  }
  process.exitCode = 1;
});
