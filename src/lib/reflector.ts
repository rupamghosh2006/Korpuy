import {
  Account,
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';

import {
  STELLAR_TESTNET_SOROBAN_RPC_DEFAULT,
  assertSandboxAndTestnetOnly,
} from './env';

export const REFLECTOR_TESTNET_CONTRACT_ID =
  'CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63';

const CACHE_TTL_MS = 30_000;
const SIM_TIMEOUT_MS = 6_000;
const SIM_SOURCE_ACCOUNT = Keypair.random().publicKey();

export interface ReflectorAssetPrice {
  symbol: 'USDC' | 'XLM' | 'EURC';
  priceUsd: number;
  timestampIso: string;
}

export interface ReflectorRatesSnapshot {
  source: 'reflector-testnet' | 'fallback';
  contractId: string;
  rpcUrl: string;
  decimals: number;
  usdcPriceUsd: number;
  usdcSpreadPct: number;
  withinMarketThreshold: boolean;
  xlmPriceUsd: number;
  eurcPriceUsd: number;
  oracleTimestampIso: string;
  fetchedAtIso: string;
}

interface RawPriceData {
  price: bigint;
  timestamp: bigint;
}

let cachedSnapshot: ReflectorRatesSnapshot | null = null;
let cachedAtMs = 0;
let inflightPromise: Promise<ReflectorRatesSnapshot> | null = null;

function otherAssetScVal(symbol: string): xdr.ScVal {
  return xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Other'), xdr.ScVal.scvSymbol(symbol)]);
}

function scaledIntToNumber(price: bigint, decimals: number): number {
  const scale = 10n ** BigInt(decimals);
  const whole = Number(price / scale);
  const frac = Number(price % scale) / Number(scale);
  return whole + frac;
}

async function simulateReflectorCall(
  server: rpc.Server,
  contract: Contract,
  method: string,
  ...args: xdr.ScVal[]
): Promise<unknown> {
  const tx = new TransactionBuilder(new Account(SIM_SOURCE_ACCOUNT, '0'), {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const simPromise = server.simulateTransaction(tx);
  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error(`Reflector ${method} timed out`)), SIM_TIMEOUT_MS);
  });

  const sim = await Promise.race([simPromise, timeoutPromise]);
  if (rpc.Api.isSimulationError(sim)) {
    throw new Error(`Reflector ${method} simulation error: ${sim.error}`);
  }
  if (!sim.result) {
    throw new Error(`Reflector ${method} returned empty result`);
  }
  return scValToNative(sim.result.retval);
}

async function fetchReflectorTestnetFresh(
  rpcUrl: string = process.env.STELLAR_SOROBAN_RPC_URL?.trim() || STELLAR_TESTNET_SOROBAN_RPC_DEFAULT,
): Promise<ReflectorRatesSnapshot> {
  assertSandboxAndTestnetOnly({
    stellarNetwork: process.env.STELLAR_NETWORK ?? 'testnet',
    sorobanRpcUrl: rpcUrl,
  });

  const server = new rpc.Server(rpcUrl);
  const contract = new Contract(REFLECTOR_TESTNET_CONTRACT_ID);

  const [decimalsRaw, usdcRaw, xlmRaw, eurcRaw] = await Promise.all([
    simulateReflectorCall(server, contract, 'decimals'),
    simulateReflectorCall(server, contract, 'lastprice', otherAssetScVal('USDC')),
    simulateReflectorCall(server, contract, 'lastprice', otherAssetScVal('XLM')),
    simulateReflectorCall(server, contract, 'lastprice', otherAssetScVal('EURC')),
  ]);

  const decimals = Number(decimalsRaw);
  const usdcData = usdcRaw as RawPriceData | null;
  const xlmData = xlmRaw as RawPriceData | null;
  const eurcData = eurcRaw as RawPriceData | null;

  if (!usdcData || !xlmData) {
    throw new Error('Reflector Testnet returned missing price records');
  }

  const usdcPriceUsd = scaledIntToNumber(usdcData.price, decimals);
  const xlmPriceUsd = scaledIntToNumber(xlmData.price, decimals);
  const eurcPriceUsd = eurcData ? scaledIntToNumber(eurcData.price, decimals) : 1.07;

  const usdcSpreadPct = Number((Math.abs(usdcPriceUsd - 1) * 100).toFixed(3));
  const oracleTsSeconds = Number(usdcData.timestamp);

  return {
    source: 'reflector-testnet',
    contractId: REFLECTOR_TESTNET_CONTRACT_ID,
    rpcUrl,
    decimals,
    usdcPriceUsd,
    usdcSpreadPct,
    withinMarketThreshold: usdcSpreadPct <= 0.4,
    xlmPriceUsd,
    eurcPriceUsd,
    oracleTimestampIso: new Date(oracleTsSeconds * 1000).toISOString(),
    fetchedAtIso: new Date().toISOString(),
  };
}

export async function getReflectorTestnetRates(opts?: {
  force?: boolean;
}): Promise<ReflectorRatesSnapshot> {
  const age = Date.now() - cachedAtMs;
  if (!opts?.force && cachedSnapshot && age < CACHE_TTL_MS) {
    return cachedSnapshot;
  }

  if (!inflightPromise) {
    inflightPromise = fetchReflectorTestnetFresh()
      .then((snap) => {
        cachedSnapshot = snap;
        cachedAtMs = Date.now();
        return snap;
      })
      .catch(() => {
        if (cachedSnapshot) {
          return cachedSnapshot;
        }
        const nowIso = new Date().toISOString();
        return {
          source: 'fallback',
          contractId: REFLECTOR_TESTNET_CONTRACT_ID,
          rpcUrl: STELLAR_TESTNET_SOROBAN_RPC_DEFAULT,
          decimals: 14,
          usdcPriceUsd: 1.0,
          usdcSpreadPct: 0,
          withinMarketThreshold: true,
          xlmPriceUsd: 0.12,
          eurcPriceUsd: 1.07,
          oracleTimestampIso: nowIso,
          fetchedAtIso: nowIso,
        } satisfies ReflectorRatesSnapshot;
      })
      .finally(() => {
        inflightPromise = null;
      });
  }

  return inflightPromise;
}
