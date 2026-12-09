const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const [width, height] of [[320, 568], [393, 852], [852, 393], [1440, 900]]) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: true });
      await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
      await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
      const home = page.locator('#screen-home');
      const secret = page.locator('#screen-secret-room');
      const blueprint = page.locator('#screen-story-blueprint');
      const active = id => page.locator('#' + id + '.active').waitFor();
      const tap = id => page.locator('#' + id).tap();

      async function inspect(screen, asset, names) {
        const background = await screen.evaluate(node => {
          const css = getComputedStyle(node);
          return [css.backgroundImage, css.backgroundSize];
        });
        assert(background[0].includes(asset));
        assert(background[1].includes('cover'));
        assert.deepEqual(await screen.locator('.room-menu-link span').allTextContents(), names);
        assert.equal(await screen.locator('.room-menu-link svg').count(), names.length * 2);
        const panel = screen.locator('.room-menu-panel');
        assert(!(await panel.evaluate(node => getComputedStyle(node).backgroundImage)).includes(asset));
        assert.equal(await panel.locator('.room-menu-title').evaluate(node => getComputedStyle(node).textAlign), 'center');
        const back = screen.getByRole('button', { name: '홈 돌아가기', exact: true });
        const marker = await back.evaluate(node => {
          const rect = node.getBoundingClientRect();
          const frame = node.closest('.screen').getBoundingClientRect();
          const css = getComputedStyle(node);
          return { width: rect.width, height: rect.height, left: rect.left - frame.left, bottom: frame.bottom - rect.bottom,
            radius: css.borderRadius, rim: css.borderColor, surface: css.backgroundImage, shadow: css.boxShadow,
            glyph: node.querySelector('path').getAttribute('d') };
        });
        assert.deepEqual([marker.width, marker.height, marker.left, marker.bottom, marker.radius], [56, 56, 18, 16, '50%']);
        assert.equal(marker.glyph, 'm15 5-7 7 7 7');
        return marker;
      }

      await active('screen-home');
      await tap('btn-secret-room');
      const roomBack = await inspect(secret, 'group_world-1.jpg', ['현자의 서고', '아이디어 광산', '인물 조각실']);
      await secret.getByRole('button', { name: '홈 돌아가기', exact: true }).tap();
      await home.locator('#btn-story-blueprint').tap();
      const mapBack = await inspect(blueprint, 'group_character-1.jpg',
        ['초단편', '단편 / 장편', '창작 원리', '18단계 서사 구조']);
      assert.deepEqual(mapBack, roomBack);
      await blueprint.getByRole('button', { name: '18단계 서사 구조', exact: true }).tap();
      assert.equal(await blueprint.getAttribute('data-page'), 'research');
      assert(!(await blueprint.evaluate(node => getComputedStyle(node).backgroundImage)).includes('group_character-1.jpg'));
      await tap('blueprint-back');
      await blueprint.getByRole('button', { name: '초단편', exact: true }).tap();
      assert.equal(await blueprint.getAttribute('data-page'), 'editor');
      assert(await blueprint.getByRole('textbox', { name: '작품 제목' }).isVisible());
      assert.equal(await blueprint.locator('.room-menu-back').count(), 0);
      await tap('blueprint-back');
      await blueprint.getByRole('button', { name: '홈 돌아가기', exact: true }).tap();
      await active('screen-home');
      if (width === 393) {
        await page.waitForFunction(() => !!navigator.serviceWorker.controller);
        for (const asset of ['group_world-1.jpg', 'group_character-1.jpg']) {
          assert(await page.evaluate(async asset => {
            const response = await caches.match('images/core/home/' + asset);
            return response?.ok === true;
          }, asset));
        }
      }
      await page.close();
      console.log(`PASS room menus ${width}×${height}`);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
