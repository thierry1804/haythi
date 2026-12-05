import type { Overrides } from '@puckeditor/core';
import {
  AlignLeft, AppWindow, ArrowLeftRight, AtSign, BadgeCheck, Calendar, ChartColumn, CircleDot, Columns2,
  CreditCard, FileText, FolderKanban, Gauge, Hash, Heading, Image, LayoutTemplate, Link, List, ListChecks,
  ListOrdered, MousePointerClick, MoveVertical, PanelBottom, RectangleHorizontal, Square,
  SquareArrowOutUpRight, Tag, Tags, Terminal, TextQuote, Type, Wrench, type LucideIcon,
} from 'lucide-react';
import { config } from './config';

const ICONS: Record<string, LucideIcon> = {
  FreeSection: Square,
  Columns: Columns2,
  Heading,
  Paragraph: AlignLeft,
  Button: MousePointerClick,
  TextLink: Link,
  Picture: Image,
  Spacer: MoveVertical,
  HeroSection: LayoutTemplate,
  StatsSection: ChartColumn,
  ServicesSection: Wrench,
  MarqueeSection: ArrowLeftRight,
  ProcessSection: ListOrdered,
  PortfolioSection: FolderKanban,
  HeroBadge: BadgeCheck,
  HeroTitle: Type,
  HeroText: FileText,
  HeroActions: RectangleHorizontal,
  HeroButton: MousePointerClick,
  TelemetryLine: Terminal,
  StatCard: Hash,
  Eyebrow: Type,
  SectionTitle: Heading,
  SectionIntro: AlignLeft,
  ServiceCard: CreditCard,
  CardTitle: Heading,
  CardText: AlignLeft,
  TagList: Tags,
  Tag,
  CardBadge: BadgeCheck,
  Metric: Gauge,
  PointList: ListChecks,
  Point: CircleDot,
  TechItem: AtSign,
  ProcessTitle: Heading,
  PhaseCard: ListOrdered,
  PortfolioTitle: Heading,
  PortfolioLabel: Type,
  ProjectCard: AppWindow,
  ProjectBadge: BadgeCheck,
  ProjectHeading: Calendar,
  ProjectText: AlignLeft,
  ProjectTags: Tags,
  ProjectTag: Tag,
  ProjectFooter: PanelBottom,
  ProjectStatus: CircleDot,
  ProjectLink: SquareArrowOutUpRight,
  Quote: TextQuote,
};

export function labelOf(type: string): string {
  return (config.components as Record<string, { label?: string }>)[type]?.label ?? type;
}

export function IconOf({ type, size }: { type: string; size: number }) {
  const Icon = ICONS[type] ?? List;
  return <Icon size={size} aria-hidden="true" />;
}

/** Liste de gauche en grille de tuiles. */
export const paletteOverrides: Partial<Overrides> = {
  drawer: ({ children }) => <div className="palette-grid">{children as React.ReactNode}</div>,
  drawerItem: ({ name }) => (
    <div className="palette-tile" title={labelOf(name)}>
      <IconOf type={name} size={22} />
      <span>{labelOf(name)}</span>
    </div>
  ),
};
