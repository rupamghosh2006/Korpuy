import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { Keypair, StrKey } from '@stellar/stellar-sdk';

import { loadFystackServerConfig } from '../src/lib/env';
import { FystackApiError, FystackClient, type FystackWalletType } from '../src/lib/fystack';
import { formatMinorUnits, parseDecimalToMinorUnits } from '../src/lib/money';
import {
  buildUnsignedStellarUsdcPaymentXdr,
  checkTestnetWalletReadiness,
  ensureTestnetAccountAndUsdcTrustline,
  fundAccountWithFriendbot,
  stellarExpertTestnetTxUrl,
  submitSignedXdrToTestnet,
  verifyStellarDepositXdr,
} from '../src/lib/stellar';

dotenv.config({ path: '.env.local' });

const DEFAULT_WALLET_NAME = 'Korpuy Phase 1 Bridge Wallet';
const DEFAULT_TEST_USDC = '1.5000000';
const STELLAR_DECIMALS = 7;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function logWalletSetupFailure(label: string, missingItems: string[], fixSteps: string[]): void {
  console.error(`[Stellar] ${label} incomplete:`);
  for (const item of missingItems) console.error(`  - Missing: ${item}`);
  for (const step of fixSteps) console.error(`  - Fix: ${step}`);
}

function readCliFlag(flag: string): string | undefined {
  const eqPrefix = `--${flag}=`;
  for (let i = 2; i < process.argv.length; i += 1) {
    const arg = process.argv[i] ?? '';
    if (arg.startsWith(eqPrefix)) {
      return arg.slice(eqPrefix.length).trim() || undefined;
    }
    if (arg === `--${flag}` && i + 1 < process.argv.length) {
      return (process.argv[i + 1] ?? '').trim() || undefined;
    }
  }
  return undefined;
}

async function pollWithdrawalStatus(params: {
  fystack: FystackClient;
  walletId: string;
  withdrawalId: string;
  depositTxHash?: string | undefined;
}): Promise<void> {
  const { fystack, walletId, withdrawalId, depositTxHash } = params;
  console.log('\n[Step 9] Polling withdrawal execution status...');
  let latestWithdrawal: Awaited<ReturnType<FystackClient['getWithdrawalStatus']>> | undefined;
  let pendingApprovalChecks = 0;

  for (let attempt = 1; attempt <= 24; attempt += 1) {
    latestWithdrawal = await fystack.getWithdrawalStatus(walletId, withdrawalId);
    const txHash = latestWithdrawal.transaction?.tx_hash ?? latestWithdrawal.transaction?.hash;
    console.log(
      `  [Poll ${attempt}/24] status=${latestWithdrawal.status}${txHash ? ` tx=${txHash}` : ''}`,
    );

    if (latestWithdrawal.status === 'SUCCESS') {
      console.log('\n=== Phase 1 COMPLETE ===');
      if (depositTxHash) {
        console.log(`Deposit Tx:    ${stellarExpertTestnetTxUrl(depositTxHash)}`);
      }
      if (txHash) {
        console.log(`Payout Tx:     ${stellarExpertTestnetTxUrl(txHash)}`);
      }
      console.log(`Fystack Wallet:${walletId}`);
      console.log(`Withdrawal ID: ${latestWithdrawal.id}`);
      return;
    }

    if (['FAILED', 'CANCELLED', 'REJECTED', 'DENIED_BY_POLICY'].includes(latestWithdrawal.status)) {
      throw new Error(
        `Withdrawal ended in status "${latestWithdrawal.status}": ${latestWithdrawal.error_reason ?? 'no error_reason returned'}`,
      );
    }

    if (latestWithdrawal.status === 'PENDING_APPROVAL') {
      pendingApprovalChecks += 1;
      if (pendingApprovalChecks >= 5) {
        console.log('\n[Action Required] Withdrawal is awaiting workspace approval in Fystack Sandbox:');
        console.log(`  Withdrawal ID: ${latestWithdrawal.id}`);
        console.log(`  Wallet ID:     ${walletId}`);
        console.log('  1. Open https://enterprise-sandbox.fystack.io/ -> Approvals -> Withdrawals');
        console.log('  2. Approve the withdrawal (or adjust your workspace auto-approval limit / policy).');
        console.log(
          `  3. Re-check status: npm run phase1:proof -- --wallet ${walletId} --withdrawal ${latestWithdrawal.id}`,
        );
        return;
      }
    }

    await sleep(3_000);
  }

  console.log(
    `\n[Still Processing] Withdrawal ${latestWithdrawal?.id ?? withdrawalId} is still "${latestWithdrawal?.status ?? 'unknown'}". Check again with:\n  npm run phase1:proof -- --wallet ${walletId} --withdrawal ${latestWithdrawal?.id ?? withdrawalId}`,
  );
}

