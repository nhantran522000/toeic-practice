import type { ComponentProps } from 'react';
import { Check } from 'lucide-react';
import { Checkbox as Primitive } from 'radix-ui';

export const Checkbox = (props: ComponentProps<typeof Primitive.Root>) => (
  <Primitive.Root className="grid size-6 shrink-0 place-items-center rounded-sm border border-control bg-background outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground" {...props}>
    <Primitive.Indicator><Check className="size-4" /></Primitive.Indicator>
  </Primitive.Root>
);
