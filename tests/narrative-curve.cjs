const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [393, 1100]) {
      const context = await browser.newContext({
        viewport: { width, height: 852 }, hasTouch: width < 500, isMobile: width < 500,
        permissions: ['clipboard-read', 'clipboard-write']
      });
      const page = await context.newPage();
      await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
      await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
      const screen = page.locator('#screen-story-blueprint');
      const control = (name, root = screen) => root.getByRole('button', { name, exact: true });
      const main = screen.locator('#blueprint-status-main');
      const mini = main.locator('.blueprint-curve-minimap');
      const popup = screen.locator('#blueprint-reader-dialog');
      const drag = async (target, dx, dy) => {
        const { x, y, width: targetWidth, height } = await target.boundingBox();
        const point = { x: Math.round(x + targetWidth / 2), y: Math.round(y + height / 2) };
        if (width < 500) {
          const cdp = await context.newCDPSession(page);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchMove', touchPoints: [{ x: point.x + dx, y: point.y + dy }]
          });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          await cdp.detach();
        } else {
          await page.mouse.move(point.x, point.y);
          await page.mouse.down();
          await page.mouse.move(point.x + dx, point.y + dy, { steps: 6 });
          await page.mouse.up();
        }
      };
      const enter = async title => {
        await page.locator('#btn-story-blueprint').click();
        await control(title).click();
      };
      await enter('단편 7단계');
      const originalTop = (await screen.locator('#blueprint-body').boundingBox()).y;
      const tools = screen.locator('.blueprint-status-tools');
      const originalTools = (await tools.boundingBox()).height;
      const percent = await screen.locator('.blueprint-progress-count').textContent();
      await drag(main, -120, 0);
      assert.equal(await control('서사 곡선 미니맵').getAttribute('aria-pressed'), 'true');
      assert.equal((await screen.locator('#blueprint-body').boundingBox()).y, originalTop);
      assert.equal((await tools.boundingBox()).height, originalTools);
      assert.equal(await popup.isVisible(), false, 'swipe must not open the chart');
      assert.equal(await mini.locator('.narrative-curve-guide').count(), 5);
      assert.equal(await mini.locator('.narrative-curve-point').count(), 7);
      assert.equal(await mini.getByText('서사 곡선', { exact: true }).count(), 0);
      const ratio = async () => mini.locator('.narrative-curve-stage').evaluateAll(nodes =>
        nodes[0].getBoundingClientRect().width / nodes[1].getBoundingClientRect().width);
      assert(Math.abs(await ratio() - 1) < .02);
      await drag(mini, 120, 0);
      assert.equal(await control('작품 상태창').getAttribute('aria-pressed'), 'true');
      assert.equal(await popup.isVisible(), false);
      assert.equal(await tools.locator('.blueprint-curve-expand').isVisible(), false);
      await screen.getByRole('spinbutton', { name: '도입 페이지 수' }).fill('10');
      await screen.getByRole('spinbutton', { name: '도입 페이지 수' }).blur();
      await control('서사 곡선 미니맵').click();
      assert(Math.abs(await ratio() - 2) < .02, 'page count determines band width');

      const grip = control('상태 정보 접기 또는 펼치기');
      await tools.click({ position: { x: 82, y: 15 } });
      assert.equal(await grip.getAttribute('aria-expanded'), 'false');
      await drag(tools, 0, 47);
      assert.equal(await grip.getAttribute('aria-expanded'), 'true');
      assert.equal(await control('서사 곡선 미니맵').getAttribute('aria-pressed'), 'true');
      await control('메모').click();
      assert.equal(await grip.getAttribute('aria-expanded'), 'true');
      await control('메모').click();
      await control('전체 설계', tools).click();
      const choices = screen.locator('#blueprint-dialog');
      assert(await choices.isVisible());
      await page.keyboard.press('Escape');
      assert.equal(await grip.getAttribute('aria-expanded'), 'true');

      await tools.getByRole('button', { name: '서사 곡선 상세 열기' }).click();
      assert(await popup.getByRole('heading', { name: '서사 곡선' }).isVisible());
      const slider = popup.getByRole('slider', { name: '도입 높낮이' });
      const note = popup.getByRole('textbox', { name: '도입 사건·메모' });
      await note.fill('벽 너머 첫 발견');
      const drawing = popup.locator('.narrative-curve-line');
      const previous = await drawing.getAttribute('d');
      await drag(slider, 0, -66);
      assert.equal(await slider.getAttribute('aria-valuenow'), '2');
      assert.notEqual(await drawing.getAttribute('d'), previous);
      assert.equal(await note.inputValue(), '벽 너머 첫 발견');
      await control('닫기', popup).click();
      assert(await mini.getByText('벽 너머 첫 발견').count());
      assert.equal(await screen.locator('.blueprint-progress-count').textContent(), percent);

      await control('저장 메뉴').click();
      await control('저장').click();
      await control('다른 기기에 저장').click();
      const transfer = await page.evaluate(() => navigator.clipboard.readText());
      const curve = Object.values(JSON.parse(transfer).data.curve);
      assert.deepEqual(curve, [{ position: .5, level: 2, note: '벽 너머 첫 발견' }]);
      await page.reload();
      await enter('단편 7단계');
      await control('서사 곡선 미니맵').click();
      await mini.click();
      assert.equal(await slider.getAttribute('aria-valuenow'), '2');
      assert.equal(await note.inputValue(), '벽 너머 첫 발견');
      await control('닫기', popup).click();
      await screen.locator('#blueprint-back').click();
      await control('초단편').click();
      await control('서사 곡선 미니맵').click();
      assert.equal(await mini.locator('.narrative-curve-point').count(), 4);
      assert.equal(await mini.getByText('벽 너머 첫 발견').count(), 0);
      await context.close();
      console.log('PASS narrative curve', width);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
