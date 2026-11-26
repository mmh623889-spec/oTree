import {
  MARKETS, SIZES, TREATMENTS, createSession, previousMarket, quizItems, estimate, integerIn,
  submit, payment, exportRows, csv,
} from './engine.mjs';

const screen = document.querySelector('#screen');
const sidebar = document.querySelector('#sidebar');
const storageKey = 'cournot-ensayo-v1';
const points = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });
const soles = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt = n => n === null ? '—' : points.format(n);
const money = cents => 'S/ ' + soles.format(cents / 100);
const button = label => '<button type="submit">' + label + '</button>';
const form = (action, inner) => '<form data-action="' + action + '">' + inner + '</form>';
const heading = title => '<h1 tabindex="-1">' + title + '</h1>';
const timer = '<div class="clock"><span id="clock-label">Tiempo restante</span>' +
  '<strong id="clock" role="timer" aria-labelledby="clock-label"></strong></div>' +
  '<p id="clock-notice" class="visually-hidden" role="status"></p>';
const intro = (title, content) => heading(title) + '<div class="prose">' + content + '</div>';
const numberInput = (name, min, max, required = true, value = '') =>
  '<input type="number" inputmode="numeric" name="' + name + '" min="' + min + '" max="' + max +
  '" step="1" value="' + value + '"' + (required ? ' required' : '') + '>';

let session = null;
let storageAvailable = true;
try {
  const saved = JSON.parse(sessionStorage.getItem(storageKey));
  if (saved && Object.hasOwn(TREATMENTS, saved.treatment) && Array.isArray(saved.rounds)) session = saved;
} catch {
  storageAvailable = false;
}

function save() {
  try {
    if (session) sessionStorage.setItem(storageKey, JSON.stringify(session));
    else sessionStorage.removeItem(storageKey);
  } catch {
    storageAvailable = false;
  }
}

function renderSidebar() {
  const round = session?.round ?? 0;
  sidebar.innerHTML =
    '<div class="plan"><h2>Progreso</h2>' +
    '<p class="period"><strong>' + (round || '0') + '</strong><span> de 30 periodos</span></p>' +
    '<progress max="30" value="' + (session?.rounds.length ?? 0) + '" aria-label="Periodos completados"></progress>' +
    '<ol class="phases"><li' + (round && round <= 10 ? ' aria-current="step"' : '') +
    '><span>Periodos 1–10</span><strong>Mercados fijos</strong></li><li' +
    (round > 10 ? ' aria-current="step"' : '') +
    '><span>Periodos 11–30</span><strong>Elección de mercado</strong></li></ol></div>' +
    (session ? '<button type="button" class="text-button" data-action="ask-reset">Reiniciar ensayo</button>' : '');
  if (!storageAvailable) sidebar.insertAdjacentHTML('beforeend', '<p>El navegador no permite conservar el progreso al recargar.</p>');
}

function home() {
  return intro('Experimento de Cournot',
    '<p>Dirige una empresa durante 30 periodos. Decide cuánto producir y, en la segunda fase, en cuál de los cuatro mercados participar.</p>' +
    '<p>Compartirás el ensayo con 11 empresas simuladas. Los montos son de referencia. La sesión queda en esta pestaña y puedes descargar sus datos al terminar.</p>') +
    form('start', '<fieldset aria-describedby="treatment-cost"><legend>Elige un tratamiento</legend>' +
    '<p class="field-note" id="treatment-cost">Los puntos indican el costo de cambiar de mercado en la segunda fase.</p><div class="treatments">' +
    Object.entries(TREATMENTS).map(([id, t]) =>
      '<label><input type="radio" name="treatment" value="' + id + '"' + (id === 'piloto_p1' ? ' checked' : '') +
      '><strong>' + t.label + '</strong><span>' + t.cost + ' puntos · información ' +
      (t.detailed ? 'detallada' : 'agregada') + (t.paid ? '' : ' · sin pago') + '</span></label>').join('') +
    '</div></fieldset>' + button('Comenzar ensayo'));
}

