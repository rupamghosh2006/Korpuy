import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[12px] px-4 py-2.5 text-base font-semibold transition-[background-color,border-color,color,transform,box-shadow] duration-200 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C86] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF6EF] dark:focus-visible:ring-[#45BFC9] dark:focus-visible:ring-offset-[#121821] cursor-pointer select-none',
  {
    variants: {
      variant: {
        primary:
          'bg-[#0E7C86] text-white shadow-[0_2px_8px_-2px_rgba(14,124,134,0.35)] hover:bg-[#0A646C] dark:hover:bg-[#11919D]',
        secondary:
          'bg-[#E6F4F5] text-[#0A5A62] border border-[#BDE0E4] hover:bg-[#D5ECEE] dark:bg-[#13353D] dark:text-[#6ED6DF] dark:border-[#1F5E66] dark:hover:bg-[#18434D]',
        outline:
          'bg-white text-[#1B2433] border border-[#D4C9B8] shadow-[0_1px_2px_rgba(27,36,51,0.04)] hover:bg-[#F5EFE4] dark:bg-[#1A2230] dark:text-[#F3EFE6] dark:border-[#3A475E] dark:hover:bg-[#222B3B]',
        ghost:
          'bg-transparent text-[#5B6472] hover:bg-[#EFE8DB] hover:text-[#1B2433] dark:text-[#A8B2C1] dark:hover:bg-[#222B3B] dark:hover:text-[#F3EFE6]',
        danger:
          'bg-[#C8553D] text-white hover:bg-[#AD442E]',
        whatsapp:
          'bg-[#1D7A4C] text-white hover:bg-[#16613C]',
      },
      size: {
        default: 'min-h-[44px] px-4 py-2.5 text-[15px]',
        lg: 'min-h-[50px] px-5 py-3 text-base',
        sm: 'min-h-[44px] px-3.5 py-2 text-sm',
        icon: 'min-h-[44px] min-w-[44px] p-2.5',
      },
      fullWidth: {
        true: 'w-full',
        false: '',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'default',
      fullWidth: false,
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, fullWidth, type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(buttonVariants({ variant, size, fullWidth }), className)}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';
