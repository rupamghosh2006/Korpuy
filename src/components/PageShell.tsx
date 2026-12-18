import Link from 'next/link';
import type { ReactNode } from 'react';

export function PageShell({
  children,
  backHref,
  backLabel,
}: {
  children: ReactNode;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <div className="min-h-screen bg-[#FBF8F3]">
      <header className="border-b border-[#E7E0D4] bg-[#FFFDF9]/90 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3.5">
          <div className="flex items-center gap-3">
            {backHref ? (
              <Link
                href={backHref}
                className="rounded-lg px-2 py-1 text-sm font-medium text-[#3E514A] hover:bg-[#EFEAE0]"
              >
                ← {backLabel ?? 'Back'}
              </Link>
            ) : null}
            <Link href="/" className="text-lg font-semibold tracking-tight text-[#1D4E3E]">
              Korpuy
            </Link>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E5B887] bg-[#FFF4E5] px-2.5 py-0.5 text-xs font-semibold text-[#8A4B08]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" />
            Testnet demo
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-lg px-4 py-6 pb-16">{children}</main>
    </div>
  );
}