function instructions(s, t) {
  if (s.round === 1) return intro('Mercados fijos',
    '<p>Tu empresa está en el <strong>mercado ' + s.assigned[0] + '</strong> durante 10 periodos. El mercado tiene ' +
    SIZES[MARKETS.indexOf(s.assigned[0])] + ' empresas, incluyéndote.</p>' +
    '<p>Elige una cantidad entera de 0 a 100. El precio es 100 menos la producción total de tu mercado, con un mínimo de 0. Producir cuesta 1 punto por unidad.</p>' +
    '<p class="formula">Beneficio bruto = cantidad propia × (precio − 1)</p>' +
    '<p>Si produces 20 y tus rivales producen 40 en total, el precio es 40 y ganas 20 × (40 − 1) = 780 puntos.</p>' +
    '<p>Tienes 60 segundos en cada uno de los primeros tres periodos y 40 en cada uno de los siete siguientes. Si se acaba el tiempo, se conserva tu última cantidad. Para el primer periodo se usa 0. Cada pantalla de resultados avanza después de 20 segundos.</p>' +
    '<p>El índice de pago por periodo es 100 × beneficio bruto ÷ referencia. La referencia es (99 ÷ (empresas + 1))². Cada punto del índice equivale a S/ 0,008.</p>') +
    form('continue', button('Ir a la prueba de comprensión'));
  return intro('Elección de mercado',
    '<p>En los próximos 20 periodos tendrás 30 segundos para elegir mercado. Después de conocer el número de empresas, tendrás 45 segundos para confirmar tu cantidad.</p>' +
    '<p>Quedarte en tu mercado anterior cuesta 0 puntos. Cambiar cuesta <strong>' + t.cost +
    ' puntos</strong>. La primera elección toma como referencia tu mercado del periodo 10.</p>' +
    '<p>Si cambias y ganas 800 puntos brutos, obtienes ' + (800 - t.cost) + ' puntos netos.</p>' +
    '<p>Al agotarse el plazo se conserva el mercado o la cantidad anterior, según la decisión pendiente.</p>' +
    '<p>Cada 560 puntos netos equivalen a S/ 1. Se aplica un mínimo de cero a esta fase. El total suma ambas fases y S/ 5 de participación, con un mínimo de S/ 0.</p>') +
    form('continue', button('Ir a la prueba de comprensión'));
}

function quiz(s, t) {
  const last = s.quizzes[s.round];
  const feedback = last ? '<p class="notice" role="alert">Obtuviste ' + last.score +
    ' de 4. Revisa las correcciones e inténtalo de nuevo.</p>' : '';
  return intro('Prueba de comprensión', '<p>Responde correctamente al menos tres preguntas para continuar.</p>') +
    feedback + form('quiz', '<div class="question-list">' + quizItems(s.round, t.cost).map(([question, answer], i) =>
      '<label>' + question + numberInput('q' + i, 0, 10000, true, last?.answers[i] ?? '') + '</label>' +
      (last && last.answers[i] !== answer ? '<p class="correction">Respuesta correcta: ' + answer + '.</p>' : '')).join('') +
    '</div>' + button('Comprobar respuestas'));
}

function feedback(s, t) {
  return intro('Respuestas de la prueba', '<p>Obtuviste ' + s.quizzes[s.round].score + ' de 4.</p>') +
    '<dl class="feedback">' + quizItems(s.round, t.cost).map(([question, answer]) =>
      '<dt>' + question + '</dt><dd>' + answer + '</dd>').join('') + '</dl>' +
    form('continue', button('Empezar periodo ' + s.round));
}

function history(s, detailed) {
  if (!s.rounds.length) return '';
  const rows = [...s.rounds].reverse().map(r =>
    '<tr><th scope="row">' + r.period + '</th>' + MARKETS.map(m => {
      const stat = r.stats[m];
      return '<td>' + stat.n + ' empresas<br>' + fmt(stat.meanProfit) + ' puntos' +
        (detailed ? '<br>Cantidad media: ' + fmt(stat.meanQuantity) : '') + '</td>';
    }).join('') + '</tr>').join('');
  return '<section class="history"><h2>Historial de los mercados</h2><p>Beneficio bruto promedio por empresa. El guion indica un mercado vacío.</p>' +
    '<div class="scroll" tabindex="0" role="region" aria-label="Tabla de historial"><table><thead><tr><th scope="col">Periodo</th>' +
    MARKETS.map(m => '<th scope="col">Mercado ' + m + '</th>').join('') +
    '</tr></thead><tbody>' + rows + '</tbody></table></div></section>';
}

