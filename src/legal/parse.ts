/**
 * Mini-parseur Markdown restreint pour les pages légales.
 * Produit un arbre (jamais de HTML) : le rendu React échappe tout. Sont reconnus :
 * titres (# ## ###), paragraphes, listes (- / 1.), séparateur (---), gras (**), italique (*),
 * liens [texte](url) en http(s), mailto, tel, chemin relatif ou ancre ; \ échappe un caractère.
 */

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'strong'; c: Inline[] }
  | { t: 'em'; c: Inline[] }
  | { t: 'link'; href: string; c: Inline[] }
  | { t: 'br' };

export type Block =
  | { t: 'h'; level: 2 | 3 | 4; c: Inline[] }
  | { t: 'p'; c: Inline[] }
  | { t: 'ul' | 'ol'; items: Inline[][] }
  | { t: 'hr' };

const ESCAPABLE = '\\*[]()#-_`<>{}!.+';
const MAX_DEPTH = 6;

/** Adresse de lien acceptée, sinon null (javascript:, data:, etc. refusés). */
export function safeHref(raw: string): string | null {
  const href = raw.trim();
  // eslint-disable-next-line no-control-regex
  if (!href || /[\u0000-\u001F\u007F\s<>"'`]/.test(href)) return null;
  if (/^(https?:\/\/|mailto:|tel:)[^\s]+$/i.test(href)) return href;
  if (/^(\/(?!\/)|#)[^\s]*$/.test(href)) return href;
  return null;
}

function pushText(out: Inline[], v: string) {
  if (!v) return;
  const last = out[out.length - 1];
  if (last && last.t === 'text') last.v += v;
  else out.push({ t: 'text', v });
}

export function parseInline(s: string, depth = 0): Inline[] {
  const out: Inline[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '\\' && i + 1 < s.length && ESCAPABLE.includes(s[i + 1])) {
      pushText(out, s[i + 1]);
      i += 2;
      continue;
    }
    if (depth < MAX_DEPTH && ch === '*') {
      const strong = s.startsWith('**', i);
      const mark = strong ? '**' : '*';
      const end = findClose(s, mark, i + mark.length);
      if (end > i + mark.length) {
        const c = parseInline(s.slice(i + mark.length, end), depth + 1);
        out.push(strong ? { t: 'strong', c } : { t: 'em', c });
        i = end + mark.length;
        continue;
      }
    }
    if (depth < MAX_DEPTH && ch === '[') {
      const close = findClose(s, ']', i + 1);
      if (close > 0 && s[close + 1] === '(') {
        const paren = findClose(s, ')', close + 2);
        if (paren > 0) {
          const href = safeHref(s.slice(close + 2, paren).replace(/\\([()])/g, '$1'));
          const c = parseInline(s.slice(i + 1, close), depth + 1);
          if (href) out.push({ t: 'link', href, c });
          else out.push(...c);
          i = paren + 1;
          continue;
        }
      }
    }
    pushText(out, ch);
    i += 1;
  }
  return out;
}

/** Position de la prochaine occurrence non échappée de `mark`, ou -1. */
function findClose(s: string, mark: string, from: number): number {
  // Fenêtre bornée : une entrée hostile (milliers de marqueurs non fermés) reste rapide.
  const stop = Math.min(s.length, from + 3000);
  let i = from;
  while ((i = s.indexOf(mark, i)) !== -1 && i < stop) {
    let slashes = 0;
    while (i - 1 - slashes >= from && s[i - 1 - slashes] === '\\') slashes++;
    if (slashes % 2 === 0) return i;
    i += 1;
  }
  return -1;
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: { t: 'ul' | 'ol'; items: string[] } | null = null;

  const flushPara = () => {
    if (para.length) blocks.push({ t: 'p', c: parseInline(para.join(' ')) });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push({ t: list.t, items: list.items.map((x) => parseInline(x)) });
    list = null;
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flushPara();
      flushList();
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      flushPara();
      flushList();
      blocks.push({ t: 'h', level: (heading[1].length + 1) as 2 | 3 | 4, c: parseInline(heading[2].trim()) });
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      flushPara();
      flushList();
      blocks.push({ t: 'hr' });
      continue;
    }
    const item = /^\s*([-*+]|\d+[.)])\s+(.+)$/.exec(line);
    if (item) {
      flushPara();
      const kind = /\d/.test(item[1]) ? 'ol' : 'ul';
      if (list && list.t !== kind) flushList();
      list ??= { t: kind, items: [] };
      list.items.push(item[2].trim());
      continue;
    }
    if (list && /^\s+\S/.test(raw)) {
      list.items[list.items.length - 1] += ` ${line.trim()}`;
      continue;
    }
    flushList();
    para.push(line.trim());
  }
  flushPara();
  flushList();
  return blocks;
}
