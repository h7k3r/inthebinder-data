#!/usr/bin/env node
/**
 * build_pokemon_sealed.js - every sealed Pokémon product TCGplayer lists
 * (English and Japanese), with what kind of box it is and today's price, so
 * the app's Sealed tab can find an Elite Trainer Box by name, add it without
 * a barcode and give it a value (20 Nov 2026).
 *
 *   node tools/build_pokemon_sealed.js [--out out]
 *
 * Writes <out>/pokemon-sealed.json:
 *   { built, currency: 'USD', count,
 *     items: [[productId, name, setName, type, lang, price|null, 'YYYY-MM'], ...] }
 * newest set first. type is one of TYPES below; lang is 'EN' or 'JP'.
 * Also <out>/pokemon-sealed-contents.json: what is inside each box, from the
 * same descriptions (tools/pokemon_sealed_contents.js, 29 Nov 2026).
 * Same source and manners as build_games.js / build_barcodes.js: tcgcsv.com,
 * custom User-Agent, one request at a time with a pause.
 */
const fs = require('fs');
const path = require('path');

const CATEGORIES = [[3, 'EN'], [85, 'JP']];
const UA = { 'User-Agent': 'InTheBinder/1.0 (+https://inthebinder.com; support@inthebinder.com)' };
const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const OUT = outIdx >= 0 ? args[outIdx + 1] : 'out';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** First match wins, so the specific kinds come before the general ones. */
const TYPES = [
  [/pok[eé]mon cent(er|re) elite trainer box|\bpc etb\b/i, 'Pokémon Center ETB'],
  [/\b(case|display)\b/i, 'Case / Display'],
  [/elite trainer box/i, 'Elite Trainer Box'],
  [/half booster box/i, 'Half Booster Box'],
  [/booster box/i, 'Booster Box'],
  [/booster bundle/i, 'Booster Bundle'],
  [/\bpromo\b|classic collection pack/i, 'Promo Pack'],
  [/blister|checklane/i, 'Blister Pack'],
  [/booster pack|sleeved booster|\bpack\b/i, 'Booster Pack'],
  [/mini tin/i, 'Mini Tin'],
  // 7 Dec 2026: "Tins [Set of 3]" and the Collector Chests (tin lunch boxes) were "Sealed Product".
  [/\btins?\b|collector('s)? chest|adventure chest/i, 'Collector Tin'],
  [/ultra.?premium/i, 'Ultra-Premium Collection'],
  [/build (&|and) battle|prerelease kit|launch kit/i, 'Build & Battle Box'],
  [/battle decks?|theme deck|starter (deck|set)|league battle deck|decks?\b|trainer kit|battle academy|my first battle|card game classic/i, 'Theme Deck'],
  [/collection|box\b|gift set|showcase|calendar|toolkit|bundle\b|commemoration set|special set|card (file )?set|briefcase/i, 'Premium Collection'],
];
const typeOf = (name) => { for (const [re, t] of TYPES) if (re.test(name)) return t; return 'Sealed Product'; };
// Not sealed product at all, even without a card number.
const SKIP = /code card|jumbo|oversized|\bsleeves?\b|deck box|playmat|card sleeves|storage/i;
// 7 Dec 2026 audit: about 3,000 single cards had slipped in as "Sealed Product" -
// groups whose cards carry no Number (World Championship deck cards, old Japanese
// sets, vending-machine cards, City Gym decks). A card has a Rarity and a card
// type, HP or attack; no box, tin or deck has those.
const isCard = (p) => !!ext(p, 'Rarity') && ['Card Type', 'CardType', 'HP', 'Stage', 'Attack 1'].some((k) => !!ext(p, k));

async function get(url, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: UA });
      if (res.ok) return await res.json();
      if (res.status < 500 && res.status !== 429) throw new Error(`HTTP ${res.status}`);
    } catch (e) {
      if (i >= tries) throw e;
    }
    if (i >= tries) throw new Error(`gave up on ${url}`);
    await sleep(2000 * i);
  }
}

const ext = (p, name) => { const e = (p.extendedData || []).find((x) => x.name === name); return e ? String(e.value || '') : ''; };

