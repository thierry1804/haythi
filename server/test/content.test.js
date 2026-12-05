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
  const card = (p) => p.content.find((b) => b.type === "PortfolioSection").props.projects[0].props;
  const projectLink = (p) => card(p).body.at(-1).props.items.at(-1).props;
  const heroButton = (p) => p.content[0].props.main.at(-1).props.buttons[0].props;
  for (const url of ["javascript:alert(1)", "data:text/html,x", "//evil.example", "/\\evil.example", "http://a.b"]) {
    assert.equal(mutate((p) => (card(p).image = url)), false, url);
    assert.equal(mutate((p) => (projectLink(p).href = url)), false, url);
    assert.equal(mutate((p) => (heroButton(p).href = url)), false, url);
  }
  assert.equal(mutate((p) => (p.content[0].type = "RawHtml")), false);
  assert.equal(mutate((p) => (p.content[0].props.html = "<script>")), false);
});

test("sections only accept their own elements, and pages saved before the split stay valid", () => {
  const legacy = JSON.parse(readFileSync(new URL("./fixtures/legacy-content.json", import.meta.url), "utf8"));
  for (const page of Object.values(legacy)) assert.equal(pageSchema.safeParse(page).success, true);

  const page = structuredClone(defaults.FR);
  const stats = page.content.find((b) => b.type === "StatsSection").props;
  stats.items.push({ type: "Tag", props: { id: "t", name: "x" } });
  assert.equal(pageSchema.safeParse(page).success, false);
});

test("default content ships menu, contact and footer in both languages", () => {
  for (const lang of ["FR", "EN"]) {
    assert.deepEqual(Object.keys(defaults[lang].root.props), ["header", "contact", "footer"]);
  }
});

test("content saved before menu, contact and footer were editable stays valid", () => {
  const old = { ...structuredClone(defaults.FR), root: { props: {} } };
  const parsed = pageSchema.safeParse(old);
  assert.equal(parsed.success, true);
  assert.deepEqual(parsed.data.root.props, {});

  const partial = { ...old, root: { props: { footer: defaults.FR.root.props.footer } } };
  assert.deepEqual(pageSchema.safeParse(partial).data?.root.props, partial.root.props);
});

test("menu, contact and footer accept only safe links and known fields", () => {
  const valid = (fn) => {
    const page = structuredClone(defaults.FR);
    fn(page.root.props);
    return pageSchema.safeParse(page).success;
  };
  const targets = [
    (p, v) => (p.header.links[0].href = v),
    (p, v) => (p.header.ctaHref = v),
    (p, v) => (p.footer.links[0].href = v),
  ];
  const safe = ["https://haythi.mg/x?a=1", "/", "/cv.pdf", "#work", "mailto:contact@haythi.mg?subject=CV"];
  const unsafe = [
    "", "#", "javascript:alert(1)", "JavaScript:alert(1)", "data:text/html,x", "vbscript:x",
    "http://a.b", "//evil.example", "/\\evil.example", "tel:+261", "work", "# a",
    "mailto:", "mailto:a@b.mg\nbcc:x", ' https://a.b', "https://a.b c",
  ];
  for (const set of targets) {
    for (const url of safe) assert.equal(valid((p) => set(p, url)), true, url);
    for (const url of unsafe) assert.equal(valid((p) => set(p, url)), false, url);
  }
  for (const email of ["", "javascript:alert(1)", "a@b.mg?bcc=x@y.z", "a@b.mg, x@y.z"]) {
    assert.equal(valid((p) => (p.contact.email = email)), false, email);
  }
  for (const zone of ["header", "contact", "footer"]) {
    assert.equal(valid((p) => (p[zone].html = "<script>")), false, zone);
  }
  assert.equal(valid((p) => (p.html = "<script>")), false);
  // Les valeurs envoyées par le formulaire ne sont pas du contenu.
  assert.equal(valid((p) => (p.contact.subjectValues = ["spam"])), false);
  assert.equal(valid((p) => (p.contact.terminalLines[0].tone = "text-red-500")), false);
  assert.equal(valid((p) => delete p.contact.submitLabel), false);
});

test("accepts free sections and elements, rejects unsafe or over-nested ones", () => {
  const el = (type, props) => ({ type, props: { id: `${type}-x`, ...props } });
  const button = el("Button", { label: "Go", href: "#contact", variant: "solid", align: "left" });
  const columns = el("Columns", { left: [button], right: [] });
  const section = el("FreeSection", { background: "low", content: [columns] });
  const ok = (...content) => pageSchema.safeParse({ root: { props: {} }, content }).success;
  assert.equal(ok(section, button), true);
  assert.equal(ok(el("Button", { ...button.props, href: "javascript:alert(1)" })), false);
  assert.equal(ok(el("Picture", { src: "data:text/html,x", alt: "" })), false);
  assert.equal(ok(el("Columns", { left: [columns], right: [] })), false);
  assert.equal(ok(el("FreeSection", { background: "low", content: [section] })), false);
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
