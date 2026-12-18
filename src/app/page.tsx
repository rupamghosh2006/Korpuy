import Link from 'next/link';

import { PageShell } from '@/components/PageShell';

export default function HomePage() {
  return (
    <PageShell>
      <div className="space-y-6 pt-4">
        <section className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#1D4E3E]">
            Shared remittance bills
          </p>
          <h1 className="text-3xl font-bold leading-tight text-[#1C2421]">
            Every share builds the bridge home.
          </h1>
          <p className="text-base leading-relaxed text-[#4C5C56]">
            Someone at home enters the bill once with no wallet needed. Relatives abroad each pay
            their share in Circle Testnet USDC on Stellar, settled to the recipient via Fystack MPC
            custody.
          </p>
        </section>

        <div className="rounded-2xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 shadow-xs">
          <ol className="space-y-4 text-sm text-[#31403B]">
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1D4E3E] text-xs font-bold text-white">
                1
              </span>
              <div>
                <p className="font-semibold text-[#1C2421]">Create a shared bill</p>
                <p className="text-[#5E6D67]">
                  Enter the merchant or school Stellar address, total amount, and share count. No
                  crypto wallet required at home.
                </p>
              </div>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1D4E3E] text-xs font-bold text-white">
                2
              </span>
              <div>
                <p className="font-semibold text-[#1C2421]">Share one calm bill link</p>
                <p className="text-[#5E6D67]">
                  Relatives open the link, see live remaining balance, and reserve their share under
                  a database lock so two people never pay the last share twice.
                </p>
              </div>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1D4E3E] text-xs font-bold text-white">
                3
              </span>
              <div>
                <p className="font-semibold text-[#1C2421]">Verify & settle on Stellar Testnet</p>
                <p className="text-[#5E6D67]">
                  Every receipt links to both the payer deposit transaction and Fystack MPC merchant
                  payout on stellar.expert.
                </p>
              </div>
            </li>
          </ol>

          <Link
            href="/new"
            className="mt-6 flex w-full items-center justify-center rounded-xl bg-[#1D4E3E] px-5 py-3.5 text-base font-semibold text-white transition hover:bg-[#163D30]"
          >
            Create a shared bill
          </Link>
        </div>

        <p className="text-center text-xs text-[#6B7A74]">
          Running strictly on Stellar Testnet & Fystack Sandbox. Each completed share routes
          immediately toward the recipient.
        </p>
      </div>
    </PageShell>
  );
}
