import type { Config, Field } from '@puckeditor/core';
import type { ReactNode } from 'react';
import { chromeOf, fallback } from '../../../src/content/page';
import type { Block, Chrome } from '../../../src/content/types';
import Contact from '../../../src/components/Contact';
import Footer from '../../../src/components/Footer';
import Header from '../../../src/components/Header';
import Hero from '../../../src/components/Hero';
import Portfolio from '../../../src/components/Portfolio';
import Process from '../../../src/components/Process';
import Services from '../../../src/components/Services';
import Stats from '../../../src/components/Stats';
import TechMarquee from '../../../src/components/TechMarquee';
import { useI18n } from '../../../src/i18n';
import { elementComponents } from './elements';
import ImageField from './ImageField';

const text = (label: string): Field => ({ type: 'text', label });
const area = (label: string): Field => ({ type: 'textarea', label });
/** Textes des sections, modifiables aussi par un clic dans l'aperçu. */
const typed = (field: Field) => ({ ...field, contentEditable: true }) as Field;

const image = (label: string): Field => ({
  type: 'custom',
  label,
  render: ({ value, onChange }) => (
    <ImageField label={label} value={(value as string) ?? ''} onChange={onChange} />
  ),
});

function list(label: string, fields: Record<string, Field>, item: object, max: number): Field {
  const first = Object.keys(fields)[0];
  return {
    type: 'array',
    label,
    max,
    arrayFields: fields,
    defaultItemProps: item,
    getItemSummary: (value: Record<string, string>) => value[first] || label,
  } as Field;
}

const names = (label: string) => list(label, { name: text('Texte') }, { name: 'NOUVEAU' }, 30);

function options(label: string, values: [string, string][]): Field {
  return { type: 'select', label, options: values.map(([value, name]) => ({ value, label: name })) };
}

function defaultsFor(type: Block['type']) {
  const { id: _id, ...props } = fallback.FR.content.find((b) => b.type === type)!.props;
  return props;
}

function section(
  type: Block['type'],
  label: string,
  Component: (props: never) => JSX.Element,
  fields: Record<string, Field>,
) {
  const Render = Component as unknown as (props: object) => JSX.Element;
  return {
    label,
    fields,
    defaultProps: defaultsFor(type),
    render: (props: object) => <Render {...props} />,
  };
}

const group = (label: string, objectFields: Record<string, Field>) =>
  ({ type: 'object', label, objectFields }) as Field;

const links = (label: string) =>
  list(
    label,
    { label: text('Libellé'), href: text('Lien (#section, /page, https:// ou mailto:)') },
    { label: 'LIEN', href: '#home' },
    8,
  );

