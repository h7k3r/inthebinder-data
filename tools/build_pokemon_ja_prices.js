#!/usr/bin/env node
/**
 * tools/build_pokemon_ja_prices.js - today's TCGplayer market price for each
 * Japanese Pokémon card the app lists (3 Dec 2026).
 *
 *   node tools/build_pokemon_ja_prices.js --db <pokecard_i18n.db> [--out out] [--report]
 *
 * The app's Japanese cards ('ja:SV2a-001::normal', from pokecard_i18n.db on
 * the cards branch) had no price source of their own: only a PriceCharting
 * import gave them a value. TCGplayer sells Japanese cards and tcgcsv.com
 * copies its prices every day (category 85), so each of our Japanese sets is
 * joined to its TCGplayer set and each card by its printed number:
 *   set     our code = TCGplayer's abbreviation ('SV2a' = 'sv2a'), or the
 *           tables below (promo sets, sets TCGplayer lists without one).
 *           An abbreviation two TCGplayer sets share is not used.
 *   card    the printed number ('001/165', '148/M-P'). When we know the card's
 *           English name, TCGplayer's name must contain it, so a wrong join
 *           never prices a card.
 *   pocket  normal / holo: the plain product (its own finish).
 *           reverse: the "(Mirror Holofoil)" product, else "(Mirror)", else
 *           "(Poke Ball Pattern)" (the reverse of Japanese Scarlet & Violet
 *           special sets).
 *   pattern pockets (28 Dec 2026: Master Ball; in MEGA Dream ex also the ball and
 *           Team Rocket patterns, whose "reverse" pocket is the Energy pattern).
 * Other special printings (stamps, ...) are left out: the app has no pocket for them. Nothing is guessed: a card that does not
 * join has no price, and only TCGplayer's market price (from sales) is used.
 *
 * Writes <out>/pokemon-ja/<FILE>.json  { set, day, currency, source, group, prices: { slotId: usd }, ids: { cardId: productId } }
 *        ids (23 Dec 2026): the TCGplayer product of the plain printing, with or without a price today. The app asks
 *        PokeInvest for a Japanese slab with it. A card that joins two products has none.
 *        <out>/pokemon-ja/index.json   { day, sets: { 'ja:SV2a': { file, count } } }
 * FILE is the set code with anything but letters, digits, '-' and '_' as '_'
 * (the app uses the same rule: prices.js jaPriceFile).
 *
 * tcgcsv asks for a custom User-Agent and 100 ms between requests; this is
 * about 2 requests per matched set (~350 a day).
 */
const fs = require('fs');
const { productPattern, PATTERN_VARIANTS } = require('./pokemon_match');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const UA = { 'User-Agent': 'InTheBinder/1.0 (+https://inthebinder.com; support@inthebinder.com)' };
const TCGCSV = 'https://tcgcsv.com/tcgplayer/85';
const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const arg = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const OUT = path.resolve(ROOT, arg('--out') || 'out');
const DB = arg('--db');
const REPORT = args.includes('--report');
const ONLY = arg('--only');

