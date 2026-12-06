export type LegalType = 'mentions' | 'terms' | 'sales' | 'privacy';
export type LegalLang = 'FR' | 'EN';
export type DocStatus = 'empty' | 'draft' | 'modified' | 'published';

export const TYPE_LABELS: Record<LegalType, { label: string; path: string }> = {
  mentions: { label: 'Mentions légales', path: '/mentions-legales' },
  terms: { label: "Conditions d'utilisation", path: '/conditions-utilisation' },
  sales: { label: 'Conditions de vente', path: '/conditions-vente' },
  privacy: { label: 'Politique de confidentialité', path: '/confidentialite' },
};

export const STATUS_LABELS: Record<DocStatus, { text: string; tone: '' | 'ok' | 'warn' }> = {
  empty: { text: 'Non créé', tone: '' },
  draft: { text: 'Brouillon', tone: 'warn' },
  modified: { text: 'Modifié, non publié', tone: 'warn' },
  published: { text: 'Publié', tone: 'ok' },
};

export const COMPANY_LABELS: Record<string, string> = {
  name: 'nom',
  legalForm: 'forme juridique',
  registration: 'immatriculation',
  address: 'adresse',
  email: 'e-mail',
  director: 'directeur de publication',
  hostName: "nom de l'hébergeur",
  hostAddress: "adresse de l'hébergeur",
};

export type DocSummary = { status: DocStatus; version: number | null; publishedAt: string | null; updatedAt: string | null; title: string };
export type ListResponse = {
  documents: { type: LegalType; langs: Record<LegalLang, DocSummary> }[];
  company: { complete: boolean; missing: string[] };
  variables: string[];
};
export type Detail = {
  type: LegalType;
  lang: LegalLang;
  title: string;
  body: string;
  updatedAt: string | null;
  isTemplate: boolean;
  status: DocStatus;
  version: number | null;
  publishedAt: string | null;
  versions: { version: number; title: string; actor: string | null; publishedAt: string }[];
  values: Record<string, string>;
  missing: string[];
};
