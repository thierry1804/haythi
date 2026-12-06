import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import express from "express";

import { createAdminRouter } from "../src/adminRoutes.js";
import * as auth from "../src/auth.js";
import { openDb } from "../src/db.js";
import { saveImage } from "../src/media.js";

function png(w, h, salt) {
  const b = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b);
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  b.writeUInt8(salt, 30);
  return b;
}

let dir, db, server, base, token, prevSecret, media;
let used, unused;

before(async () => {
  prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "test-secret";
  dir = await mkdtemp(join(tmpdir(), "haythi-medialib-test-"));
  media = join(dir, "media");
  db = openDb(join(dir, "test.sqlite"));
  db.prepare("INSERT INTO admin_user (id, email, password_hash, created_at) VALUES ('u1', 'a@haythi.mg', 'x', ?)").run(
    new Date().toISOString(),
  );
  token = auth.createSession(db, "u1");
  used = saveImage(media, png(640, 480, 1)).url.split("/").pop();
  unused = saveImage(media, png(10, 20, 2)).url.split("/").pop();
  const page = { root: { props: {} }, content: [{ type: "Hero", props: { image: `/api/media/${used}` } }] };
  db.prepare("INSERT INTO content_versions (id, lang, state, data_json, created_at) VALUES ('d1','EN','draft',?,?)").run(
    JSON.stringify(page),
    new Date().toISOString(),
  );
  const app = express();
  app.locals.db = db;
  app.use("/api/admin", createAdminRouter({ resend: null, resendFrom: "x", resendTo: "y", mediaDir: media }));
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

function call(path, { method = "GET", session = true, csrf = true } = {}) {
  const cookies = [];
  if (session) cookies.push(`${auth.COOKIE_NAME}=${token}`);
  if (csrf) cookies.push("haythi_csrf=c");
  const headers = { cookie: cookies.join("; ") };
  if (csrf) headers["x-csrf-token"] = "c";
  return fetch(base + path, { method, headers });
}

test("requires session, and CSRF to delete", async () => {
  assert.equal((await call("/media", { session: false })).status, 401);
  assert.equal((await call("/media/usage", { session: false })).status, 401);
  assert.equal((await call(`/media/${unused}`, { method: "DELETE", session: false })).status, 401);
  assert.equal((await call(`/media/${unused}`, { method: "DELETE", csrf: false })).status, 403);
  assert.ok(existsSync(join(media, unused)));
});

test("lists files with dimensions, usage count and quota", async () => {
  const body = await (await call("/media")).json();
  assert.equal(body.files.length, 2);
  const u = body.files.find((f) => f.name === used);
  assert.deepEqual([u.width, u.height, u.type, u.usageCount], [640, 480, "image/png", 1]);
  assert.equal(body.files.find((f) => f.name === unused).usageCount, 0);
  assert.equal(body.quota.count, 2);
  assert.equal(body.quota.bytes, 80);
});

test("usage reports pages referencing each image", async () => {
  const { usage } = await (await call("/media/usage")).json();
  assert.deepEqual(usage[used], [{ lang: "EN", state: "draft", section: "Hero #1", field: "image" }]);
  assert.equal(usage[unused], undefined);
});

test("refuses path traversal and unknown names", async () => {
  for (const n of ["..%2Ftest.sqlite", "..%5Ctest.sqlite", "test.sqlite", `${"a".repeat(64)}.png`, `${unused}%00`]) {
    assert.equal((await call(`/media/${n}`, { method: "DELETE" })).status, 404, n);
  }
  assert.ok(existsSync(join(dir, "test.sqlite")));
});

test("refuses used image with 409 unless force=1; deletes unused", async () => {
  const res = await call(`/media/${used}`, { method: "DELETE" });
  assert.equal(res.status, 409);
  assert.equal((await res.json()).usage.length, 1);
  assert.ok(existsSync(join(media, used)));
  assert.equal((await call(`/media/${unused}`, { method: "DELETE" })).status, 200);
  assert.ok(!existsSync(join(media, unused)));
  assert.equal((await call(`/media/${unused}`, { method: "DELETE" })).status, 404);
  assert.equal((await call(`/media/${used}?force=1`, { method: "DELETE" })).status, 200);
  assert.ok(!existsSync(join(media, used)));
});
