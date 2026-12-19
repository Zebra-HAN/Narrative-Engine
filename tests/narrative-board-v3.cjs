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
      const dialog = page.getByRole('dialog', { name: '서사 보드', exact: true });
      const boardButton = name => dialog.getByRole('button', { name, exact: true });
      const button = name => page.getByRole('button', { name, exact: true });
      const read = () => page.evaluate(() => {
        const key = Object.keys(localStorage).find(name => name.startsWith('narrative_blueprint_draft_v1:'));
        const work = JSON.parse(localStorage.getItem(key));
        if (!narrativeBoard.isValid(work.board)) throw new Error('Invalid persisted board');
        return work.board;
      });
      await page.locator('#btn-story-blueprint').click();
      await button('단편 7단계').click();
      await page.getByRole('textbox', { name: '작품 제목' }).fill('보드 V3 작품');
      await button('서사 보드 미니맵').click();
      await button('서사 보드 열기').click();
      const start = await read();
      assert.equal(start.blocks.length, 11);
      if (start.orientation !== 'horizontal') await dialog.getByLabel('보기 방향').selectOption('horizontal');
      const intro = dialog.locator('.narrative-board-block textarea').first();
      await intro.fill('첫 장면의 본문');
      await dialog.getByLabel('추가할 구간').selectOption('0');
      for (let i = 0; i < 3; i++) await boardButton('+ 블록').click();
      let board = await read();
      const startX = board.blocks.find(block => block.stageSlot === 0).x + 96;
      const endX = board.blocks.find(block => block.stageSlot === 1).x + 96;
      const free = board.blocks.filter(block => block.slot === 0 && !block.plotAnchor);
      assert.deepEqual(free.map(block => (block.x + block.w / 2 - startX) / (endX - startX)), [.25, .5, .75]);
      for (const block of free) {
        assert.equal(board.points.find(dot => dot.id === block.slotPoint).along, block.x + block.w / 2);
      }
      const viewport = dialog.locator('.narrative-board-viewport');
      if (mobile) {
        const before = await read();
        await boardButton('가로 작업').click();
        const frame = await dialog.boundingBox();
        assert(frame.height > 800 && frame.width > 375);
        await boardButton('+ 메모').click();
        assert.equal((await read()).blocks.filter(block => block.kind === 'memo').length, 1);
        assert.deepEqual((await read()).blocks.filter(block => block.stageSlot !== undefined).map(block => block.body),
          before.blocks.filter(block => block.stageSlot !== undefined).map(block => block.body));
        await boardButton('가로 작업 해제').click();
        assert.equal(await dialog.evaluate(node => getComputedStyle(node).transform), 'none');
      }
      await boardButton('블록 삭제').click();
      board = await read();
      assert.equal(board.blocks.length, mobile ? 14 : 13);
      await dialog.locator('.narrative-board-more > summary').click();
      await boardButton('실행 취소').click();
      await dialog.locator('.narrative-board-more > summary').click();
      assert.equal((await read()).blocks.length, mobile ? 15 : 14);
      await boardButton('닫기').click();
      assert(await button('서사 보드 열기').getByText('첫 장면의', { exact: true }).count() ||
        (await button('서사 보드 열기').locator('svg text').allTextContents()).some(text => text.includes('첫')));
      await button('서사 보드 열기').click();
      if (mobile) await boardButton('가로 작업').click();
      await boardButton('전체 보기').click();
      const beforeMove = await read();
      const source = beforeMove.blocks.find(block => block.slot === 0 && !block.plotAnchor);
      const next = beforeMove.blocks.find(block => block.stageSlot === 1);
      const rect = await dialog.locator(`[data-block="${source.id}"] .narrative-board-block-title`).boundingBox();
      const x = Math.round(rect.x + rect.width / 2), y = Math.round(rect.y + rect.height / 2);
      const distance = Math.ceil((next.x + next.w / 2 + 30 - source.x - source.w / 2) * beforeMove.camera.scale);
      if (mobile) {
        const cdp = await context.newCDPSession(page);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + distance }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await cdp.detach();
        await boardButton('가로 작업 해제').click();
      } else {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + distance, y, { steps: 5 });
        await page.mouse.up();
      }
      const afterMove = await read();
      const moved = afterMove.blocks.find(block => block.id === source.id);
      assert.equal(moved.slot, 1);
      assert.equal(moved.slotPoint, source.slotPoint);
      assert.equal(afterMove.points.find(point => point.id === moved.slotPoint).along, moved.x + moved.w / 2);
      assert.deepEqual(afterMove.links, beforeMove.links);
      await boardButton('초기화').click();
      const confirm = dialog.getByRole('alertdialog');
      await confirm.getByRole('button', { name: '취소' }).click();
      assert.equal((await read()).blocks.length, mobile ? 15 : 14);
      await boardButton('초기화').click();
      await confirm.getByRole('button', { name: '초기화' }).click();
      assert.equal((await read()).blocks.length, 11);
      assert((await read()).blocks.every(block => !block.body));
      await dialog.locator('.narrative-board-more > summary').click();
      await boardButton('실행 취소').click();
      await dialog.locator('.narrative-board-more > summary').click();
      assert.equal((await read()).blocks.find(block => block.stageSlot === 0).body, '첫 장면의 본문');
      if (mobile) {
        await boardButton('가로 작업').click();
        await page.setViewportSize({ width: 852, height: 393 });
        assert.equal(await dialog.evaluate(node => getComputedStyle(node).transform), 'none');
        assert((await viewport.boundingBox()).width > 750);
      }
      await boardButton('닫기').click();
      await button('작품 상태창').click();
      assert.equal(await page.getByRole('textbox', { name: '작품 제목' }).inputValue(), '보드 V3 작품');
      await context.close();
      console.log('PASS V3 slots, bodies, individual deletion, undo, reset and landscape:', width);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
