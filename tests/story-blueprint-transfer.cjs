const { openLegacyShort } = require('./legacy-short-fixture.cjs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  const url = process.env.PERF_TEST_URL || 'http://127.0.0.1:8000';
  const prefix = 'narrative_blueprint_v1:';
  const original = {
    id: 'transfer-fixture', type: 'short', version: '3.0', title: '장편と英語 / #1',
    values: { concept: '초안', relation: '숨겨진 입력', pressure: '생략된 입력' },
    omitted: { pressure: true }, review: { 0: '완료', 2: '보완' },
    memo: '메모\n日本語 — ©', connections: { introduction: '이전 연결 내용' },
    pages: { introduction: 4, incident: 5, development: 10, turn: 5, crisis: 0, climax: 7, ending: 5 },
    curve: {
      introduction: { position: .5, level: -1, note: '곡선 메모 🎨' },
      crisis: { position: .5, level: -2, note: '미배정 단계의 메모' }
    },
    createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z'
  };

  async function workspace(page) {
    const screen = page.locator('#screen-story-blueprint');
    const tap = name => screen.getByRole('button', { name, exact: true }).tap();
    const notice = screen.locator('#blueprint-notice');
    const dialog = screen.locator('#blueprint-dialog');
    const field = name => screen.getByRole('textbox', { name, exact: true });
    const archive = async () => { await tap('저장 메뉴'); await tap('보관함'); };
    const exportData = async () => { await tap('저장 메뉴'); await tap('저장'); await tap('다른 기기에 저장'); };
    const back = () => screen.locator('#blueprint-back').tap();
    const list = screen.locator('.blueprint-archive-item');
    await page.locator('#screen-home.active').waitFor();
    await page.locator('#btn-story-blueprint').tap();
    return { tap, archive, exportData, back, list, notice, dialog, field, screen };
  }

  try {
    const source = await browser.newPage({
      viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true, serviceWorkers: 'block',
      permissions: ['clipboard-read', 'clipboard-write']
    });
    const target = await browser.newPage({
      viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true, serviceWorkers: 'block'
    });
    for (const page of [source, target]) {
      page.setDefaultTimeout(10000);
      await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
      await page.goto(url);
    }
    await source.evaluate(({ prefix, original }) => localStorage.setItem(prefix + original.id, JSON.stringify(original)),
      { prefix, original });
    const a = await workspace(source);
    await openLegacyShort(source);
    await a.archive();
    await a.tap('이어서 작성');
    await a.tap('서사 곡선 미니맵');
    await a.screen.locator('.blueprint-curve-expand').tap();
    assert.equal(await a.field('도입 사건·메모').inputValue(), original.curve.introduction.note);
    assert.equal(await a.screen.getByRole('slider', { name: '도입 높낮이' }).getAttribute('aria-valuenow'), '-1');
    assert.equal(await a.field('위기 사건·메모').inputValue(), '미배정 단계의 메모');
    await a.field('도입 사건·메모').fill('이전 메모를 바꾼 곡선 🎨');
    await a.screen.locator('#blueprint-reader-dialog').getByRole('button', { name: '닫기', exact: true }).tap();
    await a.tap('작품 상태창');
    await a.tap('전체 설계');
    await a.tap('핵심 설계');
    const latest = '한국어 / 日本語 / English 🎨\n<script>window.injected=true</script>\n' + '길게 쓴 문장。'.repeat(280);
    await source.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith('narrative_blueprint_draft_v1:')) throw new DOMException('quota', 'QuotaExceededError');
        return write.call(this, key, value);
      };
    });
    await a.field('핵심 발상').fill(latest);
    await a.exportData();
    await a.notice.getByText('복사되었습니다. 다른 기기에서 불러올 수 있습니다.', { exact: true }).waitFor();
    const clipboard = await source.evaluate(() => navigator.clipboard.readText());
    const packet = JSON.parse(clipboard);
    assert.equal(packet.data.values.concept, latest);
    assert.deepEqual(packet.data.values, { ...original.values, concept: latest });
    for (const key of ['id', 'type', 'title', 'version', 'omitted', 'review', 'memo', 'connections', 'pages', 'createdAt']) {
      assert.deepEqual(packet.data[key], original[key], key);
    }
    assert.equal(packet.data.mode, 'core');
    assert.deepEqual(packet.data.curve[0], { id: 'introduction', title: '도입', level: -1, note: '이전 메모를 바꾼 곡선 🎨' });
    assert.equal(packet.data.curve.find(point => point.id === 'crisis').note, '미배정 단계의 메모');

    await source.evaluate(() => {
      Object.defineProperty(navigator.clipboard, 'writeText', { value: async () => { throw Error('denied'); } });
    });
    await a.exportData();
    assert.equal(await a.field('복사할 설계도 데이터').inputValue(), clipboard);
    assert.equal(await a.notice.evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(85, 42, 45)');

    const b = await workspace(target);
    await b.tap('초단편');
    await b.archive();
    await b.tap('데이터 불러오기');
    const input = b.field('붙여넣을 설계도 데이터');
    const message = b.dialog.locator('.blueprint-transfer-error');
    await target.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { readText: async () => { throw Error('denied'); } } });
    });
    await b.tap('클립보드에서 붙여넣기');
    await message.getByText(/직접 붙여넣어/).waitFor();
    for (const invalid of ['', '# 작품 제목', clipboard.slice(0, 60),
      JSON.stringify({ ...packet, version: 999 }), JSON.stringify({ ...packet, data: { ...packet.data, memo: null } }),
      JSON.stringify({ ...packet, data: { ...packet.data, curve: { introduction: { position: .5, level: 3, note: '' } } } })]) {
      await input.fill(invalid);
      await b.tap('불러오기');
      assert((await message.textContent()).length);
      assert.equal(await target.evaluate(() => localStorage.length), 0);
    }
    await input.fill(clipboard);
    await b.tap('불러오기');
    assert.equal(await b.list.count(), 1);
    assert((await b.list.innerText()).includes(original.title));
    await b.tap('이어서 작성');
    assert.equal(await b.field('핵심 발상').inputValue(), latest);
    assert.equal(await b.screen.locator('#blueprint-change-mode').textContent(), '핵심 설계');
    assert.equal(await b.screen.getByRole('progressbar').getAttribute('aria-valuenow'), '4');
    assert.equal(await b.screen.locator('.blueprint-progress-count').textContent(), '1/24');
    assert.equal(await target.evaluate(() => window.injected), undefined);
    await target.evaluate(() => {
      window.recopied = '';
      Object.defineProperty(navigator.clipboard, 'writeText', { value: async value => { window.recopied = value; } });
    });
    await b.exportData();
    await target.waitForFunction(() => window.recopied);
    assert.deepEqual(JSON.parse(await target.evaluate(() => window.recopied)), packet);

    const key = prefix + original.id;
    const saved = () => target.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    await b.back();
    await openLegacyShort(target);
    await b.archive();
    const older = { ...packet, data: { ...packet.data, updatedAt: original.updatedAt, title: '이전 버전' } };
    delete older.data.curve;
    const paste = async value => {
      await b.tap('데이터 불러오기');
      await input.fill(JSON.stringify(value));
      await b.tap('불러오기');
    };
    await paste(older);
    assert(await b.dialog.getByText(/현재 저장된 작품보다 오래되었습니다/).isVisible());
    await b.tap('취소');
    assert.deepEqual(await saved(), packet.data);

    await paste(older);
    await b.tap('별도 작품으로 저장');
    assert.equal(await b.list.count(), 2);
    const copy = await target.evaluate(prefix => Object.keys(localStorage)
      .filter(key => key.startsWith(prefix)).map(key => JSON.parse(localStorage.getItem(key)))
      .find(entry => entry.title === '이전 버전'), prefix);
    assert.notEqual(copy.id, original.id);
    assert.deepEqual(await saved(), packet.data);

    await paste(older);
    await target.evaluate(() => {
      const write = Storage.prototype.setItem;
      window.restoreWrite = () => { Storage.prototype.setItem = write; };
      Storage.prototype.setItem = () => { throw new DOMException('quota', 'QuotaExceededError'); };
    });
    await b.tap('기존 작품 업데이트');
    assert(await message.getByText(/저장하지 못했습니다/).isVisible());
    assert.deepEqual(await saved(), packet.data);
    await target.evaluate(() => restoreWrite());
    await b.tap('기존 작품 업데이트');
    assert.deepEqual(await saved(), older.data);
    assert.equal(await b.list.count(), 2);

    await a.back();
    await openLegacyShort(source);
    await a.archive();
    await a.tap('데이터 불러오기');
    await a.field('붙여넣을 설계도 데이터').fill(clipboard);
    await a.tap('불러오기');
    assert(await a.dialog.getByText(/저장되지 않은 변경 사항/).isVisible());
    assert(await a.dialog.getByRole('button', { name: '기존 작품 업데이트' }).isDisabled());
    await a.tap('취소');

    await target.reload();
    const reopened = await workspace(target);
    await openLegacyShort(target);
    await reopened.archive();
    assert.equal(await reopened.list.count(), 2);
    assert.deepEqual(await saved(), older.data);
    console.log('PASS: live and unsaved export, Unicode, clipboard fallbacks, round trip, typed archive, conflicts, validation, quota and reload.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
