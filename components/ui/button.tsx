import type { ComponentProps } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils.ts';

const variants = cva('inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-3 whitespace-nowrap min-[360px]:px-4 py-2 font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0', {
  variants: {
    variant: {
      default: 'bg-primary text-primary-foreground hover:bg-primary/90',
      outline: 'border border-control bg-background hover:bg-accent',
      soft: 'border border-link bg-accent text-link',
      ghost: 'text-link hover:bg-accent',
      danger: 'bg-bad text-background hover:bg-bad/90',
    },
    size: { default: '', icon: 'w-11 px-0' },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});

export function Button({ className, variant, size, ...props }: ComponentProps<'button'> & VariantProps<typeof variants>) {
  return <button type="button" className={cn(variants({ variant, size }), className)} {...props} />;
}
