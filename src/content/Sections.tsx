import type { ReactNode } from 'react';
import HeroSection, { HeroActions, HeroBadge, HeroButton, HeroText, HeroTitle, TelemetryLine } from '../components/Hero';
import PortfolioSection, {
  PortfolioLabel, PortfolioTitle, ProjectBadge, ProjectCard, ProjectFooter, ProjectHeading,
  ProjectLink, ProjectStatus, ProjectTag, ProjectTags, ProjectText, Quote,
} from '../components/Portfolio';
import ProcessSection, { PhaseCard, ProcessTitle } from '../components/Process';
import ServicesSection, {
  CardBadge, CardText, CardTitle, Eyebrow, Metric, Point, PointList, SectionIntro, SectionTitle,
  ServiceCard, Tag, TagList,
} from '../components/Services';
import StatsSection, { StatCard } from '../components/Stats';
import MarqueeSection, { MarqueeTrack, TechItem } from '../components/TechMarquee';
import { Bare, Button, COLUMNS, FreeSection, Heading, Paragraph, Picture, Spacer, TextLink } from '../components/elements';
import { Position, type Slot } from './slots';
import type { Block, LegacyBlock } from './types';
import { upgradeBlock } from './upgrade';

const list = (blocks: Block[]): ReactNode =>
  blocks.map((block, index) => (
    <Position.Provider key={block.props.id} value={{ index, total: blocks.length }}>
      {render(block)}
    </Position.Provider>
  ));

const slot =
  (blocks: Block[]): Slot =>
  (className) => <div className={className}>{list(blocks)}</div>;

function render(block: Block): ReactNode {
  switch (block.type) {
    case 'Heading':
      return <Heading {...block.props} />;
    case 'Paragraph':
      return <Paragraph {...block.props} />;
    case 'Button':
      return <Button {...block.props} />;
    case 'TextLink':
      return <TextLink {...block.props} />;
    case 'Picture':
      return <Picture {...block.props} />;
    case 'Spacer':
      return <Spacer {...block.props} />;
    case 'Columns':
      return (
        <div className={COLUMNS}>
          <div>{list(block.props.left)}</div>
          <div>{list(block.props.right)}</div>
        </div>
      );
    case 'FreeSection':
      return <FreeSection background={block.props.background}>{list(block.props.content)}</FreeSection>;
    case 'HeroSection':
      return <HeroSection main={slot(block.props.main)} telemetry={slot(block.props.telemetry)} />;
    case 'HeroBadge':
      return <HeroBadge {...block.props} />;
    case 'HeroTitle':
      return <HeroTitle {...block.props} />;
    case 'HeroText':
      return <HeroText {...block.props} />;
    case 'HeroActions':
      return <HeroActions buttons={slot(block.props.buttons)} />;
    case 'HeroButton':
      return <HeroButton {...block.props} />;
    case 'TelemetryLine':
      return <TelemetryLine {...block.props} />;
    case 'StatsSection':
      return <StatsSection items={slot(block.props.items)} />;
    case 'StatCard':
      return <StatCard {...block.props} />;
    case 'ServicesSection':
      return <ServicesSection header={slot(block.props.header)} cards={slot(block.props.cards)} />;
    case 'Eyebrow':
      return <Eyebrow {...block.props} />;
    case 'SectionTitle':
      return <SectionTitle {...block.props} />;
    case 'SectionIntro':
      return <SectionIntro {...block.props} />;
    case 'ServiceCard':
      return <ServiceCard {...block.props} body={slot(block.props.body)} />;
    case 'CardTitle':
      return <CardTitle {...block.props} />;
    case 'CardText':
      return <CardText {...block.props} />;
    case 'TagList':
      return <TagList tags={slot(block.props.tags)} />;
    case 'Tag':
      return <Tag {...block.props} />;
    case 'CardBadge':
      return <CardBadge {...block.props} />;
    case 'Metric':
      return <Metric {...block.props} />;
    case 'PointList':
      return <PointList points={slot(block.props.points)} />;
    case 'Point':
      return <Point {...block.props} />;
    case 'MarqueeSection':
      return (
        <MarqueeSection>
          <MarqueeTrack names={block.props.items.flatMap((item) => (item.type === 'TechItem' ? [item.props.name] : []))} />
        </MarqueeSection>
      );
    case 'TechItem':
      return <TechItem {...block.props} />;
    case 'ProcessSection':
      return <ProcessSection header={slot(block.props.header)} phases={slot(block.props.phases)} />;
    case 'ProcessTitle':
      return <ProcessTitle {...block.props} />;
    case 'PhaseCard':
      return <PhaseCard {...block.props} />;
    case 'PortfolioSection':
      return (
        <PortfolioSection
          header={slot(block.props.header)}
          projects={slot(block.props.projects)}
          after={slot(block.props.after)}
        />
      );
    case 'PortfolioTitle':
      return <PortfolioTitle {...block.props} />;
    case 'PortfolioLabel':
      return <PortfolioLabel {...block.props} />;
    case 'ProjectCard':
      return <ProjectCard {...block.props} badges={slot(block.props.badges)} body={slot(block.props.body)} />;
    case 'ProjectBadge':
      return <ProjectBadge {...block.props} />;
    case 'ProjectHeading':
      return <ProjectHeading {...block.props} />;
    case 'ProjectText':
      return <ProjectText {...block.props} />;
    case 'ProjectTags':
      return <ProjectTags tags={slot(block.props.tags)} />;
    case 'ProjectTag':
      return <ProjectTag {...block.props} />;
    case 'ProjectFooter':
      return <ProjectFooter items={slot(block.props.items)} />;
    case 'ProjectStatus':
      return <ProjectStatus {...block.props} />;
    case 'ProjectLink':
      return <ProjectLink {...block.props} />;
    case 'Quote':
      return <Quote {...block.props} />;
    default:
      return null;
  }
}

/** Les sections occupent toute la largeur ; un élément posé directement sur la page est marginé. */
const FULL_WIDTH = /Section$/;

export default function Sections({ blocks }: { blocks: (Block | LegacyBlock)[] }) {
  const page = blocks.map(upgradeBlock);
  return (
    <>
      {page.map((block, index) => (
        <Position.Provider key={block.props.id} value={{ index, total: page.length }}>
          {FULL_WIDTH.test(block.type) ? render(block) : <Bare key={block.props.id}>{render(block)}</Bare>}
        </Position.Provider>
      ))}
    </>
  );
}
