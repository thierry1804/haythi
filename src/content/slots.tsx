import { createContext, type ReactNode } from 'react';

/** Zone qui reçoit des éléments : liste rendue sur le site, zone de dépôt dans l'éditeur. */
export type Slot = (className?: string) => ReactNode;

/** Référence que l'éditeur pose sur la racine d'un élément pour le sélectionner et le déplacer. */
export type RootRef = ((element: Element | null) => void) | null;

/** Rang d'un élément dans sa zone (numérotation des cartes). */
export const Position = createContext({ index: 0, total: 1 });

export const ProjectTone = createContext<'primary' | 'tertiary'>('primary');

export const pad = (n: number) => String(n).padStart(2, '0');
