import { useContext } from 'react';
import { pad, Position, type RootRef, type Slot } from '../content/slots';
import type { SectionProps } from '../content/types';

export default function StatsSection({ items }: { items: Slot }) {
  return (
    <section className="relative flex w-full flex-col bg-surface-container-lowest border-y border-outline-variant/10">
      {items('grid grid-cols-1 md:grid-cols-3')}
    </section>
  );
}

export function StatCard({ icon, value, label, status, rootRef }: SectionProps['StatCard'] & { rootRef?: RootRef }) {
  const { index, total } = useContext(Position);
  return (
    <div
      ref={rootRef}
      className="px-8 md:px-12 py-10 md:py-14 border-b md:border-b-0 md:border-r border-outline-variant/10 last:border-0"
    >
      <div className="flex items-center justify-between mb-8">
        <span className="material-symbols-outlined text-tertiary text-2xl">{icon}</span>
        <span className="font-label text-[10px] tracking-widest text-white/20">{`${pad(index + 1)} / ${pad(total)}`}</span>
      </div>
      <div className="font-headline text-5xl md:text-6xl font-bold tracking-tighter text-on-surface mb-3">
        {value}
      </div>
      <div className="font-label text-[10px] tracking-[0.2em] uppercase text-white/40 mb-4">{label}</div>
      <div className="flex items-center gap-2">
        <span className="w-1.5 h-1.5 rounded-full bg-tertiary" />
        <span className="font-label text-[9px] tracking-widest text-tertiary uppercase">{status}</span>
      </div>
    </div>
  );
}
