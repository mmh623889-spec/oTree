import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { serve } from './serve.mjs';
import { TREATMENTS } from '../docs/engine.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.COURNOT_PLAYWRIGHT ?? 'playwright');
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const title = page => page.locator('h1').innerText();

test('recorrido de los 7 tratamientos en Chromium', { timeout: 180_000, concurrency: 2 }, async t => {
  const { server, url } = await serve();
  t.after(() => server.close());
  const browser = await chromium.launch({ executablePath: process.env.COURNOT_CHROME || undefined });
  t.after(() => browser.close());
  await Promise.all(Object.entries(TREATMENTS).map(([id, treatment]) => t.test(id, async () => {
    const mobile = id === 'piloto_p1';
    const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (response.status() >= 400) errors.push(response.status() + ' ' + response.url()); });
    try {
      await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
      assert.equal((await page.goto(process.env.COURNOT_URL || url)).status(), 200);
      assert.equal(await page.locator('[name=treatment]').count(), 7);
      assert.match(await page.locator('#treatment-cost').innerText(), /costo de cambiar de mercado/);
      assert.ok(await page.evaluate(async () => {
        await document.fonts.ready;
        return [...document.fonts].some(font => font.family.includes('Source Serif 4') && font.status === 'loaded');
      }));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const shots = process.env.COURNOT_SCREENSHOTS;
      if (shots && (mobile || id === 't4')) {
        await mkdir(shots, { recursive: true });
        await page.screenshot({ path: join(shots, mobile ? 'mobile.png' : 'desktop.png'), fullPage: true });
      }
      await page.locator('[name=treatment][value=' + id + ']').check();
      await click(page, 'Comenzar ensayo');
      await click(page, 'Ir a la prueba de comprensión');
      await click(page, 'Comprobar respuestas');
      assert.equal(await title(page), 'Prueba de comprensión');
      async function answerQuiz(correct, phaseStart) {
        for (let i = 0; i < correct.length; i++) await page.locator('[name=q' + i + ']').fill(String(correct[i]));
        await click(page, 'Comprobar respuestas');
        assert.equal(await title(page), 'Respuestas de la prueba');
        await click(page, 'Empezar periodo ' + phaseStart);
      }
      if (mobile) {
        for (let i = 0; i < 4; i++) await page.locator('[name=q' + i + ']').fill('9999');
        await click(page, 'Comprobar respuestas');
        assert.match(await page.getByRole('alert').innerText(), /0 de 4/);
        assert.equal(await page.locator('.correction').count(), 4);
      }
      await answerQuiz([40, 780, 0, 100], 1);
      let lastMarket;
      for (let period = 1; period <= 30; period++) {
        if (period === 11) {
          assert.equal(await title(page), 'Elección de mercado');
          await click(page, 'Ir a la prueba de comprensión');
          await answerQuiz([0, treatment.cost, 800 - treatment.cost, 3], 11);
        }
        if (period > 10) {
          assert.equal(await title(page), 'Elige tu mercado');
          assert.equal(await page.locator('[name=market]:checked').inputValue(), lastMarket);
          assert.equal(await page.getByText(/Cantidad media:/).count() > 0, treatment.detailed);
          if (period === 12 && mobile) await page.clock.fastForward(31_000);
          else {
            const selection = ['A', 'B', 'C', 'D'].filter(m => m !== lastMarket)[period % 3];
            await page.locator('[name=market][value=' + selection + ']').check();
            await click(page, 'Confirmar mercado');
          }
        }
        assert.equal(await title(page), 'Elige tu cantidad');
        if (period === 1) assert.match(await page.getByRole('timer').innerText(), /^(1:00|0:5[5-9])$/);
        const quantity = page.getByLabel('Tu cantidad (0–100)');
        if (mobile && [1, 12].includes(period)) {
          if (period === 1) {
            await page.clock.fastForward(51_000);
            assert.equal(await page.locator('#clock-notice').textContent(), 'Quedan 10 segundos o menos.');
            await page.clock.fastForward(10_000);
          } else await page.clock.fastForward(46_000);
        } else {
          if (period === 1) {
            await quantity.fill('101');
            await click(page, 'Confirmar cantidad');
            assert.equal(await title(page), 'Elige tu cantidad');
            await quantity.fill('20');
            const rivals = page.locator('#rivals');
            if (await rivals.isEditable()) await rivals.fill('40');
            assert.match(await page.locator('#estimate').innerText(), /Precio: (40|80).*Beneficio bruto:/);
            if (id === 't4') {
              await click(page, 'Reiniciar ensayo');
              await click(page, 'Cancelar');
              await page.reload();
              assert.equal(await title(page), 'Elige tu cantidad');
            }
          }
          await quantity.fill(period === 2 ? '100' : '20');
          await click(page, 'Confirmar cantidad');
        }
        assert.equal(await title(page), 'Resultados del periodo ' + period);
        lastMarket = (await page.locator('.prose strong').innerText()).at(-1);
        if (period === 1 && mobile) assert.match(await page.locator('.notice').innerText(), /0 unidades/);
        if (period === 12 && mobile) {
          assert.match(await page.locator('.notice').nth(0).innerText(), /mercado anterior/);
          assert.match(await page.locator('.notice').nth(1).innerText(), /20 unidades/);
        }
        if (period === 13 && mobile) await page.clock.fastForward(21_000);
        else await click(page, period === 30 ? 'Ir a la encuesta' : 'Continuar');
      }
      assert.equal(await title(page), 'Encuesta final');
      if (!mobile) {
        await page.getByLabel('Edad').fill('17');
        await click(page, 'Ver resultado final');
        assert.equal(await title(page), 'Encuesta final');
        await page.getByLabel('Edad').fill('22');
        await page.getByLabel('Carrera').fill('Economía');
        await page.getByLabel(/Cursos de economía/).fill('2');
        await page.getByLabel(/Disposición a asumir/).fill('10');
      }
      await click(page, 'Ver resultado final');
      assert.equal(await title(page), 'Tu resultado final');
      assert.match(await page.locator('.figures').innerText(), /Total referencial/);
      assert.equal(await page.getByText('Importe del piloto').count(), mobile ? 1 : 0);
      await click(page, 'Finalizar');
      assert.equal(await title(page), 'Ensayo completado');
      for (const [label, suffix, count] of [['CSV de empresas', 'empresas', 361], ['CSV de mercados', 'mercados', 121]]) {
        const waiting = page.waitForEvent('download');
        await click(page, label);
        const download = await waiting;
        assert.equal(download.suggestedFilename(), 'cournot-' + id + '-' + suffix + '.csv');
        const data = await readFile(await download.path(), 'utf8');
        assert.equal(data.split('\r\n').length, count);
      }
      await click(page, 'Reiniciar ensayo');
      await click(page, 'Borrar progreso');
      assert.equal(await title(page), 'Experimento de Cournot');
      await page.reload();
      assert.equal(await title(page), 'Experimento de Cournot');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  })));
});
