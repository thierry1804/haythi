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
