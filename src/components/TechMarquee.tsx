import type { ReactNode } from 'react';
import type { RootRef } from '../content/slots';

/** Cadre du bandeau ; le site fait défiler les éléments, l'éditeur les liste à l'arrêt. */
export default function MarqueeSection({ children }: { children: ReactNode }) {
  return (
    <section className="py-12 bg-surface-container-lowest overflow-hidden border-y border-outline-variant/10">
      {children}
    </section>
  );
}

export function MarqueeTrack({ names }: { names: string[] }) {
  const row = [...names, ...names];
  return (
    <div className="flex whitespace-nowrap animate-marquee">
      {[0, 1].map((copy) => (
        <div key={copy} className="flex items-center shrink-0">
          {row.map((name, i) => (
            <TechItem key={`${copy}-${i}`} name={name} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function TechItem({ name, rootRef }: { name: string; rootRef?: RootRef }) {
  return (
    <span ref={rootRef} className="flex items-center">
      <span className="font-headline text-sm md:text-base font-bold tracking-[0.3em] text-white/20 uppercase px-4">
        {name}
      </span>
      <span className="text-tertiary/40 text-xs">/</span>
    </span>
  );
}
