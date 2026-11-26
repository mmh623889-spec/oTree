export const MARKETS = ['A', 'B', 'C', 'D'];
export const SIZES = [1, 2, 3, 6];
export const TREATMENTS = {
  piloto_p1: { label: 'Piloto P1', cost: 300, detailed: false, paid: false },
  t1: { label: 'T1', cost: 0, detailed: false, paid: true },
  t2: { label: 'T2', cost: 0, detailed: true, paid: true },
  t3: { label: 'T3', cost: 300, detailed: false, paid: true },
  t4: { label: 'T4', cost: 300, detailed: true, paid: true },
  t5: { label: 'T5', cost: 150, detailed: false, paid: true },
  t6: { label: 'T6', cost: 450, detailed: false, paid: true },
};

export const integerIn = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
export const nash = n => (99 / (n + 1)) ** 2;
export const price = total => Math.max(100 - total, 0);
const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
const dispersion = values => values.length < 2 ? 0 :
  Math.sqrt(values.reduce((sum, v) => sum + (v - mean(values)) ** 2, 0) / (values.length - 1));
const phase = round => round <= 10 ? 1 : 2;
const limit = (round, stage) => ({ market: 30, quantity: round <= 3 ? 60 : round <= 10 ? 40 : 45, results: 20 })[stage];
export const estimate = (own, rivals, cost) => {
  const p = price(own + rivals);
  const gross = (p - 1) * own;
  return { price: p, gross, net: gross - cost };
};

export function quizItems(round, cost) {
  return phase(round) === 1 ? [
    ['Si produces 20 unidades y las otras empresas producen 40 en total, ¿cuál es el precio?', 40],
    ['En ese caso, ¿cuánto ganas en puntos antes de convertirlos para el pago?', 780],
    ['Si el mercado produce 110 unidades en total, ¿cuál es el precio?', 0],
    ['¿Cuál es la cantidad máxima que puedes producir?', 100],
  ] : [
    ['¿Cuántos puntos se descuentan si te quedas en tu mercado anterior?', 0],
    ['¿Cuántos puntos se descuentan si eliges un mercado distinto del anterior?', cost],
    ['Si cambias de mercado y tu beneficio bruto es de 800 puntos, ¿cuál es tu beneficio neto?', 800 - cost],
    ['Si tu mercado tiene cuatro empresas incluyéndote, ¿cuántas rivales tienes?', 3],
  ];
}

export function createSession(treatment, random = Math.random) {
  if (!Object.hasOwn(TREATMENTS, treatment)) throw new Error('Tratamiento inválido.');
  const assigned = MARKETS.flatMap((market, index) => Array(SIZES[index]).fill(market));
  for (let i = assigned.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [assigned[i], assigned[j]] = [assigned[j], assigned[i]];
  }
  return {
    treatment, assigned, stage: 'instructions', round: 1, rounds: [],
    quizzes: {}, survey: null, deadline: null, decision: null,
  };
}

export const previousMarket = s => s.rounds.at(-1)?.firms[0].market ?? s.assigned[0];
const movementCost = s => phase(s.round) === 2 ? TREATMENTS[s.treatment].cost : 0;
const open = (s, stage, now) => {
  const seconds = limit(s.round, stage);
  return { ...s, stage, deadline: seconds ? now + seconds * 1000 : null };
};

function chooseMarkets(s, choice, timedOut, seconds, now) {
  const previous = s.rounds.at(-1)?.firms;
  const markets = phase(s.round) === 1 ? s.assigned : previous.map((firm, i) => {
    if (i === 0) return timedOut ? firm.market : choice;
    return (s.round + i * 3) % 7 === 0 ? MARKETS[(MARKETS.indexOf(firm.market) + 1) % MARKETS.length] : firm.market;
  });
  return open({ ...s, decision: { markets, marketTimeout: timedOut, marketSeconds: seconds } }, 'quantity', now);
}

