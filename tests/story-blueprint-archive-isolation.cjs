const { openLegacyShort } = require('./legacy-short-fixture.cjs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({
      viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true,
      serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write']
    });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
    await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
    const screen = page.locator('#screen-story-blueprint');
    const tap = name => screen.getByRole('button', { name, exact: true }).tap();
    const field = name => screen.getByRole('textbox', { name, exact: true });
    const back = () => screen.locator('#blueprint-back').tap();
    const confirm = name => page.locator('#app-dialog-overlay').getByRole('button', { name, exact: true }).tap();
    const enter = async () => { await page.locator('#btn-story-blueprint').tap(); await openLegacyShort(page); };
    const archive = async () => { await tap('저장 메뉴'); await tap('보관함'); };
    const saveOptions = async () => { await tap('저장 메뉴'); await tap('저장'); };
    const closeSaveChild = async () => {
      await tap('닫기');
      await screen.locator('#blueprint-dialog[open]').getByRole('heading', {name:'저장 메뉴', exact:true}).waitFor();
      await tap('닫기');
    };
    const snapshot = () => page.evaluate(() => Object.entries(localStorage)
      .filter(([key]) => key.startsWith('narrative_blueprint_v1:')).sort());
    const unchanged = async (before, action) => {
      await action();
      assert.deepEqual(await snapshot(), before, 'Archive bytes must remain unchanged');
    };

    await unchanged([], enter);
    await unchanged([], () => field('작품 제목').fill('보관함과 분리된 초안'));
    await unchanged([], () => field('핵심 발상').fill('저장하지 않은 내용'));
    await unchanged([], async () => { await tap('도입'); await tap('사전 설계'); });
    await unchanged([], async () => {
      await screen.locator('#blueprint-body').evaluate(node => { node.scrollTop = 65; window.editorBeforeArchive = node.firstElementChild; });
      const before = await screen.locator('#blueprint-body').evaluate(node => node.scrollTop);
      for (let count = 0; count < 3; count++) {
        await archive();
        await screen.getByText('저장된 설계도가 없습니다.').waitFor();
        await closeSaveChild();
        assert(await screen.locator('#blueprint-body').evaluate((node, scroll) =>
          node.firstElementChild === window.editorBeforeArchive && node.scrollTop === scroll, before));
        assert.equal(await field('핵심 발상').inputValue(), '저장하지 않은 내용');
      }
    });
    await unchanged([], async () => { await saveOptions(); await closeSaveChild(); });
    await unchanged([], async () => { await saveOptions(); await tap('마크다운 복사'); });
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /저장하지 않은 내용/);
    await unchanged([], async () => { await saveOptions(); await tap('다른 기기에 저장'); });
    const packet = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(JSON.parse(packet).data.values.concept, '저장하지 않은 내용');
    await unchanged([], async () => {
      await tap('설계도 확인');
      await screen.locator('#blueprint-reader-dialog').getByRole('button', { name: '닫기', exact: true }).tap();
    });
    await unchanged([], async () => { await back(); await back(); await page.reload(); await enter(); });
    assert.equal(await field('핵심 발상').inputValue(), '저장하지 않은 내용');
    await saveOptions();
    await tap('보관함 저장');
    await saveOptions();
    await tap('보관함 저장');
    const saved = await snapshot();
    assert.equal(saved.length, 1);
    assert.equal(JSON.parse(saved[0][1]).values.concept, '저장하지 않은 내용');

    await unchanged(saved, async () => {
      await archive();
      await tap('이어서 작성');
      await field('핵심 발상').fill('편집 중인 내용');
      await archive();
      await closeSaveChild();
      assert.equal(await field('핵심 발상').inputValue(), '편집 중인 내용');
      await page.reload();
      await enter();
      await archive();
      await tap('이어서 작성');
    });
    assert.equal(await field('핵심 발상').inputValue(), '편집 중인 내용');
    await unchanged(saved, async () => {
      await tap('초기화 및 기본값');
      await tap('기본값');
      await confirm('예');
      await tap('초기화 및 기본값');
      await tap('초기화');
      await confirm('예');
    });
    assert.equal(await field('핵심 발상').inputValue(), '');
    await back();
    await openLegacyShort(page);
    await archive();

    const transfer = JSON.parse(packet);
    transfer.data.id += '-import';
    transfer.data.title = '다른 기기에서 불러온 작품';
    await tap('데이터 불러오기');
    await field('붙여넣을 설계도 데이터').fill(JSON.stringify(transfer));
    await tap('불러오기');
    const imported = await snapshot();
    assert.equal(imported.length, 2);
    assert(imported.some(record => record[1] === saved[0][1]));
    assert.deepEqual(JSON.parse(imported.find(([key]) => key.endsWith('-import'))[1]), transfer.data);

    await screen.locator('.blueprint-archive-item').filter({ hasText: '보관함과 분리된 초안' })
      .getByRole('button', { name: '이어서 작성', exact: true }).tap();
    const editedTitle = '명시적으로 저장한 제목';
    await unchanged(imported, () => field('작품 제목').fill(editedTitle));
    await saveOptions();
    await tap('보관함 저장');
    const updated = await snapshot();
    assert.deepEqual(updated.map(([key]) => key), imported.map(([key]) => key));
    assert.equal(updated.filter(([, raw]) => JSON.parse(raw).title === editedTitle).length, 1);
    await field('작품 제목').fill('보관본 삭제 후에도 남을 초안');
    await field('핵심 발상').fill('저장하지 않은 내용');
    await archive();
    await screen.locator('.blueprint-archive-item').filter({ hasText: editedTitle })
      .getByRole('button', { name: '삭제', exact: true }).tap();
    await screen.locator('#blueprint-confirm-dialog').getByRole('button', { name: '삭제', exact: true }).tap();
    await closeSaveChild();
    assert.equal(await field('작품 제목').inputValue(), '보관본 삭제 후에도 남을 초안');
    assert.equal(await field('핵심 발상').inputValue(), '저장하지 않은 내용');
    assert.equal((await snapshot()).length, 1);
    console.log('PASS archive isolation: exact records unchanged until explicit save or import, with draft recovery.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
