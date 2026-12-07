/**
 * pokemon_sealed_contents.js - what is inside each sealed Pokémon product, for
 * the app's "What's inside" on the box screen (29 Nov 2026: "name of the pack,
 * name of the cards inside the ETB, promo etc., value of the card itself too,
 * normal and Pokémon Center if available").
 *
 * Source: the contents list in TCGplayer's own product description (tcgcsv.com,
 * the same copy build_pokemon_sealed.js already reads). Only facts are kept -
 * how many packs, which promo card, which accessories - never the marketing text.
 *
 * Pure functions; build_pokemon_sealed.js calls buildContents() and writes
 * pokemon-sealed-contents.json:
 *   { built, currency: 'USD', count, items: { pid: {
 *       pk: [[count, packPid|0, setLabel]],            packs; packPid 0 = sets vary / unknown
 *       pr: [[count, 'what it says', [[tp, name, number, cardId|'', usd|null]] ]],
 *                                                     promo cards; the list holds the one
 *                                                     printing found, or is empty when unsure
 *       it: [[key, count]] | [['', 'raw line']],        other things in the box
 *       pc: [pids]                                     the Pokémon Center / normal counterpart
 *   } } }
 */

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[’']/g, "'").replace(/[—–]/g, '-').replace(/\s+/g, ' ').trim();

/** Description HTML -> clean lines; list items keep a leading bullet so they can be told from taglines. */
function htmlLines(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(li|p|div|h\d|ul)>/gi, '\n').replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&#39;|&rsquo;|&#8217;/g, "'").replace(/&quot;/g, '"').replace(/&eacute;/g, 'é')
    .split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

const WORDNUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const countOf = (s) => { const m = /^(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/i.exec(s); if (!m) return null; return /^\d+$/.test(m[1]) ? Number(m[1]) : WORDNUM[m[1].toLowerCase()]; };

// Lines that describe the packs themselves, not something in the box.
const ABOUT_PACKS = /^each (booster )?pack (contains|includes)|cards vary by pack|vary by product|^\(?pok[eé]mon tcg booster packs vary/i;

/**
 * "4 Pokémon TCG: Scarlet & Violet—151 booster packs" -> { n: 4, set: 'Scarlet & Violet—151' };
 * "16 Scarlet & Violet—151 booster packs" the same; "9 Pokémon booster packs" -> set ''.
 */
function packLine(line) {
  const l = line.replace(/^[•\-*·]\s*/, '');
  const m = /^(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(.{0,70}?)\s*(?:sleeved\s+)?booster packs?\b/i.exec(l);
  if (!m) return null;
  let set = m[2].replace(/\s*\(.*$/, '').replace(/^(?:pok[eé]mon\s*)?(?:tcg|trading card game)?\s*:?\s*/i, '').trim();
  if (/^(pok[eé]mon( tcg)?|tcg|additional|bonus|extra|random|assorted|different|more)?$/i.test(set) || /\b(random|assorted|various|different)\b/i.test(set)) set = '';
  if (/\bof\b|\bwith\b|\bcards?\b/i.test(set)) return null; // "2 cards ... and 1 booster pack" is not a pack line
  return { n: countOf(m[1]), set };
}

// "1 foil promo card featuring X", "1 full-art foil promo featuring X", "2 foil cards featuring X"...
const PROMO = /\b(?:promo(?:tional)?\s+cards?|foil\s+(?:promo\s+)?cards?|full-art\s+(?:foil\s+)?(?:promo\s+)?cards?|(?:foil|full-art|etched)\s+promos?\s+featuring)\b/i;

/** "featuring Mega Lucario ex and Riolu" -> ['Mega Lucario ex', 'Riolu']. */
function featured(line) {
  const m = /featuring\s+(.+)$/i.exec(line);
  if (!m) return [];
  let t = m[1].replace(/[.!:;]+$/, '').replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+with (a|the) pok[eé]mon cent(er|re) (logo|stamp).*$/i, '').trim();
  t = t.replace(/^(the\s+)?(pok[eé]mon\s+)/i, '').replace(/^(one|each)\s+of\s+/i, '');
  if (/\b(art|evolution line|line|trainers?)\b$/i.test(t) && !/\bex\b/i.test(t)) return [];
  return t.split(/\s*,\s*(?:and\s+)?|\s+and\s+|\s*&\s+(?=[A-Z])/).map((x) => x.trim()).filter((x) => x && x.length <= 40);
}

const ITEMS = [
  ['sleeves', /card sleeves/i], ['energy', /energy cards/i], ['dice', /damage[- ]counter dice/i], ['coindie', /coin[- ]flip die/i],
  ['markers', /condition markers?/i], ['guide', /player.?s guide/i], ['box', /box to hold everything|collector'?s box/i],
  ['code', /code card/i], ['deckbox', /deck box/i], ['stickers', /sticker sheets?/i], ['pin', /\bpins?\b/i],
  ['playmat', /playmat/i], ['rulebook', /rule ?(book|booklet)|rules booklet/i], ['oversize', /oversized?|jumbo/i],
  ['counters', /damage counters/i], ['coin', /\bcoins?\b/i], ['binder', /\bbinder\b/i], ['figure', /\bfigure\b/i],
];

/**
 * One product's description -> { packs: [{n, set}], promos: [{n, text, names}], items: [[key,n]|['',line]], deck }.
 * Only lines that list something (a bullet, or starting with a number) count; taglines are ignored.
 */
function parseContents(text) {
  const out = { packs: [], promos: [], items: [], deck: 0 };
  const seen = new Set();
  const all = htmlLines(text);
  // "Each half booster box contains 18 booster packs." / "Each blister comes with 3 booster packs and a promotional card."
  for (const l of all) {
    const m = /\b(?:contains|includes|comes with)\s+(\d+)\s+(?:pok[eé]mon\s+)?(?:tcg\s+)?booster packs?\b/i.exec(l);
    if (m && !/^[•\-*·]?\s*\d/.test(l)) { out.packs.push({ n: Number(m[1]), set: '' }); break; }
  }
  for (const raw of all) {
    const bullet = /^[•\-*·]/.test(raw);
    const line = raw.replace(/^[•\-*·]\s*/, '').trim();
    // "10 Pokémon TCG: 30th Celebration booster packs (cards vary by pack)" lists packs;
    // only a line about the packs themselves ("Each pack contains...") is skipped.
    if (!line || line.length > 160 || (ABOUT_PACKS.test(line) && !packLine(line))) continue;
    const n = countOf(line);
    // Outside a list only a line starting with a figure lists something ("9 booster packs");
    // "A Legendary Storm Is Stirring!" is the set's tagline.
    if (!bullet && !/^\d/.test(line)) continue;
    if (/!$/.test(line) && !/^\d/.test(line) && !/featuring|booster|card|dice|coin|sleeve/i.test(line)) continue;
    if (/^(contents|includes|product details|in each box)/i.test(line)) continue;
    const key = norm(line);
    if (seen.has(key)) continue;
    seen.add(key);
    const pk = packLine(line);
    if (pk && pk.n) { out.packs.push(pk); continue; }
    const deck = /(\d+)-card\b.*\bdeck\b/i.exec(line);
    if (deck) { out.deck = Number(deck[1]); out.items.push(['deck', Number(deck[1])]); }
    if (PROMO.test(line) && !/oversize|jumbo|code card/i.test(line)) {
      const names = featured(line);
      const of = /\b(\d+|one)\s+of\s+(\d+)\b/i.exec(line);
      const text = deck && of ? `1 of ${of[2]} foil promo cards` : line.slice(0, 120);
      out.promos.push({ n: deck ? 1 : (n || 1), text, names, random: /\bof\s+\d+\b|\brandom\b|\bone of\b|,?\s+or\s+/i.test(line), stamp: /pok[eé]mon cent(er|re) (logo|stamp)/i.test(line) });
      continue;
    }
    if (deck) continue;
    const it = ITEMS.find(([, re]) => re.test(line));
    if (it) { out.items.push([it[0], n || 1]); continue; }
    if (n != null || bullet) out.items.push(['', line.slice(0, 100)]);
  }
  return out;
}

/** When the description gives no pack count, the name sometimes does. English only. */
function packsFromName(name, type) {
  const n = String(name);
  let m = /\b(\d+|two|three|four|five|six)[ -]pack\b/i.exec(n);
  if (m) return /^\d+$/.test(m[1]) ? Number(m[1]) : WORDNUM[m[1].toLowerCase()];
  m = /\[set of (\d+)\]/i.exec(n);
  if (m && /pack/i.test(n)) return Number(m[1]);
  if (/single pack blister|checklane blister/i.test(n)) return 1;
  if (type === 'Booster Pack' && !/art bundle|case|display/i.test(n)) return 1;
  if (type === 'Booster Bundle' && !/case|display/i.test(n)) return 6;
  if (type === 'Booster Box' && !/case|display/i.test(n)) return 36;
  return 0;
}

/** "ME06: Delta Reign" -> 'ME'; "SWSH12: Silver Tempest" -> 'SWSH'; "XY Promos" -> 'XY'. */
const eraOf = (groupName) => {
  const m = /^([A-Za-z]+)\d*(?:\.\d+)?[a-z]?\s*:/.exec(String(groupName)) || /^(XY|SM|BW|HGSS|DP)\b/i.exec(String(groupName));
  return m ? m[1].toUpperCase() : '';
};

const baseName = (promoName) => norm(String(promoName).replace(/\s+-\s+.*$/, '').replace(/\s*\(.*$/, '').replace(/\s*\[.*$/, ''));
/** Every tag on a printing: "Machamp - XY13 (Prerelease) [Staff]" -> 'Prerelease Staff'. */
const stampOf = (promoName) => (String(promoName).match(/\(([^)]*)\)|\[([^\]]*)\]/g) || []).map((x) => x.slice(1, -1)).join(' ');
// Printings that never come in an ordinary retail box.
const NOT_RETAIL = /prerelease|staff|championship|world|league|ace trainer|player|winner|regional|national|top \d|judge|gamestop|e-?league|trainer kit|1st place|stamped|cosmos?.*staff|stamp rally|jr east|japanese|korean|chinese/i;

/**
 * The promo printing a box holds: same Pokémon, same era's promo set, listed
 * closest in time (TCGplayer product ids rise as products are added), Pokémon
 * Center stamp only for Pokémon Center boxes. Unsure (two different printings
 * equally likely, or nothing close) -> null: the app then shows the name only.
 */
const isPcStamp = (c) => /pok[eé]mon cent(er|re)/i.test(stampOf(c.name));
const isCosmos = (c) => /cosmos/i.test(stampOf(c.name));

/**
 * stamp: the line says "with a Pokémon Center logo" (or the box is a Pokémon
 * Center box listing a single promo). blister: blister promos are the Cosmos
 * Holo printings; boxes never hold those. etb: a Pokémon Center ETB holds the
 * stamped copy of its ordinary ETB's promo, so for an ETB the stamped printing
 * settles which of two same-named promos it is (Magneton 153 or 159 -> 159).
 */
function pickPromo(index, { name, era, pid, stamp = false, blister = false, etb = false }) {
  // Without an era (a box listed under "Miscellaneous" with no set named) a same-named
  // card from any promo set could be meant: nothing is linked rather than a guess.
  if (!era) return null;
  const key = norm(name);
  const found = index.get(key) || index.get(key.replace(/^shiny /, '')) || [];
  const near = found
    .filter((c) => c.era === era)
    .filter((c) => c.pid > pid - 30000 && c.pid < pid + 60000);
  let cand = near.filter((c) => (isPcStamp(c) ? stamp : !NOT_RETAIL.test(stampOf(c.name))));
  if (stamp) { const s = cand.filter(isPcStamp); if (s.length) cand = s; }
  if (blister) { const c = cand.filter(isCosmos); if (c.length) cand = c; } else cand = cand.filter((c) => !isCosmos(c));
  if (!cand.length) return null;
  cand.sort((a, b) => Math.abs(a.pid - pid) - Math.abs(b.pid - pid));
  const rivalOf = (list) => list.find((c) => c.number !== list[0].number && Math.abs(Math.abs(c.pid - pid) - Math.abs(list[0].pid - pid)) < 4000);
  if (!rivalOf(cand)) return cand[0];
  if (etb && !stamp) {
    const stampedNums = new Set(near.filter(isPcStamp).map((c) => c.number));
    const same = cand.filter((c) => stampedNums.has(c.number));
    if (same.length && !rivalOf(same)) return same[0];
  }
  return null;
}

// Promo sets a retail box can hold a card from; restaurant, calendar and prize promos never are.
const NOT_BOX_GROUP = /mcdonald|burger king|kids wb|countdown calendar|best of|pikachu world|professor program|alternate art|prize pack|championship|world/i;
const ERA_NAMES = [[/^black and white/i, 'BW'], [/^diamond and pearl/i, 'DP'], [/^hgss/i, 'HGSS'], [/^wotc/i, 'WOTC'], [/^nintendo/i, 'EX']];
const promoEra = (gname) => { const e = eraOf(gname); if (e) return e; const m = ERA_NAMES.find(([re]) => re.test(gname)); return m ? m[1] : ''; };

/** promos: [[groupId, groupName, pid, name, number]] -> Map(baseName -> [{pid, name, number, era}]). */
function promoIndex(promos) {
  const idx = new Map();
  for (const [, gname, pid, name, number] of promos) {
    if (NOT_BOX_GROUP.test(gname)) continue;
    const k = baseName(name);
    if (!idx.has(k)) idx.set(k, []);
    idx.get(k).push({ pid: Number(pid), name, number: String(number || ''), era: promoEra(gname) });
  }
  return idx;
}

// 7 Dec 2026: ETBs of special sets TCGplayer has no description for (product id -> packs).
const KNOWN_ETB_PACKS = { 123741: 10, 173393: 10 }; // Generations, Dragon Majesty

/** A set name as a description writes it -> the group's own name, for finding its booster pack. */
const setKey = (s) => norm(s).replace(/^pok[eé]mon tcg:?\s*/, '').replace(/^(scarlet & violet|sword & shield|sun & moon|mega evolution)\s*-\s*/, '').replace(/[^a-z0-9& ]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * sealed: [[lang, groupId, groupName, ym, pid, name, cardText, type]] (all sealed products)
 * promos: [[groupId, groupName, pid, name, number]] (English promo-set cards)
 * promoUsd: Map(pid -> USD), tpToCard: Map(tcgplayerPid -> app card id)
 */
function buildContents({ sealed, promos, promoUsd = new Map(), tpToCard = new Map() }) {
  const idx = promoIndex(promos);
  const byGroup = new Map();
  for (const s of sealed) { if (!byGroup.has(s[1])) byGroup.set(s[1], []); byGroup.get(s[1]).push(s); }
  // Each group's single booster pack: "<Set> Booster Pack", not sleeved, not an art bundle, not a code card.
  const packOfGroup = new Map();
  const packOfSet = new Map();
  const groupOfPack = new Map();
  for (const [gid, rows] of byGroup) {
    const p = rows.find((r) => r[7] === 'Booster Pack' && /booster pack$/i.test(r[5]) && !/sleeved|art bundle|code card|\[|\(/i.test(r[5]));
    if (!p) continue;
    packOfGroup.set(gid, p[4]);
    groupOfPack.set(p[4], p[2]);
    const label = String(p[2]).replace(/^[^:]*:\s*/, '');
    packOfSet.set(setKey(label), p[4]);
  }
  const items = {};
  let withPacks = 0, withPromo = 0, linked = 0;
  for (const [lang, gid, gname, , pid, name, text, type] of sealed) {
    // A case holds several of one box; its description is the single box's, so it is not listed.
    if (type === 'Case / Display' || /\bcase\b/i.test(name)) continue;
    const c = parseContents(text);
    // "[Ampharos Line]" names the evolution line a checklane blister's cards show.
    const line = /\[([^\]]+?)\s+line\]/i.exec(name);
    if (line) c.items = c.items.map((it) => (it[0] === '' && /evolution line/i.test(it[1]) ? ['', it[1].replace(/an evolution line!?/i, `the ${line[1]} evolution line`)] : it));
    // A set's own group holds that set's packs; "Miscellaneous Cards & Products" holds
    // boxes of every set, so its odd "Booster Pack" product says nothing about them.
    const expansion = !/miscellaneous|promo|collection|products|deck/i.test(gname);
    const own = expansion ? packOfGroup.get(gid) || 0 : 0;
    // Packs with no set named: an expansion's own boxes hold its packs, unless the text says they vary.
    const mixed = /vary by product|assorted|may vary|random(ly)? selected|different sets/i.test(String(text));
    const pk = c.packs.map((p) => {
      let packPid = 0;
      if (p.set) packPid = packOfSet.get(setKey(p.set)) || (setKey(p.set) === setKey(String(gname).replace(/^[^:]*:\s*/, '')) ? own : 0);
      else if (!mixed) packPid = own;
      return [p.n, packPid, p.set ? p.set.slice(0, 60) : ''];
    });
    if (!pk.length && lang === 'EN') { const n = packsFromName(name, type); if (n) pk.push([n, own, '']); }
    // 7 Dec 2026 audit: TCGplayer has no description for most Black & White, XY and
    // Sun & Moon Elite Trainer Boxes, so "What's inside" was empty. Every ETB of a
    // main set of those eras holds 8 of the set's packs (special sets - Generations,
    // Dragon Majesty, Hidden Fates... - had other counts, so they are left alone).
    if (!pk.length && lang === 'EN' && type === 'Elite Trainer Box' && own && /^(BW|XY|SM)\b/.test(String(gname))) pk.push([8, own, '']);
    // Special-set ETBs with no description, counted from the maker's own listing:
    // Generations (pokemon.com product gallery) and Dragon Majesty both hold 10 packs.
    if (!pk.length && lang === 'EN' && KNOWN_ETB_PACKS[pid]) pk.push([KNOWN_ETB_PACKS[pid], own, '']);
    const pcBox = /Pokémon Center/.test(type);
    // A box under "Miscellaneous" takes the era of the set its packs come from.
    const packGroup = pk.map((p) => groupOfPack.get(p[1])).find(Boolean);
    const era = eraOf(gname) || (packGroup ? eraOf(packGroup) : '');
    const blister = /blister|checklane/i.test(name);
    const etb = /Elite Trainer Box|Pokémon Center ETB/.test(type);
    // The blister's promo is named in the product name: "3 Pack Blister [Seel]".
    const bracket = /\[([^\]]+)\]\s*$/.exec(name);
    let promoRows = c.promos.slice();
    if (!promoRows.length && bracket && blister && !/line|set of|art/i.test(bracket[1]) && /promo/i.test(String(text))) {
      promoRows = [{ n: 1, text: `1 promo card featuring ${bracket[1]}`, names: [bracket[1]], random: false, stamp: false }];
    }
    // A Pokémon Center box listing one promo, with no line naming the logo, holds the stamped copy.
    const loneStamp = pcBox && !promoRows.some((r) => r.stamp) && promoRows.length === 1;
    const pr = promoRows.map((r) => {
      const stamp = r.stamp || loneStamp;
      const found = r.random ? [] : r.names.map((nm) => pickPromo(idx, { name: nm, era, pid: Number(pid), stamp, blister, etb })).filter(Boolean);
      const list = found.map((f) => [f.pid, f.name.slice(0, 80), f.number, tpToCard.get(f.pid) || '', promoUsd.has(f.pid) ? promoUsd.get(f.pid) : null]);
      if (list.length) linked++;
      return [r.n, r.text, list];
    });
    if (!pk.length && !pr.length && !c.items.length) continue;
    if (pk.length) withPacks++;
    if (pr.length) withPromo++;
    items[pid] = { pk, pr, it: c.items.slice(0, 16) };
  }
  // The Pokémon Center ETB and the ordinary one of the same set point at each other.
  for (const rows of byGroup.values()) {
    const etb = rows.filter((r) => r[7] === 'Elite Trainer Box');
    const pcs = rows.filter((r) => r[7] === 'Pokémon Center ETB' && !/case|display/i.test(r[5]));
    if (!etb.length || !pcs.length) continue;
    for (const e of etb) { items[e[4]] = items[e[4]] || { pk: [], pr: [], it: [] }; items[e[4]].pc = pcs.map((x) => x[4]); }
    for (const p of pcs) { items[p[4]] = items[p[4]] || { pk: [], pr: [], it: [] }; items[p[4]].pc = etb.map((x) => x[4]); }
  }
  return { items, stats: { products: Object.keys(items).length, withPacks, withPromo, linked } };
}

module.exports = { norm, htmlLines, packLine, featured, parseContents, packsFromName, eraOf, baseName, pickPromo, promoIndex, setKey, buildContents };
