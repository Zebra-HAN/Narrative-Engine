const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
    await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
    const home = page.locator('#btn-story-blueprint');
    const screen = page.locator('#screen-story-blueprint');
    const control = name => screen.getByRole('button', { name, exact: true });
    await home.tap();
    const viewport = await page.locator('meta[name=viewport]').getAttribute('content');
    const panel = screen.locator('.room-menu-panel');
    const original = await panel.boundingBox();
    for (let i = 0; i < 3; i++) {
      await control('초단편').tap();
      const footer = screen.locator('#blueprint-footer');
      const before = await footer.boundingBox();
      await page.evaluate(() => {
        Object.defineProperty(visualViewport, 'offsetTop', { configurable: true, value: 40 });
        Object.defineProperty(visualViewport, 'height', { configurable: true, value: innerHeight - 120 });
        visualViewport.dispatchEvent(new Event('resize'));
        visualViewport.dispatchEvent(new Event('scroll'));
      });
      assert.deepEqual(await footer.boundingBox(), before);
      await screen.locator('#blueprint-back').tap();
      assert.deepEqual(await panel.boundingBox(), original);
      assert.equal(await page.locator('meta[name=viewport]').getAttribute('content'), viewport);
      await page.evaluate(() => { delete visualViewport.offsetTop; delete visualViewport.height; });
    }

    const gesture = (target, type, offset) => target.evaluate((node, [event, dx]) => {
      const touch = new Touch({ identifier: 1, target: node, clientX: 180 + dx, clientY: 300 });
      node.dispatchEvent(new TouchEvent(event, {
        bubbles: true, cancelable: true, changedTouches: [touch],
        touches: ['touchstart', 'touchmove'].includes(event) ? [touch] : []
      }));
    }, [type, offset]);

    async function verify(panel, backdrop, pseudo = null) {
      const dim = () => backdrop.evaluate((node, pseudo) => {
        const css = getComputedStyle(node, pseudo);
        assertNoBlur(css);
        return Number(css.backgroundColor.match(/[\d.]+/g).at(-1));
        function assertNoBlur(style) {
          if (style.backdropFilter !== 'none') throw new Error('Backdrop uses a filter');
        }
      }, pseudo);
      assert.equal(await dim(), .4);
      await gesture(panel, 'touchstart', 0);
      await gesture(panel, 'touchmove', 60);
      const first = await dim();
      await page.waitForTimeout(40);
      assert.equal(await dim(), first, 'held swipe keeps the same brightness');
      await gesture(panel, 'touchmove', 120);
      assert(await dim() < first, 'more distance brightens the backdrop');
      await gesture(panel, 'touchmove', 60);
      assert.equal(await dim(), first);
      await gesture(panel, 'touchcancel', 60);
      const mid = await dim();
      assert(mid < .4, 'cancellation animates instead of snapping immediately');
      await page.waitForTimeout(250);
      assert.equal(await dim(), .4);
      await gesture(panel, 'touchstart', 0);
      await gesture(panel, 'touchmove', -125);
      const released = await dim();
      await gesture(panel, 'touchend', -125);
      await page.waitForTimeout(75);
      assert(await dim() < released, 'backdrop continues to brighten during exit');
      await page.waitForTimeout(220);
      assert.equal(await backdrop.evaluate(node => node.matches('dialog') ? node.open : node.classList.contains('active')), false);
      assert.equal(await backdrop.evaluate(node => node.style.getPropertyValue('--popup-backdrop-opacity')), '');
    }

    await control('초단편').tap();
    await control('설계도 확인').tap();
    const reader = page.locator('#blueprint-reader-dialog');
    await verify(reader, reader, '::backdrop');
    await control('저장 메뉴').tap();
    const choices = page.locator('#blueprint-dialog');
    assert(await choices.isVisible());
    assert.equal(await choices.evaluate(node => getComputedStyle(node, '::backdrop').backgroundColor), 'rgba(0, 0, 0, 0.4)');
    await page.keyboard.press('Escape');
    await control('저장 메뉴').tap();
    await choices.getByRole('button', { name: '보관함', exact: true }).tap();
    const archive = page.locator('#blueprint-archive-dialog');
    await verify(archive, archive, '::backdrop');
    await page.evaluate(() => { goToCreate(); openStatusOverlay(); });
    const statusOverlay = page.locator('#status-overlay');
    await verify(statusOverlay.locator('.popup-swipe-frame'), statusOverlay);
    const appDialog = page.locator('#app-dialog-overlay');
    assert.equal(await appDialog.evaluate(node => getComputedStyle(node).backdropFilter), 'none');
    assert.equal(await appDialog.evaluate(node => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0.4)');
    console.log('PASS stable blueprint routes, shared backdrop, live reversal, cancellation and dismissal');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
