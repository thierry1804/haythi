import type { ReactNode } from 'react';
import type { ElementProps } from '../content/types';

/** Éléments libres de l'éditeur. Classes écrites en entier (Tailwind). */
const ALIGN = { left: 'text-left', center: 'text-center', right: 'text-right' };
const SHELL = 'w-full px-8 md:px-12 lg:px-24';

export function Heading({ text, level, align }: ElementProps['Heading']) {
  const Tag = level === 'h2' ? 'h2' : 'h3';
  const size = level === 'h2' ? 'text-3xl md:text-5xl' : 'text-xl md:text-2xl';
  return (
    <Tag className={`my-4 font-headline font-bold uppercase tracking-tight text-on-surface ${size} ${ALIGN[align]}`}>
      {text}
    </Tag>
  );
}

export function Paragraph({ text, align }: ElementProps['Paragraph']) {
  return (
    <p className={`my-3 whitespace-pre-line font-body text-base leading-relaxed text-on-surface-variant ${ALIGN[align]}`}>
      {text}
    </p>
  );
}

const external = (href: string) =>
  href.startsWith('https://') ? { target: '_blank', rel: 'noopener noreferrer' } : {};

export function Button({ label, href, variant, align }: ElementProps['Button']) {
  const look =
    variant === 'solid'
      ? 'bg-tertiary text-on-tertiary font-bold'
      : 'border border-outline text-tertiary hover:bg-tertiary/5';
  return (
    <div className={`my-4 ${ALIGN[align]}`}>
      <a href={href} {...external(href)} className={`inline-block px-8 py-4 font-headline text-xs uppercase tracking-[0.2em] ${look}`}>
        {label}
      </a>
    </div>
  );
}

export function TextLink({ label, href, align }: ElementProps['TextLink']) {
  return (
    <div className={`my-3 ${ALIGN[align]}`}>
      <a href={href} {...external(href)} className="font-label text-xs uppercase tracking-widest text-tertiary underline underline-offset-4">
        {label}
      </a>
    </div>
  );
}

export function Picture({ src, alt }: ElementProps['Picture']) {
  return <img src={src} alt={typeof alt === 'string' ? alt : ''} className="my-4 h-auto w-full object-cover" />;
}

export function Spacer({ size }: ElementProps['Spacer']) {
  const height = { small: 'h-4', medium: 'h-12', large: 'h-24' };
  return <div className={height[size]} aria-hidden="true" />;
}

const BACKGROUND = {
  surface: 'bg-surface',
  low: 'bg-surface-container-low',
  lowest: 'bg-surface-container-lowest',
};

export function FreeSection({ background, children }: { background: keyof typeof BACKGROUND; children: ReactNode }) {
  return (
    <section className={`relative w-full py-24 ${BACKGROUND[background]}`}>
      <div className={SHELL}>
        <div className="mx-auto max-w-7xl">{children}</div>
      </div>
    </section>
  );
}

export const COLUMNS = 'grid grid-cols-1 gap-8 md:grid-cols-2';

/** Élément posé directement sur la page : même marge que les sections. */
export function Bare({ children }: { children: ReactNode }) {
  return (
    <div className={SHELL}>
      <div className="mx-auto max-w-7xl">{children}</div>
    </div>
  );
}
