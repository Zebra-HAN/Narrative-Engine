const { openLegacyShort } = require('./legacy-short-fixture.cjs');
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
      await openLegacyShort(page);
      await screen.getByRole('textbox', { name: '작품 제목' }).fill('보드 검수 작품');
      // A legacy freeform board with a memo, a group, a custom link and timeline links.
      const legacy = await page.evaluate(() => {
        const key = Object.keys(localStorage).find(key => key.startsWith('narrative_blueprint_draft_v1:'));
        const work = JSON.parse(localStorage.getItem(key));
        const dimensions = { y: 24, w: 192, h: 120, group: 'clues' };
        const link = (id, from, to, label = '') => ({ id, from, to, label, color: '#e4a876', style: 'dash', direction: 'both' });
        work.board = {
          version: 1, plotVersion: 1, orientation: 'horizontal', camera: { x: 12, y: 35, scale: .8 },
          line: { horizontal: 240, vertical: 288 }, points: [{ id: 'point', along: 144 }],
          groups: [{ id: 'clues', title: '복선과 회수' }],
          blocks: [
            { ...dimensions, id: 'intro-clue', kind: 'block', x: 48, title: '복선', body: '첫 장면의 단서', color: '#f2a4aa', slotPoint: 'point' },
            { ...dimensions, id: 'memo', kind: 'memo', x: 288, title: '회수 메모', body: '뒤에서 회수', color: '#d1dfef' }
          ],
          links: [
            link('setup', { id: 'intro-clue', port: 's' }, { id: 'point', port: 'center' }),
            link('shared', { id: 'memo', port: 's' }, { id: 'point', port: 'center' }),
            link('payoff', { id: 'intro-clue', port: 'e' }, { id: 'memo', port: 'w' }, '되돌아온 약속')
          ]
        };
        localStorage.setItem(key, JSON.stringify(work));
        return work.board;
      });
      await page.reload();
      await page.locator('#btn-story-blueprint').click();
      await openLegacyShort(page);
      const progress = await screen.locator('.blueprint-progress-count').textContent();
      await button('서사 보드 미니맵', screen).click();
      const mini = button('서사 보드 열기', screen);
      await mini.click();
      const blocks = board.locator('.narrative-board-block');
      assert.equal(await blocks.count(), 2);
      assert.deepEqual(await savedBoard(), legacy);
      await button('추가 블록 숨기기').click();
      assert.equal(await blocks.count(), 0);
      await button('추가 블록 표시').click();
      await button('복선').click();
      await button('블록 삭제').click();
      assert.deepEqual((await savedBoard()).points, legacy.points);
      assert.deepEqual((await savedBoard()).links, [legacy.links[1]]);
      await button('실행 취소').click();
      assert.deepEqual((await savedBoard()).blocks, legacy.blocks);
      assert.deepEqual((await savedBoard()).links, legacy.links);
      assert.deepEqual((await savedBoard()).groups, legacy.groups);
      await button('닫기').click();
      assert.equal(await mini.locator('foreignObject').count(), 2);
      assert.equal(await screen.locator('.blueprint-progress-count').textContent(), progress);
      await button('저장 메뉴', screen).click();
      await button('저장', screen).click();
      await button('다른 기기에 저장', screen).click();
      const transfer = await page.evaluate(async () => JSON.parse(await navigator.clipboard.readText()));
      assert.equal(transfer.data.board.blocks.length, 2);
      assert.equal(transfer.data.board.links.length, 3);
      await page.reload();
      await page.locator('#btn-story-blueprint').click();
      await openLegacyShort(page);
      await button('서사 보드 미니맵', screen).click();
      await mini.click();
      assert.deepEqual(await blocks.locator('.narrative-board-block-body').allTextContents(),
        ['첫 장면의 단서', '뒤에서 회수']);
      assert.deepEqual((await savedBoard()).links, legacy.links);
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
      await openLegacyShort(other);
      for (const name of ['저장 메뉴', '보관함', '데이터 불러오기']) await button(name, target).click();
      await target.getByRole('textbox', { name: '붙여넣을 설계도 데이터' }).fill(JSON.stringify(transfer));
      await button('불러오기', target).click();
      await button('이어서 작성', target).click();
      await button('서사 보드 미니맵', target).click();
      await button('서사 보드 열기', target).click();
      assert.equal(await other.locator('.narrative-board-block').count(), 2);
      assert.deepEqual(await other.locator('.narrative-board-block-body').allTextContents(), ['첫 장면의 단서', '뒤에서 회수']);
      const imported = await other.evaluate(() => Object.keys(localStorage)
        .filter(key => key.startsWith('narrative_blueprint_v1:'))
        .map(key => JSON.parse(localStorage.getItem(key))).find(entry => entry.board).board);
      assert.deepEqual(imported.links, transfer.data.board.links);
      assert.deepEqual(imported.groups, transfer.data.board.groups);
      await other.close();
      await context.close();
      console.log('PASS legacy board, link restoration, archive and cross-device import:', width);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
