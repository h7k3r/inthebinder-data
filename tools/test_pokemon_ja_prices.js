#!/usr/bin/env node
// Checks for tools/build_pokemon_ja_prices.js (how TCGplayer's Japanese
// products join the app's Japanese cards). Run: node tools/test_pokemon_ja_prices.js
const assert = require('assert');
const { kindOf, numberOf, priceFor, fileOf, species, addId, cleanIds } = require('./build_pokemon_ja_prices.js');

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`ok - ${name}`); };
const num = (v) => ({ extendedData: [{ name: 'Number', value: v }] });

ok('plain products', () => {
  assert.strictEqual(kindOf('Bulbasaur - 001/165'), '');
  assert.strictEqual(kindOf('Chikorita - 001/M-P (GYM)'), '', 'where a promo came from is not a printing');
  assert.strictEqual(kindOf('Bulbasaur - 101/M-P (30th Celebration)'), '');
});
ok('reverse printings', () => {
  assert.strictEqual(kindOf('Paras - 001/172 (Mirror Holofoil)'), 'mirror');
  assert.strictEqual(kindOf('Bulbasaur - 001/165 (Poke Ball Pattern)'), 'ball');
  assert.strictEqual(kindOf('Yanma (Quick Ball Pattern)'), 'ball');
});
ok('printings the app has no pocket for', () => {
  assert.strictEqual(kindOf('Bulbasaur - 001/165 (Master Ball Pattern)'), 'other');
  assert.strictEqual(kindOf('Yanma (Energy Symbol Pattern)'), 'other');
  assert.strictEqual(kindOf("Team Rocket's Spidops (Team Rocket Pattern)"), 'other');
  assert.strictEqual(kindOf('Pikachu (Prerelease Stamp)'), 'other');
});
ok('printed numbers', () => {
  assert.strictEqual(numberOf(num('001/165')), 1);
  assert.strictEqual(numberOf(num('148/M-P')), 148);
  assert.strictEqual(numberOf(num('201/165')), 201);
  assert.strictEqual(numberOf(num('')), null);
  assert.strictEqual(numberOf({}), null);
});
ok('price of a pocket', () => {
  assert.strictEqual(priceFor({ Normal: 0.25 }, 'normal'), 0.25);
  assert.strictEqual(priceFor({ Holofoil: 3.1 }, 'holo'), 3.1);
  assert.strictEqual(priceFor({ Holofoil: 3.1 }, 'normal'), 3.1, 'its only finish');
  assert.strictEqual(priceFor({ Normal: 0.2, Holofoil: 3.1 }, 'holo'), 3.1);
  assert.strictEqual(priceFor(undefined, 'holo'), null);
});
ok('species check ignores a wrong suffix or form', () => {
  assert.strictEqual(species('Koraidon ex'), 'koraidon');
  assert.strictEqual(species('Teal Mask Ogerpon ex'), 'ogerpon');
  assert.strictEqual(species('Flabébé'), 'flabebe');
  assert.strictEqual(species(''), '');
});
ok('file names', () => {
  assert.strictEqual(fileOf('SV2a'), 'SV2a');
  assert.strictEqual(fileOf('M-P'), 'M-P');
  assert.strictEqual(fileOf('SM1+'), 'SM1_');
});
ok('product ids for slab prices', () => {
  const ids = {};
  addId(ids, 'ja:SV8a-217::holo', 'holo', [{ productId: 602681 }]);
  addId(ids, 'ja:SV8a-001::normal', 'normal', [{ productId: 5 }]);
  addId(ids, 'ja:SV8a-001::holo', 'holo', [{ productId: 5 }]);
  addId(ids, 'ja:SV8a-001::reverse', 'reverse', [{ productId: 9 }]);
  addId(ids, 'ja:SV8a-002::normal', 'normal', [{ productId: 6 }, { productId: 7 }]);
  addId(ids, 'ja:SV8a-003::normal', 'normal', [{ productId: 8 }]);
  addId(ids, 'ja:SV8a-003::holo', 'holo', [{ productId: 9 }]);
  assert.deepStrictEqual(cleanIds(ids), { 'ja:SV8a-217': 602681, 'ja:SV8a-001': 5 });
});
console.log(`${n} checks passed`);
// 28 Dec 2026: Master Ball has its own pocket; Terastal Festival's reverses are "(Mirror Foil)"; MEGA Dream ex's reverse is the Energy pattern.
{
  const J = require('./build_pokemon_ja_prices'); const a = require('assert');
  a.strictEqual(J.kindOf('Budew (Mirror Foil)'), 'mirror'); a.strictEqual(J.kindOf('Budew (Master Ball Pattern)'), 'other');
  const c = { '': ['p'], mirror: [], ball: ['b'], pat: { pokeBall: ['b'], masterBall: ['m'] } };
  a.deepStrictEqual(['normal', 'holo', 'reverse', 'masterBall', 'duskBall'].map((v) => J.productsFor(v, c)), [['p'], ['p'], ['b'], ['m'], []]);
  a.deepStrictEqual(J.productsFor('reverse', { ...c, pat: { pokeBall: ['b'], energy: ['e'] } }), ['e']); a.deepStrictEqual(J.productsFor('reverse', { ...c, mirror: ['x'] }), ['x']);
  console.log('japanese pattern pockets ok');
}
