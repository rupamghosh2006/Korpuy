import { cn } from '@/lib/utils';

export type KorpuyLogoSize = 'xs' | 'sm' | 'md' | 'lg';

export interface KorpuyLogoProps {
  size?: KorpuyLogoSize;
  alt?: string;
  framed?: boolean;
  className?: string;
}

const SIZE_MAP: Record<KorpuyLogoSize, { box: string; width: number; height: number }> = {
  xs: { box: 'h-6 w-8 rounded-lg', width: 32, height: 24 },
  sm: { box: 'h-8 w-11 rounded-xl', width: 44, height: 32 },
  md: { box: 'h-12 w-16 rounded-2xl', width: 64, height: 48 },
  lg: { box: 'h-16 w-[86px] rounded-2xl', width: 86, height: 64 },
};

/**
 * Renders the brand bridge logo sourced from /public/logo.png with balanced
 * framing in both light cream and dark themes.
 */
export function KorpuyLogo({
  size = 'sm',
  alt = '',
  framed = true,
  className,
}: KorpuyLogoProps) {
  const { box, width, height } = SIZE_MAP[size];

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden bg-[#FAF6EF]',
        framed &&
          'border border-[#E5DDD0] px-0.5 shadow-[0_1px_3px_rgba(27,36,51,0.06)] dark:border-[#3A475E]',
        box,
        className,
      )}
    >
      <img
        src="/logo.png"
        alt={alt}
        width={width}
        height={height}
        loading="eager"
        decoding="async"
        className="h-full w-full object-cover object-bottom select-none"
      />
    </span>
  );
}
