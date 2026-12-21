const { openLegacyShort } = require('./legacy-short-fixture.cjs');
const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const template of ['단편 7단계', '18단계 설계도', '단편 / 장편']) {
      const context = await browser.newContext(devices['iPhone 14']);
      const page = await context.newPage();
      await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
      await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
      const screen = page.locator('#screen-story-blueprint');
      const button = name => screen.getByRole('button', { name, exact: true });
      await page.locator('#btn-story-blueprint').click();
      if (template === '18단계 설계도') await button('장편 18단계').click();
      if (template === '단편 7단계') await openLegacyShort(page);
      else await button(template).click();
      const nav = screen.getByRole('navigation', { name: '단계별 이동' });
      await nav.getByRole('button', { name: '도입', exact: true }).tap();
      const example = screen.locator('.blueprint-item-example').first();
      await example.tap();
      assert.equal(await example.getAttribute('aria-expanded'), 'true');
      await example.tap();
      assert.equal(await example.getAttribute('aria-expanded'), 'false');

      const cdp = await context.newCDPSession(page);
      const touch = (type, point) => cdp.send('Input.dispatchTouchEvent', {
        type, touchPoints: point ? [point] : []
      });
      const scroller = screen.locator('#blueprint-body');
      async function swipe(control, dx, dy = 0, expectCue = true) {
        await screen.locator('#blueprint-view').evaluate(node =>
          Promise.allSettled(node.getAnimations().map(animation => animation.finished)));
        await control.scrollIntoViewIfNeeded();
        const box = await control.boundingBox();
        const startOffset = dx > 0 ? 4 : Math.min(box.width - 4, Math.max(box.width / 2, -dx - box.x + 5));
        const origin = { x: Math.round(box.x + startOffset), y: Math.round(box.y + box.height / 2) };
        await touch('touchStart', origin);
        for (let i = 1; i <= 6; i++) {
          await touch('touchMove', { x: origin.x + dx * i / 6, y: origin.y + dy * i / 6 });
          await page.evaluate(() => new Promise(requestAnimationFrame));
        }
        if (expectCue) {
          if (await control.evaluate(node => node.tagName === 'BUTTON')) {
            assert(await control.evaluate(node => node.classList.contains('is-swipe-origin')));
          }
          assert(await screen.evaluate((node, dx) => node.classList.contains(dx < 0 ? 'is-forward-swiping' : 'is-back-swiping'), dx));
        }
        await touch('touchEnd');
      }

      await swipe(example, -28);
      assert.equal(await example.getAttribute('aria-expanded'), 'false');
      assert.equal(await nav.locator('[aria-current=step]').textContent(), '도입');
      await swipe(example, -100);
      await nav.locator('[aria-current=step]').filter({ hasText: '계기' }).waitFor();
      assert.equal(await example.getAttribute('aria-expanded'), 'false');
      await swipe(example, 65);
      await nav.locator('[aria-current=step]').filter({ hasText: '도입' }).waitFor();

      const scrollBefore = await scroller.evaluate(node => node.scrollTop);
      await swipe(example, 0, -100, false);
      await page.waitForFunction(y => document.getElementById('blueprint-body').scrollTop > y, scrollBefore);
      assert.equal(await example.getAttribute('aria-expanded'), 'false');
      const skip = screen.locator('.blueprint-skip').first();
      await swipe(skip, -100);
      await nav.locator('[aria-current=step]').filter({ hasText: '계기' }).waitFor();
      await nav.getByRole('button', { name: '도입', exact: true }).tap();
      assert.equal(await skip.getAttribute('aria-pressed'), 'false');
      if (template !== '단편 7단계') {
        const picker = screen.locator('.blueprint-v2-formula-controls select').first();
        const blank = screen.locator('.blueprint-v2-formula .narrative-formula-blank').first();
        await picker.selectOption({ index: 1 });
        const chosen = await picker.inputValue();
        await swipe(picker, -72);
        await nav.locator('[aria-current=step]').filter({ hasText: '계기' }).waitFor();
        await swipe(picker, 90);
        await nav.locator('[aria-current=step]').filter({ hasText: '도입' }).waitFor();
        assert.equal(await picker.inputValue(), chosen);
        await blank.tap();
        assert(await blank.evaluate(node => node === document.activeElement));
        await blank.fill('편집 입력 테스트');
        await swipe(blank, -82);
        await nav.locator('[aria-current=step]').filter({ hasText: '계기' }).waitFor();
        await swipe(blank, 95);
        await nav.locator('[aria-current=step]').filter({ hasText: '도입' }).waitFor();
        assert.equal(await blank.inputValue(), '편집 입력 테스트');
      }
      await context.close();
      console.log('PASS touch tap, cancelled swipe, both swipe directions, vertical scroll and skip control:', template);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
