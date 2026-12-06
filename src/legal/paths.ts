/** Pages légales du site : un chemin par type de document (la langue suit le choix du visiteur). */
export const LEGAL_TYPES = ['mentions', 'terms', 'sales', 'privacy'] as const;
export type LegalType = (typeof LEGAL_TYPES)[number];

export const LEGAL_PATHS: Record<LegalType, string> = {
  mentions: '/mentions-legales',
  terms: '/conditions-utilisation',
  sales: '/conditions-vente',
  privacy: '/confidentialite',
};

export function legalTypeOfPath(pathname: string): LegalType | null {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return LEGAL_TYPES.find((t) => LEGAL_PATHS[t] === clean) ?? null;
}
