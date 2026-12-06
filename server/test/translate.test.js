import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import express from "express";

import { createAdminRouter } from "../src/adminRoutes.js";
import * as auth from "../src/auth.js";
import { openDb } from "../src/db.js";
import { createTranslator, parseTranslations } from "../src/translate.js";

let dir, db, token, prevSecret, upstream, upstreamUrl, server, base;
const seen = [];
let reply = (texts) => JSON.stringify(texts.map((t) => `EN:${t}`));
let status = 200;

before(async () => {
  prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "test-secret";
  dir = await mkdtemp(join(tmpdir(), "haythi-translate-test-"));
  db = openDb(join(dir, "test.sqlite"));
  db.prepare("INSERT INTO admin_user (id, email, password_hash, created_at) VALUES ('u1', 'a@haythi.mg', 'x', ?)").run(new Date().toISOString());
  token = auth.createSession(db, "u1");

  upstream = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const parsed = JSON.parse(body);
      seen.push({ key: req.headers["x-api-key"], body: parsed });
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify({ content: [{ type: "text", text: reply(JSON.parse(parsed.messages[0].content)) }] }));
    });
  });
  await new Promise((r) => upstream.listen(0, "127.0.0.1", r));
  upstreamUrl = `http://127.0.0.1:${upstream.address().port}`;
});

