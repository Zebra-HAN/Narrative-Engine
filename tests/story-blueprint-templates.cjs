const { openLegacyShort } = require('./legacy-short-fixture.cjs');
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
    const chapter = async () => [await screen.locator('.blueprint-percent').textContent(), await screen.locator('.blueprint-progress-count').textContent()];
    const pages = screen.getByRole('spinbutton');

    await page.locator('#screen-home.active').waitFor();
    await page.locator('#btn-story-blueprint').tap();
    await tap('장편 18단계');
    await tap('창작 원리');
    assert.equal(await screen.locator('details.blueprint-principle').count(), 18);
    const desire = screen.locator('details').filter({ hasText: 'R01 · 욕망의 두 층위' });
    await desire.locator('summary').tap();
    assert((await desire.innerText()).includes('이루카의 인정과 졸업'));
    const desireContent = await desire.locator('.blueprint-principle-content').innerText();
    await back();
    await back();

    await openLegacyShort(page);
    assert.deepEqual(await chapter(), ['0%', '0/32']);
    const labels = screen.locator('.blueprint-page-inputs label');
    assert.deepEqual(await labels.evaluateAll(nodes => nodes.map(node => node.style.getPropertyValue('--stage-color'))),
      ['#8DBCE8', '#79CDBB', '#B3D88B', '#EBD37E', '#E99B86', '#B593C9', '#929FCE']);
    async function checkStage(index, fill, tint) {
      const state = await labels.nth(index).evaluate(node => {
        const style = getComputedStyle(node.querySelector('input'));
        return {
          fill: node.style.getPropertyValue('--fill'),
          tint: node.style.getPropertyValue('--stage-tint'),
          color: style.backgroundColor,
          gauge: style.backgroundImage
        };
      });
      assert.equal(state.fill, fill + '%');
      assert.equal(state.tint, tint + '%');
      assert(state.gauge.includes(fill + '%'));
      if (!tint) assert([ 'rgb(238, 241, 243)', 'color(srgb 0.933333 0.945098 0.952941)' ].includes(state.color));
    }
    await checkStage(0, 0, 0);
    await step('도입');
    assert(await labels.nth(0).evaluate(node => node.classList.contains('is-current-stage')));
    await field('훅').fill('첫 입력');
    await checkStage(0, 20, 20);
    await field('훅').fill('');
    await checkStage(0, 0, 0);
    await step('계기');
    const beats = ['촉발 사건', '목표 확립', '이해관계', '행동 개시'];
    for (const [i, tint] of [40, 55, 65, 100].entries()) {
      await field(beats[i]).fill('작성');
      await checkStage(1, (i + 1) * 25, tint);
    }
    await field('행동 개시').fill('');
    await checkStage(1, 75, 65);
    await tap('행동 개시 생략');
    await checkStage(1, 100, 100);
    await tap('행동 개시 생략');
    await checkStage(1, 75, 65);
    for (const name of beats.slice(0, 3)) await field(name).fill('');
    await checkStage(1, 0, 0);
    await step('사전 설계');
    await field('작품 제목').fill('45P 보존 확인');
    await field('핵심 발상').fill('장편의 입력');
    await tap('욕망과 동기 예시');
    const reference = screen.locator('#blueprint-examples-desire details').filter({ hasText: 'R01 · 욕망의 두 층위' });
    await reference.locator('summary').scrollIntoViewIfNeeded();
    await reference.locator('summary').tap();
    assert.equal(await reference.locator('.blueprint-principle-content').innerText(), desireContent);
    assert.deepEqual(await chapter(), ['3%', '1/32']);
    await tap('저장 메뉴');
    await tap('저장');
    await tap('보관함 저장');
    await back();

    await tap('초단편');
    assert.deepEqual(await pages.evaluateAll(nodes => nodes.map(node => node.value)), ['1', '1', '1', '1']);
    assert.deepEqual(await chapter(), ['0%', '0/12']);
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
    const authored = '4P의 입력\n> 직접 적은 기호: # * - \\ 日本語\n\n마지막 줄';
    await field('핵심 발상').fill(authored);
    await tap('핵심 발상 생략');
    assert.deepEqual(await chapter(), ['0%', '0/11']);
    await tap('핵심 발상 생략');
    assert.deepEqual(await chapter(), ['8%', '1/12']);
    const openingPages = pages.first();
    await openingPages.fill('0');
    assert.deepEqual(await chapter(), ['10%', '1/10']);
    await tap('초기화 및 기본값');
    await tap('기본값');
    await confirm('예');
    assert.deepEqual(await chapter(), ['8%', '1/12']);

    const saveMenu = async () => { await tap('저장 메뉴'); await tap('저장'); };
    await saveMenu();
    await tap('보관함 저장');
    await page.evaluate(() => {
      window.copiedBlueprint = undefined;
      Object.defineProperty(navigator, 'clipboard', { value: {
        writeText: async value => { window.copiedBlueprint = value; }
      } });
    });
    await saveMenu();
    const choices = screen.getByRole('dialog');
    assert.deepEqual(await choices.getByRole('button').allTextContents(),
      ['마크다운 복사', '다른 기기에 저장', '보관함 저장', '닫기']);
    assert.equal(await choices.locator('.blueprint-save-tiles button svg').count(), 3);
    const colors = await choices.locator('.blueprint-save-tiles button').evaluateAll(nodes =>
      nodes.map(node => getComputedStyle(node).backgroundImage));
    assert.equal(new Set(colors).size, 3);
    await tap('마크다운 복사');
    await screen.getByRole('status').getByText('클립보드에 복사되었습니다.', { exact: true }).waitFor();
    const copied = await page.evaluate(() => copiedBlueprint);
    assert(copied.startsWith('초단편 독립 저장\n\n4P 초단편 설계서 V2.0'));
    assert(copied.includes('【페이지 배분】\n\n총 4p\n\n- 제시: 1p (1p)'));
    assert(copied.includes('【사전 설계】\n\n- 핵심 발상\n' + authored + '\n\n- 핵심 재미\n\n- 중심 인물'));
    assert(!copied.includes('\n> —'));
    await tap('설계도 확인');
    await tap('내보내기');
    const downloaded = page.waitForEvent('download');
    await tap('MD 다운로드');
    const file = await downloaded;
    const markdown = await fs.readFile(await file.path(), 'utf8');
    assert(markdown.includes('4P 초단편 설계서 V2.0'));
    assert(markdown.includes('4P의 입력'));
    assert(!markdown.includes('45P 단편만화'));

    await screen.locator('#blueprint-reader-dialog').getByRole('button', { name: '닫기', exact: true }).tap();
    const archive = async () => { await tap('저장 메뉴'); await tap('보관함'); };
    await archive();
    const records = screen.locator('.blueprint-archive-item');
    assert.equal(await records.count(), 1);
    assert.equal(await records.locator('h3').allTextContents().then(names => names[0]), '초단편 독립 저장');
    await tap('복제');
    const copy = records.filter({ hasText: '초단편 독립 저장 (복제)' });
    assert.equal(await records.count(), 2);
    await copy.getByRole('button', { name: '삭제', exact: true }).tap();
    await screen.locator('#blueprint-confirm-dialog').getByRole('button', { name: '삭제', exact: true }).tap();
    await copy.waitFor({ state: 'detached' });
    assert.equal(await records.count(), 1);
    await tap('이어서 작성');
    assert.equal(await field('핵심 발상').inputValue(), authored);
    await back();

    await openLegacyShort(page);
    await archive();
    assert.equal(await records.count(), 1);
    assert((await records.innerText()).includes('45P 보존 확인'));
    await tap('이어서 작성');
    assert.equal(await field('핵심 발상').inputValue(), '장편의 입력');
    assert.deepEqual(await chapter(), ['3%', '1/32']);

    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.context().setOffline(true);
    await page.reload();
    await page.locator('#screen-home.active').waitFor();
    await page.locator('#btn-story-blueprint').tap();
    await tap('초단편');
    await archive();
    assert.equal(await records.count(), 1);
    await tap('이어서 작성');
    assert.equal(await field('핵심 발상').inputValue(), authored);
    assert.deepEqual(errors, []);
    console.log('PASS: 4P and 45P, research references, typed archives, save/duplicate/delete, Markdown and offline reload.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
