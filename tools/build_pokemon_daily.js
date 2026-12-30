#!/usr/bin/env node
/**
 * build_pokemon_daily.js - one TCGplayer market price A DAY for every Pokemon
 * printing, for the last 90 days (20 Dec 2026: "the chart I want it more
 * precise too, as in daily, weekly too, not only monthly view").
 *
 * The long history (build_pokemon_history.js) keeps one point a week since
 * Feb 2024. This is the close-up that goes on its end: the app's 1W, 1M and
 * 3M views draw these points instead of the weekly ones.
 *
 *   node tools/build_pokemon_daily.js --out out [--days 90] [--cache dir] [--sets a,b] [--no-archives]
 *
 * Each run:
 *   1. adds (or replaces) TODAY's column from the price files
 *      build_pokemon_prices.js has just written (out/pokemon/<set>.json), so
 *      the daily run costs no request at all;
 *   2. puts back any day of the window that is missing (the first run, a set
 *      that is new, a day the job did not run) from tcgcsv.com's daily
 *      archive, like the weekly history (needs 7z; without it, or with
 *      --no-archives, those days simply stay missing until a later run);
 *   3. drops the days older than the window.
 *
 * Writes <out>/pokemon/daily/<setId>.json, the same shape as the weekly files:
 *   { set, step: 1, first, days: ["YYYY-MM-DD", ...],
 *     cards: { "<cardId>": { "<variant>": [price | null, ...] } } }
 * Prices are TCGplayer market (else mid), USD, 2 decimals.
 */
const fs = require('fs');
const path = require('path');
const { slotSeries } = require('./pokemon_match');

const ymd = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return ymd(d); };
function readJson(p, fallback) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return fallback; } }

/** The days a window of `n` days ending on `today` holds, oldest first. */
function windowDays(today, n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(addDays(today, -i));
  return out;
}

/**
 * Puts one day's prices into a set's table, keeping the days in date order.
 * table: { days: [], cards: { id: { variant: [] } } }; prices: Map("id|variant" -> price)
 * of THIS set only. A day already there is replaced.
 */
function putDay(table, day, prices) {
  let i = table.days.indexOf(day);
  if (i < 0) {
    i = table.days.findIndex((d) => d > day);
    if (i < 0) i = table.days.length;
    table.days.splice(i, 0, day);
    for (const vs of Object.values(table.cards)) for (const arr of Object.values(vs)) arr.splice(i, 0, null);
  } else {
    for (const vs of Object.values(table.cards)) for (const arr of Object.values(vs)) arr[i] = null;
  }
  for (const [k, v] of prices) {
    const [id, variant] = k.split('|');
    if (!table.cards[id]) table.cards[id] = {};
    if (!table.cards[id][variant]) table.cards[id][variant] = table.days.map(() => null);
    table.cards[id][variant][i] = v;
  }
  return table;
}

/** Keeps only the days in `keep` (a Set); drops printings left with no price. */
function trim(table, keep) {
  const idx = table.days.map((d, i) => (keep.has(d) ? i : -1)).filter((i) => i >= 0);
  const days = idx.map((i) => table.days[i]);
  const cards = {};
  for (const [id, vs] of Object.entries(table.cards)) {
    for (const [v, arr] of Object.entries(vs)) {
      const a = idx.map((i) => (arr[i] == null ? null : arr[i]));
      if (!a.some((x) => x != null)) continue;
      if (!cards[id]) cards[id] = {};
      cards[id][v] = a;
    }
  }
  return { days, cards };
}

/** A table read back from its file, or an empty one. Rejects anything that is not day-by-day. */
function tableFrom(j, set) {
  if (!j || j.set !== set || j.step !== 1 || !Array.isArray(j.days) || !j.cards || typeof j.cards !== 'object') return { days: [], cards: {} };
  const n = j.days.length;
  const cards = {};
  for (const [id, vs] of Object.entries(j.cards)) {
    for (const [v, arr] of Object.entries(vs || {})) {
      if (!Array.isArray(arr) || arr.length !== n) continue;
      if (!cards[id]) cards[id] = {};
      cards[id][v] = arr.slice();
    }
  }
  return { days: j.days.slice(), cards };
}

/**
 * Today's prices from the per-set price files: Map(set -> Map("id|variant" -> usd)).
 * The files name printings TCGplayer's way (holofoil, reverseHolofoil, ...); `appVariant` turns
 * those into the app's names (holo, reverse, ...), as the weekly history does.
 */
