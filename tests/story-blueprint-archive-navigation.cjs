const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const template of ['단편 / 장편', '초단편']) {
      const context = await browser.newContext({ ...devices['iPhone 14'], serviceWorkers: 'block' });
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
      const screen = page.locator('#screen-story-blueprint');
      const tap = name => screen.getByRole('button', { name, exact: true }).tap();
      const nav = screen.getByRole('navigation', { name: '단계별 이동' });
      const title = screen.getByRole('textbox', { name: '작품 제목', exact: true });
      const openArchive = async () => { await tap('저장 메뉴'); await tap('보관함'); };
      const saved = () => page.evaluate(() => Object.entries(localStorage)
        .filter(([key]) => key.startsWith('narrative_blueprint_v1:')).sort());
      await page.locator('#btn-story-blueprint').tap();
      await tap(template);
      await title.fill('작품 A');
      await tap('저장 메뉴'); await tap('저장'); await tap('보관함 저장');
      // Return to the menu; make another work with a separate ID.
      await screen.locator('#blueprint-back').tap();
      await tap(template);
      await title.fill('작품 B');
      await tap('저장 메뉴'); await tap('저장'); await tap('보관함 저장');
      const baseline = await saved();
      assert.equal(baseline.length, 2);
      await openArchive();
      await screen.locator('.blueprint-archive-item').filter({ hasText: '작품 A' })
        .getByRole('button', { name: '이어서 작성', exact: true }).tap();
      assert.equal(await title.inputValue(), '작품 A');
      await openArchive();
      await screen.locator('.blueprint-archive-item').filter({ hasText: '작품 B' })
        .getByRole('button', { name: '이어서 작성', exact: true }).tap();
      assert.equal(await title.inputValue(), '작품 B');
      const cdp = await context.newCDPSession(page);
      async function swipe(dx) {
        await screen.locator('#blueprint-view').evaluate(node =>
          Promise.allSettled(node.getAnimations().map(animation => animation.finished)));
        // Use central noninteractive heading, not the native browser screen edge.
        const target = screen.locator('.blueprint-step h3').first();
        await target.scrollIntoViewIfNeeded();
        const box = await target.boundingBox();
        const origin = { x: 195, y: Math.round(box.y + box.height / 2) };
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [origin] });
        for (let i = 1; i <= 6; i++) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove',
            touchPoints: [{ x: origin.x + dx * i / 6, y: origin.y }] });
          await page.evaluate(() => new Promise(requestAnimationFrame));
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      }
      const first = template === '초단편' ? '제시' : '도입';
      const second = template === '초단편' ? '전개' : '계기';
      const active = name => nav.locator('[aria-current=step]').filter({ hasText: name }).waitFor();
      await active('사전 설계');
      await swipe(-110); await active(first);
      await swipe(-110); await active(second);
      await swipe(110); await active(first);
      if (template !== '초단편') {
        await nav.getByRole('button', { name: '위기', exact: true }).tap();
        await swipe(110); await active('전환');
        await swipe(-110); await active('위기');
        await nav.getByRole('button', { name: '도입', exact: true }).tap();
      }
      await swipe(110); await active('사전 설계');
      assert.equal(await title.inputValue(), '작품 B');
      await swipe(110);
      await screen.locator('[aria-label="서사 설계도 메뉴"]').waitFor();
      assert.equal(await screen.getAttribute('data-page'), 'menu');
      assert.equal(await screen.locator('#blueprint-archive-dialog').evaluate(node => node.open), false);
      assert.deepEqual(await saved(), baseline, 'Navigation must not save or modify archived works');
      await tap(template);
      await openArchive();
      await screen.locator('.blueprint-archive-item').filter({ hasText: '작품 B' })
        .getByRole('button', { name: '이어서 작성', exact: true }).tap();
      assert.equal(await title.inputValue(), '작품 B');
      await screen.locator('#blueprint-back').tap();
      await screen.locator('[aria-label="서사 설계도 메뉴"]').waitFor();
      assert.deepEqual(await saved(), baseline);
      assert.deepEqual(errors, []);
      await context.close();
      console.log('PASS archive work isolation, step swipes, first-step exit and footer back:', template);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