export function summarizeRound(s, own, timedOut, seconds) {
  const previous = s.rounds.at(-1)?.firms;
  const { markets, marketTimeout, marketSeconds } = s.decision;
  const quantities = markets.map((market, i) => {
    if (i === 0) return timedOut ? previous?.[0].quantity ?? 0 : own;
    const n = markets.filter(m => m === market).length;
    return Math.max(0, Math.round(99 / (n + 1)) + (s.round * 7 + i * 11) % 11 - 5);
  });
  const stats = Object.fromEntries(MARKETS.map(market => {
    const qs = quantities.filter((_, i) => markets[i] === market);
    const n = qs.length;
    const total = qs.reduce((sum, q) => sum + q, 0);
    const p = n ? price(total) : null;
    const nashQuantity = 99 * n / (n + 1);
    return [market, {
      n, total, price: p, meanQuantity: n ? mean(qs) : null,
      meanProfit: n ? mean(qs.map(q => (p - 1) * q)) : null,
      nashProfit: n ? nash(n) : null,
      kappa: n >= 2 ? (nashQuantity - total) / (nashQuantity - 49.5) : null,
    }];
  }));
  const firms = markets.map((market, i) => {
    const previousMarket = previous?.[i].market ?? s.assigned[i];
    const moved = previousMarket !== market;
    const priorRivals = previous?.filter((firm, j) => j !== i && firm.market === previousMarket) ?? [];
    const persistence = priorRivals.length ?
      priorRivals.filter(firm => markets[firm.id - 1] === market).length / priorRivals.length : null;
    const m = stats[market];
    const cost = moved ? movementCost(s) : 0;
    const gross = (m.price - 1) * quantities[i];
    return {
      id: i + 1, market, previousMarket, moved, n: m.n, total: m.total, price: m.price,
      kappa: m.kappa, quantity: quantities[i], gross, cost, net: gross - cost, persistence,
      points: phase(s.round) === 1 ? 100 * gross / nash(m.n) : gross - cost,
    };
  });
  const occupied = Object.values(stats).filter(m => m.n);
  return {
    period: s.round, phase: phase(s.round), firms, stats, marketTimeout, marketSeconds,
    quantityTimeout: timedOut, quantitySeconds: seconds,
    moveRate: phase(s.round) === 2 ? firms.filter(firm => firm.moved).length / firms.length : null,
    observedDispersion: dispersion(occupied.map(m => m.meanProfit)),
    nashDispersion: dispersion(occupied.map(m => m.nashProfit)),
    firmDispersion: dispersion(firms.map(firm => firm.gross)),
  };
}

export function submit(s, action, value, now = Date.now()) {
  const expired = s.deadline !== null && now >= s.deadline;
  if (action === 'timeout' && !expired) return s;
  const seconds = s.deadline === null ? null :
    Math.max(0, Math.min(limit(s.round, s.stage), limit(s.round, s.stage) - (s.deadline - now) / 1000));
  switch (s.stage) {
    case 'instructions':
      return action === 'continue' ? open(s, 'quiz', now) : s;
    case 'quiz': {
      if (action !== 'quiz' || !Array.isArray(value) || value.length !== 4 || !value.every(v => integerIn(v, 0, 10000))) return s;
      const expected = quizItems(s.round, movementCost(s)).map(item => item[1]);
      const score = expected.filter((v, i) => v === value[i]).length;
      const last = s.quizzes[s.round];
      const attempt = { score, attempts: (last?.attempts ?? 0) + 1, firstScore: last?.firstScore ?? score, answers: value };
      return open({ ...s, quizzes: { ...s.quizzes, [s.round]: attempt } }, score >= 3 ? 'feedback' : 'quiz', now);
    }
    case 'feedback':
      if (action !== 'continue') return s;
      return s.round === 1 ? chooseMarkets(s, null, false, null, now) : open(s, 'market', now);
    case 'market':
      return expired || (action === 'market' && MARKETS.includes(value)) ?
        chooseMarkets(s, value, expired, seconds, now) : s;
    case 'quantity':
      if (!expired && (action !== 'quantity' || !integerIn(value, 0, 100))) return s;
      return open({ ...s, rounds: [...s.rounds, summarizeRound(s, value, expired, seconds)] }, 'results', now);
    case 'results': {
      if (!expired && action !== 'continue') return s;
      if (s.round === 30) return open(s, 'survey', now);
      const next = { ...s, round: s.round + 1, decision: null };
      if (next.round === 11) return open(next, 'instructions', now);
      return next.round <= 10 ? chooseMarkets(next, null, false, null, now) : open(next, 'market', now);
    }
    case 'survey': {
      if (action !== 'survey' || !value || typeof value.degree !== 'string') return s;
      if (![[value.age, 18, 120], [value.courses, 0, 100], [value.risk, 0, 10]]
        .every(([v, lo, hi]) => v === null || integerIn(v, lo, hi))) return s;
      return open({ ...s, survey: value }, 'payment', now);
    }
    case 'payment':
      return action === 'continue' ? open(s, 'done', now) : s;
    default:
      return s;
  }
}

