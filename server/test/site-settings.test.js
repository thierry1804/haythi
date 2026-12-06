import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import express from "express";

import { createAdminRouter } from "../src/adminRoutes.js";
import * as auth from "../src/auth.js";
import { openDb } from "../src/db.js";
import { DEFAULTS, getNotifyEmail, getSiteSettings, publicSiteSettings } from "../src/features/siteSettings.js";
import { applySeo, composePage, createSite } from "../src/site.js";

let dir, db, token, prevSecret, server, base, regenerated;
const sent = [];
const resend = { emails: { send: async (m) => (sent.push(m), { data: { id: "x" } }) } };

before(async () => {
  prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "test-secret";
  dir = await mkdtemp(join(tmpdir(), "haythi-settings-test-"));
  db = openDb(join(dir, "test.sqlite"));
  db.prepare("INSERT INTO admin_user (id, email, password_hash, created_at) VALUES ('u1', 'a@haythi.mg', 'x', ?)").run(new Date().toISOString());
  token = auth.createSession(db, "u1");
  regenerated = 0;
  const app = express();
  app.locals.db = db;
  app.use(express.json({ limit: "16kb" }));
  app.use("/api/admin", createAdminRouter({ resend, resendFrom: "x@y.z", resendTo: "env@haythi.mg", onPublish: async () => (regenerated++, { ok: true, status: "generated" }) }));
  await new Promise((r) => (server = app.listen(0, "127.0.0.1", r)));
  base = `http://127.0.0.1:${server.address().port}/api/admin`;
});

