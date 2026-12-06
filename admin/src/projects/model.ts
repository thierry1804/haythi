/**
 * Modèle de la page Projets : lecture et écriture des ProjectCard de la
 * PortfolioSection, dans les deux langues, sans toucher à ce que l'éditeur
 * visuel y a mis d'autre (éléments libres, ids existants).
 */
import { fallback } from '../../../src/content/page';

export type Lang = 'FR' | 'EN';
export const LANGS: Lang[] = ['FR', 'EN'];

export type Node = { type: string; props: { id: string; [key: string]: any } };
export type Page = { root: any; content: Node[] };
export type Pages = Record<Lang, Page>;

export const MAX_PROJECTS = 24;
export const MAX_BADGES = 4;
export const MAX_TAGS = 40;
/** Image utilisée tant qu'aucune n'est choisie : le schéma exige une adresse. */
export const PLACEHOLDER_IMAGE = '/mark.webp';

const LINE = 200;
const TEXT = 2000;
const URL_MAX = 1000;

export type View = {
  id: string;
  image: string;
  alt: string;
  tone: 'primary' | 'tertiary';
  badges: string[];
  title: string;
  timestamp: string;
  text: string;
  tags: string[];
  status: string;
  linkLabel: string;
  href: string;
};

// ---------------------------------------------------------------- lecture

export const sectionOf = (page: Page): Node | undefined => page.content.find((b) => b.type === 'PortfolioSection');
export const cardsOf = (page: Page): Node[] => (sectionOf(page)?.props.projects as Node[] | undefined) ?? [];

const part = (card: Node, type: string): Node | undefined => (card.props.body as Node[]).find((n) => n.type === type);

function footerItem(card: Node, type: string): Node | undefined {
  const footer = part(card, 'ProjectFooter');
  return (footer?.props.items as Node[] | undefined)?.find((n) => n.type === type);
}

export function read(card: Node): View {
  const heading = part(card, 'ProjectHeading')?.props;
  const link = footerItem(card, 'ProjectLink')?.props;
  return {
    id: card.props.id,
    image: card.props.image ?? '',
    alt: card.props.alt ?? '',
    tone: card.props.tone === 'tertiary' ? 'tertiary' : 'primary',
    badges: ((card.props.badges as Node[]) ?? []).map((b) => b.props.label ?? ''),
    title: heading?.title ?? '',
    timestamp: heading?.timestamp ?? '',
    text: part(card, 'ProjectText')?.props.text ?? '',
    tags: ((part(card, 'ProjectTags')?.props.tags as Node[]) ?? []).map((t) => t.props.name ?? ''),
    status: footerItem(card, 'ProjectStatus')?.props.text ?? '',
    linkLabel: link?.label ?? '',
    href: link?.href ?? '',
  };
}

// --------------------------------------------------------------- écriture

const ORDER = ['ProjectHeading', 'ProjectText', 'ProjectTags', 'ProjectFooter'];

function listOf(items: Node[], texts: string[], type: string, key: string, base: string): Node[] {
  const used = new Set<string>();
  return texts.map((value, i) => {
    const old = items[i];
    if (old && !used.has(old.props.id)) {
      used.add(old.props.id);
      return { ...old, props: { ...old.props, [key]: value } };
    }
    let id = `${base}${i}`;
    for (let n = 2; used.has(id) || items.some((it) => it.props.id === id); n++) id = `${base}${i}-${n}`;
    used.add(id);
    return { type, props: { id, [key]: value } };
  });
}

/** Retourne le sous-élément de type `type` (créé à sa place s'il manque) mis à jour. */
function ensure(body: Node[], type: string, make: () => Node, edit: (n: Node) => Node): Node[] {
  const at = body.findIndex((n) => n.type === type);
  if (at >= 0) return body.map((n, i) => (i === at ? edit(n) : n));
  const created = edit(make());
  const rank = ORDER.indexOf(type);
  const next = body.findIndex((n) => ORDER.indexOf(n.type) > rank);
  return next < 0 ? [...body, created] : [...body.slice(0, next), created, ...body.slice(next)];
}

