const { openLegacyShort } = require('./legacy-short-fixture.cjs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [393, 1100]) {
      const context = await browser.newContext({
        viewport: { width, height: 852 }, hasTouch: width < 500, isMobile: width < 500
      });
      const page = await context.newPage();
      await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
      await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
      const screen = page.locator('#screen-story-blueprint');
      const body = screen.locator('#blueprint-body');
      const status = screen.locator('#blueprint-status');
      const footer = screen.locator('#blueprint-footer');
      const strip = footer.locator('.blueprint-step-strip');
      const management = footer.locator('.blueprint-management');
      const nav = strip.getByRole('navigation');
      const button = (label, root = screen) => root.getByRole('button', { name: label, exact: true });
      const heading = () => body.locator('.blueprint-step h3').first();
      const cdp = width < 500 ? await context.newCDPSession(page) : null;
      const layout = () => screen.evaluate(node => {
        const body = node.querySelector('#blueprint-body');
        const content = body.querySelector('.blueprint-step');
        return [body.getBoundingClientRect().top, body.scrollTop, content.getBoundingClientRect().top];
      });
      async function drag(target, movements, during) {
        const { x, y, width, height } = await target.boundingBox();
        return dragAt({ x: Math.round(x + width / 2), y: Math.round(y + height / 2) }, movements, during);
      }
      async function dragAt(origin, movements, during) {
        const send = (type, point) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
        if (cdp) await send('touchStart', origin);
        else { await page.mouse.move(origin.x, origin.y); await page.mouse.down(); }
        for (const [i, [dx, dy]] of movements.entries()) {
          const point = { x: origin.x + dx, y: origin.y + dy };
          if (cdp) await send('touchMove', point);
          else await page.mouse.move(point.x, point.y);
          await page.evaluate(() => new Promise(requestAnimationFrame));
          await during?.(i);
        }
        if (cdp) await send('touchEnd');
        else await page.mouse.up();
      }
      async function enter(type) {
        await page.locator('#btn-story-blueprint').click();
        if (type === '단편 7단계') return openLegacyShort(page);
        await button(type).click();
        if (type !== '장편 18단계') return;
        await button('18단계 서사 구조').click();
        await button('18단계 서사 구조').click();
        await button('01 — 일상 속 욕구').click();
      }
      for (const name of ['단편 7단계', '초단편', '장편 18단계']) {
        await enter(name);
        await strip.waitFor();
        await heading().waitFor();
        assert((await status.boundingBox()).height < (await heading().boundingBox()).y + 1);
        const before = await layout();
        await page.evaluate(() => {
          window.panelSounds = [];
          window.originalPlay = UI_SOUND.play;
          UI_SOUND.play = sound => window.panelSounds.push(sound);
        });
        await status.locator('.blueprint-status-tools').click({ position: { x: 80, y: 14 } });
        assert.equal(await screen.locator('#blueprint-status-main').evaluate(node => node.inert), true);
        const foldedLayout = await layout();
        if (name === '단편 7단계') {
          const gap = (await heading().boundingBox()).y - ((await status.boundingBox()).y + (await status.boundingBox()).height);
          assert(gap >= 0 && gap < 35, 'folded header uses a compact gap: ' + gap);
          assert(foldedLayout[2] < before[2]);
        } else assert.deepEqual(foldedLayout, before);
        assert.equal(await page.evaluate(() => window.panelSounds.length), 1);
        const foldedTop = await status.boundingBox();
        assert(name === '단편 7단계' ? foldedTop.height < 47 : foldedTop.height >= 47);
        await dragAt({ x: Math.round(foldedTop.x + foldedTop.width / 2), y: Math.round(foldedTop.y + foldedTop.height - 5) },
          [[0, 21], [0, 46]], async () => assert.deepEqual(await layout(), foldedLayout));
        assert.equal(await screen.locator('#blueprint-status-main').evaluate(node => node.inert), false);
        assert.equal(await page.evaluate(() => window.panelSounds.length), 2);
        await page.evaluate(() => { UI_SOUND.play = window.originalPlay; });

        const startY = (await footer.boundingBox()).y;
        let partial;
        await drag(management, [[0, 28], [0, 14], [0, 35]], async index => {
          assert.deepEqual(await layout(), before);
          const y = (await footer.boundingBox()).y;
          if (!index) { partial = y; assert(y > startY); }
          if (index === 1) assert(y < partial, 'panel follows the reversal: ' + [y, partial]);
        });
        await management.waitFor({ state: 'hidden' });
        assert(await nav.isVisible());
        assert.deepEqual(await layout(), before);
        assert.equal(await strip.getAttribute('aria-expanded'), 'false');
        const currentStep = await nav.locator('[aria-current=step]').textContent();
        const next = nav.getByRole('button').nth(1);
        await next.click();
        await management.waitFor();
        assert.equal(await nav.locator('[aria-current=step]').textContent(), currentStep);
        await footer.evaluate(node => Promise.allSettled(node.getAnimations().map(animation => animation.finished)));
        await drag(management, [[0, 26], [0, 35]]);
        await management.waitFor({ state: 'hidden' });
        await drag(strip, [[0, -14], [0, -43]]);
        await management.waitFor();
        assert.deepEqual(await layout(), before);
        assert.equal(await strip.getAttribute('aria-expanded'), 'true');

        const samples = await body.evaluate(node => {
          const page = node.querySelector('.blueprint-step');
          const first = page.querySelector('h3');
          const last = page.querySelector('.blueprint-edit-item:last-of-type') || page.lastElementChild;
          const middle = node.getBoundingClientRect().top + node.clientHeight / 2;
          function position(target, edge) {
            node.scrollTop += target.getBoundingClientRect()[edge] - middle;
            return Math.abs(target.getBoundingClientRect()[edge] - middle);
          }
          return [position(first, 'top'), position(last, 'bottom')];
        });
        assert(samples.every(value => value < 2), JSON.stringify(samples));
        await body.evaluate(node => { node.scrollTop = node.scrollHeight; });
        const atEnd = await layout();
        const bounds = await body.boundingBox();
        const blank = { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height - 129) };
        await dragAt(blank, [[0, 30], [0, 46]]);
        await management.waitFor({ state: 'hidden' });
        assert.deepEqual(await layout(), atEnd);
        await dragAt({ ...blank, y: blank.y - 64 }, [[0, -26], [0, -45]]);
        await management.waitFor();
        assert.deepEqual(await layout(), atEnd);

        const itemTools = name === '단편 7단계';
        const examples = itemTools ? body.locator('.blueprint-item-example').first() : button('예시', footer);
        const hints = body.locator('.blueprint-examples:visible');
        await examples.click();
        assert(await hints.count() > 0);
        await button('전체 펼치기', footer).click();
        await button('단계 접기', footer).waitFor();
        await page.waitForFunction(() => document.querySelectorAll('#blueprint-body .blueprint-step').length > 1);
        const count = await body.locator('.blueprint-examples').count();
        assert(count > 1);
        assert.equal(await hints.count(), itemTools ? 1 : count);
        await examples.click();
        assert.equal(await hints.count(), 0);
        await button('단계 접기', footer).click();
        await button('전체 펼치기', footer).click();
        await page.waitForFunction(() => document.querySelectorAll('#blueprint-body .blueprint-step').length > 1);
        await examples.click();
        assert.equal(await hints.count(), itemTools ? 1 : count);
        await page.reload();
      }
      await context.close();
      console.log('PASS responsive panel layout, gestural isolation and examples', width);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
