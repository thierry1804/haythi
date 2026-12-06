export type Settings = {
  honeypot: { enabled: boolean };
  minDelay: { enabled: boolean; seconds: number; maxAgeMinutes: number; requireToken: boolean };
  rateLimit: { enabled: boolean; max: number; windowMinutes: number };
  content: {
    enabled: boolean;
    maxLinks: number;
    blockedWords: string[];
    detectRepeats: boolean;
    detectSuspicious: boolean;
    detectHeaderInjection: boolean;
  };
  blocklist: { enabled: boolean; emails: string[]; domains: string[]; ips: string[] };
  disposable: { enabled: boolean };
  quarantine: { enabled: boolean };
};

export type Stats = {
  days7: { total: number; byReason: { reason: string; n: number }[] };
  days30: { total: number; byReason: { reason: string; n: number }[]; quarantined: number };
  recent: { at: string; reason: string; defense: string; ip: string; quarantined: boolean }[];
  reasons: Record<string, string>;
};

export type TestResult = {
  spam: boolean;
  hits: { reason: string; label: string; detail: string }[];
  quarantine: boolean;
};

export type Errors = Record<string, string>;

const NUMBER_RULES: [string, (s: Settings) => number, number, number, string][] = [
  ['minDelay.seconds', (s) => s.minDelay.seconds, 1, 60, 'Entre 1 et 60 secondes.'],
  ['minDelay.maxAgeMinutes', (s) => s.minDelay.maxAgeMinutes, 5, 1440, 'Entre 5 et 1 440 minutes.'],
  ['rateLimit.max', (s) => s.rateLimit.max, 1, 500, 'Entre 1 et 500 envois.'],
  ['rateLimit.windowMinutes', (s) => s.rateLimit.windowMinutes, 1, 1440, 'Entre 1 et 1 440 minutes.'],
  ['content.maxLinks', (s) => s.content.maxLinks, 0, 20, 'Entre 0 et 20 liens.'],
];

export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export const isDomain = (v: string) => /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/.test(v);
export function isIp(v: string) {
  const [addr, bits] = v.split('/');
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(addr);
  if (v4) return v4.slice(1).every((p) => Number(p) <= 255) && (bits === undefined || (/^\d{1,2}$/.test(bits) && Number(bits) <= 32));
  return bits === undefined && /^[0-9a-f:.]+$/i.test(addr) && addr.includes(':');
}

export function validate(s: Settings): Errors {
  const errors: Errors = {};
  for (const [path, get, min, max, msg] of NUMBER_RULES) {
    const n = get(s);
    if (!Number.isInteger(n) || n < min || n > max) errors[path] = msg;
  }
  return errors;
}

export const REASON_LABELS: Record<string, string> = {
  BLOCKED_IP: 'Adresse IP bloquée',
  HONEYPOT: 'Champ piège rempli',
  TOO_FAST: 'Rempli trop vite',
  TOKEN_INVALID: 'Jeton falsifié',
  TOKEN_EXPIRED: 'Jeton expiré',
  TOKEN_REUSED: 'Jeton réutilisé',
  TOKEN_MISSING: 'Jeton absent',
  BLOCKED_EMAIL: 'E-mail bloqué',
  BLOCKED_DOMAIN: 'Domaine bloqué',
  DISPOSABLE_EMAIL: 'E-mail jetable',
  TOO_MANY_LINKS: 'Trop de liens',
  BLOCKED_WORD: 'Mot interdit',
  SUSPICIOUS: 'Contenu suspect',
  REPEATED_CHARS: 'Caractères répétés',
  REPEATED_TEXT: 'Texte répété',
  HEADER_INJECTION: 'Injection d’en-têtes',
  RATE_LIMIT: 'Limite de débit',
};
