import fs from 'node:fs';
import path from 'node:path';
import { Networks } from '@stellar/stellar-sdk';
import { z } from 'zod';

export const GAIAN_SANDBOX_BASE_URL = 'https://sandbox.gaian.network';
export const FYSTACK_SANDBOX_BASE_URL = 'https://api.enterprise-sandbox.fystack.io';
export const FYSTACK_SANDBOX_API_V1_URL = `${FYSTACK_SANDBOX_BASE_URL}/api/v1`;
export const STELLAR_TESTNET_HORIZON_DEFAULT = 'https://horizon-testnet.stellar.org';
export const STELLAR_TESTNET_SOROBAN_RPC_DEFAULT = 'https://soroban-testnet.stellar.org';

const FORBIDDEN_HOST_PATTERNS = [
  'api.gaian.network',
  'api.fystack.io',
  'app.fystack.io',
  'horizon.stellar.org',
  'mainnet',
  'pubnet',
] as const;

/**
 * Rejects any production/mainnet host or network identifier before requests leave the process.
 */
export function assertSandboxAndTestnetOnly(config: {
  gaianEnv?: string | undefined;
  gaianBaseUrl?: string | undefined;
  fystackEnv?: string | undefined;
  fystackBaseUrl?: string | undefined;
  stellarNetwork?: string | undefined;
  horizonUrl?: string | undefined;
  sorobanRpcUrl?: string | undefined;
}): void {
  const gaianEnv = (config.gaianEnv ?? 'sandbox').trim().toLowerCase();
  if (gaianEnv !== 'sandbox') {
    throw new Error(
      `Refusing to run: GAIAN_ENV must be "sandbox" (received "${config.gaianEnv ?? ''}"). Mainnet/production is blocked.`,
    );
  }

  const gaianBaseUrl = (config.gaianBaseUrl ?? GAIAN_SANDBOX_BASE_URL).trim();
  if (gaianBaseUrl !== GAIAN_SANDBOX_BASE_URL) {
    throw new Error(
      `Refusing to run: Gaian baseUrl must be "${GAIAN_SANDBOX_BASE_URL}" (received "${gaianBaseUrl}").`,
    );
  }

  const fystackEnv = (config.fystackEnv ?? 'sandbox').trim().toLowerCase();
  if (fystackEnv !== 'sandbox') {
    throw new Error(
      `Refusing to run: FYSTACK_ENV must be "sandbox" (received "${config.fystackEnv ?? ''}"). Production Fystack is blocked.`,
    );
  }

  const fystackRaw = (config.fystackBaseUrl ?? FYSTACK_SANDBOX_BASE_URL).trim().replace(/\/+$/, '');
  if (fystackRaw !== FYSTACK_SANDBOX_BASE_URL && fystackRaw !== FYSTACK_SANDBOX_API_V1_URL) {
    throw new Error(
      `Refusing to run: FYSTACK_BASE_URL must be "${FYSTACK_SANDBOX_BASE_URL}" (received "${fystackRaw}"). Production is blocked.`,
    );
  }

  const stellarNetwork = (config.stellarNetwork ?? 'testnet').trim().toLowerCase();
  if (stellarNetwork !== 'testnet') {
    throw new Error(
      `Refusing to run: STELLAR_NETWORK must be "testnet" (received "${config.stellarNetwork ?? ''}"). Mainnet is blocked.`,
    );
  }

  const horizonUrl = (config.horizonUrl ?? STELLAR_TESTNET_HORIZON_DEFAULT).trim();
  let parsedHorizon: URL;
  try {
    parsedHorizon = new URL(horizonUrl);
  } catch {
    throw new Error(`Invalid STELLAR_HORIZON_URL: "${horizonUrl}"`);
  }
  const lowerHorizon = parsedHorizon.toString().toLowerCase();
  if (
    parsedHorizon.protocol !== 'https:' ||
    !parsedHorizon.hostname.includes('testnet') ||
    FORBIDDEN_HOST_PATTERNS.some((pat) => lowerHorizon.includes(pat))
  ) {
    throw new Error(
      `Refusing to run: STELLAR_HORIZON_URL must be a Stellar Testnet HTTPS endpoint (received "${horizonUrl}").`,
    );
  }

  if (config.sorobanRpcUrl) {
    let parsedRpc: URL;
    try {
      parsedRpc = new URL(config.sorobanRpcUrl.trim());
    } catch {
      throw new Error(`Invalid STELLAR_SOROBAN_RPC_URL: "${config.sorobanRpcUrl}"`);
    }
    const lowerRpc = parsedRpc.toString().toLowerCase();
    if (
      parsedRpc.protocol !== 'https:' ||
      !parsedRpc.hostname.includes('testnet') ||
      FORBIDDEN_HOST_PATTERNS.some((pat) => lowerRpc.includes(pat))
    ) {
      throw new Error(
        `Refusing to run: STELLAR_SOROBAN_RPC_URL must be a Stellar Testnet HTTPS endpoint (received "${config.sorobanRpcUrl}").`,
      );
    }
  }
}

const gaianServerEnvSchema = z.object({
  GAIAN_API_KEY: z.string().trim().min(1, 'GAIAN_API_KEY is required in .env.local'),
  GAIAN_API_SECRET: z.string().trim().min(1, 'GAIAN_API_SECRET is required in .env.local'),
  GAIAN_ENV: z.string().trim().optional(),
  GAIAN_BASE_URL: z.string().trim().optional(),
  STELLAR_NETWORK: z.string().trim().optional(),
  STELLAR_HORIZON_URL: z.string().trim().optional(),
});

