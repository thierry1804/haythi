import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import express from "express";

import { createAdminRouter } from "../src/adminRoutes.js";
import * as auth from "../src/auth.js";
import {
  getDraft,
  getPublished,
  listPublished,
  publishDraft,
  restoreToDraft,
  saveDraft,
  VERSION_LIST_LIMIT,
} from "../src/content.js";
import { openDb } from "../src/db.js";

const defaults = JSON.parse(
  readFileSync(new URL("../../src/content/default.json", import.meta.url), "utf8"),
);

let dir;
let db;
let server;
let base;
let token;
let prevSecret;

before(async () => {
  prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "test-secret";
  dir = await mkdtemp(join(tmpdir(), "haythi-versions-test-"));
  db = openDb(join(dir, "test.sqlite"));
  db.prepare(
    "INSERT INTO admin_user (id, email, password_hash, created_at) VALUES ('u1', 'a@haythi.mg', 'x', ?)",
  ).run(new Date().toISOString());
  token = auth.createSession(db, "u1");
  const app = express();
  app.locals.db = db;
  app.use("/api/admin", createAdminRouter({ resend: null, resendFrom: "x", resendTo: "y" }));
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}/api/admin/content`;
});

after(async () => {
  server.close();
  db.close();
  if (prevSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = prevSecret;
  await rm(dir, { recursive: true, force: true });
});

beforeEach(() => db.prepare("DELETE FROM content_versions").run());

function titled(title) {
  const page = structuredClone(defaults.FR);
  page.content[0].props.main[1].props.lead = title;
  return page;
}

function publish(lang, title) {
  saveDraft(db, lang, titled(title));
  publishDraft(db, lang);
  return listPublished(db, lang)[0].id;
}

const titleOf = (saved) => saved.page.content[0].props.main[1].props.lead;

function insertRaw(id, json, state = "published") {
  db.prepare(
    "INSERT INTO content_versions (id, lang, state, data_json, created_at) VALUES (?, 'FR', ?, ?, ?)",
  ).run(id, state, json, new Date().toISOString());
}

test("lists published versions of one language, newest first and bounded", () => {
  const ids = [];
  for (let i = 0; i < VERSION_LIST_LIMIT + 3; i++) ids.push(publish("FR", `v${i}`));
  publish("EN", "en");
  saveDraft(db, "FR", titled("brouillon"));
  const versions = listPublished(db, "FR");
  assert.deepEqual(
    versions.map((v) => v.id),
    ids.reverse().slice(0, VERSION_LIST_LIMIT),
  );
  assert.deepEqual(Object.keys(versions[0]).sort(), ["id", "publishedAt"]);
});

test("restore replaces the draft only and leaves the published page", () => {
  const old = publish("FR", "ancienne");
  publish("FR", "actuelle");
  saveDraft(db, "FR", titled("brouillon"));
  assert.equal(titleOf(restoreToDraft(db, "FR", old)), "ancienne");
  assert.equal(titleOf(getDraft(db, "FR")), "ancienne");
  assert.equal(titleOf(getPublished(db, "FR")), "actuelle");
  assert.equal(listPublished(db, "FR").length, 2);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM content_versions WHERE state = 'draft'").get().n, 1);
});

test("restore refuses other languages, drafts and invalid stored data", () => {
  const en = publish("EN", "en");
  saveDraft(db, "FR", titled("brouillon"));
  insertRaw("draft-id", JSON.stringify(titled("x")), "draft");
  insertRaw("bad-json", "{");
  insertRaw("bad-schema", JSON.stringify({ root: { props: {} }, content: [{ type: "RawHtml" }] }));
  const draftsBefore = db.prepare("SELECT id FROM content_versions WHERE state = 'draft'").all();
  for (const id of [en, "draft-id", "unknown"]) {
    assert.deepEqual(restoreToDraft(db, "FR", id), { error: "not_found" }, id);
  }
  for (const id of ["bad-json", "bad-schema"]) {
    assert.deepEqual(restoreToDraft(db, "FR", id), { error: "invalid_version" }, id);
  }
  assert.deepEqual(db.prepare("SELECT id FROM content_versions WHERE state = 'draft'").all(), draftsBefore);
});

function call(path, { method = "GET", session = true, csrf = true } = {}) {
  const cookies = [];
  if (session) cookies.push(`${auth.COOKIE_NAME}=${token}`);
  if (csrf) cookies.push("haythi_csrf=c");
  const headers = { cookie: cookies.join("; ") };
  if (csrf) headers["x-csrf-token"] = "c";
  return fetch(base + path, { method, headers });
}

test("routes require session and CSRF, and map errors", async () => {
  const old = publish("FR", "ancienne");
  publish("FR", "actuelle");
  insertRaw("bad", "{}");
  const restore = (lang, id, opts) =>
    call(`/${lang}/versions/${id}/restore`, { method: "POST", ...opts });

  assert.equal((await call("/FR/versions", { session: false })).status, 401);
  assert.equal((await restore("FR", old, { session: false })).status, 401);
  assert.equal((await restore("FR", old, { csrf: false })).status, 403);
  assert.equal(getDraft(db, "FR"), null);

  const list = await call("/FR/versions");
  assert.equal(list.status, 200);
  assert.equal((await list.json()).versions.length, 3);
  assert.equal((await call("/DE/versions")).status, 404);
  assert.equal((await restore("EN", old)).status, 404);
  assert.equal((await restore("FR", "bad")).status, 422);

  const ok = await restore("FR", old);
  assert.equal(ok.status, 200);
  assert.equal(titleOf(await ok.json()), "ancienne");
  assert.equal(titleOf(getDraft(db, "FR")), "ancienne");
});
