#!/usr/bin/env node
/** Checks for pokemon_sealed_contents.js (29 Nov 2026), on descriptions as TCGplayer writes them. */
const assert = require('assert');
const C = require('./pokemon_sealed_contents');

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`ok - ${name}`); };
const ul = (...li) => `A Legendary Storm Is Stirring!<br>Some blurb about the set!<br>The Pokémon Elite Trainer Box includes:<ul>${li.map((x) => `<li>${x}</li>`).join('')}</ul>`;

ok('ETB: 9 packs, accessories, tagline ignored', () => {
  const c = C.parseContents(ul('9 Pokémon booster packs', '65 card sleeves', '45 Pokémon TCG Energy cards', "A player's guide to the expansion", '6 damage-counter dice', '1 competition-legal coin-flip die', '2 plastic condition markers', "A collector's box to hold everything, with 4 dividers to keep it organized", 'A code card for Pokémon Trading Card Game Live'));
  assert.deepStrictEqual(c.packs, [{ n: 9, set: '' }]);
  assert.deepStrictEqual(c.items.map((x) => x[0]), ['sleeves', 'energy', 'guide', 'dice', 'coindie', 'markers', 'box', 'code']);
  assert.strictEqual(c.items[0][1], 65);
});
ok('set named in the pack line', () => {
  assert.deepStrictEqual(C.packLine('16 Scarlet & Violet—151 booster packs'), { n: 16, set: 'Scarlet & Violet—151' });
  assert.deepStrictEqual(C.packLine('4 Pokémon TCG: Crown Zenith booster packs'), { n: 4, set: 'Crown Zenith' });
  assert.deepStrictEqual(C.packLine('9 Pokémon TCG booster packs'), { n: 9, set: '' });
  assert.strictEqual(C.packLine('2 cards featuring an evolution line and 1 booster pack'), null);
});
ok('30th Celebration ETB: "(cards vary by pack)" packs kept, "foil promo featuring" is a promo', () => {
  const c = C.parseContents(ul('10 Pokémon TCG: 30th Celebration booster packs (cards vary by pack)', '1 full-art foil promo featuring Nidorina', '16 Pokémon TCG Energy cards'));
  assert.deepStrictEqual(c.packs, [{ n: 10, set: '30th Celebration' }]);
  assert.deepStrictEqual(c.promos.map((p) => p.names), [['Nidorina']]);
  assert.deepStrictEqual(c.items, [['energy', 16]]);
});
ok('pack count written in a sentence', () => {
  const c = C.parseContents('Blurb.<br>Each half booster box contains 18 booster packs. (Each pack contains 10 random cards.)');
  assert.deepStrictEqual(c.packs, [{ n: 18, set: '' }]);
});
ok('promo lines: names, Pokémon Center logo, choices and random ones', () => {
  const c = C.parseContents(ul('1 full-art foil promo card featuring Magneton with a Pokémon Center logo', '1 full-art foil promo card featuring Magneton', '1 etched foil promo card featuring Shiny Sprigatito, Shiny Fuecoco, or Shiny Quaquaval', 'A 40-card ready-to-play deck, including 1 of 4 unique foil promo cards'));
  assert.deepStrictEqual(c.promos[0].names, ['Magneton']);
  assert.strictEqual(c.promos[0].stamp, true);
  assert.strictEqual(c.promos[1].stamp, false);
  assert.strictEqual(c.promos[2].random, true);
  assert.strictEqual(c.promos[3].random, true);
  assert.strictEqual(c.promos[3].text, '1 of 4 foil promo cards');
  assert.ok(c.items.some((x) => x[0] === 'deck' && x[1] === 40));
  assert.deepStrictEqual(C.featured('2 foil promo cards featuring N\'s Zekrom and N\'s Reshiram:'), ["N's Zekrom", "N's Reshiram"]);
});
ok('pack count from the name', () => {
  assert.strictEqual(C.packsFromName('Flashfire Three Pack Blister [Machamp]', 'Blister Pack'), 3);
  assert.strictEqual(C.packsFromName('Delta Reign Single Pack Blister [Spritzee]', 'Blister Pack'), 1);
  assert.strictEqual(C.packsFromName('Delta Reign Booster Pack Art Bundle [Set of 4]', 'Booster Pack'), 4);
  assert.strictEqual(C.packsFromName('Delta Reign Booster Bundle', 'Booster Bundle'), 6);
});

// A small world: Surging Sparks' ETBs and two Magneton promos listed side by side.
const P = (pid, name, number) => [22872, 'SV: Scarlet & Violet Promo Cards', pid, name, number];
const promos = [P(594385, 'Magneton - 153', '153'), P(594386, 'Magneton - 159', '159'), P(594468, 'Magneton - 159 (Pokémon Center Exclusive)', '159'),
  P(607015, 'Magneton - 153 (Staff)', '153'), [24938, "McDonald's Promos 2026", 700000, 'Magneton', '3/15'],
  [1, 'ME: Mega Evolution Promo', 731807, 'Seel - 116 (Cosmos Holo)', '116'], [1, 'ME: Mega Evolution Promo', 731000, 'Seel - 110', '110']];
