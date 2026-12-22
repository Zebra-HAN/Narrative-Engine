const { openLegacyShort } = require('./legacy-short-fixture.cjs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [320, 393, 1100]) {
      const page = await browser.newPage({ viewport: { width, height: 852 }, isMobile: width < 500,
        hasTouch: width < 500, serviceWorkers: 'block' });
      await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
      await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
      const button = (name, root = page) => root.getByRole('button', { name, exact: true });
      const editor = page.locator('.plot-workroom');
      const body = editor.getByLabel('작품 맥락 직접 입력', { exact: true });
      const target = editor.getByRole('textbox', { name: '대상', exact: true });
      const goal = editor.getByRole('textbox', { name: '세부 목표', exact: true });
      const group = name => editor.getByRole('group', { name, exact: true });
      const pick = (name, value) => button(value, group(name)).click();
      const confirm = page.getByRole('dialog', { name: '기존 문장을 변경하시겠습니까?' });
      const openBoard = async () => {
        await page.locator('#btn-story-blueprint').click();
        await openLegacyShort(page);
        await button('서사 보드 미니맵').click();
        await button('서사 보드 열기').click();
      };
      const openWant = () => button('구체적 목표 · Want 내용 편집').click();
      const savedWant = () => page.evaluate(() => {
        const key = Object.keys(localStorage).find(name => name.startsWith('narrative_blueprint_draft_v1:'));
        return JSON.parse(localStorage.getItem(key)).board.blocks.find(block => block.plotRole === 'want');
      });
      await openBoard();
      assert.deepEqual(await page.evaluate(() => {
        const { want } = PLOT_STRUCTURE_V1;
        const goals = want.flatMap(row => Object.values(row.goals));
        return [want.length, want.filter(row => !row.status).length, goals.length, goals.flat().length];
      }), [73, 72, 249, 739]);

      const oldBody = '원하는 맛 먹기 · 아이스크림';
      const oldPlot = { id: 'W10-01', name: '먹기', subtype: '원하는 맛 먹기', target: '아이스크림', targetSource: 'choice',
        generatedBody: oldBody, criterion: '지정한 요리를 맛본다' };
      await page.evaluate(({ oldBody, oldPlot }) => {
        const key = Object.keys(localStorage).find(name => name.startsWith('narrative_blueprint_draft_v1:'));
        const project = JSON.parse(localStorage.getItem(key));
        const want = project.board.blocks.find(block => block.plotRole === 'want');
        Object.assign(want, { body: oldBody, plot: oldPlot });
        localStorage.setItem(key, JSON.stringify(project));
      }, { oldBody, oldPlot });
      await page.reload();
      await openBoard();
      await openWant();
      assert.equal(await body.inputValue(), oldBody);
      assert.equal(await target.count(), 0);
      assert.equal(await editor.getByRole('textbox', { name: '달성 기준', exact: true }).count(), 0);
      assert.equal(await goal.inputValue(), oldPlot.subtype);
      await button('블록에 적용', editor).click();
      assert.deepEqual((await savedWant()).plot, oldPlot);
      await openWant();
      const categories = editor.getByRole('navigation', { name: '분류' });
      const names = await categories.getByRole('button').allTextContents();
      assert.equal(names.length, 10);
      assert.equal(await categories.locator('.plot-category-heading').count(), 5);
      const labels = [];
      for (const name of names) {
        await button(name, categories).click();
        const cards = group('대표 항목');
        labels.push(...await cards.getByRole('button').allTextContents());
        assert(await cards.locator('button').evaluateAll(nodes =>
          nodes.every(node => node.querySelector('svg') && node.scrollWidth <= node.clientWidth + 1 &&
            node.scrollHeight <= node.clientHeight + 1)));
        assert(await editor.locator('.plot-options-pane').evaluate(node => node.scrollWidth <= node.clientWidth));
      }
      assert.equal(labels.length, 72);
      assert.equal(new Set(labels).size, 72);
      assert(!labels.includes('붙잡기·포획하기'));
      assert.equal(await editor.getByLabel('메뉴 검색').count(), 0);
      assert.equal(await editor.locator('.plot-selection-summary .plot-node').count(), 2);
      await button('일상·경험', categories).click();
      await pick('대표 항목', '쉬기·잠자기');
      assert.equal(await body.inputValue(), '쉬기·잠자기');
      await pick('대표 항목', '먹기');
      assert.equal(await body.inputValue(), '먹기');
      await pick('세부 목표', '원하는 맛 먹기');
      assert.equal(await body.inputValue(), '원하는 맛 먹기');
      const targets = '대상 후보 (선택)';
      assert.deepEqual(await group(targets).getByRole('button').allTextContents(), ['좋아하는 음식', '간식', '제철 음식', '특별한 요리']);
      await pick(targets, '제철 음식');
      assert.equal(await body.inputValue(), '원하는 맛 먹기 · 제철 음식');
      await button('대상 후보 (선택) 선택 해제', editor).click();
      assert.equal(await goal.inputValue(), '원하는 맛 먹기');
      assert.equal(await body.inputValue(), '원하는 맛 먹기');
      await pick(targets, '제철 음식');
      await pick('세부 목표', '끼니 먹기');
      assert.equal(await body.inputValue(), '끼니 먹기');
      assert.deepEqual(await group(targets).getByRole('button').allTextContents(), ['아침', '점심', '저녁']);
      assert.equal(await editor.getByLabel('방향', { exact: true }).count(), 0);
      const fake = editor.locator('.plot-case').filter({ hasText: '가상 발상' }).first();
      if (await fake.count()) {
        assert.notEqual(await fake.getAttribute('role'), 'button');
        await editor.locator('.plot-case-disclosure summary').click();
        await fake.click();
        assert.equal(await body.inputValue(), '끼니 먹기');
      }
      await button('블록에 적용', editor).click();
      assert((await confirm.textContent()).includes(oldBody));
      await button('취소', confirm).click();
      assert.equal((await savedWant()).body, oldBody);
      await button('블록에 적용', editor).click();
      await button('변경', confirm).click();
      const auto = (await savedWant());
      assert.equal(await button('구체적 목표 · Want 내용 편집').textContent(), '끼니 먹기');
      assert.equal(auto.body, '끼니 먹기');
      assert.equal(auto.plot.generatedBody, '끼니 먹기');
      assert.equal(auto.plot.target, undefined);
      await openWant();
      assert.equal(await body.inputValue(), '끼니 먹기');
      await button('성취·성장', categories).click();
      await pick('대표 항목', '배우기·익히기');
      await pick('세부 목표', '혼자 해낼 수준까지 숙달하기');
      assert.equal(await body.inputValue(), '혼자 해낼 수준까지 숙달하기');
      await button('일상·경험', categories).click();
      await pick('대표 항목', '수행하기');
      await pick('세부 목표', '산책하기');
      assert.equal(await body.inputValue(), '산책하기');
      assert.equal(await group(targets).count(), 0);
      await button('이동·이탈', categories).click();
      await pick('대표 항목', '도착하기·들어가기');
      await pick('세부 목표', '교통편에 탑승하기');
      await pick(targets, '마지막 교통편');
      assert.equal(await body.inputValue(), '교통편에 탑승하기 · 마지막 교통편');
      // Viewing another category and selecting a goal never save without Apply.
      assert.equal((await savedWant()).body, '끼니 먹기');

      await button('관계·교류', categories).click();
      await pick('대표 항목', '관계의 거리 정하기');
      await pick('세부 목표', '관계를 유지하며 거리 두기');
      await pick(targets, '친구');
      assert.equal(await body.inputValue(), '관계를 유지하며 거리 두기 · 친구');
      const newBody = '친구와 관계를 유지하면서 거리를 둔다.';
      await body.fill(newBody);
      await button('블록에 적용', editor).click();
      assert((await confirm.textContent()).includes('끼니 먹기'));
      assert((await confirm.textContent()).includes(newBody));
      await button('취소', confirm).click();
      assert.equal((await savedWant()).plot.id, 'W10-01');
      await button('블록에 적용', editor).click();
      await button('변경', confirm).click();
      await page.reload();
      await openBoard();
      await openWant();
      assert.equal(await body.inputValue(), newBody);
      assert.equal((await savedWant()).plot.id, 'W06-09');
      assert.equal(await button('관계를 유지하며 거리 두기', group('세부 목표')).getAttribute('aria-pressed'), 'true');
      assert.equal(await button('친구', group(targets)).getAttribute('aria-pressed'), 'true');
      console.log('PASS Want menu counts, both selection paths, legacy and new saves, overwrite confirmation:', width);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
