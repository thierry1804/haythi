import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import express from "express";

import { createAdminRouter } from "../src/adminRoutes.js";
import * as auth from "../src/auth.js";
import { getPublished, publishDraft, saveDraft } from "../src/content.js";
import { openDb } from "../src/db.js";
import { composePage, createSite } from "../src/site.js";

const defaults = JSON.parse(
  readFileSync(new URL("../../src/content/default.json", import.meta.url), "utf8"),
);
const TEMPLATE =
  '<html><body>\n    <div id="root"></div>\n    <noscript><h1>repli</h1></noscript>\n</body></html>';
const silent = { error() {} };

let dir;
let counter = 0;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), "haythi-site-test-"));
});
after(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** Base neuve + faux bundle SSR ; `badge` = "BOOM" fait échouer le rendu. */
async function setup({ template = TEMPLATE, publicIndex } = {}) {
  const n = ++counter;
  const db = openDb(join(dir, `${n}.sqlite`));
  const bundlePath = join(dir, `bundle-${n}.mjs`);
  await writeFile(
    bundlePath,
    `export const template = ${JSON.stringify(template)};
export function render(pages) {
  const badge = pages.FR.content[0].props.main[0].props.text;
  if (badge === "BOOM") throw new Error("boom");
  return "<h1>" + badge.replace(/</g, "&lt;") + "</h1>";
}`,
  );
  let publicIndexPath = "";
  if (publicIndex !== undefined) {
    publicIndexPath = join(dir, `public-${n}.html`);
    await writeFile(publicIndexPath, publicIndex);
  }
  const outDir = join(dir, `out-${n}`);
  const site = createSite({ bundlePath, outDir, publicIndexPath, log: silent });
  return { db, site, outDir, bundlePath };
}

function publish(db, badge, lang = "FR") {
  const page = structuredClone(defaults[lang]);
  page.content[0].props.main[0].props.text = badge;
  saveDraft(db, lang, page);
  publishDraft(db, lang);
}

const embedded = (html) =>
  JSON.parse(/<script type="application\/json" id="haythi-content">(.*?)<\/script>/s.exec(html)[1]);

test("composePage keeps user data inert and drops the noscript fallback", () => {
  const pages = { FR: { text: "</script><script>alert(1)</script> $& $' <!--" } };
  const html = composePage(TEMPLATE, "<p>$& $` $1</p>", pages);
  assert.ok(html.includes('<div id="root"><p>$& $` $1</p></div>'));
  assert.ok(!html.includes("<script>alert(1)"));
  assert.deepEqual(embedded(html), pages);
  assert.ok(!html.includes("<noscript>"));
  assert.throws(() => composePage("<html></html>", "", {}));
});

test("generates the published page atomically, drafts excluded", async () => {
  const { db, site, outDir } = await setup();
  publish(db, "PUBLIE");
  const draft = structuredClone(defaults.FR);
  draft.content[0].props.main[0].props.text = "BROUILLON";
  saveDraft(db, "FR", draft);

  assert.deepEqual(await site.regenerate(db), { ok: true, status: "generated" });
  const html = readFileSync(site.target, "utf8");
  assert.ok(html.includes("<h1>PUBLIE</h1>"));
  assert.ok(!html.includes("BROUILLON"));
  assert.deepEqual(embedded(html).FR, getPublished(db, "FR").page);
  assert.deepEqual(await readdir(outDir), ["index.html"]);
  db.close();
});

test("nothing published: no generated page", async () => {
  const { db, site } = await setup();
  publish(db, "A");
  await site.regenerate(db);
  db.prepare("DELETE FROM content_versions").run();
  assert.deepEqual(await site.regenerate(db), { ok: true, status: "removed" });
  assert.equal(existsSync(site.target), false);
  db.close();
});

test("render failure keeps the previous page of the same build", async () => {
  const { db, site, outDir } = await setup();
  publish(db, "OK");
  await site.regenerate(db);
  publish(db, "BOOM");
  assert.deepEqual(await site.regenerate(db), { ok: false, error: "render_failed" });
  assert.ok(readFileSync(site.target, "utf8").includes("<h1>OK</h1>"));
  assert.deepEqual(await readdir(outDir), ["index.html"]);
  db.close();
});

test("a page from another build is removed when it cannot be regenerated", async () => {
  const first = await setup();
  publish(first.db, "ANCIEN");
  await first.site.regenerate(first.db);
  publish(first.db, "BOOM");
  const next = await setup({ template: TEMPLATE.replace("<body>", '<body class="v2">') });
  const upgraded = createSite({ bundlePath: next.bundlePath, outDir: first.outDir, log: silent });
  assert.equal((await upgraded.regenerate(first.db)).ok, false);
  assert.equal(existsSync(upgraded.target), false);

  publish(first.db, "ANCIEN");
  await first.site.regenerate(first.db);
  const missing = createSite({ bundlePath: join(dir, "absent.mjs"), outDir: first.outDir, log: silent });
  assert.deepEqual(await missing.regenerate(first.db), { ok: false, error: "bundle_unavailable" });
  assert.equal(existsSync(missing.target), false);
  first.db.close();
  next.db.close();
});

test("refuses a bundle that does not match the deployed front", async () => {
  const same = await setup({ publicIndex: TEMPLATE });
  publish(same.db, "A");
  assert.equal((await same.site.regenerate(same.db)).ok, true);
  const other = await setup({ publicIndex: "<html>autre build</html>" });
  publish(other.db, "A");
  assert.deepEqual(await other.site.regenerate(other.db), { ok: false, error: "build_mismatch" });
  assert.equal(existsSync(other.site.target), false);
  same.db.close();
  other.db.close();
});

test("write failure is reported, not thrown", async () => {
  const { db, bundlePath } = await setup();
  publish(db, "A");
  const blocker = join(dir, "blocker");
  await writeFile(blocker, "x");
  const site = createSite({ bundlePath, outDir: join(blocker, "site"), log: silent });
  assert.deepEqual(await site.regenerate(db), { ok: false, error: "write_failed" });
  db.close();
});

test("publish succeeds and reports a failed regeneration", async () => {
  const prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "test-secret";
  const db = openDb(join(dir, "route.sqlite"));
  db.prepare(
    "INSERT INTO admin_user (id, email, password_hash, created_at) VALUES ('u1', 'a@haythi.mg', 'x', ?)",
  ).run(new Date().toISOString());
  const token = auth.createSession(db, "u1");
  const app = express();
  app.locals.db = db;
  app.use(
    "/api/admin",
    createAdminRouter({
      resend: null,
      resendFrom: "x",
      resendTo: "y",
      onPublish: async () => {
        throw new Error("disk");
      },
    }),
  );
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const originalError = console.error;
  console.error = () => {};
  try {
    saveDraft(db, "FR", defaults.FR);
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/admin/content/FR/publish`, {
      method: "POST",
      headers: { cookie: `${auth.COOKIE_NAME}=${token}; haythi_csrf=c`, "x-csrf-token": "c" },
    });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, site: { ok: false, error: "internal" } });
    assert.deepEqual(getPublished(db, "FR").page, defaults.FR);
  } finally {
    console.error = originalError;
    server.close();
    db.close();
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
  }
});

// Bundle réel : présent après `npm run build` à la racine.
const realBundle = new URL("../render/entry-server.js", import.meta.url);

test(
  "real SSR bundle renders published content, escaped by React",
  { skip: !existsSync(realBundle) && "npm run build requis" },
  async () => {
    const db = openDb(join(dir, "real.sqlite"));
    const hostile = '<img src=x onerror=alert(1)> "&</script>';
    publish(db, hostile);
    const site = createSite({ bundlePath: fileURLToPath(realBundle), outDir: join(dir, "real") });
    assert.deepEqual(await site.regenerate(db), { ok: true, status: "generated" });
    const html = readFileSync(site.target, "utf8");
    assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt; &quot;&amp;&lt;/script&gt;"));
    assert.ok(!html.includes("<img src=x"));
    assert.equal(embedded(html).FR.content[0].props.main[0].props.text, hostile);
    assert.equal(html.match(/<h1[\s>]/g).length, 1);
    assert.ok(html.includes(defaults.FR.content[0].props.main[1].props.accent));
    assert.match(html, /<script type="module"[^>]*src="\/assets\//);
    db.close();
  },
);
