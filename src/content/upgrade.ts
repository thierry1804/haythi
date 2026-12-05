import type { Block, LegacyBlock, PageContent } from './types';

/**
 * Convertit les anciennes sections d'un seul bloc en sections composées d'éléments.
 * Les contenus publiés avant ce découpage restent ainsi lisibles. Les identifiants
 * sont déterministes : le pré-rendu et le navigateur produisent le même arbre.
 */
export function upgradeBlock(block: Block | LegacyBlock): Block {
  const base = block.props.id;
  const el = (type: Block['type'], key: string, props: object) =>
    ({ type, props: { id: `${base}-${key}`, ...props } }) as unknown as Block;
  const section = (type: Block['type'], props: object) =>
    ({ type, props: { id: base, ...props } }) as unknown as Block;

  switch (block.type) {
    case 'Hero': {
      const p = block.props;
      return section('HeroSection', {
        main: [
          el('HeroBadge', 'badge', { text: p.badge }),
          el('HeroTitle', 'title', { lead: p.titleLead, accent: p.titleAccent }),
          el('HeroText', 'text', { text: p.body }),
          el('HeroActions', 'actions', {
            buttons: [
              el('HeroButton', 'cta1', { label: p.ctaPrimary, href: '#services', variant: 'solid' }),
              el('HeroButton', 'cta2', { label: p.ctaSecondary, href: '#contact', variant: 'outline' }),
            ],
          }),
        ],
        telemetry: [
          ...p.telemetry.map((line, i) => el('TelemetryLine', `line${i}`, { text: line.text, tone: 'plain' })),
          el('TelemetryLine', 'highlight', { text: p.highlight, tone: 'accent' }),
        ],
      });
    }
    case 'Stats':
      return section('StatsSection', {
        items: block.props.items.map((item, i) => el('StatCard', `stat${i}`, item)),
      });
    case 'Services': {
      const p = block.props;
      const card = (key: string, look: object, title: string, text: string, extra: Block) =>
        el('ServiceCard', key, {
          ...look,
          body: [el('CardTitle', `${key}-title`, { text: title }), el('CardText', `${key}-text`, { text }), extra],
        });
      return section('ServicesSection', {
        header: [
          el('Eyebrow', 'eyebrow', { text: p.eyebrow }),
          el('SectionTitle', 'title', { text: p.title }),
          el('SectionIntro', 'intro', { text: p.intro }),
        ],
        cards: [
          card('web', { width: 'wide', accent: 'tertiary', icon: 'terminal', glow: 'no' }, p.webTitle, p.webText,
            el('TagList', 'tags', { tags: p.webTags.map((tag, i) => el('Tag', `tag${i}`, tag)) })),
          card('audit', { width: 'narrow', accent: 'primary', icon: 'brush', glow: 'no' }, p.auditTitle, p.auditText,
            el('CardBadge', 'cardbadge', { text: p.auditBadge })),
          card('arch', { width: 'narrow', accent: 'tertiary', icon: 'insights', glow: 'no' }, p.archTitle, p.archText,
            el('Metric', 'metric', { label: p.archMetricLabel, value: p.archMetric })),
          card('mgmt', { width: 'wide', accent: 'primary', icon: 'security', glow: 'yes' }, p.mgmtTitle, p.mgmtText,
            el('PointList', 'points', { points: p.mgmtPoints.map((point, i) => el('Point', `point${i}`, point)) })),
        ],
      });
    }
    case 'TechMarquee':
      return section('MarqueeSection', {
        items: block.props.items.map((item, i) => el('TechItem', `tech${i}`, item)),
      });
    case 'Process':
      return section('ProcessSection', {
        header: [el('ProcessTitle', 'title', { title: block.props.title, accent: block.props.accent })],
        phases: block.props.phases.map((phase, i) => el('PhaseCard', `phase${i}`, phase)),
      });
    case 'Portfolio': {
      const p = block.props;
      return section('PortfolioSection', {
        header: [
          el('PortfolioTitle', 'title', { text: p.title }),
          el('PortfolioLabel', 'label', { text: p.filterLabel }),
        ],
        projects: p.projects.map((project, i) => {
          const key = `project${i}`;
          const href =
            project.url || `mailto:contact@haythi.mg?subject=${encodeURIComponent(`NODE // ${project.title}`)}`;
          return el('ProjectCard', key, {
            image: project.image,
            alt: project.title,
            tone: project.tone,
            badges: project.badges.map((badge, b) => el('ProjectBadge', `${key}-badge${b}`, badge)),
            body: [
              el('ProjectHeading', `${key}-heading`, { title: project.title, timestamp: project.timestamp }),
              el('ProjectText', `${key}-text`, { text: project.description }),
              el('ProjectTags', `${key}-tags`, {
                tags: project.tags.map((tag, g) => el('ProjectTag', `${key}-tag${g}`, tag)),
              }),
              el('ProjectFooter', `${key}-footer`, {
                items: [
                  el('ProjectStatus', `${key}-status`, { text: project.status }),
                  el('ProjectLink', `${key}-link`, { label: p.ctaLabel, href }),
                ],
              }),
            ],
          });
        }),
        after: [el('Quote', 'quote', { label: p.quoteLabel, text: p.quote })],
      });
    }
    default:
      return block;
  }
}

export function upgradePage<T extends PageContent>(page: T): T {
  return { ...page, content: page.content.map(upgradeBlock) };
}
