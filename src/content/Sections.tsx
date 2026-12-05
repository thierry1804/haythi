import Hero from '../components/Hero';
import Portfolio from '../components/Portfolio';
import Process from '../components/Process';
import Services from '../components/Services';
import Stats from '../components/Stats';
import TechMarquee from '../components/TechMarquee';
import { Bare, Button, COLUMNS, FreeSection, Heading, Paragraph, Picture, Spacer, TextLink } from '../components/elements';
import type { Block, ColumnsBlock, Element } from './types';

function renderElement(block: Element | ColumnsBlock) {
  const key = block.props.id;
  switch (block.type) {
    case 'Heading':
      return <Heading key={key} {...block.props} />;
    case 'Paragraph':
      return <Paragraph key={key} {...block.props} />;
    case 'Button':
      return <Button key={key} {...block.props} />;
    case 'TextLink':
      return <TextLink key={key} {...block.props} />;
    case 'Picture':
      return <Picture key={key} {...block.props} />;
    case 'Spacer':
      return <Spacer key={key} {...block.props} />;
    case 'Columns':
      return (
        <div key={key} className={COLUMNS}>
          <div>{block.props.left.map(renderElement)}</div>
          <div>{block.props.right.map(renderElement)}</div>
        </div>
      );
    default:
      return null;
  }
}

function renderBlock(block: Block) {
  const key = block.props.id;
  switch (block.type) {
    case 'Hero':
      return <Hero key={key} {...block.props} />;
    case 'Stats':
      return <Stats key={key} {...block.props} />;
    case 'Services':
      return <Services key={key} {...block.props} />;
    case 'TechMarquee':
      return <TechMarquee key={key} {...block.props} />;
    case 'Process':
      return <Process key={key} {...block.props} />;
    case 'Portfolio':
      return <Portfolio key={key} {...block.props} />;
    case 'FreeSection':
      return (
        <FreeSection key={key} background={block.props.background}>
          {block.props.content.map(renderElement)}
        </FreeSection>
      );
    default:
      return <Bare key={key}>{renderElement(block)}</Bare>;
  }
}

export default function Sections({ blocks }: { blocks: Block[] }) {
  return <>{blocks.map(renderBlock)}</>;
}
