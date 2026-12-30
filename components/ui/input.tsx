import { useId, type ComponentProps } from 'react';
import { cn } from '../../lib/utils.ts';

const field = 'w-full rounded-md border border-control bg-background px-3 py-2 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50';
export function Field({ label, className, ...props }: ComponentProps<'input'> & { label: string }) {
  const id = useId();
  return <div className="grid gap-1.5"><label htmlFor={id} className="font-medium">{label}</label><input id={id} className={cn(field, 'min-h-11', className)} {...props} /></div>;
}
export const Textarea = ({ className, ...props }: ComponentProps<'textarea'>) => <textarea className={cn(field, className)} {...props} />;
