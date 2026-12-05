import Hero from '../components/Hero';
import Portfolio from '../components/Portfolio';
import Process from '../components/Process';
import Services from '../components/Services';
import Stats from '../components/Stats';
import TechMarquee from '../components/TechMarquee';
import type { Block } from './types';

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
    default:
      return null;
  }
}

export default function Sections({ blocks }: { blocks: Block[] }) {
  return <>{blocks.map(renderBlock)}</>;
}
