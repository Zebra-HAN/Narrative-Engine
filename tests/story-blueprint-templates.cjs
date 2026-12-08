const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
    await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
    const screen = page.locator('#screen-story-blueprint');
    const button = name => screen.getByRole('button', { name, exact: true });
    const tap = name => button(name).tap();
    const back = () => screen.locator('#blueprint-back').tap();
    const field = name => screen.getByRole('textbox', { name, exact: true });
    const confirm = name => page.locator('#app-dialog-actions').getByRole('button', { name, exact: true }).tap();
    const step = name => screen.getByRole('navigation', { name: '단계별 이동' }).getByRole('button', { name, exact: true }).tap();
    const chapter = screen.locator('.blueprint-progress-label');
    const pages = screen.getByRole('spinbutton');

    await page.locator('#screen-home.active').waitFor();
    await page.locator('#btn-story-blueprint').tap();
    await tap('창작 원리');
    assert.equal(await screen.locator('details.blueprint-principle').count(), 18);
    const desire = screen.locator('details').filter({ hasText: 'R01 · 욕망의 두 층위' });
    await desire.locator('summary').tap();
    assert((await desire.innerText()).includes('이루카의 인정과 졸업'));
    const desireContent = await desire.locator('.blueprint-principle-content').innerText();
    await back();

    await tap('단편 / 장편');
    assert.equal(await chapter.textContent(), '0% (0/32)');
    await field('작품 제목').fill('45P 보존 확인');
    await field('핵심 발상').fill('장편의 입력');
    await tap('예시');
    const reference = screen.locator('#blueprint-examples-desire details').filter({ hasText: 'R01 · 욕망의 두 층위' });
    await reference.locator('summary').scrollIntoViewIfNeeded();
    await reference.locator('summary').tap();
    assert.equal(await reference.locator('.blueprint-principle-content').innerText(), desireContent);
    assert.equal(await chapter.textContent(), '3% (1/32)');
    await back();

    await tap('초단편');
    assert.deepEqual(await pages.evaluateAll(nodes => nodes.map(node => node.value)), ['1', '1', '1', '1']);
    assert.equal(await chapter.textContent(), '0% (0/12)');
    assert.equal(await field('핵심 발상').inputValue(), '');
    assert(await button('전체 설계').isDisabled());
    assert.equal(await screen.locator('.blueprint-step textarea').count(), 4);
    for (const stage of ['제시', '전개', '고조', '귀결']) {
      await step(stage);
      assert.equal(await screen.locator('.blueprint-step textarea').count(), 2);
    }
    await step('최종 검수');
    assert.equal(await screen.locator('.blueprint-review-item select').count(), 6);
    assert.equal(await screen.locator('.blueprint-related-principles summary').count(), 2);
    await step('사전 설계');
    const formulas = screen.locator('details').filter({ hasText: '재미 유형별 참고 공식' });
    await formulas.locator('summary').tap();
    assert.equal(await formulas.locator('li:visible').count(), 6);

    await field('작품 제목').fill('초단편 독립 저장');
    await field('핵심 발상').fill('4P의 입력');
    await tap('핵심 발상 생략');
    assert.equal(await chapter.textContent(), '0% (0/11)');
    await tap('핵심 발상 생략');
    assert.equal(await chapter.textContent(), '8% (1/12)');
    const openingPages = pages.first();
    await openingPages.fill('0');
    assert.equal(await chapter.textContent(), '10% (1/10)');
    await tap('초기화 및 기본값');
    await tap('기본값');
    await confirm('예');
    assert.equal(await chapter.textContent(), '8% (1/12)');

    const saveMenu = async () => { await tap('저장 메뉴'); await tap('저장'); };
    await saveMenu();
    await tap('저장');
    await confirm('예');
    await saveMenu();
    const downloaded = page.waitForEvent('download');
    await tap('MD 다운로드');
    const file = await downloaded;
    const markdown = await fs.readFile(await file.path(), 'utf8');
    assert(markdown.includes('4P 초단편 설계서 V2.0'));
    assert(markdown.includes('4P의 입력'));
    assert(!markdown.includes('45P 단편만화'));

    const archive = async () => { await tap('저장 메뉴'); await tap('보관함'); };
    await archive();
    const records = screen.locator('.blueprint-archive-item');
    assert.equal(await records.count(), 1);
    assert.equal(await records.locator('h3').allTextContents().then(names => names[0]), '초단편 독립 저장');
    await tap('복제');
    const copy = records.filter({ hasText: '초단편 독립 저장 (복제)' });
    assert.equal(await records.count(), 2);
    await copy.getByRole('button', { name: '삭제', exact: true }).tap();
    await confirm('삭제');
    assert.equal(await records.count(), 1);
    await tap('이어서 작성');
    assert.equal(await field('핵심 발상').inputValue(), '4P의 입력');
    await back();
    await back();
    await back();

    await tap('단편 / 장편');
    await archive();
    assert.equal(await records.count(), 1);
    assert((await records.innerText()).includes('45P 보존 확인'));
    await tap('이어서 작성');
    assert.equal(await field('핵심 발상').inputValue(), '장편의 입력');
    assert.equal(await chapter.textContent(), '3% (1/32)');

    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.context().setOffline(true);
    await page.reload();
    await page.locator('#screen-home.active').waitFor();
    await page.locator('#btn-story-blueprint').tap();
    await tap('초단편');
    await archive();
    assert.equal(await records.count(), 1);
    await tap('이어서 작성');
    assert.equal(await field('핵심 발상').inputValue(), '4P의 입력');
    assert.deepEqual(errors, []);
    console.log('PASS: 4P and 45P, research references, typed archives, save/duplicate/delete, Markdown and offline reload.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
