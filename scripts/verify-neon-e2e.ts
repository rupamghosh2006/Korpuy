import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import dotenv from 'dotenv';
import { eq } from 'drizzle-orm';

import { getDb, getPool } from '../src/db';
import { bills } from '../src/db/schema';

dotenv.config({ path: '.env.local' });

const PORT = 3099;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const TEST_MERCHANT = 'GB6FRXPUBOCD4TTZWNWOYATPGPDBLPUUKBGQVIVYEEMA65OPSKSDRHTE';
const TEST_PAYER = 'GAYWZSX43WUBRHM3F2QCWBL6ZOYSH7V5EOQOYMG6SMTGMM24RFEFCMHC';

async function waitForServer(timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/`);
      if (res.ok) return;
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Next.js server failed to listen on ${BASE_URL} within ${timeoutMs}ms`);
}

async function main(): Promise<void> {
  const nextCliPath = require.resolve('next/dist/bin/next');
  const server = spawn(process.execPath, [nextCliPath, 'start', '-H', '127.0.0.1', '-p', String(PORT)], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderrBuf = '';
  server.stderr.on('data', (chunk: Buffer) => {
    stderrBuf += chunk.toString('utf8');
  });

  let createdBillId: string | undefined;

  try {
    await waitForServer();
    console.log(`[E2E] Server listening at ${BASE_URL}`);

    const homeRes = await fetch(`${BASE_URL}/`);
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();
    assert.equal(homeHtml.includes('Testnet demo'), true);
    assert.equal(homeHtml.includes('Korpuy'), true);
    console.log('[E2E] GET / -> 200 OK (Testnet demo label + brand rendered)');

    const newRes = await fetch(`${BASE_URL}/new`);
    assert.equal(newRes.status, 200);
    console.log('[E2E] GET /new -> 200 OK');

    const healthRes = await fetch(`${BASE_URL}/api/health`);
    const healthJson = (await healthRes.json()) as {
      ok: boolean;
      postgres: { connected: boolean; database: string; branch: string };
      vault: { walletId: string; depositAddress: string; hasUsdcTrustline: boolean };
    };
    assert.equal(healthRes.status, 200, JSON.stringify(healthJson));
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.postgres.connected, true);
    assert.equal(healthJson.vault.hasUsdcTrustline, true);
    console.log(
      `[E2E] GET /api/health -> 200 OK (db=${healthJson.postgres.database}, branch=${healthJson.postgres.branch}, vault=${healthJson.vault.walletId}, trustline=${healthJson.vault.hasUsdcTrustline})`,
    );

    const createRes = await fetch(`${BASE_URL}/api/bills`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Neon E2E Verification Bill',
        merchantName: 'Testnet Clinic',
        merchantAddress: TEST_MERCHANT,
        totalAmount: '3.00',
        targetShares: 2,
        note: 'Automated verification run',
        qrString: `web+stellar:pay?destination=${TEST_MERCHANT}`,
        currency: 'USD',
        country: 'US',
      }),
    });
    const created = (await createRes.json()) as { id: string; token: string; billUrl: string; error?: string };
    assert.equal(createRes.status, 201, JSON.stringify(created));
    createdBillId = created.id;
    console.log(`[E2E] POST /api/bills -> 201 OK (id=${created.id}, token=${created.token.slice(0, 8)}...)`);

    const getBillRes = await fetch(`${BASE_URL}/api/bills/${encodeURIComponent(created.token)}`);
    const billJson = (await getBillRes.json()) as Record<string, unknown>;
    assert.equal(getBillRes.status, 200);
    assert.equal(billJson.totalFormatted, '3.00');
    assert.equal(billJson.remainingFormatted, '3.00');
    assert.equal('qrString' in billJson, false, 'qrString must never leak to browser');
    console.log('[E2E] GET /api/bills/[token] -> 200 OK (3.00 USD, qrString withheld)');

    const billHtmlRes = await fetch(`${BASE_URL}/b/${encodeURIComponent(created.token)}`);
    assert.equal(billHtmlRes.status, 200);
    console.log('[E2E] GET /b/[token] -> 200 OK');

    const reserveRes = await fetch(
      `${BASE_URL}/api/bills/${encodeURIComponent(created.token)}/payments`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payerName: 'Test Payer',
          payerAddress: TEST_PAYER,
          amount: '1.50',
        }),
      },
    );
    const reserved = (await reserveRes.json()) as {
      paymentId: string;
      status: string;
      usdcAmount: string;
      memo: string;
      unsignedXdr: string;
      error?: string;
    };
    assert.equal(reserveRes.status, 201, JSON.stringify(reserved));
    assert.equal(reserved.status, 'awaiting_signature');
    assert.equal(reserved.usdcAmount, '1.5000000');
    assert.equal(Boolean(reserved.unsignedXdr), true);
    console.log(
      `[E2E] POST /api/bills/[token]/payments -> 201 OK (paymentId=${reserved.paymentId}, usdc=${reserved.usdcAmount}, memo=${reserved.memo})`,
    );

    const afterReserveRes = await fetch(`${BASE_URL}/api/bills/${encodeURIComponent(created.token)}`);
    const afterReserve = (await afterReserveRes.json()) as {
      reservedFormatted: string;
      remainingFormatted: string;
    };
    assert.equal(afterReserve.reservedFormatted, '1.50');
    assert.equal(afterReserve.remainingFormatted, '1.50');
    console.log('[E2E] Neon Postgres reservation accounted cleanly (reserved=1.50, remaining=1.50)');

    // Overspend beyond remaining 1.50 must fail with 409
    const overspendRes = await fetch(
      `${BASE_URL}/api/bills/${encodeURIComponent(created.token)}/payments`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payerName: 'Second Payer',
          payerAddress: TEST_MERCHANT,
          amount: '2.00',
        }),
      },
    );
    assert.equal(overspendRes.status, 409);
    console.log('[E2E] Concurrent/overspend guard -> 409 Conflict confirmed');

    const receiptRes = await fetch(`${BASE_URL}/api/payments/${encodeURIComponent(reserved.paymentId)}`);
    assert.equal(receiptRes.status, 200);
    const receiptHtmlRes = await fetch(`${BASE_URL}/r/${encodeURIComponent(reserved.paymentId)}`);
    assert.equal(receiptHtmlRes.status, 200);
    console.log('[E2E] GET /api/payments/[id] & /r/[paymentId] -> 200 OK');
    console.log('\n=== E2E VERIFICATION PASSED ===');
  } catch (err) {
    if (stderrBuf.trim()) {
      console.error('[Next Server stderr]', stderrBuf);
    }
    throw err;
  } finally {
    if (createdBillId) {
      const db = getDb();
      await db.delete(bills).where(eq(bills.id, createdBillId));
      await getPool().end();
    }
    if (server.pid) {
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        server.kill('SIGKILL');
      }
    }
  }
}

main().catch((err) => {
  console.error('[E2E Failed]', err);
  process.exitCode = 1;
});
