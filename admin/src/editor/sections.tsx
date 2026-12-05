import { createUsePuck, type Field } from '@puckeditor/core';
import { useCallback, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import HeroSection, { HeroActions, HeroBadge, HeroButton, HeroText, HeroTitle, TelemetryLine } from '../../../src/components/Hero';
import PortfolioSection, {
  PortfolioLabel, PortfolioTitle, ProjectBadge, ProjectCard, ProjectFooter, ProjectHeading,
  ProjectLink, ProjectStatus, ProjectTag, ProjectTags, ProjectText, Quote,
} from '../../../src/components/Portfolio';
import ProcessSection, { PhaseCard, ProcessTitle } from '../../../src/components/Process';
import ServicesSection, {
  CardBadge, CardText, CardTitle, Eyebrow, Metric, Point, PointList, SectionIntro, SectionTitle,
  ServiceCard, Tag, TagList,
} from '../../../src/components/Services';
import StatsSection, { StatCard } from '../../../src/components/Stats';
import MarqueeSection, { TechItem } from '../../../src/components/TechMarquee';
import { fallback } from '../../../src/content/page';
import { Position, type Slot } from '../../../src/content/slots';
import type { SectionProps } from '../../../src/content/types';
import ImageField from './ImageField';

type Type = keyof SectionProps;
type Node = { type: string; props: Record<string, unknown> };

/** Texte modifiable aussi par un clic dans l'aperçu. */
const typed = (label: string, type: 'text' | 'textarea' = 'text') =>
  ({ type, label, contentEditable: true }) as Field;
const text = (label: string): Field => ({ type: 'text', label });
const href = text('Lien (#section, /page, https:// ou mailto:)');
const select = (label: string, values: [string, string][]): Field => ({
  type: 'select',
  label,
  options: values.map(([value, name]) => ({ value, label: name })),
});
const image: Field = {
  type: 'custom',
  label: 'Image',
  render: ({ value, onChange }) => (
    <ImageField label="Image" value={(value as string) ?? ''} onChange={onChange} />
  ),
};

/** Éléments libres admis dans certaines zones des sections. */
const FREE = ['Heading', 'Paragraph', 'Button', 'TextLink', 'Picture', 'Spacer'];
const only = (...allow: Type[]) => ({ type: 'slot', allow }) as unknown as Field;
const withFree = (...allow: Type[]) => ({ type: 'slot', allow: [...allow, ...FREE] }) as unknown as Field;

/** Valeurs de départ d'un élément : le premier du même type dans le contenu livré. */
function sample(type: Type): Record<string, unknown> {
  const search = (nodes: Node[]): Node | undefined => {
    for (const node of nodes) {
      if (node.type === type) return node;
      for (const value of Object.values(node.props)) {
        const found = Array.isArray(value) ? search(value as Node[]) : undefined;
        if (found) return found;
      }
    }
  };
  return anonymous(search(fallback.FR.content as unknown as Node[])?.props ?? {});
}

/** Sans identifiants, à tous les niveaux : l'éditeur en attribue de nouveaux à chaque ajout. */
function anonymous({ id: _id, ...props }: Record<string, unknown>): Record<string, unknown> {
  for (const [name, value] of Object.entries(props)) {
    if (Array.isArray(value)) {
      props[name] = (value as Node[]).map((node) => ({ type: node.type, props: anonymous(node.props) }));
    }
  }
  return props;
}

const usePuckStore = createUsePuck();

type DragRef = ((node: Element | null) => void) | null;

/**
 * Élément d'une section : rang dans sa zone, comme le calcule le site, et état
 * « sélectionné » (la saisie sur place ne s'active qu'alors, voir SiteStyles).
 */
function Part({ id, dragRef, children }: { id: string; dragRef: DragRef; children: (ref: DragRef) => ReactNode }) {
  const [node, setNode] = useState<Element | null>(null);
  const ref = useCallback(
    (next: Element | null) => {
      dragRef?.(next);
      setNode(next);
    },
    [dragRef],
  );
  const selected = usePuckStore((s) => s.selectedItem?.props.id === id);
  useEffect(() => {
    node?.setAttribute('data-part', '');
    node?.toggleAttribute('data-selected', selected);
  }, [node, selected]);
  const index = usePuckStore((s) => s.getSelectorForId(id)?.index ?? 0);
  const total = usePuckStore((s) => {
    const slot = s.getSelectorForId(id)?.zone?.split(':')[1] ?? '';
    const list = s.getParentById(id)?.props?.[slot] ?? s.appState.data.content;
    return (list as unknown[]).length;
  });
  return <Position.Provider value={{ index, total }}>{children(ref)}</Position.Provider>;
}

type SlotComponent = ComponentType<{ className?: string; minEmptyHeight?: number; collisionAxis?: 'x' | 'y' }>;

/** Dans une rangée, on déplace horizontalement ; ailleurs l'éditeur déduit l'axe. */
const isRow = (className = '') => /(^| )flex( |$)/.test(className) && !className.includes('flex-col');

/** Chaque zone Puck devient la fonction « Slot » attendue par les composants du site. */
function adapt(fields: Record<string, Field>, props: Record<string, unknown>) {
  const out: Record<string, unknown> = { ...props };
  for (const [name, field] of Object.entries(fields)) {
    if ((field as { type: string }).type !== 'slot') continue;
    const Zone = props[name] as SlotComponent;
    const slot: Slot = (className) => (
      <Zone className={className} minEmptyHeight={32} collisionAxis={isRow(className) ? 'x' : undefined} />
    );
    out[name] = slot;
  }
  return out;
}

/** Section pleine largeur. */
function section(type: Type, label: string, View: unknown, fields: Record<string, Field>) {
  const Render = View as ComponentType<Record<string, unknown>>;
  return {
    label,
    fields,
    defaultProps: sample(type),
    render: (props: Record<string, unknown>) => <Render {...adapt(fields, props)} />,
  };
}

/** Texte d'un petit élément nouvellement ajouté (sinon copie du premier du site). */
const BLANK: Partial<Record<Type, object>> = {
  Tag: { name: 'NOUVEAU' },
  ProjectTag: { name: 'NOUVEAU' },
  TechItem: { name: 'NOUVEAU' },
  Point: { name: 'NOUVEAU' },
  ProjectBadge: { label: 'NOUVEAU' },
};

/** Élément d'une section : sa propre racine sert de poignée, sans habillage ajouté. */
function part(type: Type, label: string, View: unknown, fields: Record<string, Field>) {
  const Render = View as ComponentType<Record<string, unknown>>;
  return {
    label,
    fields,
    defaultProps: { ...sample(type), ...BLANK[type] },
    inline: true,
    render: ({ puck, id, ...props }: Record<string, unknown> & { id: string; puck: { dragRef: DragRef } }) => (
      <Part id={id} dragRef={puck.dragRef}>
        {(ref) => <Render {...adapt(fields, props)} rootRef={ref} />}
      </Part>
    ),
  };
}

/** Le bandeau ne défile pas dans l'éditeur : chaque technologie reste cliquable. */
function MarqueeEditor({ items }: { items: Slot }) {
  return <MarqueeSection>{items('flex flex-wrap items-center gap-y-4 px-8')}</MarqueeSection>;
}

export const sectionComponents = {
  HeroSection: section('HeroSection', 'Accueil', HeroSection, {
    main: withFree('HeroBadge', 'HeroTitle', 'HeroText', 'HeroActions'),
    telemetry: only('TelemetryLine'),
  }),
  HeroBadge: part('HeroBadge', 'Étiquette d’accueil', HeroBadge, { text: typed('Texte') }),
  HeroTitle: part('HeroTitle', 'Titre d’accueil', HeroTitle, {
    lead: typed('Titre'),
    accent: typed('Partie colorée'),
  }),
  HeroText: part('HeroText', 'Texte d’accueil', HeroText, { text: typed('Texte', 'textarea') }),
  HeroActions: part('HeroActions', 'Rangée de boutons', HeroActions, { buttons: only('HeroButton') }),
  HeroButton: part('HeroButton', 'Bouton d’accueil', HeroButton, {
    label: typed('Libellé'),
    href,
    variant: select('Style', [['solid', 'Plein'], ['outline', 'Contour']]),
  }),
  TelemetryLine: part('TelemetryLine', 'Indicateur', TelemetryLine, {
    text: typed('Texte'),
    tone: select('Couleur', [['plain', 'Blanc'], ['accent', 'Cyan']]),
  }),

  StatsSection: section('StatsSection', 'Chiffres clés', StatsSection, { items: only('StatCard') }),
  StatCard: part('StatCard', 'Chiffre', StatCard, {
    value: typed('Valeur'),
    label: typed('Libellé'),
    status: typed('Statut'),
    icon: text('Icône (Material Symbols)'),
  }),

  ServicesSection: section('ServicesSection', 'Services', ServicesSection, {
    header: withFree('Eyebrow', 'SectionTitle', 'SectionIntro'),
    cards: only('ServiceCard'),
  }),
  Eyebrow: part('Eyebrow', 'Surtitre', Eyebrow, { text: typed('Texte') }),
  SectionTitle: part('SectionTitle', 'Titre de section', SectionTitle, { text: typed('Texte') }),
  SectionIntro: part('SectionIntro', 'Introduction', SectionIntro, { text: typed('Texte', 'textarea') }),
  ServiceCard: part('ServiceCard', 'Carte de service', ServiceCard, {
    width: select('Largeur', [['wide', 'Large'], ['narrow', 'Étroite']]),
    accent: select('Couleur', [['tertiary', 'Cyan'], ['primary', 'Pêche']]),
    icon: text('Icône (Material Symbols)'),
    glow: select('Dégradé de fond', [['no', 'Non'], ['yes', 'Oui']]),
    body: withFree('CardTitle', 'CardText', 'TagList', 'CardBadge', 'Metric', 'PointList'),
  }),
  CardTitle: part('CardTitle', 'Titre de carte', CardTitle, { text: typed('Texte') }),
  CardText: part('CardText', 'Texte de carte', CardText, { text: typed('Texte', 'textarea') }),
  TagList: part('TagList', 'Liste d’étiquettes', TagList, { tags: only('Tag') }),
  Tag: part('Tag', 'Étiquette', Tag, { name: typed('Texte') }),
  CardBadge: part('CardBadge', 'Mention de carte', CardBadge, { text: typed('Texte') }),
  Metric: part('Metric', 'Jauge', Metric, {
    label: typed('Libellé'),
    value: { type: 'number', label: 'Valeur (%)', min: 0, max: 100 },
  }),
  PointList: part('PointList', 'Liste à puces', PointList, { points: only('Point') }),
  Point: part('Point', 'Puce', Point, { name: typed('Texte') }),

  MarqueeSection: section('MarqueeSection', 'Bandeau technologies', MarqueeEditor, { items: only('TechItem') }),
  TechItem: part('TechItem', 'Technologie', TechItem, { name: typed('Nom') }),

  ProcessSection: section('ProcessSection', 'Méthodologie', ProcessSection, {
    header: withFree('ProcessTitle'),
    phases: only('PhaseCard'),
  }),
  ProcessTitle: part('ProcessTitle', 'Titre de méthodologie', ProcessTitle, {
    title: typed('Titre'),
    accent: typed('Suffixe coloré'),
  }),
  PhaseCard: part('PhaseCard', 'Phase', PhaseCard, {
    title: typed('Titre'),
    desc: typed('Description', 'textarea'),
    tone: select('Style', [['accent', 'Cyan'], ['primary', 'Pêche'], ['muted', 'Atténué']]),
  }),

  PortfolioSection: section('PortfolioSection', 'Projets', PortfolioSection, {
    header: withFree('PortfolioTitle', 'PortfolioLabel'),
    projects: only('ProjectCard'),
    after: withFree('Quote'),
  }),
  PortfolioTitle: part('PortfolioTitle', 'Titre des projets', PortfolioTitle, { text: typed('Texte') }),
  PortfolioLabel: part('PortfolioLabel', 'Mention à droite', PortfolioLabel, { text: typed('Texte') }),
  ProjectCard: part('ProjectCard', 'Carte projet', ProjectCard, {
    image,
    alt: text('Description de l’image'),
    tone: select('Couleur', [['primary', 'Pêche'], ['tertiary', 'Cyan']]),
    badges: only('ProjectBadge'),
    body: withFree('ProjectHeading', 'ProjectText', 'ProjectTags', 'ProjectFooter'),
  }),
  ProjectBadge: part('ProjectBadge', 'Badge', ProjectBadge, { label: typed('Texte') }),
  ProjectHeading: part('ProjectHeading', 'Nom du projet', ProjectHeading, {
    title: typed('Nom'),
    timestamp: typed('Date'),
  }),
  ProjectText: part('ProjectText', 'Description du projet', ProjectText, { text: typed('Texte', 'textarea') }),
  ProjectTags: part('ProjectTags', 'Mots-clés', ProjectTags, { tags: only('ProjectTag') }),
  ProjectTag: part('ProjectTag', 'Mot-clé', ProjectTag, { name: typed('Texte') }),
  ProjectFooter: part('ProjectFooter', 'Pied de carte', ProjectFooter, {
    items: only('ProjectStatus', 'ProjectLink'),
  }),
  ProjectStatus: part('ProjectStatus', 'Statut', ProjectStatus, { text: typed('Texte') }),
  ProjectLink: part('ProjectLink', 'Lien du projet', ProjectLink, { label: typed('Libellé'), href }),
  Quote: part('Quote', 'Citation', Quote, { label: typed('Étiquette'), text: typed('Citation', 'textarea') }),
};

const group = (title: string, components: Type[]) => ({ title, components, defaultExpanded: false });

export const sectionCategories = {
  sections: {
    title: 'Sections du site',
    components: ['HeroSection', 'StatsSection', 'ServicesSection', 'MarqueeSection', 'ProcessSection', 'PortfolioSection'],
  },
  hero: group('Éléments · Accueil', ['HeroBadge', 'HeroTitle', 'HeroText', 'HeroActions', 'HeroButton', 'TelemetryLine']),
  stats: group('Éléments · Chiffres', ['StatCard']),
  services: group('Éléments · Services', [
    'Eyebrow', 'SectionTitle', 'SectionIntro', 'ServiceCard', 'CardTitle', 'CardText', 'TagList', 'Tag',
    'CardBadge', 'Metric', 'PointList', 'Point',
  ]),
  marquee: group('Éléments · Bandeau', ['TechItem']),
  process: group('Éléments · Méthodologie', ['ProcessTitle', 'PhaseCard']),
  portfolio: group('Éléments · Projets', [
    'PortfolioTitle', 'PortfolioLabel', 'ProjectCard', 'ProjectBadge', 'ProjectHeading', 'ProjectText',
    'ProjectTags', 'ProjectTag', 'ProjectFooter', 'ProjectStatus', 'ProjectLink', 'Quote',
  ]),
};
