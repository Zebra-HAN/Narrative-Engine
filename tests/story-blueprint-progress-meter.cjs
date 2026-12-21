const { openLegacyShort } = require('./legacy-short-fixture.cjs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [320, 393]) {
      const page = await browser.newPage({ viewport: { width, height: 852 }, isMobile: true, hasTouch: true,
        serviceWorkers: 'block', reducedMotion: 'reduce' });
      await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
      await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
      const screen = page.locator('#screen-story-blueprint');
      const tap = name => screen.getByRole('button', { name, exact: true }).tap();
      await page.locator('#btn-story-blueprint').tap();
      await openLegacyShort(page);
      const title = screen.getByRole('textbox', { name: '작품 제목' });
      assert.equal(await title.evaluate(n => getComputedStyle(n, '::placeholder').color), 'rgb(217, 163, 156)');
      await title.fill('작성 중');
      assert.equal(await title.evaluate(n => getComputedStyle(n).color), 'rgb(245, 248, 255)');
      await title.fill('');
      await tap('전개');
      const active = screen.locator('.is-current-stage');
      const stage = await active.evaluate(node => ({
        name: node.querySelector('span').textContent,
        activeWeight: getComputedStyle(node.querySelector('span')).fontWeight,
        regularWeight: getComputedStyle(node.previousElementSibling.querySelector('span')).fontWeight,
        border: getComputedStyle(node.querySelector('input')).boxShadow,
        ink: getComputedStyle(node.querySelector('input')).color,
        rangeColor: getComputedStyle(node.querySelector('small')).color,
        countColor: getComputedStyle(document.querySelector('.blueprint-progress-count')).color
      }));
      assert.equal(stage.name, '전개');
      assert.equal(stage.activeWeight, '700');
      assert.equal(stage.regularWeight, '400');
      assert.match(stage.border, /rgb\(232, 246, 182\).*rgb\(113, 158, 67\)/);
      assert(!stage.border.includes('inset'));
      assert.equal(stage.ink, 'rgb(113, 158, 67)');
      assert.equal(stage.rangeColor, stage.countColor);
      await tap('전체 펼치기');
      const fields = screen.locator('.blueprint-edit-item textarea');
      assert.equal(await fields.count(), 32);

      async function write(count) {
        await fields.evaluateAll((nodes, count) => {
          for (const [i, node] of nodes.entries()) {
            const value = i < count ? '작성' : '';
            if (node.value === value) continue;
            node.value = value;
            node.dispatchEvent(new InputEvent('input', { bubbles: true }));
          }
        }, count);
      }

      async function check(percent, count) {
        const meter = screen.getByRole('progressbar');
        assert.equal(await meter.getAttribute('aria-valuenow'), String(percent));
        assert.equal(await screen.locator('.blueprint-progress-count').textContent(), count);
        const layout = await meter.evaluate(node => {
          const [track, pill] = node.children;
          const box = el => el.getBoundingClientRect().toJSON();
          const fill = getComputedStyle(track, '::before');
          return { track: box(track), pill: box(pill), fill: parseFloat(fill.width), gold: fill.backgroundImage,
            count: box(node.previousElementSibling), total: box(node.nextElementSibling), text: pill.textContent };
        });
        assert.equal(layout.text, percent + '%');
        assert.match(layout.gold, /rgb\(216, 181, 94\)/);
        assert(Math.abs(layout.fill - layout.track.width * percent / 100) < 1);
        const expected = Math.max(layout.track.left, Math.min(layout.track.right - layout.pill.width,
          layout.track.left + layout.fill - layout.pill.width / 2));
        assert(Math.abs(layout.pill.left - expected) < 1);
        assert(layout.pill.left >= layout.count.right && layout.pill.right <= layout.total.left);
      }

      await check(0, '0/32');
      const pill = screen.locator('.blueprint-percent');
      const narrow = (await pill.boundingBox()).width;
      const omissions = screen.locator('.blueprint-skip');
      await omissions.nth(30).evaluate(button => button.click());
      await omissions.nth(31).evaluate(button => button.click());
      await write(3);
      await check(10, '3/30');
      await omissions.nth(30).evaluate(button => button.click());
      await omissions.nth(31).evaluate(button => button.click());
      for (const [count, percent] of [[8, 25], [16, 50], [24, 75], [32, 100], [8, 25]]) {
        await write(count);
        await check(percent, count + '/32');
        if (percent === 100) {
          const wide = (await pill.boundingBox()).width;
          assert(wide > narrow && wide < 38);
        }
      }
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const meter = screen.getByRole('progressbar');
      await meter.evaluate(node => getComputedStyle(node).transitionDuration);
      for (const [count, from, to] of [[24, 25, 75], [8, 75, 25]]) {
        await write(count);
        const intermediate = await meter.evaluate(node => {
          const animation = node.getAnimations().find(item => item.transitionProperty === '--blueprint-meter-position');
          if (!animation) throw new Error('Progress transition did not start');
          animation.pause();
          animation.currentTime = 120;
          const [track, pill] = node.children;
          const trackRect = track.getBoundingClientRect();
          const pillRect = pill.getBoundingClientRect();
          const fill = parseFloat(getComputedStyle(track, '::before').width);
          animation.finish();
          return { progress: fill / trackRect.width * 100, alignment: pillRect.left + pillRect.width / 2 - trackRect.left - fill };
        });
        assert(intermediate.progress > Math.min(from, to) && intermediate.progress < Math.max(from, to));
        assert(Math.abs(intermediate.alignment) < 1);
        await check(to, count + '/32');
      }
      for (const name of ['계기', '전개']) {
        await tap(name);
        await check(25, '8/32');
        assert.equal(await meter.evaluate(node => node.getAnimations().length), 0);
      }
      await screen.locator('#blueprint-body').evaluate(node => {
        for (const [type, x] of [['touchstart', 120], ['touchmove', 240], ['touchend', 240]]) {
          const touch = new Touch({ identifier: 1, target: node, clientX: x, clientY: 400 });
          node.dispatchEvent(new TouchEvent(type, {
            bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [touch], changedTouches: [touch]
          }));
        }
      });
      assert.equal(await screen.locator('.is-current-stage > span').textContent(), '계기');
      await check(25, '8/32');
      assert.equal(await meter.evaluate(node => node.getAnimations().length), 0);
      await screen.getByRole('button', { name: '메모', exact: true }).press('Enter');
      await screen.locator('.blueprint-item-example').first().press('Enter');
      await screen.getByRole('button', { name: '설계도 확인', exact: true }).press('Enter');
      await screen.locator('#blueprint-reader-dialog').getByRole('button', { name: '닫기', exact: true }).click();
      await check(25, '8/32');
      assert.equal(await meter.evaluate(node => node.getAnimations().length), 0);
      await page.close();
    }
    console.log('PASS: 0%, 10%, 25%, 50%, 75%, 100% and reverse progress on mobile widths 320 and 393.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