function market(s, t) {
  const prior = previousMarket(s);
  return timer + intro('Elige tu mercado', '<p>Tu mercado anterior es <strong>' + prior + '</strong>. Elegir otro cuesta ' + t.cost + ' puntos.</p>') +
    form('market', '<fieldset><legend>Mercado de este periodo</legend><div class="markets">' +
    MARKETS.map(m => '<label><input type="radio" name="market" value="' + m + '"' +
      (m === prior ? ' checked' : '') + '><strong>' + m + '</strong><span>' +
      (m === prior ? 'Mercado anterior' : 'Cambio de mercado') + '</span></label>').join('') +
    '</div></fieldset>' + button('Confirmar mercado')) + history(s, t.detailed);
}

function quantity(s, t) {
  const market = s.decision.markets[0];
  const firms = s.decision.markets.filter(m => m === market).length;
  const cost = market !== previousMarket(s) ? t.cost : 0;
  return timer + intro('Elige tu cantidad', '<p><strong>Mercado ' + market + '</strong> · ' + firms +
    ' empresas incluyéndote · ' + (firms - 1) + ' rivales.' + (s.round > 10 ? ' Costo de cambio: ' + cost + ' puntos.' : '') + '</p>') +
    form('quantity', '<label>Tu cantidad (0–100)' + numberInput('quantity', 0, 100) + '</label>' +
    button('Confirmar cantidad')) +
    '<section class="calculator" data-cost="' + cost + '"><h2>Calculadora de beneficio</h2>' +
    '<p>Estima cuánto producirán tus rivales en conjunto.</p>' +
    '<label>Cantidad total de tus rivales<input id="rivals" type="number" min="0" max="' + (firms - 1) * 100 +
    '" step="1" inputmode="numeric"' + (firms === 1 ? ' value="0" readonly' : '') + '></label>' +
    '<p id="estimate" role="status">Completa ambas cantidades para estimar el beneficio.</p></section>';
}

function results(s, t) {
  const r = s.rounds.at(-1);
  const f = r.firms[0];
  const detailed = s.round > 10 && t.detailed;
  const rivals = r.firms.filter(other => other.id !== f.id && other.market === f.market);
  const figures = [['Tu cantidad', f.quantity], ['Beneficio bruto', fmt(f.gross) + ' puntos']];
  if (s.round <= 10) figures.push(['Índice para el pago', fmt(f.points) + ' puntos']);
  else figures.push(['Costo de cambio', fmt(f.cost) + ' puntos'], ['Beneficio neto', fmt(f.net) + ' puntos']);
  return timer + intro('Resultados del periodo ' + s.round, '<p><strong>Mercado ' + f.market + '</strong> · ' + f.n +
    ' empresas · Precio por unidad: ' + f.price + '</p>') + keyValues(figures) +
    (r.marketTimeout ? '<p class="notice">Se agotó el tiempo para elegir mercado. Permaneciste en el mercado anterior.</p>' : '') +
    (r.quantityTimeout ? '<p class="notice">Se agotó el tiempo para elegir cantidad. Se registraron ' + f.quantity + ' unidades automáticamente.</p>' : '') +
    (detailed && rivals.length ? '<section><h2>Cantidades de tus rivales</h2><ul>' + rivals.map(other =>
      '<li>E' + String(other.id).padStart(2, '0') + ' · ' + other.quantity + ' unidades</li>').join('') + '</ul></section>' : '') +
    form('continue', button(s.round === 30 ? 'Ir a la encuesta' : 'Continuar')) + history(s, detailed);
}

const keyValues = pairs => '<dl class="figures">' + pairs.map(([label, value]) =>
  '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>').join('') + '</dl>';

function survey() {
  return intro('Encuesta final', '<p>Todos los campos son opcionales. Para este ensayo puedes usar datos ficticios.</p>') +
    form('survey', '<div class="survey"><label>Edad' + numberInput('age', 18, 120, false) +
      '</label><label>Carrera<input type="text" name="degree"></label><label>Cursos de economía completados' + numberInput('courses', 0, 100, false) +
      '</label><label>Disposición a asumir riesgos (0–10)' + numberInput('risk', 0, 10, false) + '</label></div>' +
      button('Ver resultado final'));
}

