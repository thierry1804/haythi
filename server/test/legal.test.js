import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import express from "express";

import { createAdminRouter } from "../src/adminRoutes.js";
import * as auth from "../src/auth.js";
import { openDb } from "../src/db.js";
import { createPublicLegalRouter, resolveVariables } from "../src/features/legal.js";
import { getSiteSettings, saveSiteSettings } from "../src/features/siteSettings.js";

let dir, db, token, prevSecret, server, base;

before(async () => {
  prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "test-secret";
  dir = await mkdtemp(join(tmpdir(), "haythi-legal-test-"));
  db = openDb(join(dir, "test.sqlite"));
  db.prepare("INSERT INTO admin_user (id, email, password_hash, created_at) VALUES ('u1', 'a@haythi.mg', 'x', ?)").run(new Date().toISOString());
  token = auth.createSession(db, "u1");
  const app = express();
  app.locals.db = db;
  app.use("/api/admin/legal", express.json({ limit: "96kb" }));
  app.use("/api/admin", createAdminRouter({ resend: null, resendFrom: "x", resendTo: "y" }));
  app.use("/api/legal", createPublicLegalRouter(db));
  await new Promise((r) => (server = app.listen(0, "127.0.0.1", r)));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  db.close();
  if (prevSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = prevSecret;
  await rm(dir, { recursive: true, force: true });
});

const call = (path, body, method = body === undefined ? "GET" : "POST") =>
  fetch(`${base}/api/admin${path}`, {
    method,
    headers: { "content-type": "application/json", cookie: `${auth.COOKIE_NAME}=${token}; haythi_csrf=c`, "x-csrf-token": "c" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const pub = (path) => fetch(`${base}/api/legal${path}`);

test("list shows four documents, starting empty with the starter templates available", async () => {
  const body = await (await call("/legal")).json();
  assert.deepEqual(body.documents.map((d) => d.type), ["mentions", "terms", "sales", "privacy"]);
  assert.equal(body.documents[0].langs.FR.status, "empty");
  assert.equal(body.company.complete, false);
  assert.ok(body.company.missing.includes("director"));
  const d = await (await call("/legal/mentions/FR")).json();
  assert.equal(d.isTemplate, true);
  assert.match(d.body, /\{\{company\.name\}\}/);
  assert.match(d.body, /LCEN|Directeur de la publication/);
});

test("draft CRUD validates input and never reaches the public route", async () => {
  assert.equal((await call("/legal/nope/FR")).status, 404);
  assert.equal((await call("/legal/terms/DE")).status, 404);
  for (const bad of [{}, { title: "", body: "x" }, { title: "t" }, { title: "t", body: "x", extra: 1 }, { title: "t", body: "x".repeat(60001) }]) {
    assert.equal((await call("/legal/terms/FR", bad, "PUT")).status, 400);
  }
  const saved = await (await call("/legal/terms/FR", { title: "CGU", body: "## Secret brouillon" }, "PUT")).json();
  assert.equal(saved.status, "draft");
  assert.equal(saved.isTemplate, false);
  assert.equal((await pub("/terms/FR")).status, 404);
  assert.deepEqual(await (await pub("")).json(), { documents: { FR: [], EN: [] } });
});

test("publish exposes only the published version, drafts stay hidden, history and restore work", async () => {
  await call("/legal/terms/FR", { title: "CGU v1", body: "## Un\n\nTexte un" }, "PUT");
  let r = await (await call("/legal/terms/FR/publish", {})).json();
  assert.equal(r.version, 1);
  assert.equal(r.status, "published");

  await call("/legal/terms/FR", { title: "CGU v2 brouillon", body: "SECRET-BROUILLON" }, "PUT");
  assert.equal((await (await call("/legal/terms/FR")).json()).status, "modified");
  let live = await (await pub("/terms/FR")).json();
  assert.equal(live.title, "CGU v1");
  assert.ok(!JSON.stringify(live).includes("SECRET"));
  assert.match((await pub("/terms/FR")).headers.get("cache-control"), /max-age=\d+/);

  r = await (await call("/legal/terms/FR/publish", {})).json();
  assert.equal(r.version, 2);
  assert.deepEqual(r.versions.map((v) => v.version), [2, 1]);
  assert.equal((await (await pub("/terms/FR")).json()).title, "CGU v2 brouillon");
  assert.deepEqual((await (await pub("")).json()).documents.FR, [{ type: "terms", title: "CGU v2 brouillon" }]);
  assert.equal((await pub("/terms/EN")).status, 404);

  const old = await (await call("/legal/terms/FR/versions/1")).json();
  assert.equal(old.title, "CGU v1");
  assert.equal((await call("/legal/terms/FR/versions/9")).status, 404);
  assert.equal((await call("/legal/terms/FR/restore", { version: 9 })).status, 404);
  assert.equal((await call("/legal/terms/FR/restore", { version: "1" })).status, 400);
  const restored = await (await call("/legal/terms/FR/restore", { version: 1 })).json();
  assert.equal(restored.title, "CGU v1");
  assert.equal(restored.status, "modified");
  assert.equal((await (await pub("/terms/FR")).json()).title, "CGU v2 brouillon", "restoring only touches the draft");

  const reset = await (await call("/legal/terms/FR/reset", {})).json();
  assert.match(reset.body, /Objet/);
});

test("publishing a never-edited document publishes the starter template", async () => {
  const r = await (await call("/legal/privacy/EN/publish", {})).json();
  assert.equal(r.version, 1);
  const live = await (await pub("/privacy/EN")).json();
  assert.equal(live.title, "Privacy policy");
  assert.ok(!live.body.includes("{{"), "no variable left unresolved");
});

test("variables are resolved from company settings, escaped, and blanked when missing", () => {
  const values = { "company.name": "Haythi *SARL*", "company.email": "[x](javascript:alert(1))", updatedAt: "1 mai 2026" };
  assert.equal(resolveVariables("A {{company.name}} / {{ updatedAt }}", values), "A Haythi \\*SARL\\* / 1 mai 2026");
  assert.equal(resolveVariables("[{{company.email}}]", values), "[\\[x\\]\\(javascript:alert\\(1\\)\\)]");
  assert.equal(resolveVariables("x{{company.director}}y{{evil.var}}z", values), "xyz");
  assert.equal(resolveVariables("{{company.director}}", values, true), "**[company.director ?]**");
});

test("admin preview marks missing company data; public output resolves real settings, escaped", async () => {
  await call("/legal/sales/FR", { title: "CGV", body: "Directeur : {{company.director}}" }, "PUT");
  const preview = await (await call("/legal/sales/FR/preview")).json();
  assert.equal(preview.body, "Directeur : **[company.director ?]**");
  await call("/legal/sales/FR/publish", {});
  assert.equal((await (await pub("/sales/FR")).json()).body, "Directeur : ");

  const settings = getSiteSettings(db);
  saveSiteSettings(db, { ...settings, company: { ...settings.company, director: "Jane *Doe* [x](javascript:1)" } });
  assert.equal((await (await call("/legal/sales/FR/preview")).json()).body, "Directeur : Jane \\*Doe\\* \\[x\\]\\(javascript:1\\)");
  const live = await (await pub("/sales/FR")).json();
  assert.ok(live.body.includes("Jane \\*Doe\\*"));
  const detail = await (await call("/legal/sales/FR")).json();
  assert.ok(!detail.missing.includes("director"));
});

test("session and CSRF are required on every admin legal route", async () => {
  const anon = await fetch(`${base}/api/admin/legal`);
  assert.equal(anon.status, 401);
  const noCsrf = await fetch(`${base}/api/admin/legal/terms/FR`, {
    method: "PUT",
    headers: { "content-type": "application/json", cookie: `${auth.COOKIE_NAME}=${token}; haythi_csrf=c` },
    body: JSON.stringify({ title: "x", body: "x" }),
  });
  assert.equal(noCsrf.status, 403);
  const noCsrfPublish = await fetch(`${base}/api/admin/legal/terms/FR/publish`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: `${auth.COOKIE_NAME}=${token}; haythi_csrf=c`, "x-csrf-token": "other" },
    body: "{}",
  });
  assert.equal(noCsrfPublish.status, 403);
  assert.equal((await fetch(`${base}/api/legal/terms/FR`, { method: "PUT" })).status === 200, false);
});
