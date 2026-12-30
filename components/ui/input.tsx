import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils.ts';

const field = 'w-full rounded-md border border-control bg-background px-3 py-2 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50';
export const Textarea = ({ className, ...props }: ComponentProps<'textarea'>) => <textarea className={cn(field, className)} {...props} />;