async function main() {
  const items = [];
  // For pokemon-sealed-contents.json (29 Nov 2026): each product's own description,
  // and the English promo-set cards with today's price of each exact printing.
  const described = [];
  const promos = [];
  const promoUsd = new Map();
  let failed = 0;
  for (const [cat, lang] of CATEGORIES) {
    let groups = [];
    try { groups = (await get(`https://tcgcsv.com/tcgplayer/${cat}/groups`)).results || []; } catch (e) { failed++; continue; }
    for (const g of groups) {
      await sleep(120);
      let products;
      try { products = (await get(`https://tcgcsv.com/tcgplayer/${cat}/${g.groupId}/products`)).results || []; } catch (e) { failed++; continue; }
      const sealed = products.filter((p) => !ext(p, 'Number') && p.name && !SKIP.test(p.name) && !isCard(p));
      const promoSet = lang === 'EN' && /promo/i.test(String(g.name || ''));
      const promoCards = promoSet ? products.filter((p) => ext(p, 'Number') && p.name) : [];
      if (!sealed.length && !promoCards.length) continue;
      const price = new Map();
      const cardPrice = new Map(); // promo cards: the holofoil price when there is one
      await sleep(120);
      try {
        for (const r of (await get(`https://tcgcsv.com/tcgplayer/${cat}/${g.groupId}/prices`)).results || []) {
          const v = r.marketPrice != null ? r.marketPrice : r.midPrice;
          if (v == null) continue;
          const usd = Math.round(v * 100) / 100;
          if (!price.has(r.productId) || r.subTypeName === 'Normal') price.set(r.productId, usd);
          if (!cardPrice.has(r.productId) || r.subTypeName === 'Holofoil') cardPrice.set(r.productId, usd);
        }
      } catch (e) { failed++; }
      const ym = String(g.publishedOn || '').slice(0, 7);
      const gname = String(g.name || '').slice(0, 100);
      for (const p of sealed) {
        const name = String(p.name).replace(/\s+/g, ' ').trim().slice(0, 160);
        items.push([p.productId, name, gname, typeOf(name), lang, price.get(p.productId) ?? null, ym]);
        described.push([lang, g.groupId, gname, ym, p.productId, name, ext(p, 'CardText'), typeOf(name)]);
      }
      for (const p of promoCards) {
        promos.push([g.groupId, gname, p.productId, String(p.name).slice(0, 100), ext(p, 'Number')]);
        if (cardPrice.has(p.productId)) promoUsd.set(p.productId, cardPrice.get(p.productId));
      }
    }
    console.log(`${lang}: ${groups.length} sets read, ${items.length} sealed products so far`);
  }
  if (items.length < 500) { console.log(`only ${items.length} products - keeping the previous file`); process.exitCode = 1; return; }
  items.sort((a, b) => String(b[6]).localeCompare(String(a[6])) || a[1].localeCompare(b[1]));
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'pokemon-sealed.json'), JSON.stringify({ built: new Date().toISOString(), currency: 'USD', count: items.length, items }));
  console.log(`pokemon-sealed.json: ${items.length} products (${failed} failed requests)`);

  // What's inside each box. A failure here keeps yesterday's contents file and
  // never stops the catalogue above.
  try {
    if (process.env.SKIP_CONTENTS) throw new Error('its checks failed');
    const { buildContents } = require('./pokemon_sealed_contents');
    const tpToCard = new Map();
    try {
      const map = JSON.parse(fs.readFileSync(path.join(OUT, 'pokemon', '_map.json'), 'utf8'));
      for (const [id, c] of Object.entries(map.cards || {})) if (c.tp && !tpToCard.has(c.tp)) tpToCard.set(c.tp, id);
    } catch (e) { console.log('no card map yet: promo cards are listed without a link to the app\'s card'); }
    const { items: contents, stats } = buildContents({ sealed: described, promos, promoUsd, tpToCard });
    if (stats.products < 1000) throw new Error(`only ${stats.products} products described`);
    fs.writeFileSync(path.join(OUT, 'pokemon-sealed-contents.json'), JSON.stringify({ built: new Date().toISOString(), currency: 'USD', count: stats.products, items: contents }));
    console.log(`pokemon-sealed-contents.json: ${JSON.stringify(stats)}`);
  } catch (e) {
    console.log(`contents not rebuilt (${e.message}) - keeping the previous file`);
  }
}

if (require.main === module) main().catch((e) => { console.error(e); process.exitCode = 1; });
module.exports = { typeOf, TYPES, SKIP, isCard };
