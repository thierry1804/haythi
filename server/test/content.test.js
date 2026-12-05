import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

import { getDraft, getPublished, pageSchema, publishDraft, saveDraft } from "../src/content.js";
import { openDb } from "../src/db.js";

const defaults = JSON.parse(
  readFileSync(new URL("../../src/content/default.json", import.meta.url), "utf8"),
);

let dir;
let db;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), "haythi-content-test-"));
  db = openDb(join(dir, "test.sqlite"));
});
after(async () => {
  db.close();
  await rm(dir, { recursive: true, force: true });
});

test("default content is valid and fits the 16 KB body limit", () => {
  for (const page of Object.values(defaults)) {
    assert.equal(pageSchema.safeParse(page).success, true);
    assert.ok(Buffer.byteLength(JSON.stringify(page)) < 16 * 1024);
  }
});

test("schema rejects unsafe links, unknown blocks and unknown fields", () => {
  const mutate = (fn) => {
    const page = structuredClone(defaults.FR);
    fn(page);
    return pageSchema.safeParse(page).success;
  };
  const portfolio = (p) => p.content.find((b) => b.type === "Portfolio").props.projects[0];
  for (const url of ["javascript:alert(1)", "data:text/html,x", "//evil.example", "http://a.b"]) {
    assert.equal(mutate((p) => (portfolio(p).url = url)), false, url);
  }
  assert.equal(mutate((p) => (p.content[0].type = "RawHtml")), false);
  assert.equal(mutate((p) => (p.content[0].props.html = "<script>")), false);
});

test("draft stays private until published", () => {
  assert.equal(publishDraft(db, "FR"), false);
  saveDraft(db, "FR", defaults.FR);
  assert.equal(getPublished(db, "FR"), null);
  assert.equal(publishDraft(db, "FR"), true);
  assert.deepEqual(getPublished(db, "FR").page, defaults.FR);
  assert.equal(getDraft(db, "FR"), null);
  assert.equal(getPublished(db, "EN"), null);
});
