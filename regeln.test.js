import test from 'node:test';
import assert from 'node:assert/strict';
import { aehnlich, ausArcade, gewertet, grenze, meister, normal, paarId, rangliste, saeubern, trend, vereint, ziehePaar } from './regeln.js';

const f = (id, von, siege, vergleiche, mehr = {}) => ({ id, erst: id, norm: `f${id}`, auch: [], von: [von], siege, vergleiche, offen: 0, weg: false, text: `f${id}`, ...mehr });

test('Texte säubern und vergleichen', () => {
  assert.equal(saeubern('  „Gute   Frage!“ '), 'Gute Frage!');
  assert.equal(normal('Gute Frage!'), normal('gute  frage'));
  assert.equal(normal('Das Herzstück'), normal('Herzstück'));
  assert.notEqual(normal('Gute Frage'), normal('Gute Fragen'));
  assert.equal(saeubern('x'.repeat(99)).length, 60);
});

test('Floskeln aus Slop Arcade erkennen', () => {
  const a = ['Herzstück', 'trägt', 'wichtiger denn je'];
  assert.ok(ausArcade('das Herzstück!', a));
  assert.ok(ausArcade('heute wichtiger denn je', a));
  assert.ok(!ausArcade('trägt maßgeblich dazu bei', a));
  assert.ok(!ausArcade('Gute Frage!', a));
});

test('Paare: nie eigene, nie ausgeblendete, nie doppelte, seltene zuerst', () => {
  const alle = [f(1, 'ich', 0, 0), f(2, 'a', 0, 0), f(3, 'b', 0, 50), f(4, 'c', 0, 0), f(5, 'd', 0, 0, { weg: true })];
  const p = { id: 'ich', verglichen: new Set() };
  const ids = (paar) => paar.map((x) => x.id).sort();
  assert.deepEqual(ids(ziehePaar(alle, p)), [2, 4]);
  p.verglichen.add(paarId(4, 2));
  assert.ok(ids(ziehePaar(alle, p)).includes(3));
  p.verglichen.add(paarId(2, 3)).add(paarId(3, 4));
  assert.equal(ziehePaar(alle, p), null);
});

test('Ähnliche Floskeln', () => {
  for (const [a, b] of [['Gute Frage!', 'Das ist eine gute Frage'], ['ganzheitlicher Ansatz', 'ganzheitliche Ansätze'], ['zentrale Rolle', 'spielt eine zentrale Rolle']]) assert.ok(aehnlich(a, b), `${a} = ${b}`);
  for (const [a, b] of [['Gute Frage!', 'Tauchen wir ein!'], ['ein Meilenstein', 'ein breites Spektrum']]) assert.ok(!aehnlich(a, b), `${a} = ${b}`);
});

test('Zusammenführen: bessere Formulierung bleibt, beide Personen zählen, früheste zuerst', () => {
  const { gut, weg, neu } = vereint(f(1, 'a', 2, 10), f(2, 'b', 6, 8));
  assert.deepEqual([gut.id, weg.id], [2, 1]);
  assert.deepEqual(neu, { siege: 8, vergleiche: 18, erst: 1, von: ['a', 'b'], auch: ['f1'] });
  assert.deepEqual(vereint(f(1, 'a', 0, 0), f(2, 'a', 0, 0)).neu.von, ['a']);
  assert.deepEqual(meister([{ ...gut, ...neu }], 5).map((m) => [m.von, m.punkte]), [['a', 44], ['b', 44]]);
});

test('Fünf Slops, mit Bonus sechs', () => {
  assert.equal(grenze({ bonus: false }), 5);
  assert.equal(grenze({ bonus: true }), 6);
});

test('Ranglisten', () => {
  const alle = [f(1, 'a', 9, 10), f(2, 'a', 5, 10), f(3, 'a', 4, 10), f(4, 'a', 4, 10), f(5, 'b', 10, 10), f(6, 'b', 4, 4)];
  assert.deepEqual(gewertet(alle, 5).map((x) => x.id), [5, 1, 2, 3, 4]);
  assert.deepEqual(rangliste([...alle, f(7, 'b', 0, 0), f(8, 'b', 0, 0, { weg: true })], 5).map((x) => x.id), [5, 1, 2, 3, 4, 7, 6]);
  const viele = Array.from({ length: 12 }, (_, i) => f(i + 1, 'a', 12 - i, 12));
  assert.deepEqual(trend(viele, 5).map((x) => x.id), [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(meister(alle, 5).map((m) => [m.von, m.punkte, m.zahl]), [['a', 180, 3], ['b', 100, 1]]);
});
