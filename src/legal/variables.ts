/** Variables {{company.name}} des documents légaux (même logique que server/src/features/legal.js). */

export const VARIABLES = [
  'company.name',
  'company.legalForm',
  'company.registration',
  'company.address',
  'company.email',
  'company.director',
  'company.hostName',
  'company.hostAddress',
  'updatedAt',
] as const;

export type VariableValues = Record<string, string>;

const MD_SPECIAL = /[\\*[\]()#`<>_{}]/g;

/** Les valeurs sont du texte : leurs caractères Markdown sont neutralisés. */
export function escapeMarkdown(value: string): string {
  return value.replace(MD_SPECIAL, '\\$&').replace(/[\r\n]+/g, ' ').replace(/^([-+])/, '\\$1');
}

export function usedVariables(body: string): string[] {
  return [...new Set([...body.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]))];
}

/** `mark` : variable inconnue ou vide remplacée par un repère visible (aperçu admin). */
export function resolveVariables(body: string, values: VariableValues, mark = false): string {
  const out = body.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, name: string) => {
    const v = (VARIABLES as readonly string[]).includes(name) ? (values[name] ?? '').trim() : '';
    if (v) return escapeMarkdown(v);
    return mark ? `**[${name} ?]**` : '';
  });
  // Variable vide entre marqueurs de gras : pas de « **** » affiché.
  return mark ? out : out.replace(/\*\*\s*\*\*/g, '');
}