after(async () => {
  server.close();
  db.close();
  if (prevSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = prevSecret;
  await rm(dir, { recursive: true, force: true });
});

const call = (path, body, method = "GET", { cookie = true, csrf = true } = {}) =>
  fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(cookie ? { cookie: `${auth.COOKIE_NAME}=${token}; haythi_csrf=c` } : {}),
      ...(csrf ? { "x-csrf-token": "c" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const valid = () => {
  const s = structuredClone(DEFAULTS);
  s.contact.notifyEmail = "leads@haythi.mg";
  s.contact.phone = "+261 34 00 000 00";
  s.social.linkedin = "https://www.linkedin.com/in/haythi";
  s.seo.ogImage = "/api/media/abc.webp";
  return s;
};

test("defaults are returned before anything is saved", async () => {
  const res = await call("/site-settings");
  assert.equal(res.status, 200);
  const { settings } = await res.json();
  assert.deepEqual(settings, DEFAULTS);
  assert.equal(getNotifyEmail(db, "env@haythi.mg"), "env@haythi.mg");
});

test("session and CSRF are required", async () => {
  assert.equal((await call("/site-settings", undefined, "GET", { cookie: false })).status, 401);
  assert.equal((await call("/site-settings", valid(), "PUT", { cookie: false })).status, 401);
  assert.equal((await call("/site-settings", valid(), "PUT", { csrf: false })).status, 403);
  assert.equal((await call("/site-settings/test-email", {}, "POST", { csrf: false })).status, 403);
});

test("strict validation rejects bad values and unknown keys", async () => {
  const mutate = (fn) => {
    const s = valid();
    fn(s);
    return s;
  };
  const bad = [
    mutate((s) => (s.social.linkedin = "http://linkedin.com/x")),
    mutate((s) => (s.social.github = "javascript:alert(1)")),
    mutate((s) => (s.contact.notifyEmail = "not-an-email")),
    mutate((s) => (s.seo.FR.title = "<script>alert(1)</script>")),
    mutate((s) => (s.company.name = "x".repeat(121))),
    mutate((s) => (s.seo.ogImage = "//evil.example/x.png")),
    mutate((s) => (s.contact.phone = "call me")),
    mutate((s) => (s.extra = 1)),
    mutate((s) => (s.company.extra = 1)),
    mutate((s) => delete s.social),
  ];
  for (const body of bad) assert.equal((await call("/site-settings", body, "PUT")).status, 400, JSON.stringify(body).slice(0, 80));
  assert.equal(regenerated, 0);
  assert.deepEqual(getSiteSettings(db), DEFAULTS);
});

test("valid settings persist, regenerate the site and reach the notify address", async () => {
  const res = await call("/site-settings", valid(), "PUT");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.site.ok, true);
  assert.equal(regenerated, 1);
  assert.deepEqual(getSiteSettings(db), valid());
  assert.equal(getNotifyEmail(db, "env@haythi.mg"), "leads@haythi.mg");
  assert.deepEqual((await (await call("/site-settings")).json()).settings, valid());
});

test("public subset never contains the notification address", () => {
  const pub = publicSiteSettings(getSiteSettings(db));
  assert.deepEqual(Object.keys(pub).sort(), ["company", "contact", "seo", "social"]);
  assert.deepEqual(Object.keys(pub.contact).sort(), ["address", "phone"]);
  assert.ok(!JSON.stringify(pub).includes("leads@haythi.mg"));
});

test("test email goes to the notify address and is rate limited", async () => {
  const res = await call("/site-settings/test-email", {}, "POST");
  assert.equal(res.status, 200);
  assert.deepEqual(sent.at(-1).to, ["leads@haythi.mg"]);
  let last = 200;
  for (let i = 0; i < 6 && last === 200; i++) last = (await call("/site-settings/test-email", {}, "POST")).status;
  assert.equal(last, 429);
});

test("SEO head is escaped and replaces previous tags", () => {
  const s = valid();
  s.seo.FR.title = 'A "quoted" <b> & title';
  s.seo.FR.description = "d'accent `tick`";
  const head = '<head><title>old</title><meta name="description" content="old"><meta property="og:title" content="old"><link rel="canonical" href="x"><script type="application/ld+json">{"@graph":[{"@type":"ProfessionalService","name":"H","contactPoint":{"email":"a@b.c"}}]}</script></head>';
  const out = applySeo(head, s, "https://haythi.mg");
  assert.ok(!out.includes("old"));
  assert.ok(out.includes("<title>A &#34;quoted&#34; &#60;b&#62; &#38; title</title>"));
  assert.equal(out.match(/<title>/g).length, 1);
  assert.ok(out.includes('content="https://haythi.mg/api/media/abc.webp"'));
  assert.ok(out.includes("summary_large_image"));
  assert.ok(out.includes("sameAs"));
  assert.ok(!/<b>|`/.test(out.replace(/<script[\s\S]*?<\/script>/g, "")));
});

test("JSON-LD cannot break out of its script tag", () => {
  const s = valid();
  s.company.name = "X</script><img src=x onerror=alert(1)>";
  // le serveur refuse les balises ; la défense en profondeur vaut aussi pour des données déjà stockées
  const out = applySeo('<head><script type="application/ld+json">{"@graph":[{"@type":"Organization"}]}</script></head>', s);
  assert.equal((out.match(/<\/script>/g) || []).length, 1);
  assert.ok(!out.includes("<img"));
});

test("regeneration writes SEO meta into the single generated page", async () => {
  const template = '<html><head><title>t</title></head><body><div id="root"></div></body></html>';
  const bundle = join(dir, "bundle.mjs");
  await writeFile(bundle, `export const template = ${JSON.stringify(template)}; export function render() { return "<p>x</p>"; }`);
  const outDir = join(dir, "out");
  const site = createSite({ bundlePath: bundle, outDir, log: { error() {} } });
  const { saveDraft, publishDraft } = await import("../src/content.js");
  const defaults = JSON.parse(readFileSync(new URL("../../src/content/default.json", import.meta.url), "utf8"));
  saveDraft(db, "FR", defaults.FR ?? defaults);
  publishDraft(db, "FR");
  const result = await site.regenerate(db);
  assert.equal(result.ok, true);
  const html = readFileSync(join(outDir, "index.html"), "utf8");
  assert.match(html, /<title>.*HAYTHI<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/haythi.mg\/" \/>/);
  assert.match(html, /hreflang="en"/);
  assert.ok(!existsSync(join(outDir, "sitemap.xml")), "single generated file");
});

test("composePage without settings keeps the template head untouched", () => {
  const t = '<html><head><title>keep</title></head><body><div id="root"></div></body></html>';
  assert.ok(composePage(t, "", {}).includes("<title>keep</title>"));
});
