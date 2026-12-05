import type { Field } from '@puckeditor/core';
import type { ComponentType, ReactNode } from 'react';
import {
  Button,
  COLUMNS,
  FreeSection,
  Heading,
  Paragraph,
  Picture,
  Spacer,
  TextLink,
} from '../../../src/components/elements';
import ImageField from './ImageField';

/** Texte modifiable directement dans l'aperçu. */
const inline = (type: 'text' | 'textarea', label: string) =>
  ({ type, label, contentEditable: true }) as Field;

const href: Field = { type: 'text', label: 'Lien (#section, /page, https:// ou mailto:)' };

const select = (label: string, values: [string, string][]): Field => ({
  type: 'select',
  label,
  options: values.map(([value, name]) => ({ value, label: name })),
});

const align = select('Alignement', [['left', 'Gauche'], ['center', 'Centre'], ['right', 'Droite']]);

const LEAVES = ['Heading', 'Paragraph', 'Button', 'TextLink', 'Picture', 'Spacer'];

const slot = (allow: string[]) => ({ type: 'slot', allow }) as unknown as Field;

/** Posé directement sur la page, un élément reçoit la marge des sections. */
function element(
  label: string,
  Component: ComponentType<never>,
  fields: Record<string, Field>,
  defaultProps: object,
) {
  const View = Component as unknown as ComponentType<object>;
  return {
    label,
    fields,
    defaultProps,
    render: ({ puck, ...props }: { puck?: unknown }) => {
      void puck;
      return (
        <div className="px-1" onClickCapture={(e) => e.preventDefault()}>
          <View {...props} />
        </div>
      );
    },
  };
}

type Slot = ComponentType<{ minEmptyHeight?: number }>;

export const elementComponents = {
  FreeSection: {
    label: 'Section libre',
    fields: {
      background: select('Fond', [['surface', 'Principal'], ['low', 'Relevé'], ['lowest', 'Profond']]),
      content: slot([...LEAVES, 'Columns']),
    },
    defaultProps: { background: 'surface', content: [] },
    render: ({ background, content: Content }: { background: 'surface'; content: Slot }) => (
      <FreeSection background={background}>
        <Content minEmptyHeight={120} />
      </FreeSection>
    ),
  },
  Columns: {
    label: 'Deux colonnes',
    fields: { left: slot(LEAVES), right: slot(LEAVES) },
    defaultProps: { left: [], right: [] },
    render: ({ left: Left, right: Right }: { left: Slot; right: Slot }): ReactNode => (
      <div className={COLUMNS}>
        <div>
          <Left minEmptyHeight={80} />
        </div>
        <div>
          <Right minEmptyHeight={80} />
        </div>
      </div>
    ),
  },
  Heading: element('Titre', Heading, {
    text: inline('text', 'Texte'),
    level: select('Taille', [['h2', 'Grand'], ['h3', 'Moyen']]),
    align,
  }, { text: 'Nouveau titre', level: 'h2', align: 'left' }),
  Paragraph: element('Bloc de texte', Paragraph, { text: inline('textarea', 'Texte'), align }, {
    text: 'Saisissez votre texte.', align: 'left',
  }),
  Button: element('Bouton', Button, {
    label: inline('text', 'Libellé'),
    href,
    variant: select('Style', [['solid', 'Plein'], ['outline', 'Contour']]),
    align,
  }, { label: 'Nous contacter', href: '#contact', variant: 'solid', align: 'left' }),
  TextLink: element('Lien', TextLink, { label: inline('text', 'Libellé'), href, align }, {
    label: 'En savoir plus', href: '#contact', align: 'left',
  }),
  Picture: element('Image', Picture, {
    src: {
      type: 'custom',
      label: 'Image',
      render: ({ value, onChange }) => (
        <ImageField label="Image" value={(value as string) ?? ''} onChange={onChange} />
      ),
    },
    alt: { type: 'text', label: 'Description (accessibilité)' },
  }, { src: '/hero-knot.webp', alt: '' }),
  Spacer: element('Espace', Spacer, {
    size: select('Hauteur', [['small', 'Petit'], ['medium', 'Moyen'], ['large', 'Grand']]),
  }, { size: 'medium' }),
};
