export type SeoLang = { title: string; description: string };
export type SiteSettings = {
  seo: { FR: SeoLang; EN: SeoLang; ogImage: string };
  contact: { notifyEmail: string; phone: string; address: string };
  company: {
    name: string;
    legalForm: string;
    registration: string;
    address: string;
    email: string;
    director: string;
    hostName: string;
    hostAddress: string;
  };
  social: Record<(typeof SOCIAL)[number]['key'], string>;
};

export const SOCIAL = [
  { key: 'linkedin', label: 'LinkedIn', hint: 'https://www.linkedin.com/in/…' },
  { key: 'github', label: 'GitHub', hint: 'https://github.com/…' },
  { key: 'x', label: 'X (Twitter)', hint: 'https://x.com/…' },
  { key: 'facebook', label: 'Facebook', hint: 'https://www.facebook.com/…' },
  { key: 'instagram', label: 'Instagram', hint: 'https://www.instagram.com/…' },
  { key: 'youtube', label: 'YouTube', hint: 'https://www.youtube.com/@…' },
] as const;

export const LIMITS = {
  title: { max: 120, ideal: 60 },
  description: { max: 320, min: 70, ideal: 160 },
} as const;

/** Erreurs par chemin (« seo.FR.title »), mêmes règles que le serveur. */
export type Errors = Record<string, string>;

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function text(errors: Errors, path: string, value: string, max: number, multiline = false) {
  if (value.length > max) errors[path] = `${max} caractères maximum.`;
  else if (/[<>]/.test(value)) errors[path] = 'Les caractères < et > ne sont pas acceptés.';
  else if (!multiline && /[\r\n]/.test(value)) errors[path] = 'Une seule ligne.';
}

function httpsUrl(errors: Errors, path: string, value: string) {
  const v = value.trim();
  if (!v) return;
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' || u.username || u.password || /[\s<>"']/.test(v) || v.length > 300) throw new Error();
  } catch {
    errors[path] = 'Adresse https:// complète attendue.';
  }
}

export function validate(s: SiteSettings): Errors {
  const e: Errors = {};
  for (const l of ['FR', 'EN'] as const) {
    text(e, `seo.${l}.title`, s.seo[l].title, LIMITS.title.max);
    text(e, `seo.${l}.description`, s.seo[l].description, LIMITS.description.max);
  }
  const og = s.seo.ogImage.trim();
  if (og && !/^\/(?!\/)[A-Za-z0-9._~\-/%]*$/.test(og)) httpsUrl(e, 'seo.ogImage', og);
  if (s.contact.notifyEmail && !EMAIL.test(s.contact.notifyEmail.trim())) e['contact.notifyEmail'] = 'Adresse e-mail invalide.';
  if (!/^[+0-9 ().-]*$/.test(s.contact.phone) || s.contact.phone.length > 30) e['contact.phone'] = 'Chiffres, espaces, +, (, ), . et - uniquement (30 max).';
  text(e, 'contact.address', s.contact.address, 300, true);
  const c = s.company;
  text(e, 'company.name', c.name, 120);
  text(e, 'company.legalForm', c.legalForm, 120);
  text(e, 'company.registration', c.registration, 160);
  text(e, 'company.address', c.address, 300, true);
  if (c.email && !EMAIL.test(c.email.trim())) e['company.email'] = 'Adresse e-mail invalide.';
  text(e, 'company.director', c.director, 120);
  text(e, 'company.hostName', c.hostName, 120);
  text(e, 'company.hostAddress', c.hostAddress, 300, true);
  for (const { key } of SOCIAL) httpsUrl(e, `social.${key}`, s.social[key]);
  return e;
}

export const trimAll = <T,>(v: T): T => {
  if (typeof v === 'string') return v.trim() as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trimAll(x)])) as T;
  return v;
};

export const TABS = [
  { id: 'seo', label: 'SEO' },
  { id: 'contact', label: 'Contact' },
  { id: 'company', label: 'Entreprise' },
  { id: 'social', label: 'Réseaux sociaux' },
] as const;
export type TabId = (typeof TABS)[number]['id'];

/** Onglet contenant un chemin d'erreur. */
export const tabOf = (path: string): TabId => path.split('.')[0] as TabId;