async function main(): Promise<void> {
  const cfg = loadFystackServerConfig(process.env);
  const fystack = new FystackClient(cfg);

  const pollOnlyWithdrawalId = readCliFlag('withdrawal') ?? (process.env.FYSTACK_WITHDRAWAL_ID ?? '').trim();
  const flagWalletId = readCliFlag('wallet') ?? (process.env.FYSTACK_WALLET_ID ?? '').trim();
  if (pollOnlyWithdrawalId) {
    if (!flagWalletId) {
      throw new Error('Pass --wallet <walletId> or set FYSTACK_WALLET_ID when polling --withdrawal');
    }
    await pollWithdrawalStatus({
      fystack,
      walletId: flagWalletId,
      withdrawalId: pollOnlyWithdrawalId,
    });
    return;
  }

  const payerSecret = (process.env.STELLAR_TESTNET_SECRET_KEY ?? '').trim();
  if (!payerSecret) {
    throw new Error('STELLAR_TESTNET_SECRET_KEY is required in .env.local for Phase 1 proof');
  }
  const payerKeypair = Keypair.fromSecret(payerSecret);
  const payerAddress = payerKeypair.publicKey();

  const rawAmount = (process.env.FYSTACK_TEST_USDC_AMOUNT ?? DEFAULT_TEST_USDC).trim();
  const amountStroops = parseDecimalToMinorUnits(rawAmount, STELLAR_DECIMALS);
  if (amountStroops <= 0n) {
    throw new Error(`FYSTACK_TEST_USDC_AMOUNT must be positive (got "${rawAmount}")`);
  }
  const testAmountStr = formatMinorUnits(amountStroops, STELLAR_DECIMALS);

  console.log('=== Korpuy Phase 1: Fystack MPC Custody + Stellar Testnet Proof of Payment ===');
  console.log(`[Fystack] Base URL:     ${cfg.fystackApiV1Url} (sandbox)`);
  console.log(`[Fystack] Workspace ID: ${cfg.workspaceId}`);
  console.log(`[Stellar] Horizon URL:  ${cfg.horizonUrl} (testnet)`);
  console.log(`[Stellar] Payer:        ${payerAddress}`);
  console.log(`[Stellar] Test Amount:  ${testAmountStr} Circle Testnet USDC`);

  // Step 1: Resolve STELLAR_TESTNET IDs from public sandbox endpoints
  console.log('\n[Step 1] Resolving Fystack STELLAR_TESTNET network & asset IDs...');
  const ids = await fystack.resolveStellarTestnetIds();
  console.log(
    `[Fystack] STELLAR_TESTNET=${ids.networkId}, XLM=${ids.xlmAssetId}, USDC=${ids.usdcAssetId}`,
  );

  // Step 2: Check payer testnet wallet readiness
  console.log('\n[Step 2] Checking payer Stellar Testnet wallet readiness...');
  const payerStatus = await checkTestnetWalletReadiness({
    address: payerAddress,
    requiredUsdc: testAmountStr,
    sourceAsset: 'USDC',
    horizonUrl: cfg.horizonUrl,
  });
  console.log(
    `[Stellar] Payer: exists=${payerStatus.accountExists}, XLM=${payerStatus.xlmBalance}, USDC trustline=${payerStatus.hasUsdcTrustline}, USDC=${payerStatus.usdcBalance}`,
  );
  if (!payerStatus.isReady) {
    logWalletSetupFailure('Payer wallet readiness', payerStatus.missingItems, payerStatus.fixSteps);
    process.exitCode = 1;
    return;
  }

  // Step 3: Resolve or create Fystack wallet on STELLAR_TESTNET
  console.log('\n[Step 3] Provisioning / loading Fystack Stellar Testnet wallet...');
  let walletId = (process.env.FYSTACK_WALLET_ID ?? '').trim();
  const requestedWalletType = (
    (process.env.FYSTACK_WALLET_TYPE ?? 'mpc').trim().toLowerCase() === 'standard'
      ? 'standard'
      : 'mpc'
  ) as FystackWalletType;

  if (walletId) {
    console.log(`[Fystack] Reusing configured FYSTACK_WALLET_ID=${walletId}`);
  } else {
    const existingWallets = await fystack.listWallets({ limit: 50 });
    const reusable = existingWallets.find((w) => w.name === DEFAULT_WALLET_NAME);
    if (reusable) {
      walletId = reusable.id;
      console.log(
        `[Fystack] Reusing existing workspace wallet "${reusable.name}" (${walletId}, type=${reusable.wallet_type})`,
      );
    } else {
      console.log(
        `[Fystack] Creating "${DEFAULT_WALLET_NAME}" (wallet_type=${requestedWalletType})...`,
      );
      const created = await fystack.createWallet({
        name: DEFAULT_WALLET_NAME,
        walletType: requestedWalletType,
        walletPurpose: 'payment',
        networkIds: [ids.networkId],
      });
      walletId = created.wallet_id;
      console.log(`[Fystack] Wallet created: id=${walletId}, initial status=${created.status}`);
      if (created.status.toLowerCase() !== 'success') {
        console.log('[Fystack] Waiting for async MPC keygen / wallet initialization...');
        await fystack.waitForWalletReady(walletId, { timeoutMs: 90_000, pollIntervalMs: 2_000 });
        console.log('[Fystack] Wallet initialization status: success');
      }
      console.log(`[Tip] Set FYSTACK_WALLET_ID=${walletId} in .env.local to pin this wallet.`);
    }
  }

  // Step 4: Retrieve Stellar deposit address & ensure XLM + USDC trustline
  console.log('\n[Step 4] Getting Fystack Stellar deposit address & verifying XLM + USDC trustline...');
  try {
    await fystack.addAssetToWallet(walletId, ids.xlmAssetId);
  } catch (err) {
    console.log(
      `[Fystack] Note on XLM asset add: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const depositAddrRes = await fystack.getDepositAddress(walletId, ids.xlmAssetId);
  const fystackDepositAddress = depositAddrRes.address;
  if (!StrKey.isValidEd25519PublicKey(fystackDepositAddress)) {
    throw new Error(`Invalid Stellar deposit address from Fystack: "${fystackDepositAddress}"`);
  }
  console.log(`[Fystack] Deposit Address: ${fystackDepositAddress}`);

  let vaultSnapshot = await checkTestnetWalletReadiness({
    address: fystackDepositAddress,
    horizonUrl: cfg.horizonUrl,
  });
  if (!vaultSnapshot.accountExists) {
    console.log('[Stellar] Fystack deposit address is unfunded on Testnet; calling Friendbot...');
    const fb = await fundAccountWithFriendbot(fystackDepositAddress);
    if (fb.txHash) {
      console.log(`[Stellar] Friendbot funded deposit address: ${stellarExpertTestnetTxUrl(fb.txHash)}`);
    }
    await sleep(3_000);
    vaultSnapshot = await checkTestnetWalletReadiness({
      address: fystackDepositAddress,
      horizonUrl: cfg.horizonUrl,
    });
  } else {
    console.log(
      `[Stellar] Vault Horizon state: XLM=${vaultSnapshot.xlmBalance}, USDC trustline=${vaultSnapshot.hasUsdcTrustline}, USDC=${vaultSnapshot.usdcBalance}`,
    );
  }

  console.log('[Fystack] Ensuring Circle Testnet USDC asset is enabled on Fystack wallet...');
  const addedUsdc = await fystack.addAssetToWallet(walletId, ids.usdcAssetId);
  console.log(
    `[Fystack] USDC wallet asset active: deposit_address=${addedUsdc.deposit_address || fystackDepositAddress}`,
  );

  // Poll Horizon briefly in case Fystack submits the ChangeTrust tx asynchronously
  if (!vaultSnapshot.hasUsdcTrustline) {
    console.log('[Stellar] Checking Horizon for Fystack wallet Circle USDC trustline...');
    for (let attempt = 0; attempt < 6; attempt += 1) {
      vaultSnapshot = await checkTestnetWalletReadiness({
        address: fystackDepositAddress,
        horizonUrl: cfg.horizonUrl,
      });
      if (vaultSnapshot.hasUsdcTrustline) break;
      await sleep(3_000);
    }
  }

  if (!vaultSnapshot.hasUsdcTrustline) {
    console.error('\n[Blocked] Fystack deposit address still has NO Circle Testnet USDC trustline on Stellar.');
    console.error(
      '  Horizon rejects USDC transfers to accounts without a USDC trustline (op_no_trust).',
    );
    console.error('  How to fix:');
    console.error(
      `  1. Open https://enterprise-sandbox.fystack.io/ -> Wallets -> "${DEFAULT_WALLET_NAME}" (${walletId})`,
    );
    console.error('  2. Click Opt-in / Enable Trustline for USDC (Stellar Testnet), approve if prompted.');
    console.error(`  3. Pin FYSTACK_WALLET_ID=${walletId} in .env.local and re-run npm run phase1:proof.`);
    process.exitCode = 1;
    return;
  }
  console.log('[Stellar] Confirmed: Fystack deposit wallet holds Circle Testnet USDC trustline.');

  // Step 5: Resolve & validate recipient testnet address
  console.log('\n[Step 5] Checking recipient Stellar Testnet address...');
  let recipientAddress = (process.env.FYSTACK_RECIPIENT_ADDRESS ?? '').trim();
  if (!recipientAddress) {
    const ephemeralRecipient = Keypair.random();
    const setup = await ensureTestnetAccountAndUsdcTrustline(ephemeralRecipient, cfg.horizonUrl);
    recipientAddress = setup.address;
    console.log(
      `[Stellar] Created ephemeral Testnet merchant recipient ${recipientAddress} (trustline tx=${setup.trustlineTxHash ?? 'already set'})`,
    );
  } else {
    const recStatus = await checkTestnetWalletReadiness({
      address: recipientAddress,
      horizonUrl: cfg.horizonUrl,
    });
    if (!recStatus.accountExists || !recStatus.hasUsdcTrustline) {
      logWalletSetupFailure('Recipient address', recStatus.missingItems, recStatus.fixSteps);
      process.exitCode = 1;
      return;
    }
    console.log(`[Stellar] Verified recipient ${recipientAddress} has USDC trustline.`);
  }

  // Step 6: Build, verify, sign, and submit deposit from payer -> Fystack wallet
  console.log('\n[Step 6] Building, verifying & submitting USDC share payment into Fystack wallet...');
  const memo = `kp_${crypto.randomBytes(4).toString('hex')}`;
  const unsigned = await buildUnsignedStellarUsdcPaymentXdr({
    sourceAddress: payerAddress,
    destinationAddress: fystackDepositAddress,
    amountUsdc: testAmountStr,
    memo,
    timeBoundsSeconds: 120,
    horizonUrl: cfg.horizonUrl,
  });

  const verified = verifyStellarDepositXdr({
    xdr: unsigned.xdr,
    expectedFromAddress: payerAddress,
    expectedDestinationAddress: fystackDepositAddress,
    expectedAmountUsdc: testAmountStr,
    expectedMemo: memo,
  });
  console.log(
    `[Verify XDR] OK: ${verified.source} -> ${verified.destination} | ${formatMinorUnits(verified.amountStroops, STELLAR_DECIMALS)} ${verified.assetCode} | memo="${verified.memo}" | fee=${verified.feeStroops} stroops`,
  );

  verified.tx.sign(payerKeypair);
  const depositSubmitted = await submitSignedXdrToTestnet(verified.tx, cfg.horizonUrl);
  console.log(
    `[Stellar] Deposit confirmed on Testnet! tx=${depositSubmitted.hash} (ledger=${String(depositSubmitted.ledger ?? 'n/a')})`,
  );
  console.log(`[Stellar] Deposit Explorer: ${stellarExpertTestnetTxUrl(depositSubmitted.hash)}`);

  // Step 7: Wait for Fystack Sandbox to index deposit & credit available balance
  console.log('\n[Step 7] Waiting for Fystack Sandbox to index deposit & credit available balance...');

  let depositCredited = false;
  for (let attempt = 1; attempt <= 20; attempt += 1) {
    const balances = await fystack.getWalletBalances(walletId, {
      assetId: ids.usdcAssetId,
      networkId: ids.networkId,
    });
    const row = balances.find((b) => b.asset_id === ids.usdcAssetId || b.symbol === 'USDC');
    const availableStr = row?.available_balance ?? '0';
    const availableStroops = row
      ? parseDecimalToMinorUnits(availableStr, STELLAR_DECIMALS)
      : 0n;

    const matchingTxs = await fystack.listWorkspaceTransactions({
      direction: 'in',
      assetId: ids.usdcAssetId,
      search: depositSubmitted.hash,
      limit: 10,
    });
    const indexedTx = matchingTxs.find((t) => t.tx_hash === depositSubmitted.hash);
    console.log(
      `  [Poll ${attempt}/20] available_balance=${availableStr} USDC | indexed_tx=${indexedTx?.status ?? 'pending'}`,
    );

    if (availableStroops >= amountStroops) {
      depositCredited = true;
      break;
    }
    await sleep(3_000);
  }

  if (!depositCredited) {
    console.error(
      '\n[Timed out] Deposit confirmed on Stellar Testnet, but Fystack available balance has not credited yet.',
    );
    console.error(`  Deposit tx: ${stellarExpertTestnetTxUrl(depositSubmitted.hash)}`);
    console.error(`  Pin FYSTACK_WALLET_ID=${walletId} and check the wallet in Sandbox before retrying withdrawal.`);
    process.exitCode = 1;
    return;
  }

  // Step 8: Request Fystack withdrawal from MPC/Hyper vault to merchant recipient
  console.log('\n[Step 8] Requesting Fystack withdrawal payout to merchant recipient...');
  const idempotencyKey = crypto.randomUUID();
  console.log(`[Fystack] X-Idempotency-Key: ${idempotencyKey}`);

  const withdrawalResult = await fystack.requestWithdrawal({
    walletId,
    assetId: ids.usdcAssetId,
    amount: testAmountStr,
    recipientAddress,
    notes: `Korpuy Phase 1 payout (deposit ${depositSubmitted.hash.slice(0, 12)})`,
    idempotencyKey,
  });

  const latestWithdrawal = withdrawalResult.withdrawal;
  console.log(
    `[Fystack] Withdrawal requested: id=${latestWithdrawal.id}, status=${latestWithdrawal.status}, auto_approved=${withdrawalResult.autoApproved}, bypass_policy=${withdrawalResult.approvalBypassedByPolicy}`,
  );

  await pollWithdrawalStatus({
    fystack,
    walletId,
    withdrawalId: latestWithdrawal.id,
    depositTxHash: depositSubmitted.hash,
  });
}

main().catch((err) => {
  if (err instanceof FystackApiError) {
    console.error(
      `[FystackApiError] endpoint="${err.endpoint}" status=${err.statusCode} code=${String(err.code ?? 'n/a')} message=${err.message}`,
    );
    if (err.errors?.length) {
      console.error(`[FystackApiError details] ${JSON.stringify(err.errors)}`);
    }
  } else {
    console.error('[Phase 1 Error]', err instanceof Error ? err.message : err);
  }
  process.exitCode = 1;
});
