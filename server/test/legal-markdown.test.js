import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Le parseur est du TypeScript du site public : compilé à la volée pour être testé ici.
async function load() {
  // esbuild vient de la racine du dépôt (dépendance de vite) ; absent en production, le test est alors ignoré.
  const { build } = await import("esbuild").catch(() => ({}));
  if (!build) return null;
  const out = await build({
    entryPoints: [fileURLToPath(new URL("../../src/legal/parse.ts", import.meta.url))],
    bundle: true,
    format: "esm",
    write: false,
  });
  return import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
}

test("markdown parser renders the supported subset as an inert tree", async () => {
  const m = await load();
  if (!m) return;
  const { parseMarkdown, safeHref } = m;
  const tree = parseMarkdown("## Titre\n\nUn **gras** et *italique* [lien](https://a.b/c).\n\n- a\n- b\n\n1. x\n");
  assert.deepEqual(tree.map((b) => b.t), ["h", "p", "ul", "ol"]);
  assert.equal(tree[0].level, 3);
  assert.equal(tree[2].items.length, 2);
  assert.equal(safeHref("javascript:alert(1)"), null);
  assert.equal(safeHref("JaVaScRiPt:alert(1)"), null);
  assert.equal(safeHref("data:text/html,<b>"), null);
  assert.equal(safeHref("//evil.com"), null);
  assert.equal(safeHref("/confidentialite"), "/confidentialite");
  assert.equal(safeHref("mailto:a@b.c"), "mailto:a@b.c");
});

test("hostile markdown stays text: no raw HTML, no javascript links", async () => {
  const m = await load();
  if (!m) return;
  const { parseMarkdown } = m;
  const tree = parseMarkdown(
    '<script>alert(1)</script>\n\n[x](javascript:alert(1)) [y](  jav\\ascript:1) ![i](x) <img src=x onerror=alert(1)>\n\n[ok](https://ex.com "t")',
  );
  const json = JSON.stringify(tree);
  assert.ok(!json.includes('"t":"link","href":"javascript'));
  const links = [...json.matchAll(/"href":"([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(links.filter((h) => !/^(https?:|mailto:|tel:|\/|#)/.test(h)), []);
  // Les balises restent du texte brut : React les échappera.
  assert.ok(tree[0].c.every((n) => n.t === "text"));
  assert.equal(tree[0].c[0].v, "<script>alert(1)</script>");
});

test("pathological input terminates quickly", async () => {
  const m = await load();
  if (!m) return;
  const { parseMarkdown } = m;
  const t = Date.now();
  parseMarkdown("*".repeat(5000) + "[".repeat(50000) + "[".repeat(5000) + "](".repeat(2000) + "**a".repeat(3000));
  assert.ok(Date.now() - t < 5000);
});
