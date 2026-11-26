import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MARKETS, SIZES, TREATMENTS, createSession, previousMarket, quizItems, estimate,
  submit, payment, exportRows, csv,
} from '../docs/engine.mjs';

test('asignación sin reemplazo y validación del tratamiento', () => {
  assert.throws(() => createSession('constructor'), /inválido/);
  for (const random of [() => 0, () => 0.99, Math.random]) {
    const s = createSession('piloto_p1', random);
    assert.deepEqual(MARKETS.map(m => s.assigned.filter(a => a === m).length), SIZES);
  }
});

test('calculadora, precio cero y costo unitario', () => {
  assert.deepEqual(estimate(20, 40, 0), { price: 40, gross: 780, net: 780 });
  assert.deepEqual(estimate(20, 100, 300), { price: 0, gross: -20, net: -320 });
  assert.deepEqual(estimate(0, 0, 450), { price: 100, gross: 0, net: -450 });
});

test('redondeo al céntimo, piso de fase 2 y piso total', () => {
  const fixed = n => ({ phase: 1, firms: [{ gross: n, n: 6 }] });
  const free = net => ({ phase: 2, firms: [{ net }] });
  assert.deepEqual(payment([fixed(100), free(14)], 't3'),
    { phase1: 40, phase2: 3, fee: 500, total: 543, configured: 543 });
  assert.deepEqual(payment([fixed(-100), free(-50)], 'piloto_p1'),
    { phase1: -40, phase2: 0, fee: 500, total: 460, configured: 0 });
  assert.equal(payment([...Array(20)].map(() => fixed(-100)), 't3').total, 0);
});

test('el CSV conserva delimitadores y neutraliza fórmulas en texto de encuesta', () => {
  assert.equal(csv([['Economía, "laboratorio"', '=1+1', -23, null]]),
    '\uFEFF"Economía, ""laboratorio""","\'=1+1","-23",""');
});

for (const [id, treatment] of Object.entries(TREATMENTS)) {
  test(id + ' · 30 periodos, comprensión, costos, plazos, encuesta y exportación', () => {
    let s = createSession(id, () => 0.9);
    let now = 100_000;
    const act = (state, action, value) => submit(state, action, value, now);
    for (let r = 1; r <= 30; r++) {
      assert.equal(s.round, r);
      if (r === 1 || r === 11) {
        assert.equal(s.stage, 'instructions');
        s = act(s, 'continue');
        assert.equal(act(s, 'quiz', [1, 2, 3]), s);
        s = act(s, 'quiz', [9999, 9999, 9999, 9999]);
        assert.equal(s.stage, 'quiz');
        const answers = quizItems(r, treatment.cost).map(q => q[1]);
        answers[3] = 9999;
        s = act(s, 'quiz', answers);
        assert.equal(s.stage, 'feedback');
        assert.deepEqual([s.quizzes[r].firstScore, s.quizzes[r].attempts, s.quizzes[r].score], [0, 2, 3]);
        s = act(s, 'continue');
      }
      const prior = previousMarket(s);
      if (r > 10) {
        assert.equal(s.stage, 'market');
        assert.equal(s.deadline, now + 30_000);
        assert.equal(act(s, 'market', 'Z'), s);
        const next = MARKETS[(MARKETS.indexOf(prior) + 1) % 4];
        if (r === 12) now = s.deadline;
        s = act(s, 'market', next);
        assert.equal(s.decision.markets[0], r === 12 ? prior : next);
      }
      assert.equal(s.stage, 'quantity');
      assert.equal(s.deadline, now + (r <= 3 ? 60_000 : r <= 10 ? 40_000 : 45_000));
      for (const invalid of [-1, 101, 2.5, NaN]) assert.equal(act(s, 'quantity', invalid), s);
      assert.equal(act(s, 'timeout'), s);
      if ([1, 12].includes(r)) {
        now = s.deadline;
        s = act(s, 'timeout');
      } else s = act(s, 'quantity', r === 2 ? 100 : 20);
      assert.equal(s.stage, 'results');
      const round = s.rounds.at(-1);
      const f = round.firms[0];
      assert.equal(round.firms.length, 12);
      assert.equal(Object.values(round.stats).reduce((sum, m) => sum + m.n, 0), 12);
      assert.equal(f.gross, (f.price - 1) * f.quantity);
      assert.equal(f.net, f.gross - f.cost);
      assert.equal(f.cost, r > 10 && r !== 12 ? treatment.cost : 0);
      if (r <= 10) assert.deepEqual(round.firms.map(player => player.market), s.assigned);
      if (r === 1) assert.equal(f.quantity, 0);
      if (r === 2) assert.deepEqual([f.quantity, f.price, f.gross], [100, 0, -100]);
      if (r === 12) assert.deepEqual([round.marketTimeout, round.quantityTimeout, f.quantity, f.moved], [true, true, 20, false]);
      if (r === 13) now = s.deadline;
      s = act(s, r === 13 ? 'timeout' : 'continue');
    }
    assert.equal(s.stage, 'survey');
    assert.equal(act(s, 'survey', { age: 17, degree: '', courses: 0, risk: null }), s);
    assert.equal(act(s, 'survey', { age: 20, degree: '', courses: 101, risk: 11 }), s);
    s = act(s, 'survey', { age: 22, degree: 'Economía', courses: null, risk: 10 });
    assert.equal(s.stage, 'payment');
    const p = payment(s.rounds, id);
    assert.equal(p.configured, treatment.paid ? p.total : 0);
    s = act(s, 'continue');
    assert.equal(s.stage, 'done');
    for (const [kind, records] of [['firms', 360], ['markets', 120]]) {
      const rows = exportRows(s, kind);
      assert.equal(rows.length, records + 1);
      assert.ok(rows.every(row => row.length === rows[0].length));
    }
  });
}
