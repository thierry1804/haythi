import type { ServicesProps } from '../content/types';

export default function Services(props: ServicesProps) {
  return (
    <section id="services" className="relative flex w-full flex-col py-24 data-grid-overlay">
      <div className="px-8 md:px-12 lg:px-24">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col gap-4 max-w-2xl mb-16">
            <div className="flex items-center gap-4">
              <div className="w-12 h-px bg-tertiary" />
              <span className="font-label text-tertiary text-[10px] uppercase tracking-[0.3em]">
                {props.eyebrow}
              </span>
            </div>
            <h2 className="font-headline tracking-tighter text-3xl md:text-5xl font-bold text-on-surface uppercase">
              {props.title}
            </h2>
            <p className="text-on-surface-variant font-body text-sm md:text-base leading-relaxed max-w-xl">
              {props.intro}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-8 group relative overflow-hidden bg-surface-container-low border border-outline-variant/5 p-8 transition-all hover:bg-surface-container">
              <div className="flex justify-between items-start mb-12">
                <span className="font-headline text-4xl font-bold text-tertiary/20">01</span>
                <span className="material-symbols-outlined text-tertiary text-3xl">terminal</span>
              </div>
              <h3 className="font-headline text-xl md:text-2xl font-bold text-on-surface mb-4 uppercase tracking-tight">
                {props.webTitle}
              </h3>
              <p className="text-on-surface-variant font-body text-sm mb-8 max-w-md leading-relaxed">
                {props.webText}
              </p>
              <div className="flex flex-wrap gap-2">
                {props.webTags.map(({ name: tag }) => (
                  <span
                    key={tag}
                    className="px-3 py-1 bg-surface-container-highest font-headline text-[9px] tracking-widest text-tertiary uppercase"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            <div className="md:col-span-4 group relative overflow-hidden bg-surface-container-low border border-outline-variant/5 p-8 transition-all hover:bg-surface-container flex flex-col">
              <div className="flex justify-between items-start mb-12">
                <span className="font-headline text-4xl font-bold text-primary/20">02</span>
                <span className="material-symbols-outlined text-primary text-3xl">brush</span>
              </div>
              <h3 className="font-headline text-xl md:text-2xl font-bold text-on-surface mb-4 uppercase tracking-tight">
                {props.auditTitle}
              </h3>
              <p className="text-on-surface-variant font-body text-sm mb-8 max-w-md leading-relaxed">
                {props.auditText}
              </p>
              <div className="border-t border-outline-variant/10 pt-6 mt-auto">
                <div className="flex items-center text-[10px] font-headline tracking-widest text-primary">
                  <span className="mr-2">{props.auditBadge}</span>
                  <span className="material-symbols-outlined text-xs">check_circle</span>
                </div>
              </div>
            </div>

            <div className="md:col-span-4 group relative overflow-hidden bg-surface-container-low border border-outline-variant/5 p-8 transition-all hover:bg-surface-container flex flex-col">
              <div className="flex justify-between items-start mb-12">
                <span className="font-headline text-4xl font-bold text-tertiary/20">03</span>
                <span className="material-symbols-outlined text-tertiary text-3xl">insights</span>
              </div>
              <h3 className="font-headline text-xl md:text-2xl font-bold text-on-surface mb-4 uppercase tracking-tight">
                {props.archTitle}
              </h3>
              <p className="text-on-surface-variant font-body text-sm mb-8 max-w-md leading-relaxed">
                {props.archText}
              </p>
              <div className="space-y-3 mt-auto">
                <div className="w-full bg-surface-container-highest h-0.5">
                  <div className="bg-tertiary h-full" style={{ width: `${props.archMetric}%` }} />
                </div>
                <div className="flex justify-between font-mono text-[9px] text-white/30">
                  <span>{props.archMetricLabel}</span>
                  <span>{`${props.archMetric}%`}</span>
                </div>
              </div>
            </div>

            <div className="md:col-span-8 group relative overflow-hidden bg-surface-container-low border border-outline-variant/5 p-8 transition-all hover:bg-surface-container">
              <div className="flex justify-between items-start mb-12">
                <span className="font-headline text-4xl font-bold text-primary/20">04</span>
                <span className="material-symbols-outlined text-primary text-3xl">security</span>
              </div>
              <h3 className="font-headline text-xl md:text-2xl font-bold text-on-surface mb-4 uppercase tracking-tight">
                {props.mgmtTitle}
              </h3>
              <p className="text-on-surface-variant font-body text-sm mb-8 max-w-md leading-relaxed">
                {props.mgmtText}
              </p>
              <div className="grid grid-cols-2 gap-4 relative z-10">
                {props.mgmtPoints.map(
                  ({ name: item }) => (
                    <div key={item} className="flex items-center gap-3">
                      <div className="w-2 h-2 bg-primary" />
                      <span className="font-mono text-[10px] text-white/40">{item}</span>
                    </div>
                  )
                )}
              </div>
              <div className="absolute right-0 top-0 h-full w-1/3 bg-gradient-to-l from-primary/5 to-transparent pointer-events-none" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