export interface GaianServerConfig {
  readonly apiKey: string;
  readonly secretKey: string;
  readonly gaianBaseUrl: typeof GAIAN_SANDBOX_BASE_URL;
  readonly horizonUrl: string;
  readonly networkPassphrase: typeof Networks.TESTNET;
}

/**
 * Loads and validates server-side Gaian + Stellar Testnet configuration.
 */
export function loadGaianServerConfig(
  rawEnv: Record<string, string | undefined> = process.env,
): GaianServerConfig {
  const parsed = gaianServerEnvSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid server environment configuration: ${issues}`);
  }

  assertSandboxAndTestnetOnly({
    gaianEnv: parsed.data.GAIAN_ENV,
    gaianBaseUrl: parsed.data.GAIAN_BASE_URL,
    stellarNetwork: parsed.data.STELLAR_NETWORK,
    horizonUrl: parsed.data.STELLAR_HORIZON_URL,
  });

  return {
    apiKey: parsed.data.GAIAN_API_KEY,
    secretKey: parsed.data.GAIAN_API_SECRET,
    gaianBaseUrl: GAIAN_SANDBOX_BASE_URL,
    horizonUrl: parsed.data.STELLAR_HORIZON_URL || STELLAR_TESTNET_HORIZON_DEFAULT,
    networkPassphrase: Networks.TESTNET,
  };
}

const fystackServerEnvSchema = z.object({
  FYSTACK_API_KEY: z.string().trim().min(1, 'FYSTACK_API_KEY is required in .env.local'),
  FYSTACK_API_SECRET: z.string().trim().optional(),
  FYSTACK_PRIVATE_KEY: z.string().trim().optional(),
  FYSTACK_PRIVATE_KEY_PATH: z.string().trim().optional(),
  FYSTACK_WORKSPACE_ID: z.string().trim().min(1, 'FYSTACK_WORKSPACE_ID is required in .env.local'),
  FYSTACK_ENV: z.string().trim().optional(),
  FYSTACK_BASE_URL: z.string().trim().optional(),
  STELLAR_NETWORK: z.string().trim().optional(),
  STELLAR_HORIZON_URL: z.string().trim().optional(),
  STELLAR_SOROBAN_RPC_URL: z.string().trim().optional(),
});

export interface FystackServerConfig {
  readonly apiKey: string;
  readonly apiSecret?: string | undefined;
  readonly privateKeyPem?: string | undefined;
  readonly workspaceId: string;
  readonly fystackBaseUrl: typeof FYSTACK_SANDBOX_BASE_URL;
  readonly fystackApiV1Url: typeof FYSTACK_SANDBOX_API_V1_URL;
  readonly horizonUrl: string;
  readonly sorobanRpcUrl: string;
  readonly networkPassphrase: typeof Networks.TESTNET;
}

function resolvePrivateKeyPem(
  inlineKey: string | undefined,
  keyPath: string | undefined,
): string | undefined {
  if (inlineKey) {
    return inlineKey.replace(/\\n/g, '\n');
  }
  if (keyPath) {
    const resolved = path.resolve(process.cwd(), keyPath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`FYSTACK_PRIVATE_KEY_PATH file not found: "${resolved}"`);
    }
    const content = fs.readFileSync(resolved, 'utf8').trim();
    if (!content) {
      throw new Error(`FYSTACK_PRIVATE_KEY_PATH file is empty: "${resolved}"`);
    }
    return content;
  }
  return undefined;
}

/**
 * Loads and validates server-side Fystack Sandbox + Stellar Testnet configuration.
 * Supports both Client Key Pair (Ed25519 via FYSTACK_PRIVATE_KEY / FYSTACK_PRIVATE_KEY_PATH)
 * and Server Secret (HMAC-SHA256 via FYSTACK_API_SECRET).
 */
export function loadFystackServerConfig(
  rawEnv: Record<string, string | undefined> = process.env,
): FystackServerConfig {
  const parsed = fystackServerEnvSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid Fystack server environment configuration: ${issues}`);
  }

  const privateKeyPem = resolvePrivateKeyPem(
    parsed.data.FYSTACK_PRIVATE_KEY,
    parsed.data.FYSTACK_PRIVATE_KEY_PATH,
  );
  const apiSecret = parsed.data.FYSTACK_API_SECRET || undefined;
  if (!privateKeyPem && !apiSecret) {
    throw new Error(
      'Invalid Fystack server environment configuration: provide either FYSTACK_PRIVATE_KEY / FYSTACK_PRIVATE_KEY_PATH (Client Key Pair) or FYSTACK_API_SECRET (Server Secret)',
    );
  }

  assertSandboxAndTestnetOnly({
    fystackEnv: parsed.data.FYSTACK_ENV,
    fystackBaseUrl: parsed.data.FYSTACK_BASE_URL,
    stellarNetwork: parsed.data.STELLAR_NETWORK,
    horizonUrl: parsed.data.STELLAR_HORIZON_URL,
    sorobanRpcUrl: parsed.data.STELLAR_SOROBAN_RPC_URL,
  });

  return {
    apiKey: parsed.data.FYSTACK_API_KEY,
    ...(apiSecret ? { apiSecret } : {}),
    ...(privateKeyPem ? { privateKeyPem } : {}),
    workspaceId: parsed.data.FYSTACK_WORKSPACE_ID,
    fystackBaseUrl: FYSTACK_SANDBOX_BASE_URL,
    fystackApiV1Url: FYSTACK_SANDBOX_API_V1_URL,
    horizonUrl: parsed.data.STELLAR_HORIZON_URL || STELLAR_TESTNET_HORIZON_DEFAULT,
    sorobanRpcUrl: parsed.data.STELLAR_SOROBAN_RPC_URL || STELLAR_TESTNET_SOROBAN_RPC_DEFAULT,
    networkPassphrase: Networks.TESTNET,
  };
}
