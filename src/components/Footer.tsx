import type { FooterProps } from '../content/types';
import LegalLinks from '../legal/LegalLinks';

export default function Footer({ brand, tagline, copyright, links }: FooterProps) {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-outline-variant/10 bg-surface-container-lowest">
      <div className="px-8 md:px-12 lg:px-24 py-12">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-start md:items-center gap-8">
          <div className="flex items-center gap-4">
            <img
              src="/mark-light.webp?v=2"
              alt=""
              className="h-10 w-10 object-contain"
            />
            <div className="flex flex-col gap-1">
              <span className="font-headline text-sm font-bold tracking-[0.22em] text-on-surface">{brand}</span>
              <span className="font-label text-[9px] tracking-[0.22em] text-white/35 uppercase">
                {tagline}
              </span>
              <span className="font-label text-[10px] tracking-widest text-white/30 uppercase">
                © {year} {copyright}
              </span>
            </div>
          </div>

          <nav className="flex flex-wrap gap-6" aria-label="Footer">
            {links.map((link, index) => (
              <a
                key={index}
                href={link.href}
                className="font-label text-[10px] tracking-widest uppercase text-white/40 hover:text-tertiary transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-tertiary"
              >
                {link.label}
              </a>
            ))}
          </nav>
        </div>
        <LegalLinks />
      </div>
    </footer>
  );
}
