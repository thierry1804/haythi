import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import express from "express";

import { createAdminRouter } from "../src/adminRoutes.js";
import * as auth from "../src/auth.js";
import { openDb } from "../src/db.js";
import { createMediaHandler, MAX_MEDIA_BYTES } from "../src/media.js";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

let dir;
let db;
let server;
let base;
let token;
let prevSecret;

before(async () => {
  prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "test-secret";
  dir = await mkdtemp(join(tmpdir(), "haythi-media-test-"));
  db = openDb(join(dir, "test.sqlite"));
  db.prepare(
    "INSERT INTO admin_user (id, email, password_hash, created_at) VALUES ('u1', 'a@haythi.mg', 'x', ?)",
  ).run(new Date().toISOString());
  token = auth.createSession(db, "u1");
  const media = join(dir, "media");
  const app = express();
  app.locals.db = db;
  app.use("/api/admin", createAdminRouter({ resend: null, resendFrom: "x", resendTo: "y", mediaDir: media }));
  app.get("/api/media/:name", createMediaHandler(media));
  app.use((err, _req, res, _next) => res.status(err.status ?? 500).json({}));
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  db.close();
  if (prevSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = prevSecret;
  await rm(dir, { recursive: true, force: true });
});

function upload(body, { session = true, csrf = true, type = "image/png" } = {}) {
  const cookies = [];
  if (session) cookies.push(`${auth.COOKIE_NAME}=${token}`);
  if (csrf) cookies.push("haythi_csrf=c");
  const headers = { "content-type": type, cookie: cookies.join("; ") };
  if (csrf) headers["x-csrf-token"] = "c";
  return fetch(`${base}/api/admin/media`, { method: "POST", headers, body });
}

test("upload requires session and CSRF", async () => {
  assert.equal((await upload(PNG, { session: false })).status, 401);
  assert.equal((await upload(PNG, { csrf: false })).status, 403);
});

test("rejects content that is not an allowed image, and oversize files", async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');
  assert.equal((await upload(svg)).status, 415);
  assert.equal((await upload(svg, { type: "image/svg+xml" })).status, 415);
  const big = Buffer.concat([PNG, Buffer.alloc(MAX_MEDIA_BYTES)]);
  assert.equal((await upload(big)).status, 413);
});

test("stores under a server-chosen name and serves it publicly", async () => {
  const res = await upload(PNG, { type: "image/jpeg" });
  assert.equal(res.status, 201);
  const { url } = await res.json();
  assert.match(url, /^\/api\/media\/[a-f0-9]{64}\.png$/);
  assert.equal((await upload(PNG)).status, 201);
  assert.equal((await readdir(join(dir, "media"))).length, 1);
  const got = await fetch(base + url);
  assert.equal(got.status, 200);
  assert.equal(got.headers.get("content-type"), "image/png");
  assert.equal(got.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), PNG);
});

test("does not serve other files", async () => {
  for (const name of ["..%2Ftest.sqlite", "test.sqlite", `${"a".repeat(64)}.png`]) {
    assert.equal((await fetch(`${base}/api/media/${name}`)).status, 404, name);
  }
});