// Promo sets: TCGplayer gives them no abbreviation we can use.
const PROMO_GROUPS = { 'M-P': 24423, 'SV-P': 23779, 'S-P': 23876, 'SM-P': 23881, 'XY-P': 23908, 'BW-P': 24342 };
// Sets whose TCGplayer abbreviation is missing or not our code (tools/add_ja_sets.py BACKFILL_GROUPS).
const GROUPS = {
  XY1a: 23914, XY1b: 23915, XY5a: 23921, XY5b: 23922, XY8a: 23925, XY8b: 23926,
  XY11a: 23916, XY11b: 23917, L1a: 24025, L1b: 24026, PCG10: 24053,
  ADV1: 24129, ADV2: 24139, ADV3: 24128, ADV4: 24124, ADV5: 24119,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let requests = 0;
async function get(url, tries = 3) {
  for (let t = 1; ; t++) {
    try {
      requests++;
      const r = await fetch(url, { headers: UA });
      await sleep(110);
      if (r.status === 404) return [];
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return (await r.json()).results || [];
    } catch (e) {
      if (t >= tries) throw new Error(`${url}: ${e.message}`);
      await sleep(1500 * t);
    }
  }
}

const fileOf = (code) => String(code).replace(/[^A-Za-z0-9_-]/g, '_');
const today = () => new Date().toISOString().slice(0, 10);
/** 'Flabébé' / "Farfetch'd" -> 'flabebe' / 'farfetchd'. */
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const numberOf = (p) => {
  const v = String(((p.extendedData || []).find((e) => e.name === 'Number') || {}).value || '').trim();
  const m = v.match(/^0*(\d+)\s*\/\s*\S+$/);
  return m ? Number(m[1]) : null;
};
/**
 * The printing a product is: '' plain, 'mirror' (the reverse holo of Sword &
 * Shield and older), 'ball' (the reverse of Japanese Scarlet & Violet and Mega
 * special sets: a Poke / Quick / Love ... Ball pattern), or 'other' (Master
 * Ball pattern, stamps, ...: no pocket in the app).
 */
// A tag naming another printing of the same number. Other tags ("(GYM)",
// "(30th Celebration)") only say where a promo came from: the card itself.
// An unknown printing tag leaves two products on one number with different
// prices, and such a card gets no price (main: vals.length !== 1).
const PRINTING_TAG = /mirror|pattern|stamp|staff|cosmos|reverse|holo|1st edition|prerelease|winner|textured|jumbo|oversized|alternate|error/;
function kindOf(name) {
  const tags = (String(name).match(/\(([^)]*)\)/g) || []).map((t) => t.slice(1, -1).trim().toLowerCase());
  const special = tags.filter((t) => PRINTING_TAG.test(t));
  if (!special.length) return '';
  if (special.length === 1 && /^mirror( holofoil| foil| holo)?$/.test(special[0])) return 'mirror';
  if (special.length === 1 && /^[a-zé' ]+ ball pattern$/.test(special[0]) && !/master/.test(special[0])) return 'ball';
  return 'other';
}
/**
 * Our English name is a guide, not exact: its suffix ('Koraidon ex' for a
 * plain Koraidon) and form ('Teal Mask Ogerpon' for Hearthflame Mask) can be
 * off. So only its last word, the species, must be in TCGplayer's name.
 */
const species = (s) => {
  const words = String(s || '').replace(/\s+(ex|EX|GX|V|VMAX|VSTAR|V-UNION|BREAK|LV\.?X|Prime|LEGEND|Star|δ)$/, '').trim().split(/\s+/);
  return norm(words[words.length - 1]);
};

/** The products of one pocket. c: one number of groupData. */
function productsFor(variant, c) {
  if (variant === 'reverse') return c.mirror.length ? c.mirror : c.pat.energy ? c.pat.energy : c.ball;
  if (PATTERN_VARIANTS.includes(variant)) return c.pat[variant] || [];
  return c[''];
}

/** One TCGplayer set: number -> { plain: [product], mirror: [...], pokeball: [...] } and productId -> market. */
async function groupData(gid) {
  const [prods, prices] = [await get(`${TCGCSV}/${gid}/products`), await get(`${TCGCSV}/${gid}/prices`)];
  const market = new Map(); // productId -> { sub -> price }
  for (const p of prices) {
    if (!(p.marketPrice > 0)) continue;
    if (!market.has(p.productId)) market.set(p.productId, {});
    market.get(p.productId)[p.subTypeName || 'Normal'] = p.marketPrice;
  }
  const byNum = new Map();
  for (const p of prods) {
    const n = numberOf(p);
    if (n == null) continue;
    const k = kindOf(p.name);
    const pat = productPattern(p);
    if (k === 'other' && !pat) continue;
    if (!byNum.has(n)) byNum.set(n, { '': [], mirror: [], ball: [], pat: {} });
    const c = byNum.get(n);
    if (pat) (c.pat[pat] = c.pat[pat] || []).push(p);
    if (k !== 'other') c[k].push(p);
  }
  return { byNum, market };
}

/** The product's price for our pocket: its own finish first, else its only one. */
function priceFor(prices, variant) {
  if (!prices) return null;
  const subs = Object.keys(prices);
  const want = variant === 'normal' ? 'Normal' : 'Holofoil';
  if (prices[want] > 0) return prices[want];
  if (variant === 'reverse' && prices['Reverse Holofoil'] > 0) return prices['Reverse Holofoil'];
  return subs.length === 1 ? prices[subs[0]] : null;
}

/** cardId -> the one plain product its regular pockets join; a card with two different ones is left out. */
function addId(ids, slotId, variant, products) {
  if (variant !== 'normal' && variant !== 'holo') return;
  const cardId = String(slotId).split('::')[0];
  const found = [...new Set(products.map((p) => p.productId))];
  const one = found.length === 1 ? found[0] : null;
  ids[cardId] = cardId in ids && ids[cardId] !== one ? null : one;
}
const cleanIds = (ids) => Object.fromEntries(Object.entries(ids).filter(([, v]) => v > 0));

async function main() {
  if (!DB || !fs.existsSync(DB)) throw new Error('--db <pokecard_i18n.db> is required');
  const db = new DatabaseSync(DB, { readOnly: true });
  const sets = db.prepare(`SELECT i18n_set_id AS id FROM sets_i18n WHERE lang = 'ja' AND COALESCE(slot_count, 0) > 0 ORDER BY release_date DESC`).all();
  const groups = await get(`${TCGCSV}/groups`);
  const byAbbr = new Map();
  for (const g of groups) {
    const a = String(g.abbreviation || '').trim().toLowerCase();
    if (!a) continue;
    byAbbr.set(a, byAbbr.has(a) ? null : g.groupId); // null = shared, not used
  }
  const dir = path.join(OUT, 'pokemon-ja');
  fs.mkdirSync(dir, { recursive: true });
  const day = today();
  const index = { day, source: 'tcgcsv.com (TCGplayer market, Japanese)', sets: {} };
  const rep = { sets: sets.length, matched: 0, noGroup: [], slots: 0, priced: 0, nameMismatch: [], ambiguous: 0, ambiguousEg: [], byVariant: {}, slotsByVariant: {} };
  const slotQ = db.prepare(`SELECT l.slot_id, l.variant, c.number_int, c.name_en FROM slots_i18n l
    JOIN cards_i18n c ON c.i18n_card_id = l.i18n_card_id WHERE l.i18n_set_id = ?`);
  for (const { id } of sets) {
    const code = id.slice(3);
    if (ONLY && code !== ONLY) continue;
    const gid = PROMO_GROUPS[code] || GROUPS[code] || byAbbr.get(code.toLowerCase());
    if (!gid) { rep.noGroup.push(code); continue; }
    let g;
    try { g = await groupData(gid); } catch (e) { console.warn(`${code}: ${e.message}`); continue; }
    rep.matched++;
    const prices = {};
    const ids = {};
    for (const s of slotQ.all(id)) {
      rep.slots++;
      rep.slotsByVariant[s.variant] = (rep.slotsByVariant[s.variant] || 0) + 1;
      const cands = s.number_int != null ? g.byNum.get(s.number_int) : null;
      if (!cands) continue;
      const list = productsFor(s.variant, cands);
      // The English name must agree when we have one (the species: 'Venusaur' for 'Venusaur ex').
      const want = species(s.name_en);
      const ok = list.filter((p) => !want || norm(p.name).includes(want));
      if (!ok.length) { if (list.length) rep.nameMismatch.push(`${s.slot_id} vs ${list[0].name}`); continue; }
      addId(ids, s.slot_id, s.variant, ok);
      const vals = [...new Set(ok.map((p) => priceFor(g.market.get(p.productId), s.variant)).filter((v) => v > 0))];
      if (vals.length !== 1) {
        if (vals.length > 1) { rep.ambiguous++; if (rep.ambiguousEg.length < 30) rep.ambiguousEg.push(ok.map((p) => p.name).join(' | ')); }
        continue;
      }
      prices[s.slot_id] = Math.round(vals[0] * 100) / 100;
      rep.priced++;
      rep.byVariant[s.variant] = (rep.byVariant[s.variant] || 0) + 1;
    }
    const count = Object.keys(prices).length;
    if (!count) continue;
    const file = fileOf(code);
    fs.writeFileSync(path.join(dir, `${file}.json`), JSON.stringify({ set: id, day, currency: 'USD', source: index.source, group: gid, prices, ids: cleanIds(ids) }));
    rep.ids = (rep.ids || 0) + Object.keys(cleanIds(ids)).length;
    index.sets[id] = { file, count };
  }
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(index));
  console.log(`Japanese prices: ${Object.keys(index.sets).length} sets, ${rep.priced} of ${rep.slots} pockets priced, ${rep.ids || 0} cards with a product id, ${requests} requests`);
  if (REPORT) {
    console.log('no TCGplayer set:', rep.noGroup.join(' '));
    console.log('name mismatches:', rep.nameMismatch.length, JSON.stringify(rep.nameMismatch.slice(0, 40)));
    console.log('ambiguous:', rep.ambiguous, JSON.stringify(rep.ambiguousEg));
    console.log('priced by pocket:', JSON.stringify(rep.byVariant), 'of', JSON.stringify(rep.slotsByVariant));
  }
}

if (require.main === module) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
module.exports = { productsFor, kindOf, numberOf, priceFor, fileOf, norm, species, addId, cleanIds };
