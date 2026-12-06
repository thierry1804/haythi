import {
  FolderKanban,
  Images,
  LayoutDashboard,
  SquarePen,
  ScrollText,
  Scale,
  Settings,
  ShieldCheck,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

type PageProps = { onUnauthorized: () => void };

export type NavItem = {
  /** Premier segment du hash : #/<path>. */
  path: string;
  label: string;
  icon: LucideIcon;
  group: 'main' | 'site' | 'system';
  /** Page chargée à la demande ; absente pour les pages câblées dans App.tsx. */
  page?: LazyExoticComponent<ComponentType<PageProps>>;
};

/**
 * Registre de la navigation. Ajouter une page = un fichier dans pages/ + une ligne ici.
 * Les pages « dashboard », « leads » et « account » sont rendues par App.tsx.
 */
export const nav: NavItem[] = [
  { path: '', label: 'Tableau de bord', icon: LayoutDashboard, group: 'main' },
  { path: 'leads', label: 'Messages', icon: Users, group: 'main' },
  { path: 'projects', label: 'Projets', icon: FolderKanban, group: 'site', page: lazy(() => import('./pages/Projects')) },
  { path: 'media', label: 'Médiathèque', icon: Images, group: 'site', page: lazy(() => import('./pages/Media')) },
  { path: 'settings', label: 'Réglages du site', icon: Settings, group: 'site', page: lazy(() => import('./pages/Settings')) },
  { path: 'legal', label: 'Pages légales', icon: Scale, group: 'site', page: lazy(() => import('./pages/Legal')) },
  { path: 'antispam', label: 'Anti-spam', icon: ShieldCheck, group: 'system', page: lazy(() => import('./pages/Antispam')) },
  { path: 'journal', label: 'Journal et sauvegardes', icon: ScrollText, group: 'system', page: lazy(() => import('./pages/Journal')) },
  { path: 'account', label: 'Compte', icon: UserRound, group: 'system' },
];

export const contentLink = { href: '/editor.html', label: 'Éditeur de contenu', icon: SquarePen };
