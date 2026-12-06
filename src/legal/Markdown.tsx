import { Fragment, type ReactNode } from 'react';
import { parseMarkdown, type Block, type Inline } from './parse';

function renderInline(nodes: Inline[]): ReactNode {
  return nodes.map((n, i) => {
    switch (n.t) {
      case 'text':
        return <Fragment key={i}>{n.v}</Fragment>;
      case 'strong':
        return <strong key={i}>{renderInline(n.c)}</strong>;
      case 'em':
        return <em key={i}>{renderInline(n.c)}</em>;
      case 'br':
        return <br key={i} />;
      case 'link': {
        const external = /^https?:/i.test(n.href);
        return (
          <a key={i} href={n.href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
            {renderInline(n.c)}
          </a>
        );
      }
    }
  });
}

function renderBlock(b: Block, i: number): ReactNode {
  switch (b.t) {
    case 'h': {
      const H = `h${b.level}` as 'h2' | 'h3' | 'h4';
      return <H key={i}>{renderInline(b.c)}</H>;
    }
    case 'p':
      return <p key={i}>{renderInline(b.c)}</p>;
    case 'ul':
    case 'ol': {
      const L = b.t;
      return (
        <L key={i}>
          {b.items.map((it, j) => (
            <li key={j}>{renderInline(it)}</li>
          ))}
        </L>
      );
    }
    case 'hr':
      return <hr key={i} />;
  }
}

/** Rendu React sûr : aucun HTML brut, tout texte est échappé par React. */
export default function Markdown({ source }: { source: string }) {
  return <>{parseMarkdown(source).map(renderBlock)}</>;
}
