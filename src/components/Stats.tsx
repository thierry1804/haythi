import type { StatsProps } from '../content/types';

const pad = (n: number) => String(n).padStart(2, '0');

export default function Stats(props: StatsProps) {
  return (
    <section className="relative flex w-full flex-col bg-surface-container-lowest border-y border-outline-variant/10">
      <div className="grid grid-cols-1 md:grid-cols-3">
        {props.items.map((stat, i) => (
          <div
            key={i}
            className="px-8 md:px-12 py-10 md:py-14 border-b md:border-b-0 md:border-r border-outline-variant/10 last:border-0"
          >
            <div className="flex items-center justify-between mb-8">
              <span className="material-symbols-outlined text-tertiary text-2xl">{stat.icon}</span>
              <span className="font-label text-[10px] tracking-widest text-white/20">{`${pad(i + 1)} / ${pad(props.items.length)}`}</span>
            </div>
            <div className="font-headline text-5xl md:text-6xl font-bold tracking-tighter text-on-surface mb-3">
              {stat.value}
            </div>
            <div className="font-label text-[10px] tracking-[0.2em] uppercase text-white/40 mb-4">
              {stat.label}
            </div>
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-tertiary" />
              <span className="font-label text-[9px] tracking-widest text-tertiary uppercase">
                {stat.status}
              </span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
