import { config as loadDotenv } from 'dotenv';
import {
  Asset,
  BASE_FEE,
  Keypair,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
} from '@stellar/stellar-sdk';

import { loadGaianServerConfig } from '../src/lib/env';
import { STELLAR_TESTNET_USDC_CODE, STELLAR_TESTNET_USDC_ISSUER } from '../src/lib/gaian';
import { parseDecimalToMinorUnits } from '../src/lib/money';
import {
  checkTestnetWalletReadiness,
  createTestnetHorizonServer,
  stellarExpertTestnetTxUrl,
} from '../src/lib/stellar';

interface SetupArgs {
  swapUsdc?: string | undefined;
  maxXlm?: string | undefined;
}

function parseArgs(argv: string[]): SetupArgs {
  let swapUsdc: string | undefined;
  let maxXlm: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--swap' && argv[i + 1]) {
      swapUsdc = argv[i + 1];
      i += 1;
    } else if (token === '--max-xlm' && argv[i + 1]) {
      maxXlm = argv[i + 1];
      i += 1;
    }
  }
  return { swapUsdc, maxXlm };
}

function toPathAsset(a: {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
}): Asset {
  if (a.asset_type === 'native' || !a.asset_code || !a.asset_issuer) {
    return Asset.native();
  }
  return new Asset(a.asset_code, a.asset_issuer);
}

async function main(): Promise<void> {
  loadDotenv({ path: '.env.local' });
  loadDotenv();

  const config = loadGaianServerConfig({
    ...process.env,
    // Allow running setup before Gaian keys are filled if only Stellar key is set
    GAIAN_API_KEY: process.env.GAIAN_API_KEY || 'setup-placeholder',
    GAIAN_API_SECRET: process.env.GAIAN_API_SECRET || 'setup-placeholder',
  });

  const secretKey = process.env.STELLAR_TESTNET_SECRET_KEY?.trim();
  if (!secretKey || !StrKey.isValidEd25519SecretSeed(secretKey)) {
    throw new Error('STELLAR_TESTNET_SECRET_KEY is missing or invalid in .env.local');
  }

  const keypair = Keypair.fromSecret(secretKey);
  const publicKey = keypair.publicKey();
  const args = parseArgs(process.argv.slice(2));
  const server = createTestnetHorizonServer(config.horizonUrl);
  const usdcAsset = new Asset(STELLAR_TESTNET_USDC_CODE, STELLAR_TESTNET_USDC_ISSUER);

  console.log(`=== Stellar Testnet USDC Setup (${publicKey}) ===`);
  let readiness = await checkTestnetWalletReadiness({
    address: publicKey,
    horizonUrl: config.horizonUrl,
  });

  if (!readiness.accountExists) {
    throw new Error(
      `Account ${publicKey} does not exist on Testnet yet. Fund via https://friendbot.stellar.org/?addr=${publicKey}`,
    );
  }

  if (!readiness.hasUsdcTrustline) {
    console.log(
      `[Stellar] Adding trustline for ${STELLAR_TESTNET_USDC_CODE}:${STELLAR_TESTNET_USDC_ISSUER}...`,
    );
    const account = await server.loadAccount(publicKey);
    const tx = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(Operation.changeTrust({ asset: usdcAsset }))
      .setTimeout(60)
      .build();
    tx.sign(keypair);
    const res = await server.submitTransaction(tx);
    console.log(`[Stellar] Trustline added! tx=${res.hash}`);
    console.log(`[Stellar] Explorer: ${stellarExpertTestnetTxUrl(res.hash)}`);
    readiness = await checkTestnetWalletReadiness({
      address: publicKey,
      horizonUrl: config.horizonUrl,
    });
  } else {
    console.log('[Stellar] Circle Testnet USDC trustline already exists.');
  }

  if (args.swapUsdc) {
    const destAmountNum = Number(args.swapUsdc);
    if (!Number.isFinite(destAmountNum) || destAmountNum <= 0) {
      throw new Error(`Invalid --swap amount "${args.swapUsdc}"`);
    }
    const destAmount = destAmountNum.toFixed(7);
    console.log(`[Stellar] Looking up Testnet DEX path from XLM to ${destAmount} USDC...`);
    const paths = await server.strictReceivePaths([Asset.native()], usdcAsset, destAmount).call();
    const best = paths.records.reduce<(typeof paths.records)[number] | undefined>((min, rec) => {
      if (!min) return rec;
      return parseDecimalToMinorUnits(rec.source_amount, 7) <
        parseDecimalToMinorUnits(min.source_amount, 7)
        ? rec
        : min;
    }, undefined);

    if (!best) {
      console.log(
        '[Stellar] No XLM -> Circle Testnet USDC path available on Testnet DEX right now.',
      );
      console.log(
        `[Action] Request testnet USDC directly at https://faucet.circle.com (choose Stellar Testnet) for ${publicKey}`,
      );
      return;
    }

    const quotedStroops = parseDecimalToMinorUnits(best.source_amount, 7);
    const sendMaxStroops = (quotedStroops * 105n) / 100n; // 5% buffer for testnet swap
    const maxAllowedStroops = parseDecimalToMinorUnits(args.maxXlm ?? '500', 7);
    if (sendMaxStroops > maxAllowedStroops) {
      throw new Error(
        `Testnet DEX swap requires ~${best.source_amount} XLM, exceeding --max-xlm (${args.maxXlm ?? '500'}). Use https://faucet.circle.com instead.`,
      );
    }

    const sendMax = `${(sendMaxStroops / 10_000_000n).toString()}.${(sendMaxStroops % 10_000_000n)
      .toString()
      .padStart(7, '0')}`;

    const account = await server.loadAccount(publicKey);
    const swapTx = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        Operation.pathPaymentStrictReceive({
          sendAsset: Asset.native(),
          sendMax,
          destination: publicKey,
          destAsset: usdcAsset,
          destAmount,
          path: best.path.map(toPathAsset),
        }),
      )
      .setTimeout(60)
      .build();
    swapTx.sign(keypair);
    const swapRes = await server.submitTransaction(swapTx);
    console.log(`[Stellar] Swapped XLM -> ${destAmount} USDC! tx=${swapRes.hash}`);
    console.log(`[Stellar] Explorer: ${stellarExpertTestnetTxUrl(swapRes.hash)}`);
    readiness = await checkTestnetWalletReadiness({
      address: publicKey,
      horizonUrl: config.horizonUrl,
    });
  }

  console.log(
    `[Stellar] Current balances: XLM=${readiness.xlmBalance}, USDC=${readiness.usdcBalance}, trustline=${String(readiness.hasUsdcTrustline)}`,
  );
  if (parseDecimalToMinorUnits(readiness.usdcBalance, 7) === 0n) {
    console.log(
      `\nNext: Get testnet USDC for ${publicKey} from https://faucet.circle.com (select Stellar Testnet), or try swapping testnet XLM via:\n  npm run testnet:setup-usdc -- --swap 20\nor test Gaian's pay-with-XLM path directly:\n  npm run phase1:proof -- --source-asset XLM`,
    );
  }
}

main().catch((err) => {
  console.error('[Testnet Setup Error]', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
