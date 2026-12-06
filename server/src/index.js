import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resend } from 'resend';
import { z } from 'zod';
import { buildAckEmail } from './ackEmail.js';
import { createAdminRouter } from './adminRoutes.js';
import { getSecret, TRANSLATE_KEY } from './settings.js';
import { getNotifyEmail, getSiteSettings, publicSiteSettings } from './features/siteSettings.js';
import { createTranslator } from './translate.js';
import { getSessionSecret } from './auth.js';
import { CONTENT_LANGS, getPublished } from './content.js';
import { openDb } from './db.js';
import { createPublicLegalRouter } from './features/legal.js';
import { createMediaHandler } from './media.js';
import { PROTOCOLS } from './protocols.js';
import { createLead, setLeadEmailStatus } from './leads.js';
import { createContactGuard } from './spam.js';
import { createQuotaStore } from './quota.js';
import { createSite } from './site.js';
import { clientIpFrom, createBeaconHandler } from './visits.js';

const NODE_ENV = process.env.NODE_ENV || 'development';
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 8787);
const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const RESEND_FROM = process.env.RESEND_FROM || 'HAYTHI <contact@mail.haythi.mg>';
const RESEND_TO = process.env.RESEND_TO || 'contact@haythi.mg';
const TURNSTILE_SECRET = process.env.TURNSTILE_SECRET_KEY || '';
const DATABASE_PATH = path.resolve(process.cwd(), process.env.DATABASE_PATH || 'data/haythi.sqlite');
const MAX_BODY_BYTES = 16 * 1024;
const MEDIA_DIR = path.join(path.dirname(DATABASE_PATH), 'media');

// Marge sous Resend Free (100/jour, 3000/mois)
const DAILY_SEND_LIMIT = Number(process.env.DAILY_SEND_LIMIT || 80);
const MONTHLY_SEND_LIMIT = Number(process.env.MONTHLY_SEND_LIMIT || 2500);
const EMAIL_COOLDOWN_MS = Number(process.env.EMAIL_COOLDOWN_MS || 60 * 60 * 1000);
const IP_HOUR_MAX = Number(process.env.IP_HOUR_MAX || 30);
const IP_DAY_MAX = Number(process.env.IP_DAY_MAX || 80);

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'https://haythi.mg,https://www.haythi.mg')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

// Origine(s) du back-office : seules autorisées à envoyer les cookies (credentials).
const ADMIN_ORIGINS = (process.env.ADMIN_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

if (NODE_ENV !== 'production') {
  ALLOWED_ORIGINS.push('http://localhost:5173', 'http://127.0.0.1:5173');
}

const contactSchema = z.object({
  name: z.string().trim().min(1).max(120),
  company: z.string().trim().max(160).optional().default(''),
  email: z.string().trim().email().max(160),
  subject: z.enum(['web-dev', 'architecture', 'management', 'consulting', 'training']),
  message: z.string().trim().min(10).max(4000),
  website: z.string().max(200).optional().default(''),
  startedAt: z.number().int().positive().optional(),
  token: z.string().max(200).optional().default(''),
  turnstileToken: z.string().max(2048).optional().default(''),
  lang: z.enum(['FR', 'EN']).optional().default('FR'),
});

const db = openDb(DATABASE_PATH);

// Page d'accueil pré-rendue avec le contenu publié (servie par Apache).
const site = createSite({
  bundlePath: fileURLToPath(new URL('../render/entry-server.js', import.meta.url)),
  outDir: path.join(path.dirname(DATABASE_PATH), 'site'),
  publicIndexPath: process.env.PUBLIC_INDEX_PATH || '',
});

const quota = createQuotaStore({
  filePath: path.join(process.cwd(), 'data', 'quota.json'),
  dailyLimit: DAILY_SEND_LIMIT,
  monthlyLimit: MONTHLY_SEND_LIMIT,
});

function stripControl(value) {
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
}

function escapeHeaderSafe(value) {
  return stripControl(value).replace(/[\r\n]/g, '');
}

function jsonError(res, status, code) {
  return res.status(status).json({ ok: false, error: code });
}

async function verifyTurnstile(token, ip) {
  if (!TURNSTILE_SECRET) return true;
  if (!token) return false;

  const body = new URLSearchParams({
    secret: TURNSTILE_SECRET,
    response: token,
  });
  if (ip) body.set('remoteip', ip);

  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) return false;
  const payload = await response.json();
  return Boolean(payload?.success);
}