/** Applique les champs modifiés à la carte, sans toucher au reste. */
export function patch(card: Node, change: Partial<Omit<View, 'id'>>): Node {
  const id = card.props.id;
  let props = { ...card.props };
  let body = [...(card.props.body as Node[])];
  if (change.image !== undefined) props.image = change.image;
  if (change.alt !== undefined) props.alt = change.alt;
  if (change.tone !== undefined) props.tone = change.tone;
  if (change.badges !== undefined) {
    props.badges = listOf(props.badges ?? [], change.badges, 'ProjectBadge', 'label', `${id}-badge`);
  }
  if (change.title !== undefined || change.timestamp !== undefined) {
    body = ensure(
      body,
      'ProjectHeading',
      () => ({ type: 'ProjectHeading', props: { id: `${id}-heading`, title: '', timestamp: '' } }),
      (n) => ({
        ...n,
        props: {
          ...n.props,
          ...(change.title !== undefined && { title: change.title }),
          ...(change.timestamp !== undefined && { timestamp: change.timestamp }),
        },
      }),
    );
  }
  if (change.text !== undefined) {
    body = ensure(
      body,
      'ProjectText',
      () => ({ type: 'ProjectText', props: { id: `${id}-text`, text: '' } }),
      (n) => ({ ...n, props: { ...n.props, text: change.text } }),
    );
  }
  if (change.tags !== undefined) {
    body = ensure(
      body,
      'ProjectTags',
      () => ({ type: 'ProjectTags', props: { id: `${id}-tags`, tags: [] } }),
      (n) => ({ ...n, props: { ...n.props, tags: listOf(n.props.tags, change.tags!, 'ProjectTag', 'name', `${id}-tag`) } }),
    );
  }
  if (change.status !== undefined || change.linkLabel !== undefined || change.href !== undefined) {
    body = ensure(
      body,
      'ProjectFooter',
      () => ({ type: 'ProjectFooter', props: { id: `${id}-footer`, items: [] } }),
      (footer) => {
        let items = [...(footer.props.items as Node[])];
        const upsert = (type: string, fresh: Node, edit: Partial<Node['props']>) => {
          const at = items.findIndex((n) => n.type === type);
          if (at >= 0) items = items.map((n, i) => (i === at ? { ...n, props: { ...n.props, ...edit } } : n));
          else items = type === 'ProjectStatus' ? [{ ...fresh, props: { ...fresh.props, ...edit } }, ...items] : [...items, { ...fresh, props: { ...fresh.props, ...edit } }];
        };
        if (change.status !== undefined) {
          upsert('ProjectStatus', { type: 'ProjectStatus', props: { id: `${id}-status`, text: '' } }, { text: change.status });
        }
        if (change.linkLabel !== undefined || change.href !== undefined) {
          upsert(
            'ProjectLink',
            { type: 'ProjectLink', props: { id: `${id}-link`, label: '', href: '' } },
            {
              ...(change.linkLabel !== undefined && { label: change.linkLabel }),
              ...(change.href !== undefined && { href: change.href }),
            },
          );
        }
        return { ...footer, props: { ...footer.props, items } };
      },
    );
  }
  props = { ...props, body };
  return { ...card, props };
}

/** Réécrit tous les ids d'une carte (copie) : `<ancien>-x` devient `<nouveau>-x`. */
function reId(node: unknown, from: string, to: string, salt: string): unknown {
  if (Array.isArray(node)) return node.map((n) => reId(n, from, to, salt));
  if (node && typeof node === 'object') {
    return Object.fromEntries(
      Object.entries(node).map(([k, v]) => {
        if (k === 'id' && typeof v === 'string') {
          return [k, v === from ? to : v.startsWith(`${from}-`) ? `${to}${v.slice(from.length)}` : `${to}-${salt}-${v}`];
        }
        return [k, reId(v, from, to, salt)];
      }),
    );
  }
  return node;
}

export function cloneCard(card: Node, newId: string): Node {
  return reId(JSON.parse(JSON.stringify(card)), card.props.id, newId, 'x') as Node;
}

export function blankCard(id: string, lang: Lang, like?: View): Node {
  const t = lang === 'FR' ? { title: 'Nouveau projet', alt: 'Nouveau projet' } : { title: 'New project', alt: 'New project' };
  const base: Node = {
    type: 'ProjectCard',
    props: { id, image: PLACEHOLDER_IMAGE, alt: t.alt, tone: 'primary', badges: [], body: [] },
  };
  return patch(base, {
    title: t.title,
    timestamp: like?.timestamp ?? '',
    text: '',
    tags: [],
    status: like?.status ?? 'ACTIVE_NODE',
    linkLabel: like?.linkLabel ?? 'INIT_CONTACT',
    href: '#contact',
  });
}

