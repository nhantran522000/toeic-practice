import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils.ts';

export const Card = ({ className, ...props }: ComponentProps<'section'>) => <section className={cn('min-w-0 rounded-lg border bg-card p-4 sm:p-5', className)} {...props} />;
export const CardTitle = ({ className, ...props }: ComponentProps<'h2'>) => <h2 className={cn('mb-2 text-lg font-semibold', className)} {...props} />;