export function payment(rounds, treatment) {
  // Phase-one points are an exact rational with denominator 99².
  const phase1Numerator = rounds.filter(r => r.phase === 1)
    .reduce((sum, r) => sum + 80 * r.firms[0].gross * (r.firms[0].n + 1) ** 2, 0);
  const phase1 = Math.sign(phase1Numerator) * Math.round(Math.abs(phase1Numerator) / 9801);
  const phase2Points = rounds.filter(r => r.phase === 2).reduce((sum, r) => sum + r.firms[0].net, 0);
  const phase2 = Math.round(Math.max(phase2Points, 0) * 5 / 28);
  const total = Math.max(phase1 + phase2 + 500, 0);
  return { phase1, phase2, fee: 500, total, configured: TREATMENTS[treatment].paid ? total : 0 };
}

export function exportRows(s, kind) {
  if (kind === 'markets') return [
    ['tratamiento', 'periodo', 'fase', 'mercado', 'empresas', 'cantidad_total', 'precio',
      'beneficio_bruto_promedio', 'beneficio_nash', 'kappa', 'tasa_cambio_grupo', 'dispersion_observada_grupo',
      'dispersion_nash_grupo', 'dispersion_empresas_grupo', 'precio_acotado'],
    ...s.rounds.flatMap(r => MARKETS.map(market => {
      const m = r.stats[market];
      return [s.treatment, r.period, r.phase, market, m.n, m.total, m.price, m.meanProfit, m.nashProfit,
        m.kappa, r.moveRate, r.observedDispersion, r.nashDispersion, r.firmDispersion, m.n ? Number(m.total > 100) : null];
    })),
  ];
  const amounts = payment(s.rounds, s.treatment);
  return [
    ['tratamiento', 'periodo', 'fase', 'empresa', 'simulada', 'mercado', 'mercado_anterior', 'empresas',
      'cantidad', 'cantidad_total', 'precio', 'beneficio_bruto', 'costo_configurado', 'costo_pagado',
      'beneficio_neto', 'cambio', 'kappa', 'persistencia_rivales', 'puntos',
      'agoto_mercado', 'segundos_mercado', 'agoto_cantidad', 'segundos_cantidad', 'intentos_comprension',
      'primer_puntaje', 'puntaje_final', 'edad', 'carrera', 'cursos', 'riesgo',
      'fase1_soles', 'fase2_soles', 'cuota_soles', 'total_referencia_soles', 'total_tratamiento_soles'],
    ...s.rounds.flatMap(r => r.firms.map(f => {
      const manual = f.id === 1;
      const q = manual ? s.quizzes[r.period] : null;
      const final = manual && r.period === 30;
      return [s.treatment, r.period, r.phase, f.id, !manual, f.market, f.previousMarket, f.n, f.quantity,
        f.total, f.price, f.gross, r.phase === 2 ? TREATMENTS[s.treatment].cost : 0, f.cost, f.net,
        f.moved, f.kappa, f.persistence, f.points, manual && r.phase === 2 ? r.marketTimeout : null,
        manual ? r.marketSeconds : null, manual ? r.quantityTimeout : null, manual ? r.quantitySeconds : null,
        q?.attempts, q?.firstScore, q?.score, final ? s.survey?.age : null, final ? s.survey?.degree : null,
        final ? s.survey?.courses : null, final ? s.survey?.risk : null,
        ...[amounts.phase1, amounts.phase2, amounts.fee, amounts.total, amounts.configured]
          .map(cents => final ? (cents / 100).toFixed(2) : null)];
    })),
  ];
}

export function csv(rows) {
  return '\uFEFF' + rows.map(row => row.map(value => {
    let text = String(value ?? '');
    if (typeof value === 'string' && /^[\s\uFEFF]*[=+@\-]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
}
