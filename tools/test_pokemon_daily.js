#!/usr/bin/env node
// Checks for build_pokemon_daily.js (20 Dec 2026). No network.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { windowDays, putDay, trim, tableFrom, readToday } = require('./build_pokemon_daily');

// the window: n days ending today, oldest first, across a month and a year end
assert.deepStrictEqual(windowDays('2026-12-20', 3), ['2026-12-18', '2026-12-19', '2026-12-20']);
assert.deepStrictEqual(windowDays('2027-01-01', 2), ['2026-12-31', '2027-01-01']);
assert.strictEqual(windowDays('2026-12-20', 90).length, 90);
assert.strictEqual(windowDays('2026-12-20', 90)[0], '2026-09-22');

// a day goes in at its place; older series get a gap, new printings get gaps before
const t = { days: [], cards: {} };
putDay(t, '2026-12-20', new Map([['a-1|holo', 5], ['a-2|normal', 1.5]]));
putDay(t, '2026-12-18', new Map([['a-1|holo', 4]]));
putDay(t, '2026-12-19', new Map([['a-1|holo', 4.5], ['a-3|reverse', 2]]));
assert.deepStrictEqual(t.days, ['2026-12-18', '2026-12-19', '2026-12-20']);
assert.deepStrictEqual(t.cards['a-1'].holo, [4, 4.5, 5]);
assert.deepStrictEqual(t.cards['a-2'].normal, [null, null, 1.5]);
assert.deepStrictEqual(t.cards['a-3'].reverse, [null, 2, null]);

// the same day again (a second run that day) replaces it and never adds a column
putDay(t, '2026-12-20', new Map([['a-1|holo', 6]]));
assert.deepStrictEqual(t.days, ['2026-12-18', '2026-12-19', '2026-12-20']);
assert.deepStrictEqual(t.cards['a-1'].holo, [4, 4.5, 6]);
assert.deepStrictEqual(t.cards['a-2'].normal, [null, null, null]);

// a day with no price at all still takes its place, so it is not asked for again
putDay(t, '2026-12-17', new Map());
assert.deepStrictEqual(t.days[0], '2026-12-17');
assert.deepStrictEqual(t.cards['a-1'].holo, [null, 4, 4.5, 6]);

// trimming keeps the window and drops printings with nothing left
const cut = trim(t, new Set(['2026-12-19', '2026-12-20']));
assert.deepStrictEqual(cut.days, ['2026-12-19', '2026-12-20']);
assert.deepStrictEqual(cut.cards['a-1'].holo, [4.5, 6]);
assert.deepStrictEqual(cut.cards['a-3'].reverse, [2, null]);
assert.ok(!cut.cards['a-2'], 'a printing with no price in the window is dropped');
assert.strictEqual(t.days.length, 4, 'trim does not change the table it was given');

// reading a file back: only a day-by-day file of this set, with whole series
const good = { set: 'a', step: 1, days: ['2026-12-19', '2026-12-20'], cards: { 'a-1': { holo: [1, 2], bad: [1] } } };
assert.deepStrictEqual(tableFrom(good, 'a'), { days: ['2026-12-19', '2026-12-20'], cards: { 'a-1': { holo: [1, 2] } } });
assert.deepStrictEqual(tableFrom({ ...good, step: 7 }, 'a'), { days: [], cards: {} }, 'a weekly file is not taken');
assert.deepStrictEqual(tableFrom(good, 'b'), { days: [], cards: {} }, 'another set is not taken');
assert.deepStrictEqual(tableFrom(null, 'a'), { days: [], cards: {} });

// today's prices: TCGplayer's printing names become the app's, market first then mid
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'daily-'));
fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify({ data: [
  { id: 'a-1', tcgplayer: { prices: { holofoil: { market: 5.126, mid: 9 }, reverseHolofoil: { mid: 2 }, weird: { market: 1 } } } },
  { id: 'a-2', tcgplayer: { prices: { normal: { market: 0, mid: 0 } } } },
  { id: 'zz-1', tcgplayer: { prices: { normal: { market: 3 } } } },
  { id: 'a-3', cardmarket: { prices: { avg7: 1 } } },
] }));
fs.writeFileSync(path.join(dir, '_map.json'), '{}');
fs.writeFileSync(path.join(dir, 'hot.json'), JSON.stringify({ data: [{ id: 'a-1', tcgplayer: { prices: { normal: { market: 99 } } } }] }));
const APP = { normal: 'normal', holofoil: 'holo', reverseHolofoil: 'reverse', unlimitedHolofoil: 'holo' };
const now = readToday(dir, new Map([['a-1', 'a'], ['a-2', 'a'], ['a-3', 'a']]), APP);
assert.deepStrictEqual([...now.keys()], ['a']);
assert.deepStrictEqual([...now.get('a')], [['a-1|holo', 5.13], ['a-1|reverse', 2]]);
fs.rmSync(dir, { recursive: true, force: true });

console.log('pokemon daily ok');
// A rebuild cut short never replaces a longer chart (28 Dec 2026).
{
  const { wouldShorten } = require('./build_pokemon_history'); const a = require('assert'); const d = ['1', '2', '3', '4', '5'];
  a.ok(wouldShorten(d, ['1', '2']) && !wouldShorten(d, d) && !wouldShorten(d, ['1', '2', '3', '4', '6']) && !wouldShorten(null, d));
  console.log('a short rebuild is refused');
}
