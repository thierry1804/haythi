import { useContext } from 'react';
import { ProjectTone, type RootRef, type Slot } from '../content/slots';
import type { SectionProps } from '../content/types';

type Part<K extends keyof SectionProps> = SectionProps[K] & { rootRef?: RootRef };

// Classes écrites en entier : Tailwind ne génère pas les noms construits.
const TONES = {
  primary: {
    title: 'text-primary',
    link: 'decoration-primary',
    badge: 'bg-tertiary/20 text-tertiary',
    status: 'text-tertiary',
    dot: 'bg-tertiary',
  },
  tertiary: {
    title: 'text-tertiary',
    link: 'decoration-tertiary',
    badge: 'bg-primary/20 text-primary',
    status: 'text-primary',
    dot: 'bg-primary',
  },
};

export default function PortfolioSection({ header, projects, after }: { header: Slot; projects: Slot; after: Slot }) {
  return (
    <section id="work" className="relative flex w-full flex-col data-grid-overlay">
      <div className="px-8 md:px-12 lg:px-24 py-24">
        <div className="max-w-7xl mx-auto">
          {header('flex justify-between items-center mb-12')}
          {projects('grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-12')}
          <div className="mt-20">{after()}</div>
        </div>
      </div>
    </section>
  );
}

export function PortfolioTitle({ text, rootRef }: Part<'PortfolioTitle'>) {
  return (
    <h2
      ref={rootRef}
      className="font-headline text-2xl font-bold uppercase tracking-widest text-on-surface flex items-center gap-4"
    >
      {text}
      <span className="h-px w-48 bg-outline-variant/30 hidden sm:block" />
    </h2>
  );
}

export function PortfolioLabel({ text, rootRef }: Part<'PortfolioLabel'>) {
  return (
    <span ref={rootRef} className="font-label text-[10px] uppercase text-tertiary hidden md:block">
      {text}
    </span>
  );
}

type CardProps = {
  image: string;
  alt: string;
  tone: 'primary' | 'tertiary';
  badges: Slot;
  body: Slot;
  rootRef?: RootRef;
};

export function ProjectCard({ image, alt, tone, badges, body, rootRef }: CardProps) {
  return (
    <ProjectTone.Provider value={tone}>
      <article
        ref={rootRef}
        className="group relative flex flex-col bg-surface-container-lowest border border-outline-variant/10 hover:border-tertiary/40 transition-all duration-500 overflow-hidden"
      >
        <div className="aspect-video relative overflow-hidden">
          <img
            alt={alt}
            src={image}
            className="w-full h-full object-cover grayscale opacity-60 group-hover:grayscale-0 group-hover:scale-105 transition-all duration-700"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-surface-container-lowest via-transparent to-transparent" />
          <div className="absolute top-4 left-4">{badges('flex gap-2')}</div>
        </div>
        {body('p-8 flex-1 flex flex-col')}
      </article>
    </ProjectTone.Provider>
  );
}

export function ProjectBadge({ label, rootRef }: Part<'ProjectBadge'>) {
  const tone = TONES[useContext(ProjectTone)];
  return (
    <span
      ref={rootRef}
      className={`px-2 py-1 text-[8px] font-label tracking-widest uppercase first:bg-surface-container-highest first:text-on-surface ${tone.badge}`}
    >
      {label}
    </span>
  );
}

export function ProjectHeading({ title, timestamp, rootRef }: Part<'ProjectHeading'>) {
  const tone = TONES[useContext(ProjectTone)];
  return (
    <div ref={rootRef} className="flex justify-between items-start mb-6 gap-4">
      <h3 className={`font-headline text-3xl md:text-4xl font-bold uppercase tracking-tighter ${tone.title}`}>
        {title}
      </h3>
      <span className="font-label text-[10px] text-on-surface-variant/40 shrink-0">TIMESTAMP // {timestamp}</span>
    </div>
  );
}

export function ProjectText({ text, rootRef }: Part<'ProjectText'>) {
  return (
    <p ref={rootRef} className="font-body text-sm text-on-surface-variant leading-relaxed mb-8">
      {text}
    </p>
  );
}

export function ProjectTags({ tags, rootRef }: { tags: Slot; rootRef?: RootRef }) {
  return (
    <div ref={rootRef} className="mt-auto">
      {tags('flex flex-wrap gap-3')}
    </div>
  );
}

export function ProjectTag({ name, rootRef }: Part<'ProjectTag'>) {
  return (
    <span
      ref={rootRef}
      className="px-3 py-1 bg-surface-container border border-outline-variant/20 text-[10px] font-label uppercase"
    >
      {name}
    </span>
  );
}

export function ProjectFooter({ items, rootRef }: { items: Slot; rootRef?: RootRef }) {
  return (
    <div ref={rootRef} className="mt-4 pt-6 border-t border-outline-variant/10">
      {items('flex justify-between items-center')}
    </div>
  );
}

export function ProjectStatus({ text, rootRef }: Part<'ProjectStatus'>) {
  const tone = TONES[useContext(ProjectTone)];
  return (
    <span ref={rootRef} className={`text-[10px] font-label uppercase flex items-center gap-2 ${tone.status}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
      {text}
    </span>
  );
}

export function ProjectLink({ label, href, rootRef }: Part<'ProjectLink'>) {
  const tone = TONES[useContext(ProjectTone)];
  return (
    <a
      ref={rootRef}
      href={href}
      {...(String(href).startsWith('https://') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className={`font-label text-[10px] text-on-surface uppercase underline ${tone.link} decoration-2 underline-offset-4 hover:text-tertiary transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-tertiary`}
    >
      {label}
    </a>
  );
}

export function Quote({ label, text, rootRef }: Part<'Quote'>) {
  return (
    <div ref={rootRef} className="p-12 bg-surface-container relative overflow-hidden">
      <div className="absolute inset-0 opacity-10 font-mono text-[10px] text-tertiary leading-relaxed break-all p-4 pointer-events-none select-none">
        01011001 01001111 01010101 00100000 01000001 01010010 01000101 00100000 01001000
        01000101 01010010 01000101
      </div>
      <div className="relative z-10 max-w-3xl">
        <h4 className="font-headline text-sm tracking-widest uppercase text-tertiary mb-6">{label}</h4>
        <p className="font-body text-lg md:text-xl text-on-surface leading-relaxed">{text}</p>
      </div>
    </div>
  );
}
