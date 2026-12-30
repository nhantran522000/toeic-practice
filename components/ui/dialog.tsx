import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Dialog as Primitive } from 'radix-ui';
import { cn } from '../../lib/utils.ts';
import { Button } from './button.tsx';

/** `side`: a sheet from the right edge instead of a box in the middle. */
export function Dialog({ open, onClose, title, side = false, children }: { open: boolean; onClose: () => void; title: string; side?: boolean; children: ReactNode }) {
  return (
    <Primitive.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <Primitive.Portal>
        <Primitive.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Primitive.Content aria-describedby={undefined} className={cn('fixed z-50 overflow-y-auto bg-background p-4 shadow-lg outline-none', side ? 'inset-y-0 right-0 w-80 max-w-[88vw] border-l pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]' : 'top-1/2 left-1/2 max-h-[90dvh] w-[min(26rem,calc(100vw-2rem))] -translate-1/2 rounded-lg border')}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <Primitive.Title className="text-lg font-semibold">{title}</Primitive.Title>
            <Button variant="ghost" size="icon" aria-label="Đóng" onClick={onClose}><X /></Button>
          </div>
          {children}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}
