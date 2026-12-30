const { openLegacyShort } = require('./legacy-short-fixture.cjs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [320, 1100]) {
      const context = await browser.newContext({ viewport: { width, height: 850 },
        permissions: ['clipboard-read', 'clipboard-write'], isMobile: width < 500, hasTouch: width < 500 });
      const page = await context.newPage();
      await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
      await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
      const screen = page.locator('#screen-story-blueprint');
      const button = (name, root = screen) => root.getByRole('button', { name, exact: true });
      const stage = name => button(name, screen.getByRole('navigation', { name: '단계별 이동' })).click();
      const title = screen.getByRole('textbox', { name: '작품 제목' });
      const back = () => screen.locator('#blueprint-back').click();
      const enterMenu = async () => {
        await page.locator('#btn-story-blueprint').click();
      };
      await enterMenu();
      await button('장편 18단계').click();
      await button('18단계 설계도').click();
      await title.fill('기존 버전 초안');
      await stage('도입');
      const first = screen.locator('#blueprint-item-S01-01');
      const blank = first.getByRole('textbox', { name: '현재 상태 공식 빈칸 1', exact: true });
      await blank.fill('기존 입력');
      await button('현재 설계도 보관함에 저장').click();
      await title.fill('기존 보관본 편집');
      await back();
      await back();

      await button('단편 / 장편').click();
      assert.equal(await title.inputValue(), '');
      await title.fill('업그레이드 초안');
      const setup = screen.locator('#blueprint-item-concept');
      const setupBlank = setup.getByRole('textbox', { name: '핵심 발상 공식 빈칸 1' });
      const setupFree = setup.getByRole('textbox', { name: '핵심 발상 추가 작성' });
      assert.equal(await setupBlank.getAttribute('placeholder'), '이야기가 펼쳐질 곳이나 상황');
      assert.equal(await setup.locator('.blueprint-v2-formula-controls').count(), 0);
      const feather = screen.locator('.blueprint-prelude-feather');
      assert.equal(await feather.evaluate(node => getComputedStyle(node).stroke), 'rgb(235, 214, 154)');
      assert.equal(await screen.locator('#blueprint-body').evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(73, 103, 127)');
      assert.equal(await setup.evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(208, 223, 235)');
      const compareProtectedStyles = async () => assert(await page.evaluate(() => {
        const view = document.getElementById('blueprint-view');
        const read = () => Array.from(document.querySelectorAll(
          '#blueprint-status, #blueprint-footer, #blueprint-footer .blueprint-steps-nav button, .narrative-formula-blank, .blueprint-item-input-row textarea'
        )).map(node => {
          const { background, color, borderColor, fontSize } = getComputedStyle(node);
          return [background, color, borderColor, fontSize];
        });
        const styled = read();
        view.removeAttribute('data-blueprint-paper');
        const baseline = read();
        view.setAttribute('data-blueprint-paper', '');
        return JSON.stringify(styled) === JSON.stringify(baseline);
      }));
      await compareProtectedStyles();
      await setupFree.fill('기존 자유 메모');
      await setupBlank.fill('작은 항구');
      assert.equal(await screen.locator('.blueprint-progress-count').textContent(), '0/37');
      await button('핵심 발상 예시', setup).click();
      const setupUsage = setup.locator('.blueprint-formula-usage-panel');
      assert.equal(await setupUsage.locator('.blueprint-formula-case').count(), 21);
      await button('작품별', setupUsage).click();
      await button('모험·도전', setupUsage).click();
      const romance = setupUsage.locator('section').filter({ has: page.getByRole('heading', { name: 'ROMANCE DAWN' }) });
      await romance.locator('button').click();
      const setupReader = screen.locator('#blueprint-reader-dialog');
      assert.equal(await setupReader.locator('.blueprint-reader > h3').first().textContent(), '사전 설계');
      assert.equal(await setupReader.locator('.is-work-reader-highlighted').getAttribute('data-item'), 'concept');
      assert.equal(await setupReader.locator('.blueprint-work-reader-item').count(), 43);
      await button('닫기', setupReader).click();
      await button('공식별', setupUsage).click();
      await button('설계도 확인').click();
      const ownReader = setupReader.locator('.blueprint-reader-text').first();
      assert.match(await ownReader.textContent(), /작은 항구에서 ___\n\n기존 자유 메모/);
      await button('닫기', setupReader).click();
      await stage('도입');
      assert.equal(await blank.getAttribute('placeholder'), '어떤 인물이');
      assert.equal(await screen.locator('#blueprint-body').evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(197, 207, 217)');
      assert.equal(await first.locator('.blueprint-v2-formula-controls').count(), 1);
      await compareProtectedStyles();
      await blank.focus();
      assert.deepEqual(await blank.evaluate(node => {
        const style = getComputedStyle(node);
        return [style.outlineWidth, style.zIndex];
      }), ['2px', '1']);
      await blank.blur();
      await button('전체 펼치기').click();
      const phases = await screen.locator('.blueprint-step[data-phase-accent]').evaluateAll(nodes => nodes.map(node => ({
        color: node.style.getPropertyValue('--phase-color'),
        line: getComputedStyle(node.querySelector('.blueprint-step-intro h3')).backgroundImage,
        decoration: getComputedStyle(node.querySelector('.blueprint-step-intro h3'), '::before').content,
        badge: getComputedStyle(node.querySelector('.blueprint-substage-number')).backgroundImage,
        card: getComputedStyle(node.querySelector('.blueprint-edit-item')).backgroundColor,
        border: getComputedStyle(node.querySelector('.blueprint-edit-item')).borderTopColor
      })));
      assert.equal(new Set(phases.map(phase => phase.color)).size, 7);
      assert(phases.every(phase => phase.line.startsWith('linear-gradient') && phase.badge.startsWith('linear-gradient') &&
        phase.decoration === 'none' && phase.card === 'rgb(225, 231, 238)' && phase.border === 'rgba(0, 0, 0, 0)'));
      const headings = await screen.locator('.blueprint-v2-substage > h4').allTextContents();
      assert.equal(headings.length, 18);
      headings.forEach((text, index) => assert.match(text, new RegExp('^' + String(index + 1).padStart(2, '0') + ' [^·・]')));
      await button('단계 접기').click();
      assert.equal(await blank.inputValue(), '');
      assert.equal(await screen.locator('.blueprint-progress-count').textContent(), '0/37');
      await button('현재 상태 예시', first).click();
      const usage = first.locator('details').first();
      assert.equal(await usage.locator('summary').textContent(), '공식 활용 사례');
      assert.equal(await usage.getAttribute('open'), '');
      const allCases = button('전체', usage);
      assert.equal(await allCases.getAttribute('aria-pressed'), 'true');
      const applied = usage.locator('.blueprint-formula-case strong');
      assert.deepEqual((await applied.allTextContents()).slice(0, 2), ['족장의 아들 히컵이', '대장간에서 일한다']);
      const names = usage.locator('h5');
      const formulaNames = await names.allTextContents();
      assert.equal(formulaNames[0], '기본 공식');
      assert(formulaNames.includes('욕망과 현실형'));
      assert.equal(await usage.getByText('연구 자료를 바탕으로 한 대입 예시', { exact: true }).count(), 0);
      const more = first.locator('details').filter({ has: page.locator('summary', { hasText: /^예시 더보기$/ }) }).first();
      assert.equal(await more.getAttribute('open'), null);
      await more.locator(':scope > summary').click();
      assert(await more.getByText('발상 후보', { exact: true }).isVisible());
      assert.equal(await more.locator('details[open]').count(), 0);

      await button('현재 상태 다음 공식', first).click();
      assert.equal(await blank.getAttribute('placeholder'), '새로운 세계를 탐험');
      assert.deepEqual(await names.allTextContents(), formulaNames);
      const genre = button('관계·감정', usage);
      const filters = usage.getByRole('group', { name: '작품 대표 분류' });
      assert.deepEqual(await filters.getByRole('button').allTextContents(),
        ['전체', '모험·도전', '대결·위기', '관계·감정', '일상·소동', '추리·미스터리', '공포·긴장']);
      assert(await button('추리·미스터리', usage).isEnabled());
      assert(await button('공포·긴장', usage).isEnabled());
      const formulaView = button('공식별', usage);
      const workView = button('작품별', usage);
      const sentences = usage.locator('.blueprint-formula-case .blueprint-formula-sentence');
      const allSentences = (await sentences.allTextContents()).sort();
      await workView.click();
      assert.equal(await usage.getAttribute('open'), '');
      assert((await names.allTextContents()).includes('스케일 아웃'));
      assert.deepEqual((await sentences.allTextContents()).sort(), allSentences);
      const story = screen.locator('#blueprint-reader-dialog');
      const workCard = usage.locator('.blueprint-formula-case').first();
      const workspace = screen.locator('#blueprint-body');
      await workCard.scrollIntoViewIfNeeded();
      const scroll = await workspace.evaluate(node => node.scrollTop);
      await workCard.click();
      await story.waitFor({ state: 'visible' });
      assert.equal(await story.locator('.blueprint-reader-title').textContent(), '드래곤 길들이기');
      assert.equal(await story.locator('.blueprint-reader > h3').count(), 8);
      assert.equal(await story.locator('.blueprint-reader > h4').count(), 18);
      assert.equal(await story.locator('.blueprint-work-reader-item').count(), 43);
      const selectedItem = story.locator('.is-work-reader-highlighted');
      assert.equal(await selectedItem.getAttribute('data-item'), 'S01-01');
      assert(await selectedItem.getByText('족장의 아들 히컵이', { exact: true }).isVisible());
      assert.equal(await story.locator('.blueprint-work-reader-item .blueprint-formula-sentence').count() >= 37, true);
      assert.equal(await story.locator('.blueprint-work-reader-note').count(), 0);
      assert.equal(await story.getByText('원본 내용 없음', { exact: true }).count(), 0);
      assert.equal(await story.getByText('미등록', { exact: true }).count(), 0);
      await button('닫기', story).click();
      assert.equal(await workView.getAttribute('aria-pressed'), 'true');
      assert.equal(await allCases.getAttribute('aria-pressed'), 'true');
      assert.equal(await workspace.evaluate(node => node.scrollTop), scroll);
      await formulaView.click();
      await button('모험·도전', usage).click();
      await usage.getByRole('button', { name: /ROMANCE DAWN/ }).first().click();
      assert.equal(await story.locator('.blueprint-reader-title').textContent(), 'ROMANCE DAWN');
      assert.equal(await story.locator('.blueprint-work-reader-item').count(), 43);
      assert.equal(await story.locator('.blueprint-work-reader-item .blueprint-formula-sentence').count(), 43);
      assert.equal(await story.locator('.is-work-reader-highlighted').getAttribute('data-item'), 'S01-01');
      assert.equal(await story.getByText('원본 내용 없음', { exact: true }).count(), 0);
      await button('닫기', story).click();
      await workView.click();
      assert((await names.allTextContents()).includes('ROMANCE DAWN'));
      assert(!(await names.allTextContents()).includes('원피스 초기 단편'));
      await formulaView.click();
      await button('대결·위기', usage).click();
      await usage.getByRole('button', { name: /캐스트 어웨이/ }).first().click();
      assert.equal(await story.locator('.blueprint-reader-title').textContent(), '캐스트 어웨이');
      assert.equal(await story.getByText('원본 내용 없음', { exact: true }).count(), 0);
      await button('닫기', story).click();
      await genre.click();
      assert((await applied.allTextContents()).includes('비일상을 경험'));
      await workView.click();
      assert.equal(await genre.getAttribute('aria-pressed'), 'true');
      assert((await names.allTextContents()).includes('스케일 아웃'));
      await formulaView.click();
      await genre.click();
      assert(await applied.first().isHidden());
      assert.equal(await usage.getAttribute('open'), '');
      assert.equal(await more.getAttribute('open'), '');
      await allCases.click();
      assert.deepEqual(await names.allTextContents(), formulaNames);
      await allCases.click();
      assert(await applied.first().isHidden());
      await button('현재 상태 예시', first).click();
      await button('현재 상태 예시', first).click();
      assert.equal(await allCases.getAttribute('aria-pressed'), 'true');
      assert.equal(await more.getAttribute('open'), null);
      await usage.locator('summary').click();
      assert(await workView.isHidden());
      await usage.locator('summary').click();
      await workView.click();
      await blank.fill('새로운 동료를 만나');
      await button('현재 상태 이전 공식', first).click();
      assert.equal(await blank.inputValue(), '');
      assert.equal(await screen.locator('.blueprint-progress-count').textContent(), '0/37');
      await blank.fill('수습 항해사');
      assert.equal(await screen.locator('.blueprint-progress-count').textContent(), '1/37');

      await button('현재 설계도 보관함에 저장').click();
      await button('저장 메뉴').click();
      await button('저장').click();
      await button('다른 기기에 저장').click();
      const transfer = await page.evaluate(() => navigator.clipboard.readText());
      assert.equal(JSON.parse(transfer).data.type, 'narrative-v3');
      assert.deepEqual(JSON.parse(transfer).data.formulaEntries.concept.answers['base-revised'], ['작은 항구', '']);
      assert.equal(JSON.parse(transfer).data.values.concept, '기존 자유 메모');
      assert(!transfer.includes('이야기가 펼쳐질 곳이나 상황'));
      assert(!transfer.includes('어떤 인물이'));
      assert(!transfer.includes('기존 입력'));
      await button('저장 메뉴').click();
      await button('보관함').click();
      const archive = screen.locator('#blueprint-archive-dialog');
      assert(await archive.getByText('업그레이드 초안', { exact: true }).isVisible());
      assert.equal(await archive.getByText('기존 버전 초안', { exact: true }).count(), 0);
      await button('닫기', archive).click();

      const totals = await page.evaluate(() => {
        const { formulas, stages, base } = NARRATIVE_UPGRADE_FORMULAS;
        const each = Object.values(formulas);
        const valid = each.every(formula => {
          const slots = formula.sentence.match(/___/g).length;
          return slots === formula.hints.length && formula.hints.every(Boolean) &&
            formula.cases.every(example => example.values.length === slots && example.values.every(Boolean));
        });
        return [Object.keys(stages).length, Object.keys(base).length, each.length, valid];
      });
      assert.deepEqual(totals, [18, 37, 184, true]);
      const reviewedTotals = await page.evaluate(() => {
        const review = NARRATIVE_SHORT_LONG_REVIEW;
        const works = new Map();
        let base = 0;
        let additional = 0;
        for (const [id, item] of Object.entries(review.items)) {
          base += item.base.cases.length;
          for (const formula of [item.base, ...item.additional]) {
            const parts = formula.sentence.split('___');
            if (parts.length !== formula.hints.length + 1) throw new Error(id);
            for (const example of formula.cases) {
              if (example.values.length !== formula.hints.length) throw new Error(id);
              if (formula !== item.base) additional++;
              if (!works.has(example.work)) works.set(example.work, narrativeV2Fields.workExamples(example.work));
              const found = works.get(example.work).items.get(id).filter(entry =>
                entry.sentence === formula.sentence && JSON.stringify(entry.values) === JSON.stringify(example.values)
                && entry.note === example.note);
              if (found.length !== 1) throw new Error(example.work + ' ' + id + ' ' + found.length);
            }
          }
        }
        const legacy = { 'S01-01': { active: 'base', answers: { base: ['견습 기사', '순찰'] } } };
        const entry = { type: 'narrative-v3', formulaEntries: legacy };
        const item = NARRATIVE_V2_GROUPS[0][0].items[0];
        return [works.size, base, additional, narrativeV2Fields.valid(legacy, entry.type),
          narrativeV2Fields.writtenText(entry, item, '')];
      });
      assert.deepEqual(reviewedTotals, [21, 737, 36, true, '주인공은 견습 기사이며 평소 순찰하며 살아간다.']);
      await page.reload();
      await enterMenu();
      await button('장편 18단계').click();
      await button('18단계 설계도').click();
      assert.equal(await title.inputValue(), '');
      await button('저장 메뉴').click();
      await button('보관함').click();
      assert(await archive.getByText('기존 버전 초안', { exact: true }).isVisible());
      assert.equal(await archive.getByText('업그레이드 초안', { exact: true }).count(), 0);
      await button('닫기', archive).click();
      await back();
      await back();

      await button('단편 / 장편').click();
      await button('저장 메뉴').click();
      await button('보관함').click();
      await button('이어서 작성', archive).click();
      assert.equal(await setupBlank.inputValue(), '작은 항구');
      assert.equal(await setupFree.inputValue(), '기존 자유 메모');
      await stage('도입');
      assert.equal(await blank.inputValue(), '수습 항해사');
      await button('현재 상태 예시', first).click();
      assert.equal(await workView.getAttribute('aria-pressed'), 'true');
      assert.equal(await allCases.getAttribute('aria-pressed'), 'true');
      await button('현재 상태 다음 공식', first).click();
      assert.equal(await blank.inputValue(), '새로운 동료를 만나');
      if (width === 320) {
        const receiver = await browser.newPage();
        await receiver.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
        await receiver.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
        const receiverScreen = receiver.locator('#screen-story-blueprint');
        const receiveButton = name => receiverScreen.getByRole('button', { name, exact: true }).click();
        await receiver.locator('#btn-story-blueprint').click();
        await openLegacyShort(receiver);
        await receiveButton('저장 메뉴');
        await receiveButton('보관함');
        await receiveButton('데이터 불러오기');
        await receiverScreen.getByRole('textbox', { name: '붙여넣을 설계도 데이터' }).fill(transfer);
        await receiveButton('불러오기');
        await receiveButton('이어서 작성');
        await button('도입', receiverScreen.getByRole('navigation', { name: '단계별 이동' })).click();
        assert.equal(await receiverScreen.getByRole('textbox', { name: '현재 상태 공식 빈칸 1', exact: true }).inputValue(), '수습 항해사');
        await receiver.close();
      }
      await context.close();
      console.log('PASS revised formulas, examples, hints, progress and version isolation:', width);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