function readToday(dir, setOf, appVariant) {
  const out = new Map();
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    if (!f.endsWith('.json') || f.startsWith('_') || f === 'hot.json') continue;
    const j = readJson(path.join(dir, f), null);
    if (!j || !Array.isArray(j.data)) continue;
    for (const c of j.data) {
      const set = setOf.get(c.id);
      const tp = c.tcgplayer && c.tcgplayer.prices;
      if (!set || !tp) continue;
      for (const [tpKey, p] of Object.entries(tp)) {
        const variant = appVariant[tpKey] || (/^sp[A-Z0-9]/.test(tpKey) ? tpKey : null); // special versions keep the app's name
        const v = p && (p.market > 0 ? p.market : p.mid > 0 ? p.mid : null);
        if (!variant || v == null || !(v < 1e6)) continue;
        if (!out.has(set)) out.set(set, new Map());
        const m = out.get(set);
        if (!m.has(`${c.id}|${variant}`)) m.set(`${c.id}|${variant}`, Math.round(v * 100) / 100);
      }
    }
  }
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  const OUT = opt('--out', 'out');
  const DAYS = Math.max(7, Math.min(400, Number(opt('--days', 90)) || 90));
  const ONLY = (opt('--sets', '') || '').split(',').filter(Boolean);
  const NO_ARCHIVES = args.includes('--no-archives');
  // The archive reader of the weekly history; it takes --out, --cache and --sets from the same command line.
  const hist = require('./build_pokemon_history');

  const { setOf, byProduct, groups } = hist.loadIndex(ONLY);
  const sets = [...new Set(setOf.values())].filter((s) => !ONLY.length || ONLY.includes(s));
  const dir = path.join(OUT, 'pokemon', 'daily');
  fs.mkdirSync(dir, { recursive: true });
  const tables = new Map(sets.map((s) => [s, tableFrom(readJson(path.join(dir, `${s}.json`), null), s)]));

  const today = ymd(new Date());
  const win = windowDays(today, DAYS);
  const keep = new Set(win);

  // 1. today, from the prices just built
  const now = readToday(path.join(OUT, 'pokemon'), setOf, hist.APP_VARIANT);
  let todaySets = 0;
  for (const s of sets) {
    const p = now.get(s);
    if (p && p.size) { putDay(tables.get(s), today, p); todaySets++; }
  }
  console.log(`Daily: today ${today}, ${todaySets} sets priced`);

  // 2. the days of the window some set is missing, from the archive (newest first, so a run cut short
  //    still leaves the recent days whole)
  const missing = win.filter((d) => d !== today && sets.some((s) => !tables.get(s).days.includes(d))).reverse();
  let z = null;
  if (missing.length && !NO_ARCHIVES) {
    try { z = hist.sevenZip(); } catch (e) { console.log(`Daily: ${e.message}; ${missing.length} day(s) left for a later run`); }
  }
  let read = 0;
  if (z) {
    // the archive reader saves each day's file here before opening it
    fs.mkdirSync(opt('--cache', path.join(require('os').tmpdir(), 'tcgcsv-archive')), { recursive: true });
    for (const day of missing) {
      let prices = null;
      try { prices = await hist.archiveDay(z, day, groups, byProduct); } catch (e) { console.log(`${day}: ${e.message}`); }
      if (!prices) { console.log(`${day}: no archive`); continue; }
      const bySet = new Map();
      for (const [k, v] of prices) {
        const set = setOf.get(k.split('|')[0]);
        if (!tables.has(set)) continue;
        if (!bySet.has(set)) bySet.set(set, new Map());
        bySet.get(set).set(k, v);
      }
      for (const s of sets) if (!tables.get(s).days.includes(day)) putDay(tables.get(s), day, bySet.get(s) || new Map());
      read++;
      console.log(`${day}: ${prices.size} prices`);
    }
  }

  // 3. trim and write
  let files = 0, series = 0;
  for (const [s, t0] of tables) {
    const t = trim(t0, keep);
    for (const id of Object.keys(t.cards)) t.cards[id] = slotSeries(id, t.cards[id]); // days written under TCGplayer's name before 28 Dec 2026
    const file = path.join(dir, `${s}.json`);
    const n = Object.values(t.cards).reduce((a, vs) => a + Object.keys(vs).length, 0);
    if (!n) { if (fs.existsSync(file)) fs.rmSync(file); continue; }
    const first = t.days.find((d, i) => Object.values(t.cards).some((vs) => Object.values(vs).some((a) => a[i] != null)));
    fs.writeFileSync(file, JSON.stringify({ set: s, step: 1, first, days: t.days, cards: t.cards }));
    files++; series += n;
  }
  console.log(`Daily: ${files} sets, ${series} price series, ${DAYS}-day window, ${read} archive day(s) read`);
}

if (require.main === module) main().catch((e) => { console.error(e); process.exitCode = 1; });
module.exports = { windowDays, putDay, trim, tableFrom, readToday };