function outcome(s, t, done) {
  const p = payment(s.rounds, s.treatment);
  return intro(done ? 'Ensayo completado' : 'Tu resultado final', '<p>' +
    (t.paid ? 'Importe calculado con las reglas del tratamiento. El ensayo no efectúa pagos.' :
      'Piloto sin pago. Los montos calculados son referenciales.') + '</p>') +
    keyValues([['Mercados fijos', money(p.phase1)], ['Elección de mercado', money(p.phase2)],
      ['Cuota de participación', money(p.fee)], ['Total referencial', money(p.total)],
      ...(!t.paid ? [['Importe del piloto', money(p.configured)]] : [])]) +
    (done ? '<section><h2>Descargar datos de la sesión</h2><p>El archivo de empresas incluye tu empresa y las 11 simuladas.</p>' +
      '<div class="actions"><button type="button" data-action="export-firms">CSV de empresas</button>' +
      '<button type="button" class="secondary" data-action="export-markets">CSV de mercados</button></div></section>' :
      form('continue', button('Finalizar')));
}

function render(focus = false) {
  renderSidebar();
  const s = session;
  const t = s ? TREATMENTS[s.treatment] : null;
  const views = { instructions, quiz, feedback, market, quantity, results, survey,
    payment: () => outcome(s, t, false), done: () => outcome(s, t, true) };
  screen.innerHTML = s ? views[s.stage](s, t) : home();
  updateClock();
  if (focus) {
    screen.querySelector('h1').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function advance(action, value) {
  if (!session) return;
  const next = submit(session, action, value);
  if (next === session) return;
  session = next;
  save();
  render(true);
}

function updateClock() {
  if (!session?.deadline) return;
  const remaining = Math.max(0, Math.ceil((session.deadline - Date.now()) / 1000));
  if (!remaining) {
    advance('timeout');
    return;
  }
  const clock = document.querySelector('#clock');
  if (!clock) return;
  clock.textContent = Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0');
  const notice = document.querySelector('#clock-notice');
  if (remaining <= 10 && !notice.textContent) notice.textContent = 'Quedan 10 segundos o menos.';
}

screen.addEventListener('submit', event => {
  event.preventDefault();
  const target = event.target;
  const action = target.dataset.action;
  const data = new FormData(target);
  const optional = key => data.get(key) === '' ? null : Number(data.get(key));
  if (action === 'start') {
    session = createSession(data.get('treatment'));
    save();
    render(true);
    return;
  }
  const values = {
    quiz: () => Array.from({ length: 4 }, (_, i) => Number(data.get('q' + i))),
    market: () => data.get('market'),
    quantity: () => Number(data.get('quantity')),
    survey: () => ({ age: optional('age'), degree: data.get('degree').trim(), courses: optional('courses'), risk: optional('risk') }),
  };
  advance(action, values[action]?.());
});

screen.addEventListener('input', event => {
  if (!event.target.matches('#rivals, input[name="quantity"]')) return;
  const own = screen.querySelector('input[name="quantity"]');
  const rivals = screen.querySelector('#rivals');
  const output = screen.querySelector('#estimate');
  if (!integerIn(own.valueAsNumber, 0, 100) || !integerIn(rivals.valueAsNumber, 0, Number(rivals.max))) {
    output.textContent = 'Usa cantidades enteras dentro de los límites de producción.';
    return;
  }
  const cost = Number(screen.querySelector('.calculator').dataset.cost);
  const r = estimate(own.valueAsNumber, rivals.valueAsNumber, cost);
  output.textContent = 'Precio: ' + r.price + ' · Beneficio bruto: ' + r.gross +
    ' · Costo de cambio: ' + cost + ' · Beneficio neto: ' + r.net + ' puntos';
});

document.addEventListener('click', event => {
  const action = event.target.closest('button')?.dataset.action;
  if (action === 'ask-reset') {
    sidebar.querySelector('[data-action="ask-reset"]').outerHTML =
      '<div class="reset"><p>¿Borrar el progreso del ensayo?</p><button type="button" data-action="reset">Borrar progreso</button>' +
      '<button type="button" class="text-button" data-action="cancel-reset">Cancelar</button></div>';
    sidebar.querySelector('[data-action="cancel-reset"]').focus();
  }
  if (action === 'cancel-reset') {
    renderSidebar();
    sidebar.querySelector('[data-action="ask-reset"]').focus();
  }
  if (action === 'reset') {
    session = null;
    save();
    render(true);
  }
  if (session?.stage === 'done' && (action === 'export-firms' || action === 'export-markets')) {
    const kind = action === 'export-markets' ? 'markets' : 'firms';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv(exportRows(session, kind))], { type: 'text/csv;charset=utf-8' }));
    link.download = 'cournot-' + session.treatment + '-' + (kind === 'markets' ? 'mercados' : 'empresas') + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
});

render();
setInterval(updateClock, 250);
document.addEventListener('visibilitychange', updateClock);
