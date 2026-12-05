import { useContext } from 'react';
import { pad, Position, type RootRef, type Slot } from '../content/slots';
import type { SectionProps } from '../content/types';

type Part<K extends keyof SectionProps> = SectionProps[K] & { rootRef?: RootRef };

export default function ServicesSection({ header, cards }: { header: Slot; cards: Slot }) {
  return (
    <section id="services" className="relative flex w-full flex-col py-24 data-grid-overlay">
      <div className="px-8 md:px-12 lg:px-24">
        <div className="max-w-7xl mx-auto">
          {header('flex flex-col gap-4 max-w-2xl mb-16')}
          {cards('grid grid-cols-1 md:grid-cols-12 gap-4')}
        </div>
      </div>
    </section>
  );
}

export function Eyebrow({ text, rootRef }: Part<'Eyebrow'>) {
  return (
    <div ref={rootRef} className="flex items-center gap-4">
      <div className="w-12 h-px bg-tertiary" />
      <span className="font-label text-tertiary text-[10px] uppercase tracking-[0.3em]">{text}</span>
    </div>
  );
}

export function SectionTitle({ text, rootRef }: Part<'SectionTitle'>) {
  return (
    <h2 ref={rootRef} className="font-headline tracking-tighter text-3xl md:text-5xl font-bold text-on-surface uppercase">
      {text}
    </h2>
  );
}

export function SectionIntro({ text, rootRef }: Part<'SectionIntro'>) {
  return (
    <p ref={rootRef} className="text-on-surface-variant font-body text-sm md:text-base leading-relaxed max-w-xl">
      {text}
    </p>
  );
}

// Classes écrites en entier : Tailwind ne génère pas les noms construits.
const WIDTH = { wide: 'md:col-span-8', narrow: 'md:col-span-4' };
const ACCENT = {
  tertiary: { number: 'text-tertiary/20', icon: 'text-tertiary' },
  primary: { number: 'text-primary/20', icon: 'text-primary' },
};

type CardProps = {
  width: 'wide' | 'narrow';
  accent: 'tertiary' | 'primary';
  icon: string;
  glow: 'yes' | 'no';
  body: Slot;
  rootRef?: RootRef;
};

export function ServiceCard({ width, accent, icon, glow, body, rootRef }: CardProps) {
  const { index } = useContext(Position);
  return (
    <div
      ref={rootRef}
      className={`${WIDTH[width]} group relative overflow-hidden bg-surface-container-low border border-outline-variant/5 p-8 transition-all hover:bg-surface-container flex flex-col`}
    >
      <div className="flex justify-between items-start mb-12">
        <span className={`font-headline text-4xl font-bold ${ACCENT[accent].number}`}>{pad(index + 1)}</span>
        <span className={`material-symbols-outlined text-3xl ${ACCENT[accent].icon}`}>{icon}</span>
      </div>
      {body('flex flex-col flex-1')}
      {glow === 'yes' && (
        <div className="absolute right-0 top-0 h-full w-1/3 bg-gradient-to-l from-primary/5 to-transparent pointer-events-none" />
      )}
    </div>
  );
}

export function CardTitle({ text, rootRef }: Part<'CardTitle'>) {
  return (
    <h3 ref={rootRef} className="font-headline text-xl md:text-2xl font-bold text-on-surface mb-4 uppercase tracking-tight">
      {text}
    </h3>
  );
}

export function CardText({ text, rootRef }: Part<'CardText'>) {
  return (
    <p ref={rootRef} className="text-on-surface-variant font-body text-sm mb-8 max-w-md leading-relaxed">
      {text}
    </p>
  );
}

export function TagList({ tags, rootRef }: { tags: Slot; rootRef?: RootRef }) {
  return <div ref={rootRef}>{tags('flex flex-wrap gap-2')}</div>;
}

export function Tag({ name, rootRef }: Part<'Tag'>) {
  return (
    <span
      ref={rootRef}
      className="px-3 py-1 bg-surface-container-highest font-headline text-[9px] tracking-widest text-tertiary uppercase"
    >
      {name}
    </span>
  );
}

export function CardBadge({ text, rootRef }: Part<'CardBadge'>) {
  return (
    <div ref={rootRef} className="border-t border-outline-variant/10 pt-6 mt-auto">
      <div className="flex items-center text-[10px] font-headline tracking-widest text-primary">
        <span className="mr-2">{text}</span>
        <span className="material-symbols-outlined text-xs">check_circle</span>
      </div>
    </div>
  );
}

export function Metric({ label, value, rootRef }: Part<'Metric'>) {
  return (
    <div ref={rootRef} className="space-y-3 mt-auto">
      <div className="w-full bg-surface-container-highest h-0.5">
        <div className="bg-tertiary h-full" style={{ width: `${Number(value)}%` }} />
      </div>
      <div className="flex justify-between font-mono text-[9px] text-white/30">
        <span>{label}</span>
        <span>{`${Number(value)}%`}</span>
      </div>
    </div>
  );
}

export function PointList({ points, rootRef }: { points: Slot; rootRef?: RootRef }) {
  return (
    <div ref={rootRef} className="relative z-10">
      {points('grid grid-cols-2 gap-4')}
    </div>
  );
}

export function Point({ name, rootRef }: Part<'Point'>) {
  return (
    <div ref={rootRef} className="flex items-center gap-3">
      <div className="w-2 h-2 bg-primary" />
      <span className="font-mono text-[10px] text-white/40">{name}</span>
    </div>
  );
}
