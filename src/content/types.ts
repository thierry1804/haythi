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

/** Anciennes sections d'un seul bloc : encore lisibles, converties par upgrade.ts. */
export type LegacyBlock =
  | { type: 'Hero'; props: HeroProps & { id: string } }
  | { type: 'Stats'; props: StatsProps & { id: string } }
  | { type: 'Services'; props: ServicesProps & { id: string } }
  | { type: 'TechMarquee'; props: TechMarqueeProps & { id: string } }
  | { type: 'Process'; props: ProcessProps & { id: string } }
  | { type: 'Portfolio'; props: PortfolioProps & { id: string } };

/** Sections composées et leurs éléments ; « Block[] » désigne une zone. */
export type SectionProps = {
  HeroSection: { main: Block[]; telemetry: Block[] };
  HeroBadge: { text: string };
  HeroTitle: { lead: string; accent: string };
  HeroText: { text: string };
  HeroActions: { buttons: Block[] };
  HeroButton: { label: string; href: string; variant: 'solid' | 'outline' };
  TelemetryLine: { text: string; tone: 'plain' | 'accent' };
  StatsSection: { items: Block[] };
  StatCard: { icon: string; value: string; label: string; status: string };
  ServicesSection: { header: Block[]; cards: Block[] };
  Eyebrow: { text: string };
  SectionTitle: { text: string };
  SectionIntro: { text: string };
  ServiceCard: {
    width: 'wide' | 'narrow';
    accent: 'tertiary' | 'primary';
    icon: string;
    glow: 'yes' | 'no';
    body: Block[];
  };
  CardTitle: { text: string };
  CardText: { text: string };
  TagList: { tags: Block[] };
  Tag: { name: string };
  CardBadge: { text: string };
  Metric: { label: string; value: number };
  PointList: { points: Block[] };
  Point: { name: string };
  MarqueeSection: { items: Block[] };
  TechItem: { name: string };
  ProcessSection: { header: Block[]; phases: Block[] };
  ProcessTitle: { title: string; accent: string };
  PhaseCard: { title: string; desc: string; tone: 'accent' | 'muted' | 'primary' };
  PortfolioSection: { header: Block[]; projects: Block[]; after: Block[] };
  PortfolioTitle: { text: string };
  PortfolioLabel: { text: string };
  ProjectCard: { image: string; alt: string; tone: 'primary' | 'tertiary'; badges: Block[]; body: Block[] };
  ProjectBadge: { label: string };
  ProjectHeading: { title: string; timestamp: string };
  ProjectText: { text: string };
  ProjectTags: { tags: Block[] };
  ProjectTag: { name: string };
  ProjectFooter: { items: Block[] };
  ProjectStatus: { text: string };
  ProjectLink: { label: string; href: string };
  Quote: { label: string; text: string };
};

export type SectionBlock = {
  [K in keyof SectionProps]: { type: K; props: SectionProps[K] & { id: string } };
}[keyof SectionProps];

export type Block = Element | ColumnsBlock | FreeSectionBlock | SectionBlock;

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
export type PageContent = { root: { props: Partial<Chrome> }; content: (Block | LegacyBlock)[] };
