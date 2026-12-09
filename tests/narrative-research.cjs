const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [320, 1100]) {
      const context = await browser.newContext({ viewport: { width, height: 820 }, hasTouch: width < 500,
        permissions: ['clipboard-read', 'clipboard-write'] });
      const page = await context.newPage();
      await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
      await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
      const screen = page.locator('#screen-story-blueprint');
      const research = screen.locator('.blueprint-research');
      const button = name => screen.getByRole('button', { name, exact: true });
      const back = () => screen.locator('#blueprint-back').click();
      await page.locator('#btn-story-blueprint').click();
      assert.deepEqual(await screen.locator('.blueprint-menu button').allTextContents(),
        ['장편 18단계', '단편 7단계', '초단편', '단편 / 장편']);
      await button('장편 18단계').click();
      const checkResearchWidth = limit => research.evaluate((node, max) => {
        const parent = node.parentElement;
        const css = getComputedStyle(parent);
        const available = parent.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
        return Math.abs(node.getBoundingClientRect().width - Math.min(available, max) * .85) < 1;
      }, limit);
      await button('18단계 서사 구조').click();
      assert(await checkResearchWidth(460));
      await button('18단계 서사 구조').click();
      assert(await checkResearchWidth(820));
      const stages = research.locator('.blueprint-research-stages button');
      await stages.last().waitFor();
      assert.equal(await stages.count(), 18);
      assert.equal(await stages.first().textContent(), '01 — 일상 속 욕구');
      assert.equal(await stages.last().textContent(), '18 — 회복과 결말');
      await stages.first().click();
      assert(await button('이전 단계').isDisabled());
      const first = await research.locator('.blueprint-research-results summary').allTextContents();
      assert.deepEqual(first, ['창작용 키워드', '극적 재미 공식', '대표 전개 패턴',
        '창작 유도 질문', '빈칸형 창작 설계 공식', '작품 분석 사례', '핵심 연구 발견', '검수 기록']);
      assert.equal(await research.locator('details[open]').count(), 0);
      await button('예시').click();
      await research.locator('.blueprint-research-results').getByText('작품 분석 사례', { exact: true }).click();
      assert(await research.getByRole('cell', { name: '원피스 초기 단편', exact: true }).isVisible());
      await button('다음 단계 · 갈등의 씨앗').click();
      await research.getByRole('heading', { name: '02 — 갈등의 씨앗' }).waitFor();
      await button('이전 단계 · 일상 속 욕구').click();
      await research.getByRole('heading', { name: '01 — 일상 속 욕구' }).waitFor();
      await back();
      await stages.last().click();
      assert(await button('다음 단계').isDisabled());
      await back();
      await back();
      await button('창작 설계 공식').click();
      const count = research.getByRole('status');
      await count.getByText('150개 공식 기록').waitFor();
      const menu = research.getByRole('combobox', { name: '공식 분류' });
      for (const [group, records] of [['representative', 91], ['early', 35], ['additional', 24]]) {
        await menu.selectOption(group);
        assert.equal(await count.textContent(), records + '개 공식 기록');
      }
      const search = research.getByRole('searchbox');
      await search.fill('반응의 온도차형');
      assert.equal(await count.textContent(), '1개 공식 기록');
      const result = research.locator('details').filter({ hasText: '반응의 온도차형' });
      await result.locator('summary').click();
      const sentence = await result.locator('blockquote').textContent();
      await button('빈칸 문장 복사').click();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), sentence);
      await search.fill('그런 주인공에게 다시 반응한다');
      assert.equal(await count.textContent(), '1개 공식 기록');
      await search.fill('없는결과987');
      assert.equal(await count.textContent(), '검색 결과가 없습니다.');
      await back();
      await button('창작 나침반').click();
      await research.getByText('창작 출발점', { exact: true }).click();
      assert(await research.getByRole('cell', { name: '어떤 존재를 주인공으로 삼으면 재미있을까?' }).isVisible());
      await research.getByText('핵심 창작 원리 · 단계별 연구 발견', { exact: true }).click();
      await research.getByText('18 — 회복과 결말', { exact: true }).click();
      assert(await research.locator('details[open] .blueprint-research-content li').count() > 5);
      assert(await screen.locator('#blueprint-body').evaluate(node => node.scrollWidth === node.clientWidth));
      await back();
      await back();
      await back();
      await button('초단편').click();
      assert(await screen.getByRole('textbox', { name: '작품 제목' }).isVisible());
      assert.equal(await page.evaluate(() => Object.keys(localStorage)
        .filter(key => key.startsWith('narrative_blueprint_')).length), 0);
      if (width === 320) {
        await page.waitForFunction(() => !!navigator.serviceWorker.controller);
        await context.setOffline(true);
        await page.reload();
        await page.locator('#btn-story-blueprint').click();
        await button('장편 18단계').click();
        await button('18단계 서사 구조').click();
        await button('18단계 서사 구조').click();
        await stages.last().waitFor();
        assert.equal(await stages.count(), 18);
      }
      await context.close();
    }
    console.log('PASS 18 stages, 150 formula records, search and copy, compass, navigation, read-only storage, mobile and desktop.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