function originAllowed(req) {
  const origin = req.get('origin');
  if (origin) return ALLOWED_ORIGINS.includes(origin);

  const referer = req.get('referer');
  if (!referer) return NODE_ENV !== 'production';
  try {
    const refOrigin = new URL(referer).origin;
    return ALLOWED_ORIGINS.includes(refOrigin);
  } catch {
    return false;
  }
}

/** Vrai IP client derrière Cloudflare/Apache (pas l'IP edge CF). */
function clientIp(req) {
  return clientIpFrom(req);
}

if (!RESEND_API_KEY.startsWith('re_')) {
  console.error('[haythi-api] RESEND_API_KEY manquante ou invalide');
  if (NODE_ENV === 'production') process.exit(1);
}

const resend = RESEND_API_KEY.startsWith('re_') ? new Resend(RESEND_API_KEY) : null;
const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'same-site' },
  }),
);

const publicCors = cors({
  origin(origin, callback) {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(new Error('CORS_DENIED'));
  },
  methods: ['POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type'],
  maxAge: 600,
});

// Le cookie de session (haythi_admin) est envoyé via `credentials: true` ; l'en-tête
// Cookie n'est pas un en-tête CORS (interdit côté navigateur), seul X-CSRF-Token l'est.
const adminCors = cors({
  origin: ADMIN_ORIGINS,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
  maxAge: 600,
});

app.use((req, res, next) => {
  const origin = req.get('origin');
  if (origin && ADMIN_ORIGINS.includes(origin)) {
    adminCors(req, res, next);
    return;
  }
  publicCors(req, res, next);
});

// Le contenu d'une page dépasse la limite générale.
app.use('/api/admin/content', express.json({ limit: '64kb', strict: true }));
app.use('/api/admin/legal', express.json({ limit: '96kb', strict: true }));

app.use(
  express.json({
    limit: MAX_BODY_BYTES,
    strict: true,
    type: ['application/json'],
  }),
);

// Anti-spam du formulaire : seuils et défenses configurables depuis le back-office (spam.js).
let antispamSecret = '';
try {
  antispamSecret = `antispam:${getSessionSecret()}`;
} catch {
  /* sans secret de session : jetons valables jusqu'au redémarrage */
}
const guard = createContactGuard(db, { clientIp, nodeEnv: NODE_ENV, secret: antispamSecret || undefined });
const contactLimiter = guard.rateLimit;

// Beacon de visite : très limité par IP (1 hit de page ≈ quelques requêtes par minute).
const beaconLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'RATE_LIMIT' },
  keyGenerator: (req) => clientIp(req) || req.ip || 'unknown',
});

app.locals.db = db;

let adminEnabled = true;
try {
  getSessionSecret();
} catch (err) {
  adminEnabled = false;
  console.error('[haythi-api] admin API disabled:', err.message);
}
if (adminEnabled) {
  app.use(
    '/api/admin',
    createAdminRouter({
      resend,
      resendFrom: RESEND_FROM,
      resendTo: RESEND_TO,
      clientIp,
      mediaDir: MEDIA_DIR,
      onPublish: () => site.regenerate(db),
      translator: createTranslator({
        // Clé saisie dans le back-office, sinon celle du .env.
        apiKey: () => getSecret(db, TRANSLATE_KEY) || process.env.ANTHROPIC_API_KEY || '',
        model: process.env.TRANSLATE_MODEL || undefined,
        baseUrl: process.env.TRANSLATE_BASE_URL || undefined,
      }),
    }),
  );
}

app.get('/healthz', (_req, res) => {
  res.status(200).json({ ok: true, quota: quota.snapshot() });
});

app.get('/api/content/:lang', (req, res) => {
  const published = CONTENT_LANGS.includes(req.params.lang) && getPublished(db, req.params.lang);
  if (!published) return jsonError(res, 404, 'NOT_FOUND');
  res.set('Cache-Control', 'no-cache');
  return res.json({ page: published.page });
});

app.get('/api/site-settings', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  res.json(publicSiteSettings(getSiteSettings(db)));
});

app.use('/api/legal', createPublicLegalRouter(db));

app.get('/api/media/:name', createMediaHandler(MEDIA_DIR));

