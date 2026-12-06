import type { PageContent } from '../../../src/content/types';

export type Node = { type: string; props: Record<string, unknown> & { id: string } };

/** Réglages et adresses : identiques dans toutes les langues. */
const KEPT = new Set(['id', 'href', 'src', 'image', 'icon', 'url', 'variant', 'tone', 'align', 'level', 'width', 'accent', 'glow', 'size', 'background']);

/** Un texte à traduire : une chaîne contenant des lettres, hors réglages. */
export const isText = (key: string, value: unknown): value is string =>
  typeof value === 'string' && !KEPT.has(key) && /\p{L}/u.test(value);

export function visit(nodes: Node[], fn: (node: Node) => void) {
  for (const node of nodes) {
    fn(node);
    for (const value of Object.values(node.props)) {
      if (Array.isArray(value)) visit(value as Node[], fn);
    }
  }
}

export function indexById(page: PageContent): Map<string, Node> {
  const map = new Map<string, Node>();
  visit(page.content as unknown as Node[], (node) => map.set(node.props.id, node));
  return map;
}

/** Textes de l'élément dans l'autre langue, par champ. */
export function sourceTexts(source: Map<string, Node>, type: string, id: string): Record<string, string> {
  const node = source.get(id);
  if (!node || node.type !== type) return {};
  return Object.fromEntries(Object.entries(node.props).filter(([key, value]) => isText(key, value))) as Record<string, string>;
}

/**
 * Structure de la langue source, avec les textes déjà traduits conservés
 * pour les éléments qui existent des deux côtés. Le menu, le contact et le pied de page ne bougent pas.
 */
export function mergeStructure(source: PageContent, target: PageContent): PageContent {
  const known = indexById(target);
  const content = structuredClone(source.content) as unknown as Node[];
  visit(content, (node) => {
    const mine = known.get(node.props.id);
    if (!mine || mine.type !== node.type) return;
    for (const [key, value] of Object.entries(mine.props)) {
      if (isText(key, value)) node.props[key] = value;
    }
  });
  return { ...target, content: content as unknown as PageContent['content'] };
}

/** Avancement : textes identiques à la source (probablement pas encore traduits). */
export function progress(source: PageContent, target: PageContent) {
  const origin = indexById(source);
  let total = 0;
  let same = 0;
  let missing = 0;
  visit(target.content as unknown as Node[], (node) => {
    const twin = origin.get(node.props.id);
    for (const [key, value] of Object.entries(node.props)) {
      if (!isText(key, value)) continue;
      total += 1;
      if (twin?.type === node.type && twin.props[key] === value) same += 1;
    }
  });
  const mine = indexById(target);
  for (const id of origin.keys()) if (!mine.has(id)) missing += 1;
  return { total, same, missing };
}

export type Job = { id: string; key: string; text: string };

/** Textes à envoyer : ceux encore identiques à la source, ou tous si `all`. */
export function pending(source: PageContent, target: PageContent, all: boolean): Job[] {
  const origin = indexById(source);
  const jobs: Job[] = [];
  visit(target.content as unknown as Node[], (node) => {
    const twin = origin.get(node.props.id);
    if (!twin || twin.type !== node.type) return;
    for (const [key, text] of Object.entries(twin.props)) {
      if (isText(key, text) && typeof node.props[key] === 'string' && (all || node.props[key] === text)) {
        jobs.push({ id: node.props.id, key, text });
      }
    }
  });
  return jobs;
}

/** Lots sous les limites du serveur (60 textes, 7000 caractères). */
export function chunks(jobs: Job[], maxItems = 50, maxChars = 6000): Job[][] {
  const out: Job[][] = [];
  let current: Job[] = [];
  let size = 0;
  for (const job of jobs) {
    if (current.length && (current.length >= maxItems || size + job.text.length > maxChars)) {
      out.push(current);
      current = [];
      size = 0;
    }
    current.push(job);
    size += job.text.length;
  }
  if (current.length) out.push(current);
  return out;
}

export const resultKey = (id: string, key: string) => `${id}\u0000${key}`;

export function applyTranslations(page: PageContent, results: Map<string, string>): PageContent {
  const content = structuredClone(page.content) as unknown as Node[];
  visit(content, (node) => {
    for (const key of Object.keys(node.props)) {
      const value = results.get(resultKey(node.props.id, key));
      if (value !== undefined) node.props[key] = value;
    }
  });
  return { ...page, content: content as unknown as PageContent['content'] };
}
