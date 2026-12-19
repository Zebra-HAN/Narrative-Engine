const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [393, 1100]) {
      const mobile = width < 500;
      const context = await browser.newContext({ viewport: { width, height: 852 }, isMobile: mobile, hasTouch: mobile });
      const page = await context.newPage();
      await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
      await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
      const button = (name, root = page) => root.getByRole('button', { name, exact: true });
      const open = async () => {
        await button('서사 보드 미니맵').click();
        await button('서사 보드 열기').click();
      };
      await page.locator('#btn-story-blueprint').click();
      await button('단편 7단계').click();
      await open();
      const popup = page.getByRole('dialog', { name: '서사 보드' });
      const blocks = popup.locator('.narrative-board-block');
      const anchors = popup.locator('.narrative-board-anchor');
      const directions = popup.getByLabel('보기 방향');
      const snapshot = () => page.evaluate(() => {
        const key = Object.keys(localStorage).find(item => item.startsWith('narrative_blueprint_draft_v1:'));
        const { board } = JSON.parse(localStorage.getItem(key));
        if (!narrativeBoard.isValid(board)) throw new Error('Invalid board');
        return board;
      });
      assert.equal(await directions.inputValue(), 'horizontal');
      const base = await snapshot();
      assert.deepEqual(base.blocks.filter(block => Number.isInteger(block.stageSlot)).map(block => block.title), ['도입', '계기', '전개', '전환', '위기', '클라이맥스', '결말']);
      assert.deepEqual(base.blocks.filter(block => Number.isInteger(block.stageSlot)).map(block => block.color), ['#8DBCE8', '#79CDBB', '#B3D88B', '#EBD37E', '#E99B86', '#B593C9', '#929FCE']);
      assert.equal(await anchors.count(), 7);
      assert.equal(base.links.length, 7);
      assert(base.blocks.every(block => block.body === ''));
      const alternate = 'vertical';
      await directions.selectOption(alternate);
      const rotated = await snapshot();
      assert.equal(rotated.orientation, alternate);
      assert.notEqual(rotated.blocks[0].y, base.blocks[0].y);
      assert.deepEqual(rotated.links.map(link => [link.from.id, link.to.id]), base.links.map(link => [link.from.id, link.to.id]));
      await directions.selectOption(base.orientation);
      assert.deepEqual((await snapshot()).blocks.map(({ x, y, id }) => ({ x, y, id })),
        base.blocks.map(({ x, y, id }) => ({ x, y, id })));

      const drag = async (locator, dx, dy) => {
        const rect = await locator.boundingBox();
        const x = Math.round(rect.x + rect.width / 2), y = Math.round(rect.y + rect.height / 2);
        if (mobile) {
          const cdp = await context.newCDPSession(page);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + dy }] });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          await cdp.detach();
        } else {
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.mouse.move(x + dx, y + dy, { steps: 5 });
          await page.mouse.up();
        }
      };
      await button('전체 보기', popup).click();
      await popup.locator('.narrative-board-more > summary').click();
      await button('+ 접점', popup).click();
      const view = popup.locator('.narrative-board-viewport');
      await view.click({ position: { x: 40, y: 50 } });
      assert.equal(await anchors.count(), 8);
      const previous = (await snapshot()).points[7].along;
      await drag(anchors.nth(7), 22, 0);
      assert.notEqual((await snapshot()).points[7].along, previous);
      await button('삭제', popup).click();
      assert.equal(await anchors.count(), 7);
      await button('연결', popup).click();
      await anchors.nth(3).click();
      await blocks.nth(4).locator('[data-port=s]').click();
      assert.equal((await snapshot()).links.length, 8);

      await blocks.nth(3).locator('textarea').fill('이 배치를 유지한다');
      await button('닫기', popup).click();
      const mini = button('서사 보드 열기');
      assert.equal(await mini.locator('rect').count(), 22);
      assert.equal(await mini.locator('circle').count(), 7);
      const previewRect = await mini.locator('svg').boundingBox();
      const panelRect = await mini.boundingBox();
      assert(previewRect.width > panelRect.width * .9 && previewRect.height > panelRect.height * .85);
      assert(await mini.locator('svg text').evaluateAll(labels =>
        labels.every(label => parseFloat(getComputedStyle(label).fontSize) >= 8)));
      assert.equal(await mini.getByText('클라이맥스', { exact: true }).count(), 1);
      assert((await mini.locator('svg text').allTextContents()).some(value => value.startsWith('이 ')));
      await mini.click();
      await popup.locator('.narrative-board-more > summary').click();
      await button('템플릿 추가', popup).click();
      assert.equal(await blocks.count(), 11);
      assert.equal(await blocks.nth(3).locator('textarea').inputValue(), '이 배치를 유지한다');
      await button('닫기', popup).click();
      await page.reload();
      await page.locator('#btn-story-blueprint').click();
      await button('단편 7단계').click();
      await open();
      assert.equal(await blocks.count(), 11);
      assert.equal(await directions.inputValue(), base.orientation);
      if (mobile) {
        await page.setViewportSize({ width: 852, height: 393 });
        assert.equal(await directions.inputValue(), 'horizontal');
        const frame = await popup.boundingBox();
        assert.equal(frame.width, 852);
        assert.equal(frame.height, 393);
        const landscape = await popup.locator('.narrative-board-viewport').boundingBox();
        assert(landscape.width > 800 && landscape.height > 280);
        await page.setViewportSize({ width, height: 852 });
        assert((await popup.boundingBox()).width < width);
        assert.equal((await snapshot()).blocks.length, 11);
      }
      await context.close();
      console.log('PASS template, directional layouts, story anchors, snap and compact preview:', width);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
