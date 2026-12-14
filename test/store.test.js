// Node unit tests for the pure parts of js/meollo-store.js (cats, migration, history cap).
//   node test/store.test.js
const assert = require("assert");
const S = require("../js/meollo-store.js");
let passed = 0;
function test(name, fn) { try { fn(); passed++; console.log("ok   - " + name); } catch (e) { console.log("FAIL - " + name + "\n       " + e.message); process.exitCode = 1; } }

test("fresh settings have one cat named Artie, owner Human", () => {
  const s = S.defaultSettings();
  assert.strictEqual(s.version, 2);
  assert.strictEqual(s.ownerName, "Human");
  assert.strictEqual(s.cats.length, 1);
  assert.strictEqual(s.cats[0].name, "Artie");
  assert.strictEqual(s.activeCatId, s.cats[0].id);
  assert.deepStrictEqual(s.cats[0].customIntents, {});
});

test("every new cat gets a unique id", () => {
  const ids = new Set(Array.from({ length: 200 }, () => S.makeCat("X", "🐱").id));
  assert.strictEqual(ids.size, 200);
});

test("migrating a null profile gives defaults and no samples", () => {
  const m = S.migrateLegacyProfile(null);
  assert.strictEqual(m.settings.cats[0].name, "Artie");
  assert.deepStrictEqual(m.legacySamples, []);
});

test("migrating an old profile keeps name, owner, voice, custom meanings and samples", () => {
  const old = { catName: "Mochi", ownerName: "Pat", persona: "butler", useTimePrior: false,
    customIntents: { c1: { label: "Treats", emoji: "🐾" } }, samples: [{ id: "a", intentKey: "hungry" }, { id: "b", intentKey: "outside" }] };
  const m = S.migrateLegacyProfile(old);
  const cat = m.settings.cats[0];
  assert.strictEqual(m.settings.cats.length, 1);
  assert.strictEqual(cat.name, "Mochi");
  assert.strictEqual(m.settings.ownerName, "Pat");
  assert.strictEqual(m.settings.persona, "butler");
  assert.strictEqual(m.settings.useTimePrior, false);
  assert.strictEqual(cat.customIntents.c1.label, "Treats");
  assert.strictEqual(m.legacySamples.length, 2);
});

test("an empty old cat name falls back to Artie", () => {
  assert.strictEqual(S.migrateLegacyProfile({ catName: "  ", samples: [] }).settings.cats[0].name, "Artie");
});

test("migration does not mutate its input", () => {
  const old = { catName: "Mochi", samples: [{ id: "a" }] };
  const copy = JSON.stringify(old);
  S.migrateLegacyProfile(old);
  assert.strictEqual(JSON.stringify(old), copy);
});

test("assignCat fills only rows without a cat", () => {
  const rows = [{ id: 1 }, { id: 2, catId: "other" }];
  const out = S.assignCat(rows, "first");
  assert.strictEqual(out[0].catId, "first");
  assert.strictEqual(out[1].catId, "other");
  assert.strictEqual(rows[0].catId, undefined);
});

test("samplesOf and meaningKeys work per cat", () => {
  const rows = [{ catId: "a", intentKey: "x" }, { catId: "a", intentKey: "y" }, { catId: "a", intentKey: "x" }, { catId: "b", intentKey: "z" }];
  assert.strictEqual(S.samplesOf(rows, "a").length, 3);
  assert.deepStrictEqual(S.meaningKeys(S.samplesOf(rows, "a")).sort(), ["x", "y"]);
  assert.strictEqual(S.samplesOf(rows, "none").length, 0);
});

test("capHistory keeps the newest N per cat and leaves other cats alone", () => {
  const rows = [];
  for (let i = 0; i < 60; i++) rows.push({ id: "a" + i, catId: "a", time: i });
  for (let i = 0; i < 5; i++) rows.push({ id: "b" + i, catId: "b", time: i });
  const r = S.capHistory(rows, "a", 50);
  assert.strictEqual(r.keep.length, 50);
  assert.strictEqual(r.drop.length, 10);
  assert.ok(r.drop.every(x => x.catId === "a" && x.time < 10));
  assert.strictEqual(S.capHistory(rows, "b", 50).drop.length, 0);
});

console.log("\n" + passed + " passed" + (process.exitCode ? ", some failed" : ""));
