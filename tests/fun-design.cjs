const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [320, 393, 1100]) {
      const context = await browser.newContext({ viewport: { width, height: 852 }, isMobile: width < 500,
        hasTouch: width < 500, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
      await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
      const button = name => page.getByRole('button', { name, exact: true });
      const tab = name => page.getByRole('tab', { name, exact: true });
      const panel = page.getByRole('tabpanel');
      const open = async () => {
        await page.locator('#btn-story-blueprint').click();
        assert.equal(await button('단편 7단계').count(), 0);
        await button('재미의 설계').click();
        await tab('핵심 원리').waitFor();
        assert.equal(await tab('핵심 원리').getAttribute('aria-selected'), 'true');
        assert.equal(await tab('핵심 원리').evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(218, 185, 117)');
        assert.equal(await tab('발상법').evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(32, 50, 77)');
      };
      await open();
      assert.equal(await panel.locator('.fun-principle summary').count(), 5);
      for (const disclosure of await panel.locator('summary').all()) {
        if (!await disclosure.evaluate(node => node.parentElement.open)) await disclosure.click();
        assert.equal(await disclosure.evaluate(node => node.parentElement.open), true);
      }
      assert(await panel.getByText('실패 가능성', { exact: true }).first().isVisible());
      assert(await panel.getByText('결과의 체감', { exact: true }).isVisible());

      await tab('발상법').click();
      const methodCards = panel.locator('.fun-cards button');
      assert.equal(await methodCards.count(), 7);
      assert.equal(await methodCards.first().evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(241, 244, 249)');
      for (const card of await methodCards.all()) {
        await card.click();
        assert(await panel.getByText('발상 질문', { exact: true }).isVisible());
        assert(await panel.getByText('구체적인 적용 방법', { exact: true }).isVisible());
      }
      await button('이질적 결합').click();
      await button('실전 설계에 반영').click();
      assert.equal(await tab('실전 설계').getAttribute('aria-selected'), 'true');
      assert.equal(await panel.getByRole('button', { name: '이질적 결합', exact: true }).getAttribute('aria-pressed'), 'true');

      await tab('재미 설계').click();
      const experienceCards = panel.locator('.fun-cards button');
      assert.equal(await experienceCards.count(), 12);
      for (const card of await experienceCards.all()) {
        await card.click();
        assert(await panel.getByText('대표적 발생 조건', { exact: true }).isVisible());
        assert(await panel.getByText('구체적인 장면 설계 방법', { exact: true }).isVisible());
      }
      await button('호기심').click();
      await button('핵심 독자 경험으로 선택').click();
      assert.equal(await button('호기심').getAttribute('aria-pressed'), 'true');
      const field = panel.getByLabel('작품의 핵심 발상', { exact: true });
      await field.fill('식당이 도서관처럼 조리법을 빌려준다.');
      await field.fill('식당이 도서관처럼 조리법을 빌려준다.\n손님이 사연을 발견한다.');
      await button('인물').click();
      await button('저장').click();
      await button('설계 내용 복사').click();
      const clipboard = await page.evaluate(() => navigator.clipboard.readText());
      assert(clipboard.includes('호기심') && clipboard.includes('이질적 결합') && clipboard.includes('식당이'));
      assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(key =>
        key.startsWith('narrative_blueprint_'))), []);

      await tab('작품 사례').click();
      const lists = panel.locator('.fun-cards');
      assert.equal(await lists.nth(0).locator('button').count(), 27);
      assert.equal(await lists.nth(1).locator('button').count(), 3);
      for (const card of await lists.nth(0).locator('button').all()) {
        await card.click();
        assert(await panel.getByText('가능한 재미·독자 경험', { exact: true }).isVisible());
      }
      await button('햇볕 한 칸 (4P, 힐링)').click();
      assert(await panel.getByText('발상 → 장면 → 결과', { exact: true }).isVisible());
      assert(await panel.evaluate(node => node.scrollWidth <= node.clientWidth));
      assert(await page.locator('#blueprint-body').evaluate(node => node.scrollWidth <= node.clientWidth));

      await page.reload();
      await open();
      await tab('실전 설계').click();
      assert.equal(await field.inputValue(), '식당이 도서관처럼 조리법을 빌려준다.\n손님이 사연을 발견한다.');
      assert.equal(await button('호기심').getAttribute('aria-pressed'), 'true');
      assert.equal(await button('인물').getAttribute('aria-pressed'), 'true');

      await button('서사 설계도 돌아가기').click();
      await button('단편 / 장편').click();
      await page.getByRole('textbox', { name: '작품 제목' }).fill('단편·장편 독립 확인');
      const domains = await page.evaluate(() => Object.keys(localStorage));
      assert(domains.includes('narrative_fun_design_draft_v1'));
      assert(domains.includes('narrative_blueprint_draft_v1:new:narrative-v3'));
      assert.deepEqual(errors, []);
      await context.close();
      console.log('PASS fun design tabs, all case cards, copy, save, reload, responsive layout and long blueprint:', width);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
