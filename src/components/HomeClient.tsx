'use client';

import { ArrowRight, FlaskConical, HeartHandshake, QrCode, Share2 } from 'lucide-react';
import Link from 'next/link';

import { AppShell } from '@/components/AppShell';
import { BridgeProgress } from '@/components/BridgeProgress';
import { buttonVariants } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { KorpuyLogo } from '@/components/KorpuyLogo';
import { usePreviewState } from '@/components/PreviewStateContext';
import { SkeletonBox } from '@/components/Skeletons';
import { getMessages } from '@/lib/i18n';
import { MOCK_BILLS, createFullyPaidMockBill } from '@/lib/mock';

export function HomeClient() {
  const m = getMessages();
  const { previewState, setPreviewState } = usePreviewState();
  const hanoiBill = MOCK_BILLS[0]!;
  const previewBill =
    previewState === 'fully_paid' ? createFullyPaidMockBill(hanoiBill) : hanoiBill;

  const steps = [
    {
      num: '1',
      title: m.home.steps.scan.title,
      desc: m.home.steps.scan.description,
      icon: QrCode,
    },
    {
      num: '2',
      title: m.home.steps.share.title,
      desc: m.home.steps.share.description,
      icon: Share2,
    },
    {
      num: '3',
      title: m.home.steps.pay.title,
      desc: m.home.steps.pay.description,
      icon: HeartHandshake,
    },
  ];

  return (
    <AppShell>
      {previewState === 'loading' ? (
        <div className="space-y-4" aria-busy="true">
          <SkeletonBox className="h-6 w-40 rounded-full" />
          <SkeletonBox className="h-16 w-full" />
          <SkeletonBox className="h-12 w-full rounded-xl" />
          <SkeletonBox className="h-48 w-full rounded-2xl" />
        </div>
      ) : previewState === 'offline' ? (
        <ErrorState kind="offline" onAction={() => setPreviewState('default')} />
      ) : previewState === 'empty' ? (
        <EmptyState
          title={m.bills.emptyTitle}
          description={m.bills.emptyBody}
          actionLabel={m.home.primaryCta}
          actionHref="/new"
        />
      ) : (
        <div className="space-y-6">
          <section className="space-y-3.5 pt-1">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <KorpuyLogo size="lg" alt="Korpuy" />
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BDE0E4] bg-[#E6F4F5] px-3 py-1 text-xs font-semibold text-[#0A5A62] dark:border-[#1F5E66] dark:bg-[#13353D] dark:text-[#6ED6DF]">
                    <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                    {m.common.demoBadge}
                  </span>
                  <p className="mt-1.5 text-xs font-semibold tracking-wide text-[#0E7C86] dark:text-[#45BFC9]">
                    {m.brand.tagline}
                  </p>
                </div>
              </div>
            </div>

            <h1 className="font-heading text-[32px] font-semibold leading-[1.15] tracking-tight text-[#1B2433] dark:text-[#F3EFE6]">
              {m.home.headline}
            </h1>

            <p className="text-[15px] leading-relaxed text-[#5B6472] dark:text-[#A8B2C1]">
              {m.home.subtitle}
            </p>
          </section>

          <section className="rounded-[16px] border border-[#E5DDD0] bg-white p-4 shadow-[0_2px_10px_-2px_rgba(27,36,51,0.06)] dark:border-[#2B3648] dark:bg-[#1A2230]">
            <BridgeProgress
              total={previewBill.totalAmount}
              shares={previewBill.shares}
              currency={previewBill.currency}
              showLegend={false}
            />

            <div className="mt-4 space-y-2.5">
              <Link href="/new" className={buttonVariants({ variant: 'primary', size: 'lg', fullWidth: true })}>
                <span>{m.home.primaryCta}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>

              <div className="grid grid-cols-2 gap-2">
                <Link
                  href="/b/san-mateo-clinic"
                  className={buttonVariants({ variant: 'secondary', size: 'default', fullWidth: true })}
                >
                  Live US clinic ($12)
                </Link>
                <Link
                  href="/b/hanoi-vietqr"
                  className={buttonVariants({ variant: 'secondary', size: 'default', fullWidth: true })}
                >
                  Live Hanoi VietQR
                </Link>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Link
                  href="/bills"
                  className={buttonVariants({ variant: 'outline', size: 'sm', fullWidth: true })}
                >
                  {m.home.myBillsCta}
                </Link>
                <Link
                  href="/b/hanoi-clinic"
                  className={buttonVariants({ variant: 'ghost', size: 'sm', fullWidth: true })}
                >
                  {m.home.liveDemoCta}
                </Link>
              </div>
            </div>
          </section>

          <section aria-labelledby="how-it-works-heading" className="space-y-3">
            <h2
              id="how-it-works-heading"
              className="font-heading text-lg font-semibold text-[#1B2433] dark:text-[#F3EFE6]"
            >
              {m.home.stepsHeading}
            </h2>

            <ol className="space-y-2.5">
              {steps.map((step) => {
                const Icon = step.icon;
                return (
                  <li
                    key={step.num}
                    className="flex items-start gap-3.5 rounded-[16px] border border-[#E5DDD0] bg-white p-4 shadow-[0_1px_4px_rgba(27,36,51,0.03)] dark:border-[#2B3648] dark:bg-[#1A2230]"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E6F4F5] text-[#0E7C86] dark:bg-[#13353D] dark:text-[#45BFC9]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold text-[#1B2433] dark:text-[#F3EFE6]">
                        {step.num}. {step.title}
                      </p>
                      <p className="mt-0.5 text-sm leading-relaxed text-[#5B6472] dark:text-[#A8B2C1]">
                        {step.desc}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      )}
    </AppShell>
  );
}