app.post(
  '/api/t',
  beaconLimiter,
  createBeaconHandler({
    ownHosts: ALLOWED_ORIGINS.map((o) => new URL(o).hostname),
    isAllowed: originAllowed,
    clientIp,
  }),
);

// Jeton horodaté signé : le formulaire le demande au chargement (délai minimal de remplissage).
app.get('/api/contact/token', beaconLimiter, guard.tokenHandler);

app.post('/api/contact', contactLimiter, async (req, res) => {
  try {
    if (!originAllowed(req)) {
      return jsonError(res, 403, 'ORIGIN_DENIED');
    }

    const contentType = req.get('content-type') || '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return jsonError(res, 415, 'UNSUPPORTED_MEDIA');
    }

    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      return jsonError(res, 422, 'INVALID_PAYLOAD');
    }

    const data = parsed.data;

    // Anti-spam configurable (honeypot, délai, contenu, listes) : faux succès, aucun e-mail,
    // aucun quota consommé ; avec la quarantaine, le message est gardé avec le statut « spam ».
    const ip = clientIp(req);
    const verdict = guard.check(data, ip);
    if (verdict.spam) {
      const quarantinedId = guard.handleSpam(verdict, data, ip);
      console.warn('[haythi-api] contact ignored', verdict.reason, quarantinedId ? '(quarantined)' : '');
      return res.status(200).json({ ok: true });
    }

    const turnstileOk = await verifyTurnstile(data.turnstileToken, ip);
    if (!turnstileOk) {
      return jsonError(res, 403, 'CAPTCHA_FAILED');
    }

    const email = escapeHeaderSafe(data.email.toLowerCase());
    const name = escapeHeaderSafe(data.name);
    const company = escapeHeaderSafe(data.company || '');
    const message = stripControl(data.message);
    const protocolLabel = PROTOCOLS[data.subject];
    const refId = `haythi-contact-${Date.now()}`;

    // 2 envois Resend : notif interne + accusé utilisateur
    const SEND_UNITS = 2;
    const gate = quota.canSend({
      email,
      ip,
      units: SEND_UNITS,
      emailCooldownMs: EMAIL_COOLDOWN_MS,
      ipHourMax: IP_HOUR_MAX,
      ipDayMax: IP_DAY_MAX,
    });

    // Double-submit même email : faux succès, pas de 2e lead.
    if (!gate.ok && gate.error === 'EMAIL_COOLDOWN') {
      console.warn('[haythi-api] quota block', gate.error, 'ip=' + ip);
      return res.status(200).json({ ok: true, deduped: true });
    }

    // Toujours persister un lead légitime. Si le quota IP/jour bloque l'envoi,
    // le BO reçoit quand même la demande (email_status=failed).
    let leadId = null;
    try {
      ({ id: leadId } = createLead(db, {
        name,
        company,
        email,
        subject: data.subject,
        message,
        lang: data.lang || 'FR',
      }));
    } catch (dbErr) {
      console.error('[haythi-api] lead insert fail', dbErr?.message || dbErr);
    }

    if (!gate.ok) {
      console.warn('[haythi-api] quota block', gate.error, 'ip=' + ip, 'lead=' + (leadId || '-'));
      if (leadId) {
        try {
          setLeadEmailStatus(db, leadId, 'failed');
        } catch (dbErr) {
          console.error('[haythi-api] lead status fail', dbErr?.message || dbErr);
        }
      }
      if (
        gate.error === 'IP_HOUR_LIMIT' ||
        gate.error === 'IP_DAY_LIMIT' ||
        gate.error === 'DAILY_QUOTA' ||
        gate.error === 'MONTHLY_QUOTA'
      ) {
        return res.status(200).json({ ok: true, throttled: true });
      }
      return jsonError(res, 429, gate.error);
    }

    if (!resend) {
      if (leadId) {
        try {
          setLeadEmailStatus(db, leadId, 'failed');
        } catch (dbErr) {
          console.error('[haythi-api] lead status fail', dbErr?.message || dbErr);
        }
      }
      return jsonError(res, 500, 'SERVER_CONFIG');
    }

    const markLead = (status) => {
      if (!leadId) return;
      try {
        setLeadEmailStatus(db, leadId, status);
      } catch (dbErr) {
        console.error('[haythi-api] lead status fail', dbErr?.message || dbErr);
      }
    };

    const textBody = [
      'IDENTIFIER: ' + name,
      'ORGANIZATION: ' + (company || 'N/A'),
      'COMMS_CHANNEL: ' + email,
      'PROTOCOL_TYPE: ' + protocolLabel,
      'CLIENT_IP: ' + (ip || 'unknown'),
      '',
      'MISSION_DETAILS:',
      message,
    ].join('\n');

    let notifyResult;
    try {
      notifyResult = await resend.emails.send({
        from: RESEND_FROM,
        to: [getNotifyEmail(db, RESEND_TO)],
        replyTo: email,
        subject: `[HAYTHI] ${protocolLabel} - ${name}`.slice(0, 200),
        text: textBody,
        headers: {
          'X-Entity-Ref-ID': refId,
        },
        tags: [{ name: 'source', value: 'contact-form' }],
      });
    } catch (sendErr) {
      console.error('[haythi-api] resend throw', sendErr?.message || sendErr);
      markLead('failed');
      return jsonError(res, 502, 'UPSTREAM_THROW');
    }

    if (notifyResult?.error) {
      console.error('[haythi-api] resend error', JSON.stringify(notifyResult.error));
      markLead('failed');
      return jsonError(res, 502, 'UPSTREAM_REJECTED');
    }

    const ack = buildAckEmail({
      lang: data.lang || 'FR',
      name,
      subjectKey: data.subject,
    });

    let unitsUsed = 1;
    let ackOk = false;
    try {
      let ackResult = await resend.emails.send({
        from: RESEND_FROM,
        to: [email],
        replyTo: getNotifyEmail(db, RESEND_TO),
        subject: ack.subject,
        text: ack.text,
        html: ack.html,
        headers: {
          'X-Entity-Ref-ID': `${refId}-ack`,
        },
        tags: [
          { name: 'source', value: 'contact-ack' },
          { name: 'type', value: 'ack' },
          { name: 'lang', value: data.lang === 'EN' ? 'en' : 'fr' },
        ],
      });
      // Fallback texte si HTML rejeté par Resend
      if (ackResult?.error) {
        console.error('[haythi-api] ack html error', JSON.stringify(ackResult.error));
        ackResult = await resend.emails.send({
          from: RESEND_FROM,
          to: [email],
          replyTo: getNotifyEmail(db, RESEND_TO),
          subject: ack.subject,
          text: ack.text,
          tags: [
            { name: 'source', value: 'contact-ack' },
            { name: 'type', value: 'ack-text' },
          ],
        });
      }
      if (ackResult?.error) {
        console.error('[haythi-api] ack text error', JSON.stringify(ackResult.error));
      } else {
        unitsUsed = SEND_UNITS;
        ackOk = true;
      }
    } catch (ackErr) {
      console.error('[haythi-api] ack throw', ackErr?.message || ackErr);
    }

    markLead(ackOk ? 'sent' : 'partial');

    try {
      const usage = quota.recordSend({ email, ip, units: unitsUsed });
      console.log('[haythi-api] sent', usage.dayCount + '/' + usage.dailyLimit, 'day', 'units=' + unitsUsed);
    } catch (quotaErr) {
      console.error('[haythi-api] quota write fail', quotaErr?.message || quotaErr);
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    if (err?.type === 'entity.too.large') {
      return jsonError(res, 413, 'PAYLOAD_TOO_LARGE');
    }
    console.error('[haythi-api] unhandled', err?.stack || err?.message || 'error');
    return jsonError(res, 500, 'INTERNAL');
  }
});

app.use((err, _req, res, _next) => {
  if (err?.message === 'CORS_DENIED') {
    return jsonError(res, 403, 'CORS_DENIED');
  }
  if (err?.type === 'entity.too.large') {
    return jsonError(res, 413, 'PAYLOAD_TOO_LARGE');
  }
  console.error('[haythi-api] middleware', err?.message || 'error');
  return jsonError(res, 500, 'INTERNAL');
});

app.use((_req, res) => jsonError(res, 404, 'NOT_FOUND'));

// Au démarrage : réaligne la page sur le build déployé et le contenu publié.
site.regenerate(db).then((result) => console.log('[haythi-api] site', result.status || result.error));

app.listen(PORT, HOST, () => {
  const q = quota.snapshot();
  console.log(`[haythi-api] listening on ${HOST}:${PORT} (${NODE_ENV})`);
  console.log(`[haythi-api] quota ${q.dayCount}/${q.dailyLimit} day, ${q.monthCount}/${q.monthlyLimit} month`);
});
