const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({
      viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, serviceWorkers: 'block'
    });
    const storageKey = 'narrative_blueprint_v1:previous-draft';
    const previousDraft = {
      id: 'previous-draft', type: 'short', title: '이전 작품', version: '3.0',
      values: { hook: '문이 열렸다.', relation: '오래된 친구' },
      omitted: { relation: true },
      connections: { introduction: '문이 열려서 출발한다.' }, review: { 0: '보완' }, memo: '이전 메모',
      pages: { introduction: 7, incident: 5, development: 10, turn: 5, crisis: 8, climax: 7, ending: 5 },
      createdAt: '2026-11-28T00:00:00.000Z', updatedAt: '2026-11-29T00:00:00.000Z'
    };
    await page.addInitScript(({ storageKey, previousDraft }) => {
      if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey, JSON.stringify(previousDraft));
    }, { storageKey, previousDraft });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
    await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
    const screen = page.locator('#screen-story-blueprint');
    const footer = screen.locator('#blueprint-footer');
    const button = name => screen.getByRole('button', { name, exact: true });
    const input = name => screen.getByRole('textbox', { name, exact: true });
    const tap = name => button(name).tap();
    const confirm = name => page.locator('#app-dialog-actions').getByRole('button', { name, exact: true }).tap();
    const fills = () => screen.locator('.blueprint-segment').evaluateAll(nodes =>
      nodes.map(node => node.style.getPropertyValue('--fill'))
    );

    await page.locator('#screen-home.active').waitFor();
    await page.locator('#btn-story-blueprint').tap();
    assert.equal(await footer.getByRole('button').count(), 1);
    await tap('단편 / 장편');
    await tap('설계도 작성');
    assert.deepEqual(await fills(), Array(7).fill('0%'));
    assert.equal(await input('작품 제목').getAttribute('placeholder'), '제목 없음');
    assert.equal(await input('작품 제목').inputValue(), '');
    const pageControls = await screen.getByRole('spinbutton').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
    assert.equal(pageControls.length, 7);
    assert(pageControls.every((control, i) => control.y === pageControls[0].y &&
      control.width >= 30 && (!i || pageControls[i - 1].right <= control.left)));

    await tap('저장');
    await screen.getByRole('dialog').getByRole('button', { name: '저장', exact: true }).tap();
    await confirm('아니오');
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('narrative_blueprint_v1:'))), [storageKey]);

    await screen.locator('#blueprint-back').tap();
    await tap('보관함');
    await tap('이어서 작성');
    assert.equal(await input('작품 제목').inputValue(), previousDraft.title);
    assert.equal((await fills())[0], '25%');
    await tap('기본값');
    await confirm('아니오');
    assert(await screen.getByText('총 47p', { exact: true }).isVisible());

    await tap('설계도 변경');
    await tap('전체 설계');
    await screen.getByRole('navigation', { name: '단계별 이동' }).getByRole('button', { name: '도입', exact: true }).tap();
    assert.equal(await input('훅').getAttribute('placeholder'), '');
    assert.equal(await input('훅').inputValue(), previousDraft.values.hook);
    assert(await input('주요 인물·관계').isDisabled());
    const width = (await input('훅').boundingBox()).width;
    await tap('훅 예시');
    assert((await input('훅').boundingBox()).width < width);
    assert(await screen.locator('#blueprint-examples-intro').isHidden());

    // Simulate the panned visual viewport that a mobile keyboard can produce.
    await input('훅').tap();
    await page.evaluate(() => {
      Object.defineProperty(visualViewport, 'offsetTop', { configurable: true, value: 95 });
      Object.defineProperty(visualViewport, 'height', { configurable: true, value: 330 });
      visualViewport.dispatchEvent(new Event('scroll'));
      visualViewport.dispatchEvent(new Event('resize'));
    });
    await footer.waitFor({ state: 'hidden' });
    assert.deepEqual(await screen.evaluate(node => [node.getBoundingClientRect().top, node.clientHeight]), [95, 330]);
    const focused = await input('훅').boundingBox();
    assert(focused.y >= 95 && focused.y + focused.height <= 425);
    await page.evaluate(() => {
      document.activeElement.blur();
      delete visualViewport.offsetTop;
      delete visualViewport.height;
      visualViewport.dispatchEvent(new Event('resize'));
    });
    await footer.waitFor({ state: 'visible' });
    assert.equal((await screen.boundingBox()).y, 0);

    await tap('상태창 펼치기');
    assert.equal(await input('메모').inputValue(), previousDraft.memo);
    assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey), previousDraft);

    await tap('주요 인물·관계 생략');
    assert.equal(await input('주요 인물·관계').inputValue(), previousDraft.values.relation);
    assert.equal((await fills())[0], '40%');
    await tap('기본값');
    await confirm('예');
    const updated = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
    assert.deepEqual(updated, {
      ...previousDraft, omitted: { relation: false },
      pages: { ...previousDraft.pages, introduction: 5 }, updatedAt: updated.updatedAt
    });
    console.log('PASS story blueprint workspace: compact layout, progress, keyboard geometry, save cancellation and existing draft compatibility.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
