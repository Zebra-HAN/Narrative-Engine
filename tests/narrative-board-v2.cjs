const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
    const original = await page.evaluate(() => {
      const size = { x: 48, w: 192, h: 120, group: null, kind: 'block', body: '' };
      const blocks = [
        { ...size, y: 0, id: 'intro', title: '도입', color: '#8DBCE8', stageSlot: 0 },
        { ...size, y: 480, id: 'incident', title: '계기', color: '#79CDBB', stageSlot: 1 },
        { ...size, y: 320, id: 'later', title: '두 번째 기존 블록', color: '#c8acf0', slot: 0 },
        { ...size, y: 160, id: 'early', title: '첫 번째 기존 블록', body: '작성한 내용', color: '#a8d7a0', slot: 0 },
        { ...size, y: 0, id: 'need', title: 'Need', color: '#E8C477', plotRole: 'need', plotAnchor: true, slot: 0 }
      ];
      const board = { version: 1, plotVersion: 1, slots: true, orientation: 'vertical',
        camera: { x: -60, y: 70, scale: .4 }, line: { horizontal: 240, vertical: 288 }, blocks,
        groups: [], points: [], links: [] };
      window.legacyTestOwner = { board };
      narrativeBoard.open(window.legacyTestOwner, { persist() {}, updateMini() {} });
      return board;
    });
    const dialog = page.getByRole('dialog', { name: '서사 보드', exact: true });
    const button = name => dialog.getByRole('button', { name, exact: true });
    const titles = () => dialog.locator('.narrative-board-block-title').allTextContents();
    const saved = () => page.evaluate(() => window.legacyTestOwner.board);
    const initialOrder = ['도입', '근본적 욕구 · Need', '첫 번째 기존 블록', '두 번째 기존 블록', '계기'];
    assert.deepEqual(await titles(), initialOrder);
    assert.deepEqual(await saved(), original);
    await button('첫 번째 기존 블록').click();
    await button('블록 추가').click();
    assert.deepEqual(await titles(), [...initialOrder.slice(0, 3), '추가 블록', ...initialOrder.slice(3)]);
    assert.deepEqual((await saved()).camera, original.camera);
    await button('실행 취소').click();
    assert.deepEqual(await titles(), initialOrder);
    const restored = await saved();
    assert.deepEqual(restored.blocks, original.blocks);
    assert.deepEqual(restored.line, original.line);
    console.log('PASS vertical board compatibility and existing custom block placement');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
