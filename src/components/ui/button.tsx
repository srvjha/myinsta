import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  // transition properties are listed explicitly — never `transition-all`.
  'inline-flex items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap ' +
    'transition-[background-color,border-color,color,opacity] duration-150 ' +
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ' +
    'disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--accent)] text-[var(--accent-fg)] hover:brightness-110 active:brightness-95',
        secondary:
          'border border-[var(--border-strong)] bg-[var(--bg-raised)] text-[var(--fg)] ' +
          'hover:bg-[var(--bg-sunken)] hover:border-[var(--accent)]',
        ghost: 'text-[var(--fg-muted)] hover:bg-[var(--bg-sunken)] hover:text-[var(--fg)]',
        danger: 'bg-[var(--bad)] text-white hover:brightness-110',
        link:
          'text-[var(--accent)] underline decoration-[var(--fg-subtle)] underline-offset-4 ' +
          'hover:decoration-[var(--accent)]',
      },
      size: {
        sm: 'h-8 px-2.5 text-xs [&_svg]:size-3.5',
        md: 'h-9 px-3.5 text-sm [&_svg]:size-4',
        lg: 'h-11 px-5 text-base [&_svg]:size-5',
        icon: 'size-9 [&_svg]:size-4',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
);

export type ButtonProps = React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild, type, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  return (
    <Comp
      className={cn(buttonVariants({ variant, size }), className)}
      // A button inside a form defaults to submit, which is rarely intended.
      {...(asChild ? {} : { type: type ?? 'button' })}
      {...props}
    />
  );
}

export { buttonVariants };
