const { openLegacyShort } = require('./legacy-short-fixture.cjs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  const url = process.env.PERF_TEST_URL || 'http://127.0.0.1:8000';
  const phases = ['사전 설계', '도입', '계기', '전개', '전환', '위기', '클라이맥스', '결말'];
  try {
    for (const width of [320, 1100]) {
      const context = await browser.newContext({ viewport: { width, height: 852 },
        permissions: ['clipboard-read', 'clipboard-write'], hasTouch: width < 500, isMobile: width < 500 });
      const page = await context.newPage();
      await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
      await page.goto(url);
      const screen = page.locator('#screen-story-blueprint');
      const button = (name, root = screen) => root.getByRole('button', { name, exact: true });
      const field = name => screen.getByRole('textbox', { name, exact: true });
      const nav = screen.getByRole('navigation', { name: '단계별 이동' });
      const stage = name => button(name, nav).click();
      const body = screen.locator('#blueprint-body');
      const menu = async () => {
        await page.locator('#btn-story-blueprint').click();
        await button('장편 18단계').click();
      };
      const enter = async () => { await menu(); await button('18단계 설계도').click(); await nav.waitFor(); };

      await enter();
      assert.deepEqual(await nav.getByRole('button').allTextContents(), phases);
      assert.equal(await body.locator('.blueprint-edit-item').count(), 6);
      assert.equal(await screen.locator('.blueprint-progress-count').textContent(), '0/37');
      assert.equal(await screen.locator('.blueprint-total').textContent(), '총 45p');
      assert.deepEqual(await screen.getByRole('spinbutton').evaluateAll(nodes => nodes.map(input => +input.value)),
        [5, 5, 10, 5, 8, 7, 5]);
      await field('작품 제목').fill('V2 별도 작품');
      await field('핵심 발상').fill('사전 설계 전용');
      assert.equal(await screen.locator('.blueprint-progress-count').textContent(), '0/37');
      assert.match(await body.locator('.blueprint-v2-prelude-count').textContent(), /^1\/6/);

      await stage('도입');
      assert.equal(await body.locator('.blueprint-v2-substage > h4').count(), 2);
      const card = body.locator('#blueprint-item-S01-01');
      const artwork = card.locator('.blueprint-item-art img');
      await page.waitForFunction(() => document.querySelector('#blueprint-item-S01-01 img')?.naturalWidth > 0);
      const art = await artwork.boundingBox();
      assert.equal(art.width, art.height);
      const substage = body.locator('.blueprint-v2-substage > h4').first();
      assert.deepEqual(await substage.evaluate(node => {
        const style = getComputedStyle(node);
        const phase = node.closest('.blueprint-step').querySelector('.blueprint-step-intro h3');
        return [style.textAlign, parseFloat(style.marginTop) > 0, style.fontSize === getComputedStyle(phase).fontSize];
      }), ['center', true, true]);
      const picker = card.getByRole('combobox', { name: '현재 상태 공식 선택' });
      const blank = () => card.getByRole('textbox', { name: '현재 상태 공식 빈칸 1', exact: true });
      assert.equal(await card.locator('.narrative-inline-formula textarea').count(), 2);
      const lead = await card.locator('.narrative-inline-formula').evaluate(node => {
        const range = document.createRange();
        range.selectNodeContents(node.firstChild);
        const text = range.getBoundingClientRect();
        const blank = node.querySelector('.narrative-formula-blank').getBoundingClientRect();
        return { x: blank.left - text.left, line: Math.abs(blank.top + blank.height / 2 - text.top - text.height / 2) };
      });
      assert(lead.x > 0 && lead.line < 12, 'formula blank flows with the sentence');
      assert(!(await card.getByText('발상 후보', { exact: true }).isVisible()));
      await blank().fill('지도 수리공');
      await field('현재 상태 공식 빈칸 2').fill('낡은 지도를 복원');
      await field('현재 상태 추가 작성').fill('해 질 무렵에만 작업한다.');
      assert.equal(await screen.locator('.blueprint-progress-count').textContent(), '1/37');
      assert.deepEqual(await picker.locator('optgroup').evaluateAll(groups => groups.map(group => group.label)), ['창작 설계 공식']);
      const previous = button('현재 상태 이전 공식', card);
      const next = button('현재 상태 다음 공식', card);
      assert(await previous.isDisabled());
      assert((await picker.boundingBox()).x < (await previous.boundingBox()).x);
      await next.click();
      assert.equal(await picker.inputValue(), 'v2-0');
      assert.equal(await blank().inputValue(), '');
      await blank().fill('집으로 돌아가고');
      await previous.click();
      assert.equal(await blank().inputValue(), '지도 수리공');
      await next.click();
      assert.equal(await blank().inputValue(), '집으로 돌아가고');
      const dbFormula = await picker.locator('option[value^="db-"]').first().getAttribute('value');
      await picker.selectOption({ value: dbFormula });
      await blank().fill('DB 공식에 남긴 문장');
      await picker.selectOption({ value: 'base' });
      assert.equal(await blank().inputValue(), '지도 수리공');

      assert(await card.locator('select[aria-label$="기존 입력본 선택"]').isHidden());
      assert((await blank().boundingBox()).height < 30);
      const [writing, magnifier] = await Promise.all([
        field('현재 상태 추가 작성').boundingBox(), button('현재 상태 예시', card).boundingBox()
      ]);
      assert(writing.x + writing.width <= magnifier.x && Math.abs(writing.y - magnifier.y) < 1);
      await button('현재 상태 예시', card).click();
      assert(await body.locator('#blueprint-examples-S01-02').isHidden());
      assert(await card.getByText('발상 후보', { exact: true }).isVisible());
      assert.equal(await card.locator('details[open]').count(), 0);
      const cases = card.getByText('작품 사례', { exact: true });
      const example = card.getByRole('cell', { name: '원피스 초기 단편', exact: true });
      await cases.click();
      assert(await example.isVisible());
      assert.equal(await example.evaluate(node => getComputedStyle(node).webkitTapHighlightColor), 'rgba(0, 0, 0, 0)');
      await example.click();
      assert(await example.isHidden());
      await cases.click();
      await button('현재 상태 예시', card).click();
      await button('현재 상태 예시', card).click();
      assert.equal(await card.locator('details[open]').count(), 0);
      await button('현재 상태 예시', card).click();
      assert(!(await card.getByText('작품 사례', { exact: true }).isVisible()));
      await button('현재 상태 생략').click();
      assert(!(await blank().isVisible()));
      assert.equal(await screen.locator('.blueprint-progress-count').textContent(), '0/36');
      await button('현재 상태 생략').click();
      assert.equal(await blank().inputValue(), '지도 수리공');

      await button('전체 펼치기').click();
      assert.equal(await body.locator('.blueprint-v2-substage > h4').count(), 18);
      assert.equal(await body.locator('.blueprint-v2-formula').count(), 37);
      assert.equal(await body.locator('.blueprint-edit-item').count(), 43);
      assert.equal(await body.locator('.blueprint-item-art img').count(), 43);
      const legacyDbId = await body.evaluate(async node => {
        const { formulas } = await loadNarrativeResearch();
        const identity = ({ name, sentence }) => JSON.stringify([name, sentence]
          .map(text => text.normalize('NFC').trim().replace(/\s+/g, ' ').replace(/_{3,}/g, '___')));
        for (const group of NARRATIVE_V2_GROUPS.flat()) {
          const expected = new Set([...group.formulas, ...formulas.filter(formula =>
            formula.stages.includes(group.number) && /_{3,}/.test(formula.sentence))].map(identity));
          for (const item of group.items) {
            const picker = node.querySelector('#blueprint-item-' + item.id + ' .blueprint-v2-formula-controls select');
            const alternatives = [...picker.querySelectorAll('optgroup option')].map(option =>
              identity({ name: option.textContent, sentence: option.title }));
            if (picker.options[0].value !== 'base' || alternatives.length !== expected.size ||
                alternatives.some(formula => !expected.has(formula)) || new Set(alternatives).size !== expected.size) {
              throw new Error(item.id + ' formula options do not match the original data');
            }
          }
        }
        return 'db-' + formulas.findIndex(formula => formula.stages.includes('12') && formula.name === '실패의 창조적 전환형');
      });
      const deification = body.locator('#blueprint-item-S12-01 select').first();
      for (const label of ['실패의 창조적 전환형', '고유 자질 재발견형', '숨겨진 위상 공개형']) {
        assert.equal(await deification.locator('option').filter({ hasText: new RegExp('^' + label + '$') }).count(), 1);
      }
      await button('단계 접기').click();

      await button('설계도 확인').click();
      const reader = screen.locator('#blueprint-reader-dialog');
      assert(await reader.getByText(/지도 수리공이며 평소 낡은 지도를 복원하며 살아간다/).isVisible());
      assert(await reader.getByText(/해 질 무렵에만 작업한다/).isVisible());
      assert.deepEqual(await reader.locator('.blueprint-reader h4').first().evaluate(node => {
        const title = node.closest('dialog').querySelector('.blueprint-reader-title');
        const style = getComputedStyle(node);
        return [style.textAlign, style.fontWeight, style.fontFamily === getComputedStyle(title).fontFamily];
      }), ['center', '400', true]);
      await button('닫기', reader).click();
      const save = async action => {
        await button('저장 메뉴').click();
        await button('저장').click();
        await button(action).click();
      };
      await save('마크다운 복사');
      assert.match(await page.evaluate(() => navigator.clipboard.readText()), /지도 수리공이며 평소/);
      await save('다른 기기에 저장');
      const exported = await page.evaluate(() => navigator.clipboard.readText());
      const data = JSON.parse(exported).data;
      assert.equal(data.type, 'narrative-v2');
      assert.equal(data.formulaEntries['S01-01'].answers['v2-0'][0], '집으로 돌아가고');
      await page.reload();
      await enter();
      await stage('도입');
      assert.equal(await blank().inputValue(), '지도 수리공');
      await picker.selectOption({ value: 'v2-0' });
      assert.equal(await blank().inputValue(), '집으로 돌아가고');
      await picker.selectOption({ value: 'base' });
      const secondBlank = field('현재 상태 공식 빈칸 2');
      const initial = await blank().boundingBox();
      const initialCard = (await card.boundingBox()).height;
      const longValue = '지도수리공'.repeat(100) + '.\n두 번째 줄.\n';
      await blank().fill(longValue);
      await secondBlank.fill('기록을 복원한다. '.repeat(75));
      const assertExpanded = () => card.locator('.narrative-inline-formula').evaluate(node => {
        const blanks = [...node.querySelectorAll('textarea')];
        if (node.scrollWidth > node.clientWidth || blanks.some(blank =>
          blank.scrollHeight > blank.clientHeight + 1 || blank.scrollWidth > blank.clientWidth + 1 ||
          blank.getBoundingClientRect().height < 48)) return false;
        return true;
      });
      assert(await assertExpanded());
      assert((await blank().boundingBox()).width > initial.width);
      assert((await card.boundingBox()).height > initialCard);
      await page.setViewportSize({ width: width === 320 ? 852 : 800, height: width === 320 ? 320 : 852 });
      assert(await assertExpanded());
      await page.setViewportSize({ width, height: 852 });
      assert(await assertExpanded());
      await screen.locator('#blueprint-footer').getByRole('button', { name: '현재 설계도 보관함에 저장' }).click();
      await page.reload();
      await enter();
      await button('저장 메뉴').click();
      await button('보관함').click();
      await button('이어서 작성').click();
      await stage('도입');
      assert.equal(await blank().inputValue(), longValue);
      assert.equal(await secondBlank.inputValue(), '기록을 복원한다. '.repeat(75));
      assert(await assertExpanded());
      await blank().fill('지도 수리공');
      await secondBlank.fill('낡은 지도를 복원');
      const shortened = await blank().boundingBox();
      assert.equal(shortened.width, initial.width);
      assert.equal(shortened.height, initial.height);
      assert.equal((await card.boundingBox()).height, initialCard);

      if (width === 320) {
        await page.waitForFunction(() => !!navigator.serviceWorker.controller);
        await context.setOffline(true);
        await page.reload();
        await enter();
        await stage('도입');
        await blank().waitFor();
        await context.setOffline(false);
        const importContext = await browser.newContext();
        const receiver = await importContext.newPage();
        await receiver.goto(url);
        const b = name => receiver.locator('#screen-story-blueprint').getByRole('button', { name, exact: true });
        await receiver.locator('#btn-story-blueprint').click();
        await openLegacyShort(receiver);
        await b('저장 메뉴').click();
        await b('보관함').click();
        await b('데이터 불러오기').click();
        const legacy = JSON.parse(exported);
        legacy.data.formulaEntries['S12-01'] = {
          active: legacyDbId,
          answers: { 'v2-0': ['단계 공식 원본', '', '', ''], [legacyDbId]: ['DB 공식 원본', '', '', ''] }
        };
        await receiver.getByRole('textbox', { name: '붙여넣을 설계도 데이터' }).fill(JSON.stringify(legacy));
        await b('불러오기').click();
        await b('이어서 작성').click();
        await receiver.getByRole('navigation', { name: '단계별 이동' }).getByRole('button', { name: '도입', exact: true }).click();
        assert.equal(await receiver.getByRole('textbox', { name: '현재 상태 공식 빈칸 1' }).inputValue(), '지도 수리공');
        assert.equal(await receiver.getByRole('textbox', { name: '현재 상태 추가 작성' }).inputValue(), '해 질 무렵에만 작업한다.');
        await receiver.getByRole('combobox', { name: '현재 상태 공식 선택' }).selectOption({ value: dbFormula });
        assert.equal(await receiver.getByRole('textbox', { name: '현재 상태 공식 빈칸 1' }).inputValue(), 'DB 공식에 남긴 문장');
        await receiver.getByRole('navigation', { name: '단계별 이동' }).getByRole('button', { name: '위기', exact: true }).click();
        const stageTwelve = receiver.locator('#blueprint-item-S12-01');
        const legacyPicker = stageTwelve.getByRole('combobox', { name: '재발견 공식 선택' });
        const savedPicker = stageTwelve.getByRole('combobox', { name: '재발견 기존 입력본 선택' });
        const legacyBlank = stageTwelve.getByRole('textbox', { name: '재발견 공식 빈칸 1' });
        assert.equal(await legacyPicker.inputValue(), 'v2-0');
        assert.equal(await legacyBlank.inputValue(), 'DB 공식 원본');
        await savedPicker.selectOption('v2-0');
        assert.equal(await legacyBlank.inputValue(), '단계 공식 원본');
        await savedPicker.selectOption(legacyDbId);
        assert.equal(await legacyBlank.inputValue(), 'DB 공식 원본');
        await importContext.close();
      }
      await context.close();
      console.log('PASS V2 blueprint authoring, research, progress and persistence', width);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
