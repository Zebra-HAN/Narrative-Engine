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
      const board = page.getByRole('dialog', { name: '서사 보드', exact: true });
      const button = (name, root = board) => root.getByRole('button', { name, exact: true });
      const savedBoard = () => page.evaluate(() => [...Object.keys(localStorage)]
        .filter(key => key.startsWith('narrative_blueprint_draft_v1:'))
        .map(key => JSON.parse(localStorage.getItem(key))).find(entry => entry.board)?.board);
      await page.locator('#btn-story-blueprint').click();
      await button('단편 7단계', screen).click();
      await screen.getByRole('textbox', { name: '작품 제목' }).fill('보드 검수 작품');
      // Exercise an existing workspace that intentionally has no blocks.
      await page.evaluate(() => {
        const key = Object.keys(localStorage).find(key => key.startsWith('narrative_blueprint_draft_v1:'));
        const work = JSON.parse(localStorage.getItem(key));
        work.board = { plotVersion: 1, version: 1, blocks: [], links: [], groups: [], camera: { x: 0, y: 0, scale: 1 } };
        localStorage.setItem(key, JSON.stringify(work));
      });
      await page.reload();
      await page.locator('#btn-story-blueprint').click();
      await button('단편 7단계', screen).click();

      const progress = await screen.locator('.blueprint-progress-count').textContent();
      await button('서사 보드 미니맵', screen).click();
      const mini = button('서사 보드 열기', screen);
      await mini.click();
      const blocks = board.locator('.narrative-board-block');
      assert.equal(await blocks.count(), 0);
      await button('+ 블록').click();
      await blocks.first().locator('textarea').fill('첫 장면의 단서');
      await board.getByText('블록 설정',{exact:true}).click();
      await board.getByLabel('기본 명칭').selectOption('복선');
      await button('+ 메모').click();
      await blocks.last().locator('textarea').fill('뒤에서 회수');
      await board.getByText('블록 설정',{exact:true}).click();
      await board.getByLabel('블록 제목').fill('회수 메모');
      await button('전체 보기').click();
      await button('연결').click();
      await blocks.first().locator('[data-port=e]').click();
      await blocks.last().locator('[data-port=w]').click();
      await board.getByLabel('연결 설명').fill('되돌아온 약속');
      await board.getByLabel('연결선 종류').selectOption('dash');
      await board.getByLabel('연결 방향').selectOption('both');
      assert.equal((await savedBoard()).links.at(-1).style, 'dash');
      assert.equal((await savedBoard()).links.at(-1).direction, 'both');
      await button('도착점 변경').click();
      await blocks.last().locator('[data-port=s]').click();
      assert.equal((await savedBoard()).links.at(-1).to.port, 's');

      await button('선택').click();
      await board.locator('.narrative-board-more > summary').click();
      await button('다중 선택').click();
      await board.locator('.narrative-board-more > summary').click();
      await blocks.first().locator('button.narrative-board-block-title').click();
      await blocks.last().locator('button.narrative-board-block-title').click();
      await board.locator('.narrative-board-more > summary').click();
      await button('그룹화').click();
      await board.locator('.narrative-board-more > summary').click();
      await board.getByLabel('그룹 이름').fill('복선과 회수');
      assert.equal((await savedBoard()).groups[0].title, '복선과 회수');
      const drag = async (target, dx, dy) => {
        const rect = await target.boundingBox();
        const x = Math.round(rect.x + rect.width / 2);
        const y = Math.round(rect.y + rect.height / 2);
        if (width < 500) {
          const cdp = await context.newCDPSession(page);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + dy }] });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          await cdp.detach();
        } else {
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.mouse.move(x + dx, y + dy, { steps: 6 });
          await page.mouse.up();
        }
      };
      const originals = (await savedBoard()).blocks.map(block => [block.x, block.y]);
      const formerPaths = await board.locator('.narrative-board-link-hit').evaluateAll(nodes => nodes.map(node => node.getAttribute('d')));
      // Resizing rebuilds slot centers and link paths without changing the group.
      await drag(blocks.first().locator('.narrative-board-resize'), 18, 15);
      const moved = (await savedBoard()).blocks.map(block => [block.x, block.y]);
      assert.notDeepEqual(moved, originals);
      assert.notDeepEqual(await board.locator('.narrative-board-link-hit').evaluateAll(
        nodes => nodes.map(node => node.getAttribute('d'))), formerPaths);
      await board.locator('.narrative-board-more > summary').click();
      await button('실행 취소').click();
      assert.deepEqual((await savedBoard()).blocks.map(block => [block.x, block.y]), originals);
      await button('다시 실행').click();
      assert.deepEqual((await savedBoard()).blocks.map(block => [block.x, block.y]), moved);
      await board.locator('.narrative-board-more > summary').click();
      const oldWidth = (await savedBoard()).blocks[0].w;
      await drag(blocks.first().locator('.narrative-board-resize'), 18, 15);
      assert((await savedBoard()).blocks[0].w > oldWidth);
      await button('전체 화면').click();
      assert.equal(await button('창으로 복귀').getAttribute('aria-pressed'), 'true');
      await button('창으로 복귀').click();

      if (width < 500) {
        await button('이동').click();
        const rect = await board.locator('.narrative-board-viewport').boundingBox();
        const x = Math.round(rect.x + rect.width / 2);
        const y = Math.round(rect.y + rect.height / 2);
        const cdp = await context.newCDPSession(page);
        const scale = (await savedBoard()).camera.scale;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x - 30, y, id: 1 }, { x: x + 30, y, id: 2 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 65, y, id: 1 }, { x: x + 65, y, id: 2 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await cdp.detach();
        assert((await savedBoard()).camera.scale > scale);
      }
      await button('전체 보기').click();
      await button('닫기').click();
      assert.equal(await mini.locator('rect').count(), 4);
      assert.equal(await screen.locator('.blueprint-progress-count').textContent(), progress);
      await button('저장 메뉴', screen).click();
      await button('저장', screen).click();
      await button('다른 기기에 저장', screen).click();
      const transfer = await page.evaluate(async () => JSON.parse(await navigator.clipboard.readText()));
      assert.equal(transfer.data.board.blocks.length, 2);
      assert.equal(transfer.data.board.links.length, 3);
      await page.reload();
      await page.locator('#btn-story-blueprint').click();
      await button('단편 7단계', screen).click();
      await button('서사 보드 미니맵', screen).click();
      await mini.click();
      assert.deepEqual(await blocks.locator('textarea').evaluateAll(nodes => nodes.map(node => node.value)),
        ['첫 장면의 단서', '뒤에서 회수']);
      assert.equal(await board.locator('.narrative-board-link-hit').count(), 3);
      await blocks.first().locator('.narrative-board-block-title').click();
      await board.getByText('블록 설정',{exact:true}).click();
      await board.getByLabel('블록 색상').fill('#f2a4aa');
      await button('복제').click();
      assert.equal(await blocks.count(), 3);
      await button('블록 삭제').click();
      assert.equal(await blocks.count(), 2);
      await button('닫기').click();
      await button('현재 설계도 보관함에 저장', screen).click();
      const archiveEntry = await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('narrative_blueprint_v1:'))
        .map(key => JSON.parse(localStorage.getItem(key))).find(entry => entry.title === '보드 검수 작품'));
      assert.equal(archiveEntry.board.blocks.length, 2);
      assert.equal(archiveEntry.board.blocks[0].color, '#f2a4aa');
      await button('작품 상태창', screen).click();
      await button('초기화 및 기본값', screen).click();
      await button('초기화', screen).click();
      await button('예', page.locator('#app-dialog-actions')).click();
      assert.deepEqual((await savedBoard()).blocks, archiveEntry.board.blocks);


      const other = await browser.newPage({ viewport: { width, height: 852 } });
      await other.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
      await other.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
      const target = other.locator('#screen-story-blueprint');
      await other.locator('#btn-story-blueprint').click();
      for (const name of ['단편 7단계', '저장 메뉴', '보관함', '데이터 불러오기']) await button(name, target).click();
      await target.getByRole('textbox', { name: '붙여넣을 설계도 데이터' }).fill(JSON.stringify(transfer));
      await button('불러오기', target).click();
      await button('이어서 작성', target).click();
      await button('서사 보드 미니맵', target).click();
      await button('서사 보드 열기', target).click();
      assert.equal(await other.locator('.narrative-board-block').count(), 2);
      assert.equal(await other.locator('.narrative-board-link-hit').count(), 3);
      await other.close();
      await context.close();
      console.log('PASS board editing, links, history, viewport and project persistence:', width);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
