/**
 * ============================================================================
 * MEOLLO STORE (js/meollo-store.js)
 * ----------------------------------------------------------------------------
 * Everything about saving things on the device:
 *
 *   settings (localStorage, key "meollo_settings_v2")
 *       owner name, voice, switches, slider, the list of CATS (id, name, emoji,
 *       custom meanings) and which cat is active.
 *
 *   samples + history (IndexedDB database "meollo")
 *       store "samples": every taught meow, tagged with a catId.
 *       store "history": the last 50 meows per cat, with their audio clip.
 *       Each cat therefore has its own examples and its own model: matching
 *       only ever looks at the active cat's samples.
 *
 *   migration from earlier versions (see migrateLegacyProfile and
 *   Store.runMigration):
 *       1. the old profile (key "meollo_profile_v1") is copied word for word to
 *          "meollo_profile_backup_v1" BEFORE anything else happens;
 *       2. the old localStorage samples (if any) are copied into IndexedDB;
 *       3. every sample and history row that has no catId is assigned to the
 *          first cat, which keeps the old cat's name (or "Artie" if there was none);
 *       4. the new settings are written last, so an interrupted migration just
 *          runs again. Nothing is deleted.
 *
 * The pure functions (no browser APIs) are exported for the node tests in
 * test/store.test.js; the browser-only part is the "idb" helper below.
 * ============================================================================
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MeolloStore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const SETTINGS_KEY = "meollo_settings_v2";
  const LEGACY_PROFILE_KEY = "meollo_profile_v1";          // written by versions before cats existed
  const PROFILE_BACKUP_KEY = "meollo_profile_backup_v1";   // verbatim copy made during migration
  const SAMPLES_BACKUP_KEY = "meollo_samples_backup_v1";   // verbatim copy of the older localStorage samples
  const FALLBACK_KEY = "meollo_fallback_samples_v2";       // samples live here only if IndexedDB is unavailable
  const DEFAULT_CAT_NAME = "Artie";
  const DEFAULT_CAT_EMOJI = "🌙";
  /** Emoji offered when adding or editing a cat. */
  const CAT_EMOJIS = ["🌙", "🐱", "😺", "😼", "🐈", "🐈‍⬛", "🐻", "🦊"];

  /** Short unique id (time + random suffix). */
  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  /** A cat profile. customIntents: key -> { label, emoji }. */
  function makeCat(name, emoji, customIntents) {
    return {
      id: "cat-" + newId(),
      name: (String(name || "").trim() || DEFAULT_CAT_NAME).slice(0, 24),
      emoji: emoji || DEFAULT_CAT_EMOJI,
      customIntents: customIntents || {}
    };
  }

  /** Settings for a fresh install: one cat, "Artie". */
  function defaultSettings() {
    const cat = makeCat(DEFAULT_CAT_NAME, DEFAULT_CAT_EMOJI);
    return {
      version: 2,
      ownerName: "Human",
      persona: "narrator",
      useTimePrior: true,
      autoSpeak: true,
      sensitivity: 0.08,      // slider position; 0.08 = +0 dB (see meollo-app.js)
      activeCatId: cat.id,
      cats: [cat]
    };
  }

  /**
   * Turns the pre-cats profile (or null) into new settings with ONE cat.
   * Pure function: it does not touch storage.
   * @param {object|null} old parsed "meollo_profile_v1"
   * @returns {{settings:object, legacySamples:object[]}}
   */
  function migrateLegacyProfile(old) {
    const s = defaultSettings();
    if (!old || typeof old !== "object") return { settings: s, legacySamples: [] };
    const cat = s.cats[0];
    const oldName = typeof old.catName === "string" ? old.catName.trim() : "";
    if (oldName) cat.name = oldName.slice(0, 24);   // keep whatever the person had
    if (old.customIntents && typeof old.customIntents === "object" && !Array.isArray(old.customIntents)) {
      cat.customIntents = {};
      Object.entries(old.customIntents).forEach(([k, m]) => {
        if (m && typeof m === "object" && typeof m.label === "string") cat.customIntents[k] = { label: m.label, emoji: typeof m.emoji === "string" ? m.emoji : "🐾" };
      });
    }
    if (typeof old.ownerName === "string" && old.ownerName.trim()) s.ownerName = old.ownerName.trim().slice(0, 24);
    if (typeof old.persona === "string" && old.persona) s.persona = old.persona;
    if (old.useTimePrior === false) s.useTimePrior = false;
    return { settings: s, legacySamples: Array.isArray(old.samples) ? old.samples : [] };
  }

  /** Returns copies of rows with catId filled in (rows that already have one are untouched). */
  function assignCat(rows, catId) {
    return rows.map(r => (r.catId ? r : Object.assign({}, r, { catId })));
  }

  /** Samples belonging to one cat. */
  function samplesOf(samples, catId) { return samples.filter(s => s.catId === catId); }

  /** Distinct meaning keys among samples. */
  function meaningKeys(samples) { return Array.from(new Set(samples.map(s => s.intentKey))); }

  /** Keeps the newest "cap" rows (by time) for one cat; returns { keep, drop }. */
  function capHistory(rows, catId, cap) {
    const mine = rows.filter(r => r.catId === catId).sort((a, b) => b.time - a.time);
    return { keep: mine.slice(0, cap), drop: mine.slice(cap) };
  }

  const pure = {
    SETTINGS_KEY, LEGACY_PROFILE_KEY, PROFILE_BACKUP_KEY, SAMPLES_BACKUP_KEY, FALLBACK_KEY,
    DEFAULT_CAT_NAME, DEFAULT_CAT_EMOJI, CAT_EMOJIS,
    newId, makeCat, defaultSettings, migrateLegacyProfile, assignCat, samplesOf, meaningKeys, capHistory
  };

  // ---------------------------------------------------------------------------
  // Browser-only part
  // ---------------------------------------------------------------------------
  if (typeof window === "undefined") return pure;

  /** Thin promise wrapper over IndexedDB ("meollo", stores "samples" and "history"). */
  const idb = {
    db: null,
    open() {
      return new Promise((resolve) => {
        if (!window.indexedDB) return resolve(false);
        let req;
        // Never wait forever: if the open is blocked (another tab mid-upgrade) or Safari
        // never answers, give up after 4 s and carry on without IndexedDB.
        const timer = setTimeout(() => { console.warn("IndexedDB open timed out; continuing without it."); resolve(false); }, 4000);
        const done = (ok) => { clearTimeout(timer); resolve(ok); };
        try { req = indexedDB.open("meollo", 1); } catch (e) { return done(false); }
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("samples")) db.createObjectStore("samples", { keyPath: "id" });
          if (!db.objectStoreNames.contains("history")) db.createObjectStore("history", { keyPath: "id" });
        };
        req.onsuccess = () => {
          this.db = req.result;
          // If another tab later needs a version change, step aside instead of blocking it.
          this.db.onversionchange = () => { try { this.db.close(); } catch (e) {} this.db = null; };
          done(true);
        };
        req.onerror = () => done(false);
        req.onblocked = () => done(false);
      });
    },
    _tx(store, mode, fn) {
      return new Promise((resolve, reject) => {
        if (!this.db) return reject(new Error("IndexedDB is not open"));
        const t = this.db.transaction(store, mode);
        const r = fn(t.objectStore(store));
        // A transaction that never finishes must not freeze start-up.
        const timer = setTimeout(() => reject(new Error("IndexedDB transaction timed out")), 6000);
        t.oncomplete = () => { clearTimeout(timer); resolve(r ? r.result : undefined); };
        t.onerror = () => { clearTimeout(timer); reject(t.error); };
        t.onabort = () => { clearTimeout(timer); reject(t.error); };
      });
    },
    put(store, obj) { return this._tx(store, "readwrite", os => os.put(obj)); },
    del(store, id) { return this._tx(store, "readwrite", os => os.delete(id)); },
    clear(store) { return this._tx(store, "readwrite", os => os.clear()); },
    all(store) { return this._tx(store, "readonly", os => os.getAll()); },
    get(store, id) { return this._tx(store, "readonly", os => os.get(id)); }
  };

  /**
   * Makes a saved cat list safe to draw: drops junk entries, fills missing ids, names,
   * emoji and custom meanings. Returns defaults if nothing usable is left.
   */
  function cleanCats(cats) {
    const out = [];
    (Array.isArray(cats) ? cats : []).forEach((c) => {
      if (!c || typeof c !== "object") return;
      const cat = makeCat(typeof c.name === "string" ? c.name : "", typeof c.emoji === "string" ? c.emoji : "");
      if (typeof c.id === "string" && c.id) cat.id = c.id;
      const custom = {};
      if (c.customIntents && typeof c.customIntents === "object") {
        Object.entries(c.customIntents).forEach(([k, m]) => {
          if (m && typeof m === "object" && typeof m.label === "string") custom[k] = { label: m.label, emoji: typeof m.emoji === "string" ? m.emoji : "🐾" };
        });
      }
      cat.customIntents = custom;
      out.push(cat);
    });
    return out.length ? out : defaultSettings().cats;
  }

  /** Reads settings; returns null if there are none yet (first run, or first run after the cats upgrade). */
  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      if (!s || !Array.isArray(s.cats) || !s.cats.length) return null;
      return Object.assign(defaultSettings(), s, { cats: cleanCats(s.cats) });
    } catch (e) { return null; }
  }

  function saveSettings(s) {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); }
    catch (e) { console.warn("Could not save Meollo settings:", e); }
  }

  /**
   * Startup migration. Returns { settings, idbReady, fallbackSamples, migrated }.
   * Safe to run on every start: every step checks before it writes.
   */
  async function runMigration() {
    try {
      return await runMigrationInner();
    } catch (err) {
      // Anything unexpected: log it and start from the backup (or defaults). Nothing is deleted,
      // and settings are not written, so the migration is retried on the next load.
      console.warn("Meollo migration failed; falling back to the backup:", err);
      let settings = defaultSettings();
      try {
        const raw = localStorage.getItem(PROFILE_BACKUP_KEY) || localStorage.getItem(LEGACY_PROFILE_KEY);
        if (raw) settings = migrateLegacyProfile(JSON.parse(raw)).settings;
      } catch (e) { /* keep defaults */ }
      settings.cats = cleanCats(settings.cats);
      return { settings, idbReady: false, fallbackSamples: [], migrated: false, failed: true };
    }
  }

  async function runMigrationInner() {
    let settings = loadSettings();
    let migrated = false;
    let legacySamples = [];
    if (!settings) {
      // 1. BACKUP FIRST: verbatim copy of whatever the old version saved.
      let oldRaw = null, old = null;
      try { oldRaw = localStorage.getItem(LEGACY_PROFILE_KEY); } catch (e) {}
      if (oldRaw) {
        try { if (!localStorage.getItem(PROFILE_BACKUP_KEY)) localStorage.setItem(PROFILE_BACKUP_KEY, oldRaw); } catch (e) { console.warn("Backup failed:", e); }
        try { old = JSON.parse(oldRaw); } catch (e) { old = null; }
      }
      const m = migrateLegacyProfile(old);
      settings = m.settings;
      legacySamples = m.legacySamples;
      if (legacySamples.length) {
        try { if (!localStorage.getItem(SAMPLES_BACKUP_KEY)) localStorage.setItem(SAMPLES_BACKUP_KEY, JSON.stringify(legacySamples)); } catch (e) {}
      }
      migrated = !!oldRaw;
    }
    settings.cats = cleanCats(settings.cats);
    if (!settings.cats.some(c => c.id === settings.activeCatId)) settings.activeCatId = settings.cats[0].id;
    const firstCatId = settings.cats[0].id;
    const idbReady = await idb.open();
    let fallbackSamples = [];
    if (idbReady) {
      try {
        const existing = await idb.all("samples");
        const have = new Set(existing.map(r => r.id));
        // 2. older localStorage samples -> IndexedDB (feature version 1 unless they say otherwise)
        for (const s of legacySamples) {
          if (have.has(s.id)) continue;
          await idb.put("samples", Object.assign({}, s, { featureVersion: s.featureVersion || 1, catId: firstCatId }));
        }
        // 3. rows without a cat belong to the first cat (samples AND history)
        for (const store of ["samples", "history"]) {
          const rows = await idb.all(store);
          for (const r of rows) if (!r.catId) await idb.put(store, Object.assign({}, r, { catId: firstCatId }));
        }
      } catch (err) {
        // Settings are deliberately NOT saved here, so the whole migration runs again next start.
        console.warn("IndexedDB migration step failed; will retry next start:", err);
        return { settings, idbReady: false, fallbackSamples: [], migrated };
      }
    } else {
      // No IndexedDB: samples live in localStorage (older ones first, then any already saved here).
      try { fallbackSamples = JSON.parse(localStorage.getItem(FALLBACK_KEY) || "[]"); } catch (e) { fallbackSamples = []; }
      const have = new Set(fallbackSamples.map(r => r.id));
      legacySamples.forEach(s => { if (!have.has(s.id)) fallbackSamples.push(Object.assign({}, s, { catId: firstCatId })); });
      fallbackSamples = assignCat(fallbackSamples, firstCatId);
    }
    // 4. commit marker: settings are written last
    saveSettingsIfNew(settings);
    return { settings, idbReady, fallbackSamples, migrated };
  }

  function saveSettingsIfNew(s) { if (!loadSettings()) saveSettings(s); }

  /** Writes the no-IndexedDB fallback copy of the samples. */
  function saveFallback(samples) {
    try { localStorage.setItem(FALLBACK_KEY, JSON.stringify(samples)); }
    catch (e) { console.warn("Could not save samples:", e); }
  }

  return Object.assign(pure, { idb, loadSettings, saveSettings, runMigration, saveFallback });
});