/** Aperçu inerte : ni les liens ni le formulaire ne doivent agir dans l'éditeur. */
function Inert({ children }: { children: ReactNode }) {
  return (
    <div
      style={{ pointerEvents: 'none' }}
      onClickCapture={(e) => e.preventDefault()}
      onSubmitCapture={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {children}
    </div>
  );
}

function PagePreview({ children, ...props }: Partial<Chrome> & { children: ReactNode }) {
  const { header, contact, footer } = chromeOf(props, useI18n().lang);
  return (
    <div className="min-h-screen bg-surface text-on-surface">
      <Inert>
        <Header {...header} />
      </Inert>
      <main>
        {children}
        <Inert>
          <Contact {...contact} />
        </Inert>
      </main>
      <Inert>
        <Footer {...footer} />
      </Inert>
    </div>
  );
}

/** Zones fixes, réglées dans le panneau de la page (aucune section sélectionnée). */
const root = {
  fields: {
    header: group('Menu', {
      brand: text('Nom affiché'),
      links: links('Liens du menu'),
      ctaLabel: text('Bouton : libellé'),
      ctaHref: text('Bouton : lien'),
      terminalLabel: text('Icône terminal : libellé accessible'),
    }),
    contact: group('Contact', {
      titleLead: text('Titre'),
      titleAccent: text('Titre (partie colorée)'),
      intro: area('Introduction'),
      email: text('E-mail'),
      phone: text('Téléphone'),
      location: text('Lieu'),
      terminalTitle: text('Terminal : titre'),
      terminalLines: list(
        'Terminal : lignes',
        {
          text: text('Texte'),
          tone: options('Style', [['plain', 'Normal'], ['dim', 'Atténué'], ['accent', 'Cyan'], ['strong', 'Clair']]),
        },
        { text: 'STATUS: OK', tone: 'strong' },
        8,
      ),
      nameLabel: text('Nom : libellé'),
      namePlaceholder: text('Nom : indication'),
      companyLabel: text('Entreprise : libellé'),
      companyPlaceholder: text('Entreprise : indication'),
      emailLabel: text('E-mail : libellé'),
      emailPlaceholder: text('E-mail : indication'),
      subjectLabel: text('Sujet : libellé'),
      subjectPlaceholder: text('Sujet : choix vide'),
      subjectWebDev: text('Sujet 1 (développement web)'),
      subjectArchitecture: text('Sujet 2 (architecture)'),
      subjectManagement: text('Sujet 3 (management)'),
      subjectConsulting: text('Sujet 4 (conseil)'),
      subjectTraining: text('Sujet 5 (formation)'),
      messageLabel: text('Message : libellé'),
      messagePlaceholder: text('Message : indication'),
      submitLabel: text('Bouton d’envoi'),
    }),
    footer: group('Pied de page', {
      brand: text('Nom affiché'),
      tagline: text('Signature'),
      copyright: text('Mention après « © année »'),
      links: links('Liens'),
    }),
  },
  render: PagePreview,
};

export const config = {
  root,
  categories: {
    elements: {
      title: 'Éléments',
      components: ['FreeSection', 'Columns', 'Heading', 'Paragraph', 'Button', 'TextLink', 'Picture', 'Spacer'],
    },
    sections: {
      title: 'Sections du site',
      components: ['Hero', 'Stats', 'Services', 'TechMarquee', 'Process', 'Portfolio'],
    },
  },
  components: {
    ...elementComponents,
    Hero: section('Hero', 'Accueil', Hero, {
      badge: typed(text('Étiquette')),
      titleLead: typed(text('Titre')),
      titleAccent: typed(text('Titre (partie colorée)')),
      body: typed(area('Texte')),
      ctaPrimary: typed(text('Bouton principal')),
      ctaSecondary: typed(text('Bouton secondaire')),
      telemetry: list('Indicateurs', { text: text('Ligne') }, { text: 'METRIC: 0' }, 8),
      highlight: typed(text('Indicateur mis en avant')),
    }),
    Stats: section('Stats', 'Chiffres clés', Stats, {
      items: list(
        'Chiffres',
        { label: text('Libellé'), value: text('Valeur'), status: text('Statut'), icon: text('Icône (Material Symbols)') },
        { label: 'LABEL', value: '0', status: 'ACTIVE', icon: 'insights' },
        6,
      ),
    }),
    Services: section('Services', 'Services', Services, {
      eyebrow: typed(text('Étiquette')),
      title: typed(text('Titre')),
      intro: typed(area('Introduction')),
      webTitle: typed(text('Carte 1 : titre')),
      webText: typed(area('Carte 1 : texte')),
      webTags: names('Carte 1 : technologies'),
      auditTitle: typed(text('Carte 2 : titre')),
      auditText: typed(area('Carte 2 : texte')),
      auditBadge: typed(text('Carte 2 : mention')),
      archTitle: typed(text('Carte 3 : titre')),
      archText: typed(area('Carte 3 : texte')),
      archMetricLabel: typed(text('Carte 3 : libellé de la jauge')),
      archMetric: { type: 'number', label: 'Carte 3 : jauge (%)', min: 0, max: 100 },
      mgmtTitle: typed(text('Carte 4 : titre')),
      mgmtText: typed(area('Carte 4 : texte')),
      mgmtPoints: names('Carte 4 : points'),
    }),
    TechMarquee: section('TechMarquee', 'Bandeau technologies', TechMarquee, {
      items: names('Technologies'),
    }),
    Process: section('Process', 'Méthodologie', Process, {
      title: typed(text('Titre')),
      accent: typed(text('Suffixe coloré')),
      phases: list(
        'Phases',
        {
          title: text('Titre'),
          desc: area('Description'),
          tone: options('Style', [['accent', 'Cyan'], ['primary', 'Pêche'], ['muted', 'Atténué']]),
        },
        { title: 'Phase', desc: '', tone: 'accent' },
        8,
      ),
    }),
    Portfolio: section('Portfolio', 'Projets', Portfolio, {
      title: typed(text('Titre')),
      filterLabel: typed(text('Mention à droite')),
      ctaLabel: text('Libellé du lien projet'),
      projects: list(
        'Projets',
        {
          title: text('Nom'),
          description: area('Description'),
          image: image('Image'),
          url: text('Lien (vide : e-mail de contact)'),
          timestamp: text('Date'),
          status: text('Statut'),
          tone: options('Couleur', [['primary', 'Pêche'], ['tertiary', 'Cyan']]),
          badges: list('Badges', { label: text('Texte') }, { label: 'BADGE' }, 4),
          tags: names('Mots-clés'),
        },
        {
          title: 'Projet', description: '', image: '/hero-knot.webp', url: '', timestamp: '',
          status: 'ACTIVE_NODE', tone: 'primary', badges: [], tags: [],
        },
        24,
      ),
      quoteLabel: typed(text('Citation : étiquette')),
      quote: typed(area('Citation')),
    }),
  },
} as unknown as Config;
