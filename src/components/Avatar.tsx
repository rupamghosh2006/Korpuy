import { cn } from '@/lib/utils';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export interface AvatarProps {
  name: string;
  color: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function Avatar({ name, color, size = 'md', className }: AvatarProps) {
  const initials = getInitials(name);
  // Marigold (#F2A93B) needs dark ink for WCAG AA contrast
  const isLightFill = color.toUpperCase() === '#F2A93B';

  const sizeCls =
    size === 'sm'
      ? 'h-8 w-8 text-xs'
      : size === 'lg'
        ? 'h-12 w-12 text-base'
        : 'h-10 w-10 text-sm';

  return (
    <span
      aria-hidden="true"
      style={{ backgroundColor: color, color: isLightFill ? '#1B2433' : '#FFFFFF' }}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-bold tracking-tight select-none',
        sizeCls,
        className,
      )}
    >
      {initials}
    </span>
  );
}