// ------------------------------------------------------- opérations de page

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

/** Applique `edit` à la liste des cartes de chaque langue (la section doit exister). */
function mapCards(pages: Pages, edit: (cards: Node[], lang: Lang) => Node[]): Pages {
  const out = {} as Pages;
  for (const lang of LANGS) {
    const page = clone(pages[lang]);
    const section = sectionOf(page);
    if (section) section.props.projects = edit(section.props.projects as Node[], lang);
    out[lang] = page;
  }
  return out;
}

export function allIds(pages: Pages): Set<string> {
  const ids = new Set<string>();
  const walk = (n: unknown) => {
    if (Array.isArray(n)) n.forEach(walk);
    else if (n && typeof n === 'object') {
      for (const [k, v] of Object.entries(n)) {
        if (k === 'id' && typeof v === 'string') ids.add(v);
        else walk(v);
      }
    }
  };
  LANGS.forEach((l) => walk(pages[l].content));
  return ids;
}

export function newId(pages: Pages): string {
  const taken = allIds(pages);
  const prefix = sectionOf(pages.FR)?.props.id ?? sectionOf(pages.EN)?.props.id ?? 'Portfolio-1';
  for (;;) {
    const id = `${prefix}-p${Math.random().toString(36).slice(2, 7)}`;
    if (!taken.has(id)) return id;
  }
}

/** Ids dans l'ordre d'affichage : ordre FR, puis ceux qui n'existent qu'en EN. */
export function orderedIds(pages: Pages): string[] {
  const ids = cardsOf(pages.FR).map((c) => c.props.id);
  for (const c of cardsOf(pages.EN)) if (!ids.includes(c.props.id)) ids.push(c.props.id);
  return ids;
}

export const patchProject = (pages: Pages, id: string, edit: (card: Node, lang: Lang) => Node): Pages =>
  mapCards(pages, (cards, lang) => cards.map((c) => (c.props.id === id ? edit(c, lang) : c)));

export function patchShared(pages: Pages, id: string, change: Partial<Pick<View, 'image' | 'tone' | 'timestamp' | 'href'>>): Pages {
  return patchProject(pages, id, (c) => patch(c, change));
}

export function reorder(pages: Pages, ids: string[]): Pages {
  const rank = (id: string) => (ids.includes(id) ? ids.indexOf(id) : ids.length);
  return mapCards(pages, (cards) => [...cards].sort((a, b) => rank(a.props.id) - rank(b.props.id)));
}

export function move(pages: Pages, id: string, to: number): Pages {
  const ids = orderedIds(pages);
  const from = ids.indexOf(id);
  if (from < 0 || to < 0 || to >= ids.length || from === to) return pages;
  ids.splice(to, 0, ...ids.splice(from, 1));
  return reorder(pages, ids);
}

export function addProject(pages: Pages): { pages: Pages; id: string } {
  const id = newId(pages);
  const like = cardsOf(pages.FR)[0] ?? cardsOf(pages.EN)[0];
  return {
    id,
    pages: mapCards(pages, (cards, lang) => [...cards, blankCard(id, lang, like ? read(like) : undefined)]),
  };
}

export function duplicateProject(pages: Pages, id: string): { pages: Pages; id: string } {
  const copy = newId(pages);
  return {
    id: copy,
    pages: mapCards(pages, (cards, lang) => {
      const at = cards.findIndex((c) => c.props.id === id);
      if (at < 0) return cards;
      const dup = cloneCard(cards[at], copy);
      const v = read(dup);
      const next = patch(dup, { title: `${v.title} ${lang === 'FR' ? '(copie)' : '(copy)'}`.slice(0, LINE) });
      return [...cards.slice(0, at + 1), next, ...cards.slice(at + 1)];
    }),
  };
}

export const removeProject = (pages: Pages, id: string): Pages =>
  mapCards(pages, (cards) => cards.filter((c) => c.props.id !== id));