const S = (pid, name, type, text, g = 'SV08: Surging Sparks', gid = 23651) => ['EN', gid, g, '2024-11', pid, name, text, type];
const sealed = [
  S(565604, 'Surging Sparks Booster Pack', 'Booster Pack', ''),
  S(565630, 'Surging Sparks Elite Trainer Box', 'Elite Trainer Box', ul('9 Pokémon TCG: Scarlet & Violet—Surging Sparks booster packs', '1 full-art foil promo card featuring Magneton', '65 card sleeves')),
  S(565632, 'Surging Sparks Pokemon Center Elite Trainer Box (Exclusive)', 'Pokémon Center ETB', ul('11 Pokémon TCG: Scarlet & Violet—Surging Sparks booster packs', '1 full-art foil promo card featuring Magneton with a Pokémon Center logo', '1 full-art foil promo card featuring Magneton')),
  S(565640, 'Surging Sparks Elite Trainer Box Case', 'Case / Display', ul('9 booster packs')),
  S(712099, 'Delta Reign Booster Pack', 'Booster Pack', '', 'ME06: Delta Reign', 24831),
  S(712093, 'Delta Reign 3 Pack Blister [Seel]', 'Blister Pack', 'Blurb!<br>Each blister comes with 3 booster packs and a promotional card.', 'ME06: Delta Reign', 24831),
  S(600001, 'Some Premium Collection', 'Premium Collection', ul('4 Pokémon TCG booster packs', '1 foil promo card featuring Magneton'), 'Miscellaneous Cards & Products', 2374),
  S(120690, 'Steam Siege Booster Pack', 'Booster Pack', '', 'XY - Steam Siege', 1451),
  S(120697, 'Steam Siege Elite Trainer Box', 'Elite Trainer Box', '', 'XY - Steam Siege', 1451),
  S(123740, 'Generations Booster Pack', 'Booster Pack', '', 'Generations', 1728),
  S(123741, 'Generations Elite Trainer Box', 'Elite Trainer Box', '', 'Generations', 1728),
];
const { items } = C.buildContents({ sealed, promos, promoUsd: new Map([[594386, 2.5], [594468, 9.1]]), tpToCard: new Map([[594386, 'svp-159']]) });

ok('ETB: its own set\'s pack, promo settled by the Pokémon Center stamp, counterpart', () => {
  const e = items[565630];
  assert.deepStrictEqual(e.pk, [[9, 565604, 'Scarlet & Violet—Surging Sparks']]);
  assert.deepStrictEqual(e.pr[0][2], [[594386, 'Magneton - 159', '159', 'svp-159', 2.5]]);
  assert.deepStrictEqual(e.pc, [565632]);
});
ok('Pokémon Center ETB: stamped and plain promo, each its own printing and price', () => {
  const p = items[565632];
  assert.strictEqual(p.pr[0][2][0][0], 594468);
  assert.strictEqual(p.pr[0][2][0][4], 9.1);
  assert.strictEqual(p.pr[1][2][0][0], 594386);
  assert.deepStrictEqual(p.pc, [565630]);
});
ok('cases are not described (their text is the single box\'s)', () => assert.strictEqual(items[565640], undefined));
ok('blister: Cosmos Holo printing named in the product name, packs from the sentence', () => {
  const b = items[712093];
  assert.deepStrictEqual(b.pk, [[3, 712099, '']]);
  assert.strictEqual(b.pr[0][2][0][1], 'Seel - 116 (Cosmos Holo)');
});
ok('Miscellaneous box with no set named: packs unpriced, promo not guessed', () => {
  const m = items[600001];
  assert.deepStrictEqual(m.pk, [[4, 0, '']]);
  assert.deepStrictEqual(m.pr[0][2], []);
});
ok('XY/SM/BW ETB with no description: 8 of its own set\'s packs; special-set ETB left alone', () => {
  assert.deepStrictEqual(items[120697].pk, [[8, 120690, '']]);
  // Generations is a special set: not the era's 8, but its own listing's 10.
  assert.deepStrictEqual(items[123741].pk, [[10, 123740, '']]);
});
{
  const B = require('./build_pokemon_sealed');
  const P2 = (ext) => ({ name: 'x', extendedData: Object.entries(ext).map(([name, value]) => ({ name, value })) });
  ok('a card without a number is not a sealed product', () => {
    assert.ok(B.isCard(P2({ Rarity: 'Common', 'Card Type': 'Energy' })));
    assert.ok(B.isCard(P2({ Rarity: 'Rare', CardType: 'Pokemon', HP: '60', 'Attack 1': 'Tackle' })));
    assert.ok(!B.isCard(P2({ CardText: 'A box', UPC: '123' })));
    assert.ok(!B.isCard(P2({ CardText: 'Code', Rarity: 'Code Card' })));
  });
}
console.log(`${n} checks passed`);
