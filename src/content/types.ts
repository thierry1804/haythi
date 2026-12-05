type Named = { name: string };

export type HeroProps = {
  badge: string;
  titleLead: string;
  titleAccent: string;
  body: string;
  ctaPrimary: string;
  ctaSecondary: string;
  telemetry: { text: string }[];
  highlight: string;
};

export type StatsProps = {
  items: { icon: string; value: string; label: string; status: string }[];
};

export type ServicesProps = {
  eyebrow: string;
  title: string;
  intro: string;
  webTitle: string;
  webText: string;
  webTags: Named[];
  auditTitle: string;
  auditText: string;
  auditBadge: string;
  archTitle: string;
  archText: string;
  archMetricLabel: string;
  archMetric: number;
  mgmtTitle: string;
  mgmtText: string;
  mgmtPoints: Named[];
};

export type TechMarqueeProps = { items: Named[] };

export type ProcessProps = {
  title: string;
  accent: string;
  phases: { title: string; desc: string; tone: 'accent' | 'muted' | 'primary' }[];
};

export type PortfolioProps = {
  title: string;
  filterLabel: string;
  ctaLabel: string;
  quoteLabel: string;
  quote: string;
  projects: {
    title: string;
    tone: 'primary' | 'tertiary';
    timestamp: string;
    image: string;
    badges: { label: string }[];
    description: string;
    tags: Named[];
    status: string;
    url: string;
  }[];
};

type Align = 'left' | 'center' | 'right';

export type ElementProps = {
  Heading: { text: string; level: 'h2' | 'h3'; align: Align };
  Paragraph: { text: string; align: Align };
  Button: { label: string; href: string; variant: 'solid' | 'outline'; align: Align };
  TextLink: { label: string; href: string; align: Align };
  Picture: { src: string; alt: string };
  Spacer: { size: 'small' | 'medium' | 'large' };
};

export type Element = {
  [K in keyof ElementProps]: { type: K; props: ElementProps[K] & { id: string } };
}[keyof ElementProps];

export type ColumnsBlock = { type: 'Columns'; props: { id: string; left: Element[]; right: Element[] } };

export type FreeSectionBlock = {
  type: 'FreeSection';
  props: { id: string; background: 'surface' | 'low' | 'lowest'; content: (Element | ColumnsBlock)[] };
};

export type Block =
  | Element
  | ColumnsBlock
  | FreeSectionBlock
  | { type: 'Hero'; props: HeroProps & { id: string } }
  | { type: 'Stats'; props: StatsProps & { id: string } }
  | { type: 'Services'; props: ServicesProps & { id: string } }
  | { type: 'TechMarquee'; props: TechMarqueeProps & { id: string } }
  | { type: 'Process'; props: ProcessProps & { id: string } }
  | { type: 'Portfolio'; props: PortfolioProps & { id: string } };

type Link = { label: string; href: string };

export type HeaderProps = {
  brand: string;
  links: Link[];
  terminalLabel: string;
  ctaLabel: string;
  ctaHref: string;
};

export type ContactProps = {
  titleLead: string;
  titleAccent: string;
  intro: string;
  email: string;
  phone: string;
  location: string;
  terminalTitle: string;
  terminalLines: { text: string; tone: 'plain' | 'dim' | 'accent' | 'strong' }[];
  nameLabel: string;
  namePlaceholder: string;
  companyLabel: string;
  companyPlaceholder: string;
  emailLabel: string;
  emailPlaceholder: string;
  subjectLabel: string;
  subjectPlaceholder: string;
  subjectWebDev: string;
  subjectArchitecture: string;
  subjectManagement: string;
  subjectConsulting: string;
  subjectTraining: string;
  messageLabel: string;
  messagePlaceholder: string;
  submitLabel: string;
};

export type FooterProps = {
  brand: string;
  tagline: string;
  copyright: string;
  links: Link[];
};

/** Zones fixes de la page : menu, contact et pied de page. */
export type Chrome = { header: HeaderProps; contact: ContactProps; footer: FooterProps };

/** Même forme que les données de l’éditeur Puck. */
export type PageContent = { root: { props: Partial<Chrome> }; content: Block[] };
