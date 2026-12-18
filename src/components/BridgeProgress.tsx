'use client';

import { motion } from 'framer-motion';
import { useId } from 'react';

import { formatMessage, getMessages } from '@/lib/i18n';
import { formatCurrencyAmount, type SupportedCurrency } from '@/lib/mock';
import { cn } from '@/lib/utils';

export interface BridgeShare {
  amount: number;
  color: string;
  name: string;
}

export interface BridgeProgressProps {
  total: number;
  shares: BridgeShare[];
  currency?: SupportedCurrency | string;
  formatAmount?: (amount: number) => string;
  compact?: boolean;
  showLegend?: boolean;
  className?: string;
}

const SEGMENT_COUNT = 10;
const CX = 180;
const CY = 204;
const R_OUT = 164;
const R_IN = 120;
const ANGLE_START = -152;
const ANGLE_END = -28;
const SLOT_SPAN = (ANGLE_END - ANGLE_START) / SEGMENT_COUNT;
const GAP_DEG = 1.6;
const STONE_SPAN = SLOT_SPAN - GAP_DEG;

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function polar(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = degToRad(angleDeg);
  return {
    x: Number((cx + r * Math.cos(rad)).toFixed(2)),
    y: Number((cy + r * Math.sin(rad)).toFixed(2)),
  };
}

function arcSegmentPath(
  cx: number,
  cy: number,
  rIn: number,
  rOut: number,
  a0: number,
  a1: number,
): string {
  const p1 = polar(cx, cy, rOut, a0);
  const p2 = polar(cx, cy, rOut, a1);
  const p3 = polar(cx, cy, rIn, a1);
  const p4 = polar(cx, cy, rIn, a0);
  const largeArc = Math.abs(a1 - a0) > 180 ? 1 : 0;

  return [
    `M ${p1.x} ${p1.y}`,
    `A ${rOut} ${rOut} 0 ${largeArc} 1 ${p2.x} ${p2.y}`,
    `L ${p3.x} ${p3.y}`,
    `A ${rIn} ${rIn} 0 ${largeArc} 0 ${p4.x} ${p4.y}`,
    'Z',
  ].join(' ');
}

interface SegmentSlice {
  path: string;
  color: string;
  key: string;
}

