import { cn } from '@/lib/utils';

export interface CountdownRingProps {
  secondsLeft: number;
  totalSeconds?: number;
  size?: number;
  className?: string;
}

export function CountdownRing({
  secondsLeft,
  totalSeconds = 120,
  size = 44,
  className,
}: CountdownRingProps) {
  const safeTotal = Math.max(1, totalSeconds);
  const clamped = Math.max(0, Math.min(safeTotal, secondsLeft));
  const strokeWidth = 3.5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = clamped / safeTotal;
  const dashOffset = circumference * (1 - progress);

  const isLow = clamped <= 20;
  const strokeColor = clamped === 0 ? '#C8553D' : isLow ? '#B7791F' : '#0E7C86';

  return (
    <div
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
      aria-label={`${clamped} seconds left for locked price`}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--border-warm, #E5DDD0)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset,stroke] duration-200"
        />
      </svg>
      <span
        className={cn(
          'tabular-nums absolute text-[11px] font-bold',
          clamped === 0
            ? 'text-[#A83E28] dark:text-[#F29582]'
            : isLow
              ? 'text-[#7A4E0D] dark:text-[#F4C16B]'
              : 'text-[#1B2433] dark:text-[#F3EFE6]',
        )}
      >
        {clamped}s
      </span>
    </div>
  );
}
