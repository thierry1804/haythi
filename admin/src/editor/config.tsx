import type { Config, Field } from '@puckeditor/core';
import type { ReactNode } from 'react';
import { chromeOf } from '../../../src/content/page';
import type { Chrome } from '../../../src/content/types';
import Contact from '../../../src/components/Contact';
import Footer from '../../../src/components/Footer';
import Header from '../../../src/components/Header';
import { useI18n } from '../../../src/i18n';
import { elementComponents } from './elements';
import { sectionCategories, sectionComponents } from './sections';

const text = (label: string): Field => ({ type: 'text', label });
const area = (label: string): Field => ({ type: 'textarea', label });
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

function options(label: string, values: [string, string][]): Field {
  return { type: 'select', label, options: values.map(([value, name]) => ({ value, label: name })) };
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
    ...sectionCategories,
  },
  components: {
    ...elementComponents,
    ...sectionComponents,
  },
} as unknown as Config;