export function BridgeProgress({
  total,
  shares,
  currency = 'VND',
  formatAmount,
  compact = false,
  showLegend = true,
  className,
}: BridgeProgressProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const m = getMessages();

  const safeTotal = Math.max(0, total);
  const paidTotal = shares.reduce((acc, s) => acc + Math.max(0, s.amount), 0);
  const clampedPaid = safeTotal > 0 ? Math.min(paidTotal, safeTotal) : 0;
  const fractionPaid = safeTotal > 0 ? Math.min(1, clampedPaid / safeTotal) : 0;
  const percent = Math.round(fractionPaid * 100);
  const isComplete = safeTotal > 0 && clampedPaid >= safeTotal - 0.0001;

  const fmt = formatAmount ?? ((n: number) => formatCurrencyAmount(n, currency));
  const paidLabel = fmt(clampedPaid);
  const totalLabel = fmt(safeTotal);
  const summaryText = formatMessage(m.bill.paidSummary, { paid: paidLabel, total: totalLabel });
  const ariaText = formatMessage(m.bill.bridgeAria, {
    paid: paidLabel,
    total: totalLabel,
    percent,
  });

  // Compute normalized [startFrac, endFrac] for each share along [0, 1]
  const normalizedShares: Array<{
    start: number;
    end: number;
    color: string;
    name: string;
  }> = [];

  let cursor = 0;
  for (const share of shares) {
    if (safeTotal <= 0 || share.amount <= 0) continue;
    const shareFrac = share.amount / safeTotal;
    const start = Math.min(1, cursor);
    const end = Math.min(1, cursor + shareFrac);
    if (end > start) {
      normalizedShares.push({ start, end, color: share.color, name: share.name });
    }
    cursor = end;
    if (cursor >= 1) break;
  }

  // Deduplicate legend items by payer name + color while preserving first-paid order
  const legendEntries: Array<{ name: string; color: string; amount: number }> = [];
  for (const share of shares) {
    if (share.amount <= 0) continue;
    const existing = legendEntries.find(
      (entry) => entry.name === share.name && entry.color === share.color,
    );
    if (existing) {
      existing.amount += share.amount;
    } else {
      legendEntries.push({ name: share.name, color: share.color, amount: share.amount });
    }
  }

  const segments = Array.from({ length: SEGMENT_COUNT }, (_, idx) => {
    const segStartFrac = idx / SEGMENT_COUNT;
    const segEndFrac = (idx + 1) / SEGMENT_COUNT;
    const a0 = ANGLE_START + idx * SLOT_SPAN + GAP_DEG / 2;
    const a1 = a0 + STONE_SPAN;
    const stonePath = arcSegmentPath(CX, CY, R_IN, R_OUT, a0, a1);

    const slices: SegmentSlice[] = [];
    let filledRatio = 0;

    for (let sIdx = 0; sIdx < normalizedShares.length; sIdx++) {
      const s = normalizedShares[sIdx]!;
      const overlapStart = Math.max(s.start, segStartFrac);
      const overlapEnd = Math.min(s.end, segEndFrac);
      if (overlapEnd > overlapStart) {
        const u0 = (overlapStart - segStartFrac) / (1 / SEGMENT_COUNT);
        const u1 = (overlapEnd - segStartFrac) / (1 / SEGMENT_COUNT);
        filledRatio += u1 - u0;
        const sliceA0 = a0 + u0 * STONE_SPAN;
        const sliceA1 = a0 + u1 * STONE_SPAN;
        slices.push({
          path: arcSegmentPath(CX, CY, R_IN - 2, R_OUT + 2, sliceA0, sliceA1),
          color: s.color,
          key: `${idx}-${sIdx}`,
        });
      }
    }

    return {
      idx,
      stonePath,
      slices,
      hasFill: filledRatio > 0.001,
      isFull: filledRatio >= 0.999,
      isLastStone: idx === SEGMENT_COUNT - 1,
    };
  });

  return (
    <div
      role="progressbar"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={ariaText}
      aria-label={ariaText}
      className={cn('w-full', className)}
    >
      <div
        className={cn(
          'relative overflow-hidden transition-shadow duration-200',
          compact
            ? 'rounded-xl bg-[#FAF6EF] p-2 dark:bg-[#121821]'
            : 'rounded-2xl bg-[#FAF6EF] px-3 pt-3 pb-2 dark:bg-[#121821]',
          isComplete &&
            !compact &&
            'ring-1 ring-[#2E8B57]/30 shadow-[0_0_24px_rgba(14,124,134,0.16)] dark:ring-[#2E8B57]/50',
        )}
      >
        <svg
          viewBox="0 0 360 156"
          className={cn('w-full overflow-visible', compact ? 'h-16' : 'h-36')}
          aria-hidden="true"
        >
          <defs>
            {segments.map((seg) => (
              <clipPath key={`clip-${seg.idx}`} id={`stone-clip-${uid}-${seg.idx}`}>
                <path d={seg.stonePath} />
              </clipPath>
            ))}
            <radialGradient id={`bridge-glow-${uid}`} cx="50%" cy="62%" r="55%">
              <stop offset="0%" stopColor="var(--bridge-river, #0E7C86)" stopOpacity="0.22" />
              <stop offset="60%" stopColor="#F2A93B" stopOpacity="0.14" />
              <stop offset="100%" stopColor="var(--bg-cream, #FAF6EF)" stopOpacity="0" />
            </radialGradient>
            <filter id={`stone-lock-glow-${uid}`} x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow dx="0" dy="2" stdDeviation="3.5" floodColor="#0E7C86" floodOpacity="0.25" />
            </filter>
          </defs>

          {/* Subtle celebratory glow when 100% paid */}
          {isComplete ? (
            <ellipse
              cx={180}
              cy={102}
              rx={165}
              ry={72}
              fill={`url(#bridge-glow-${uid})`}
            />
          ) : null}

          {/* Left & right earthen bridge abutments */}
          <path
            d="M 12 132 L 54 128 L 76 146 L 12 146 Z"
            fill="var(--bridge-abutment-fill, #E7DFD2)"
            stroke="var(--bridge-abutment-stroke, #CFC5B4)"
            strokeWidth="1.2"
          />
          <path
            d="M 348 132 L 306 128 L 284 146 L 348 146 Z"
            fill="var(--bridge-abutment-fill, #E7DFD2)"
            stroke="var(--bridge-abutment-stroke, #CFC5B4)"
            strokeWidth="1.2"
          />

          {/* Calm river ripples underneath */}
          <path
            d="M 88 141 Q 112 137 136 141 T 184 141 T 232 141 T 272 141"
            fill="none"
            stroke="var(--bridge-river, #0E7C86)"
            strokeOpacity={isComplete ? '0.50' : '0.30'}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M 118 149 Q 146 146 174 149 T 242 149"
            fill="none"
            stroke="var(--bridge-river, #0E7C86)"
            strokeOpacity={isComplete ? '0.36' : '0.20'}
            strokeWidth="1.6"
            strokeLinecap="round"
          />

          {/* 10 arch stone segments */}
          <g filter={isComplete ? `url(#stone-lock-glow-${uid})` : undefined}>
            {segments.map((seg) => {
              const strokeColor = seg.hasFill
                ? 'var(--bridge-stone-filled-border, rgba(27, 36, 51, 0.22))'
                : 'var(--bridge-stone-border, #C8BEB0)';
              const stoneContent = (
                <>
                  {/* Base hollow stone outline fill */}
                  <path
                    d={seg.stonePath}
                    fill="var(--bridge-stone-empty, #FFFFFF)"
                  />
                  {/* Partial or multi-payer proportional fills */}
                  <g clipPath={`url(#stone-clip-${uid}-${seg.idx})`}>
                    {seg.slices.map((slice) => (
                      <path key={slice.key} d={slice.path} fill={slice.color} />
                    ))}
                  </g>
                  {/* Crisp stone joint outline */}
                  <path
                    d={seg.stonePath}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={compact ? '1.8' : '1.5'}
                    strokeLinejoin="round"
                  />
                </>
              );

              if (seg.isLastStone && isComplete) {
                return (
                  <motion.g
                    key={seg.idx}
                    initial={{ y: -5, opacity: 0.85 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ duration: 0.24, ease: 'easeOut' }}
                  >
                    {stoneContent}
                  </motion.g>
                );
              }

              return <g key={seg.idx}>{stoneContent}</g>;
            })}
          </g>
        </svg>

        {!compact ? (
          <div className="mt-1.5 flex items-baseline justify-between gap-2 px-1">
            <p className="tabular-nums text-sm font-semibold text-[#1B2433] dark:text-[#F3EFE6]">
              {summaryText}
            </p>
            <span
              className={cn(
                'tabular-nums text-sm font-bold',
                isComplete
                  ? 'text-[#1E6B42] dark:text-[#7CE0A6]'
                  : 'text-[#0E7C86] dark:text-[#45BFC9]',
              )}
            >
              {formatMessage(m.bill.percentLabel, { percent })}
            </span>
          </div>
        ) : null}
      </div>

      {/* Payer color legend so progress never relies on color alone */}
      {!compact && showLegend && legendEntries.length > 0 ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1">
          {legendEntries.map((entry) => (
            <span
              key={`${entry.name}-${entry.color}`}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5B6472] dark:text-[#A8B2C1]"
            >
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full border border-black/10 dark:border-white/20"
                style={{ backgroundColor: entry.color }}
              />
              <span>{entry.name}</span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
