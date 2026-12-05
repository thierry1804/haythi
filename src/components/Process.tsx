import type { ProcessProps } from '../content/types';

const TONES = {
  accent: { mark: 'text-tertiary', title: 'text-on-surface' },
  muted: { mark: 'text-white/30', title: 'text-white/60' },
  primary: { mark: 'text-primary', title: 'text-on-surface' },
};

export default function Process(props: ProcessProps) {
  return (
    <section id="process" className="relative flex w-full flex-col py-24 overflow-hidden">
      <img
        src="/hero-knot.webp"
        alt=""
        className="section-knot pointer-events-none absolute -right-[18%] top-1/2 w-[min(560px,78vw)] -translate-y-1/2 opacity-[0.2] select-none"
        aria-hidden="true"
      />
      <div className="px-8 md:px-12 lg:px-24 relative z-10">
        <div className="max-w-7xl mx-auto">
          <h2 className="font-headline text-3xl font-bold tracking-tighter mb-16 uppercase text-on-surface">
            {props.title}<span className="text-tertiary">{props.accent}</span>
          </h2>
          <div className="relative grid grid-cols-1 md:grid-cols-4 gap-4">
            {props.phases.map((phase, i) => (
              <div
                key={i}
                className="relative bg-surface-container-low p-8 border border-outline-variant/15 hover:border-tertiary/30 transition-colors"
              >
                <div className={`font-label ${TONES[phase.tone].mark} text-[10px] tracking-[0.3em] mb-4`}>
                  {`PHASE_${String(i + 1).padStart(2, '0')}`}
                </div>
                <h4 className={`font-headline text-lg font-bold uppercase mb-3 ${TONES[phase.tone].title}`}>
                  {phase.title}
                </h4>
                <p className="text-xs text-on-surface-variant/70 font-light uppercase tracking-wider leading-relaxed">
                  {phase.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