/** Crée dans `to` l'équivalent d'un projet qui n'existe que dans l'autre langue. */
export function mirrorProject(pages: Pages, id: string, to: Lang): Pages {
  const from: Lang = to === 'FR' ? 'EN' : 'FR';
  const src = cardsOf(pages[from]).find((c) => c.props.id === id);
  if (!src) return pages;
  const out = clone(pages);
  const section = sectionOf(out[to]);
  if (!section) return pages;
  (section.props.projects as Node[]).push(clone(src));
  return reorder(out, orderedIds(pages));
}

/** Section Portfolio d'une langue, à partir du contenu livré avec le site (sans projets). */
export function createSection(page: Page, lang: Lang): Page {
  const def = (fallback[lang].content as unknown as Node[]).find((b) => b.type === 'PortfolioSection');
  const out = clone(page);
  if (!def || sectionOf(out)) return out;
  const section = clone(def);
  section.props.projects = [];
  const taken = new Set<string>();
  const walk = (n: unknown) => {
    if (Array.isArray(n)) n.forEach(walk);
    else if (n && typeof n === 'object') for (const [k, v] of Object.entries(n)) k === 'id' ? taken.add(String(v)) : walk(v);
  };
  walk(out.content);
  if (taken.has(section.props.id)) {
    const suffix = Math.random().toString(36).slice(2, 6);
    return { ...out, content: [...out.content, reId(section, section.props.id, `${section.props.id}-${suffix}`, suffix) as Node] };
  }
  return { ...out, content: [...out.content, section] };
}

// ------------------------------------------------------------- validation

export const isWebUrl = (v: string) => v.length <= URL_MAX && (/^https:\/\/\S+$/.test(v) || /^\/(?!\/)[^\s\\]*$/.test(v));
export const isLink = (v: string) =>
  v.length <= URL_MAX &&
  (/^https:\/\/\S+$/.test(v) ||
    /^\/(?!\/)[^\s\\]*$/.test(v) ||
    /^#[A-Za-z][\w-]*$/.test(v) ||
    /^mailto:[^\s@<>"?]+@[^\s@<>"?]+(\?[^\s<>"]*)?$/.test(v));

export type Errors = Partial<Record<'image' | 'href' | 'title' | 'text' | 'alt' | 'timestamp' | 'status' | 'linkLabel' | 'badges' | 'tags', string>>;

export function validate(v: View): Errors {
  const e: Errors = {};
  if (!isWebUrl(v.image)) e.image = 'Adresse invalide : https://… ou /chemin (une image est obligatoire).';
  if (!v.href) e.href = 'Lien obligatoire (https://, /, #section ou mailto:).';
  else if (!isLink(v.href)) e.href = 'Lien invalide : https://…, /chemin, #section ou mailto:adresse.';
  if (v.title.length > LINE) e.title = `Titre trop long (${LINE} caractères au plus).`;
  if (v.text.length > TEXT) e.text = `Description trop longue (${TEXT} caractères au plus).`;
  if (v.alt.length > LINE) e.alt = `Texte alternatif trop long (${LINE} caractères au plus).`;
  if (v.timestamp.length > LINE) e.timestamp = `Date trop longue (${LINE} caractères au plus).`;
  if (v.status.length > LINE) e.status = `Statut trop long (${LINE} caractères au plus).`;
  if (v.linkLabel.length > LINE) e.linkLabel = `Libellé trop long (${LINE} caractères au plus).`;
  if (v.badges.length > MAX_BADGES) e.badges = `${MAX_BADGES} étiquettes au plus.`;
  else if (v.badges.some((b) => b.length > LINE)) e.badges = `Étiquette trop longue (${LINE} caractères au plus).`;
  if (v.tags.length > MAX_TAGS) e.tags = `${MAX_TAGS} mots-clés au plus.`;
  else if (v.tags.some((b) => b.length > LINE)) e.tags = `Mot-clé trop long (${LINE} caractères au plus).`;
  return e;
}

export const LIMITS = { LINE, TEXT };

/** Erreurs de tous les projets : { id: { FR?: Errors, EN?: Errors } } (seulement ceux qui en ont). */
export function validateAll(pages: Pages): Record<string, Partial<Record<Lang, Errors>>> {
  const out: Record<string, Partial<Record<Lang, Errors>>> = {};
  for (const lang of LANGS) {
    for (const card of cardsOf(pages[lang])) {
      const errors = validate(read(card));
      if (Object.keys(errors).length) (out[card.props.id] ??= {})[lang] = errors;
    }
  }
  return out;
}