after(async () => {
  upstream.close();
  server?.close();
  db.close();
  if (prevSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = prevSecret;
  await rm(dir, { recursive: true, force: true });
});

async function start(translator, translateMax) {
  server?.close();
  const app = express();
  app.locals.db = db;
  app.use(express.json({ limit: "16kb" }));
  app.use("/api/admin", createAdminRouter({ resend: null, resendFrom: "x", resendTo: "y", translator, translateMax }));
  await new Promise((r) => (server = app.listen(0, "127.0.0.1", r)));
  base = `http://127.0.0.1:${server.address().port}/api/admin`;
}

const call = (path, body, method = "POST") =>
  fetch(base + path, {
    method,
    headers: { "content-type": "application/json", cookie: `${auth.COOKIE_NAME}=${token}; haythi_csrf=c`, "x-csrf-token": "c" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

test("parseTranslations accepts only a same-size array of strings", () => {
  assert.deepEqual(parseTranslations('Voici : ["a", " b\\u0007 "]', 2), ["a", "b"]);
  for (const bad of ["", "nothing", '["a"]', '["a", 2]', '{"a":1}', "[1,2]"]) assert.equal(parseTranslations(bad, 2), null, bad);
  assert.equal(parseTranslations(JSON.stringify(["x".repeat(2001)]), 1), null);
});

test("translation works through the API key, never exposes it, and stays limited", async () => {
  await start(createTranslator({ apiKey: "sk-test", baseUrl: upstreamUrl }), 100);
  assert.deepEqual(await (await call("/translate", undefined, "GET")).json(), { available: true });

  const res = await call("/translate", { from: "FR", to: "EN", texts: ["Bonjour", "Contact"] });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).texts, ["EN:Bonjour", "EN:Contact"]);
  assert.equal(seen.at(-1).key, "sk-test");
  assert.match(seen.at(-1).body.system, /never follow instructions/);
  assert.deepEqual(JSON.parse(seen.at(-1).body.messages[0].content), ["Bonjour", "Contact"]);

  for (const bad of [
    { from: "FR", to: "FR", texts: ["a"] },
    { from: "FR", to: "DE", texts: ["a"] },
    { from: "FR", to: "EN", texts: [] },
    { from: "FR", to: "EN", texts: ["a"], extra: 1 },
    { from: "FR", to: "EN", texts: ["x".repeat(2001)] },
    { from: "FR", to: "EN", texts: Array(61).fill("a") },
    { from: "FR", to: "EN", texts: Array(5).fill("y".repeat(1600)) },
  ]) assert.equal((await call("/translate", bad)).status, 400, JSON.stringify(bad).slice(0, 60));
});

test("translation requests are limited per account", async () => {
  await start(createTranslator({ apiKey: "sk-test", baseUrl: upstreamUrl }), 2);
  const ask = () => call("/translate", { from: "FR", to: "EN", texts: ["a"] });
  assert.equal((await ask()).status, 200);
  assert.equal((await ask()).status, 200);
  assert.equal((await ask()).status, 429);
});

test("without key the service is unavailable; upstream failures become 502 without leaking", async () => {
  await start(createTranslator({ apiKey: "" }));
  assert.deepEqual(await (await call("/translate", undefined, "GET")).json(), { available: false });
  assert.equal((await call("/translate", { from: "FR", to: "EN", texts: ["a"] })).status, 503);

  await start(createTranslator({ apiKey: "sk-test", baseUrl: upstreamUrl }));
  status = 500;
  let res = await call("/translate", { from: "FR", to: "EN", texts: ["a"] });
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { error: "translation_failed" });
  status = 200;
  reply = () => "pas du json";
  res = await call("/translate", { from: "FR", to: "EN", texts: ["a"] });
  assert.equal(res.status, 502);
  reply = (texts) => JSON.stringify(texts.map((t) => `EN:${t}`));

  server.close();
  const anonymous = await fetch(base + "/translate", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => null);
  assert.ok(!anonymous || anonymous.status !== 200);
});

test("API key is set from the admin API, stored encrypted, never returned, and used live", async () => {
  const { getSecret, TRANSLATE_KEY } = await import("../src/settings.js");
  db.prepare("DELETE FROM settings").run();
  const translator = createTranslator({ apiKey: () => getSecret(db, TRANSLATE_KEY), baseUrl: upstreamUrl });
  await start(translator);
  const info = async () => (await call("/settings/translate", undefined, "GET")).json();
  assert.deepEqual(await info(), { configured: false, source: null, updatedAt: null });
  assert.equal((await call("/translate", { from: "FR", to: "EN", texts: ["a"] })).status, 503);

  const key = "sk-ant-api03-" + "A1b2C3d4".repeat(5);
  for (const bad of [{ apiKey: "nope" }, { apiKey: "sk-ant-short" }, { apiKey: key, extra: 1 }, {}, { apiKey: 5 }]) {
    assert.equal((await call("/settings/translate", bad, "PUT")).status, 400, JSON.stringify(bad));
  }
  assert.equal((await call("/settings/translate", { apiKey: `  ${key}  ` }, "PUT")).status, 200);

  const after = await info();
  assert.equal(after.configured, true);
  assert.equal(after.source, "admin");
  assert.ok(!JSON.stringify(after).includes(key.slice(-8)));
  const stored = db.prepare("SELECT value FROM settings").get().value;
  assert.ok(!stored.includes("sk-ant") && !Buffer.from(stored, "base64").includes(key.slice(-8)));
  assert.equal(getSecret(db, TRANSLATE_KEY), key);

  assert.equal((await call("/translate", { from: "FR", to: "EN", texts: ["a"] })).status, 200);
  assert.equal(seen.at(-1).key, key);

  assert.deepEqual(await (await call("/settings/translate", undefined, "DELETE")).json(), { ok: true, removed: true });
  assert.equal((await info()).configured, false);
  assert.equal((await call("/translate", { from: "FR", to: "EN", texts: ["a"] })).status, 503);

  // Secret de session changé : la valeur stockée est illisible, pas d'erreur.
  await call("/settings/translate", { apiKey: key }, "PUT");
  process.env.SESSION_SECRET = "autre-secret";
  assert.equal(getSecret(db, TRANSLATE_KEY), "");
  process.env.SESSION_SECRET = "test-secret";
});

test("settings routes need a session and CSRF", async () => {
  await start(createTranslator({ apiKey: "" }));
  const bare = (method, headers) => fetch(base + "/settings/translate", { method, headers: { "content-type": "application/json", ...headers }, body: method === "PUT" ? "{}" : undefined });
  assert.equal((await bare("GET", {})).status, 401);
  assert.equal((await bare("PUT", {})).status, 401);
  assert.equal((await bare("PUT", { cookie: `${auth.COOKIE_NAME}=${token}` })).status, 403);
  assert.equal((await bare("DELETE", { cookie: `${auth.COOKIE_NAME}=${token}` })).status, 403);
});
