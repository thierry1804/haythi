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

export type Block =
  | { type: 'Hero'; props: HeroProps & { id: string } }
  | { type: 'Stats'; props: StatsProps & { id: string } }
  | { type: 'Services'; props: ServicesProps & { id: string } }
  | { type: 'TechMarquee'; props: TechMarqueeProps & { id: string } }
  | { type: 'Process'; props: ProcessProps & { id: string } }
  | { type: 'Portfolio'; props: PortfolioProps & { id: string } };

/** Même forme que les données de l’éditeur Puck. */
export type PageContent = { root: { props: Record<string, never> }; content: Block[] };
