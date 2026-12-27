const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [320, 393, 1100]) {
      const mobile = width < 500;
      const page = await browser.newPage({ viewport: { width, height: width === 320 ? 568 : 852 },
        isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
      page.setDefaultTimeout(10000);
      await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
      await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
      const dialog = page.getByRole('dialog', { name: '서사 보드', exact: true });
      const button = (name, root = page) => root.getByRole('button', { name, exact: true });
      const read = () => page.evaluate(() => {
        const key = Object.keys(localStorage).find(name => name.startsWith('narrative_blueprint_draft_v1:'));
        const { board } = JSON.parse(localStorage.getItem(key));
        assertValid(board);
        return board;
        function assertValid(value) {
          if (!narrativeBoard.isValid(value)) throw new Error('Invalid persisted board');
        }
      });
      const openBlueprint = async () => {
        await page.locator('#btn-story-blueprint').click();
        await button('단편 / 장편').click();
        await button('서사 보드 미니맵').click();
      };
      const mini = button('서사 보드 열기');
      const add = button('블록 추가', dialog);
      const remove = button('블록 삭제', dialog);
      const undo = button('실행 취소', dialog);
      const redo = button('다시 실행', dialog);
      const reset = button('초기화', dialog);
      const rows = () => dialog.locator('.narrative-board-row').evaluateAll(nodes =>
        nodes.map(row => [...row.querySelectorAll('.narrative-board-block-title')].map(card => card.textContent)));
      const baseRows = [['도입', '근본적 욕구 · Need'], ['계기', '구체적 목표 · Want'], ['전개'], ['전환'], ['위기'], ['클라이맥스', '대가·손실'], ['결말', '보상']];
      await openBlueprint();
      const dots = await page.locator('.blueprint-status-dot').evaluateAll(nodes => nodes.map(node => ({
        x: node.getBoundingClientRect().x, color: getComputedStyle(node, '::before').backgroundColor
      })));
      assert.equal(dots.length, 3);
      assert.deepEqual(dots.map(dot => dot.color), ['rgb(81, 100, 119)', 'rgb(239, 209, 138)', 'rgb(81, 100, 119)']);
      assert(dots[1].x - dots[0].x <= 18 && dots[2].x - dots[1].x <= 18);
      if (mobile) {
        const cdp = await page.context().newCDPSession(page);
        const statusPanel = page.locator('#blueprint-status');
        const main = page.locator('#blueprint-status-main');
        const edge = await statusPanel.boundingBox();
        const panel = await main.boundingBox();
        async function edgeSwipe(left) {
          const x = Math.round(left ? edge.x + edge.width - 3 : edge.x + 3);
          const y = Math.round(panel.y + panel.height / 2);
          const dx = left ? -Math.min(160, width / 2) : Math.min(160, width / 2);
          await cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x,y}]});
          for (let step = 1; step <= 8; step++) {
            await cdp.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:x+dx*step/8,y}]});
          }
          await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
        }
        async function expectPage(index) {
          await page.waitForFunction(index => {
            const status = document.querySelector('#blueprint-status');
            const main = document.querySelector('#blueprint-status-main');
            const active = [...main.children].filter(node => !node.inert);
            if (active.length !== 1) return false;
            return status.scrollLeft === 0 && status.scrollWidth <= status.clientWidth + 1 &&
              main.scrollLeft === 0 && document.querySelectorAll('.blueprint-status-dot[aria-pressed="true"]').length === 1 &&
              document.querySelectorAll('.blueprint-status-dot')[index].getAttribute('aria-pressed') === 'true' &&
              Math.abs(active[0].getBoundingClientRect().left - main.getBoundingClientRect().left) < 1;
          }, index);
        }
        await expectPage(1);
        await edgeSwipe(true); await expectPage(2);
        await edgeSwipe(true); await expectPage(2);
        await edgeSwipe(false); await expectPage(1);
        await edgeSwipe(false); await expectPage(0);
        await edgeSwipe(false); await expectPage(0);
        await button('서사 보드 미니맵').click(); await expectPage(1);
        await cdp.detach();
      }
      await mini.click();
      assert.deepEqual(await rows(), baseRows);
      assert(await undo.isDisabled() && await redo.isDisabled() && await remove.isDisabled());
      assert(await button('추가 블록 숨기기', dialog).isDisabled());
      const cards = dialog.locator('.narrative-board-block');
      const cardSizes = () => cards.evaluateAll(nodes => nodes.map(node => [node.offsetWidth, node.offsetHeight]));
      const sizes = await cardSizes();
      const bodies = dialog.locator('.narrative-board-block-body');
      assert((await bodies.allTextContents()).every(text => text === ''));
      assert(sizes.every(([w, h]) => w > 0 && h >= 50));
      assert(sizes[4][0] > sizes[0][0] + sizes[1][0]);
      assert.equal(await cards.first().evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(27, 44, 62)');
      assert(await dialog.locator('.narrative-board-viewport').evaluate(node => node.scrollWidth === node.clientWidth));
      const timeline = dialog.locator('.narrative-board-timeline');
      assert(await dialog.evaluate(node => {
        const rect = node.getBoundingClientRect(), viewport = node.querySelector('.narrative-board-viewport');
        const timeline = viewport.firstElementChild, style = getComputedStyle(timeline);
        return rect.top >= 0 && rect.bottom <= innerHeight + 1 &&
          Math.abs(rect.top + rect.bottom - innerHeight) < 3 &&
          parseFloat(style.paddingTop) >= 12 && parseFloat(style.paddingBottom) >= 12 &&
          getComputedStyle(viewport).backgroundColor === 'rgb(51, 75, 97)';
      }));
      // Even the untouched seven-stage template can scroll in both directions
      // far enough to center the first and last rows. No extra blocks needed.
      assert(await dialog.locator('.narrative-board-viewport').evaluate(node => {
        const timeline = node.firstElementChild, first = timeline.firstElementChild, last = timeline.lastElementChild;
        const initial = node.scrollTop, rect = node.getBoundingClientRect();
        const center = (rect.top + rect.bottom) / 2;
        const canCenter = row => {
          const r = row.getBoundingClientRect();
          node.scrollTop += (r.top + r.bottom) / 2 - center;
          const after = row.getBoundingClientRect();
          return Math.abs((after.top + after.bottom) / 2 - center) <= 2;
        };
        const enough = node.scrollHeight > node.clientHeight && initial > 0 &&
          Math.abs(first.getBoundingClientRect().top - rect.top - Math.max(10, (rect.height - (last.getBoundingClientRect().bottom - first.getBoundingClientRect().top)) / 2)) <= 2;
        const firstCentered = canCenter(first), lastCentered = canCenter(last);
        node.scrollTop = initial;
        return enough && firstCentered && lastCentered;
      }));
      const expanded = () => timeline.evaluate(node => node.classList.contains('has-extras'));
      const miniCards = mini.locator('foreignObject');
      const axis = () => mini.locator('.narrative-board-mini-axis').evaluate(node => node.getBBox().y);
      const miniGeometry = () => miniCards.evaluateAll(nodes => nodes.map(node => ({
        title: node.querySelector('.narrative-board-mini-title').textContent,
        lane: node.dataset.lane ?? node.getAttribute('data-lane'),
        x: Number(node.getAttribute('x')), y: Number(node.getAttribute('y')),
        w: Number(node.getAttribute('width')), h: Number(node.getAttribute('height'))
      })));
      const baseAxis = await axis();
      const baseGeometry = await miniGeometry();
      assert(!await expanded());
      assert.equal(baseGeometry.length, 11);
      assert(baseGeometry.every(card => card.w / card.h >= 1));
      const miniHeight = await mini.locator('svg').evaluate(node => node.viewBox.baseVal.height);
      assert(Math.abs(Math.min(...baseGeometry.map(card => card.y)) + baseAxis - miniHeight) < .01);
      const mainColumns = cards => cards.filter(card => card.lane !== 'extra').map(card => [card.title, card.x, card.w]);
      assert.equal(await mini.locator('[data-relation="companion"]').count(), 4);
      assert.equal(await mini.locator('[data-relation="stage"]').count(), 7);
      assert.equal(await mini.locator('[data-relation="extra"]').count(), 0);
      assert(await timeline.evaluate(node => {
        const [stage, companion] = node.firstElementChild.querySelectorAll('.narrative-board-block');
        const rail = node.firstElementChild.querySelector('.narrative-board-rail');
        const stem = node.firstElementChild.querySelector('.narrative-board-companion-link');
        const a = stage.getBoundingClientRect(), b = companion.getBoundingClientRect(), c = stem.getBoundingClientRect();
        return getComputedStyle(stage).backgroundColor === getComputedStyle(companion).backgroundColor &&
          a.top === b.top && rail.getBoundingClientRect().right === a.left &&
          Math.abs(c.left - a.right) < .1 && Math.abs(c.right - b.left) < .1;
      }));
      const design = node => {
        const card = getComputedStyle(node), title = getComputedStyle(node.firstElementChild);
        return [card.backgroundColor, title.backgroundColor, title.color, title.fontFamily, title.fontWeight, title.textAlign];
      };
      const originalMiniDesign = await miniCards.filter({ hasText: '도입' })
        .locator('.narrative-board-mini-card').evaluate(design);
      assert.notDeepEqual(await cards.first().evaluate(design), originalMiniDesign);
      assert.equal(originalMiniDesign[4], '400');
      assert.equal(originalMiniDesign[5], 'right');
      assert(await miniCards.locator('.narrative-board-mini-card').evaluateAll(nodes => nodes.every(node => {
        const title = node.firstElementChild.getBoundingClientRect();
        return title.height <= 8.1 && title.height / node.getBoundingClientRect().height <= .24 &&
          getComputedStyle(node).backgroundColor === 'rgb(27, 44, 62)';
      })));
      assert.equal(await miniCards.filter({ hasText: '도입' }).locator('.narrative-board-mini-body')
        .evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(181, 211, 231)');

      // Board-wide random picks exactly one representative per default block.
      const beforeRoll = await read();
      await button('무작위', dialog).click();
      const rolled = await read();
      assert.equal(rolled.blocks.length, 11);
      assert(rolled.blocks.every(block => block.body.trim() &&
        (['need', 'want'].includes(block.plotRole) ? block.plot.id && !block.plot.subtype :
          JSON.parse(block.plot.stageChoices).length === 1 && JSON.parse(block.plot.stageChoices)[0].details.length === 0)));
      await undo.click();
      assert.deepEqual(await read(), beforeRoll);
      await redo.click();
      assert.deepEqual(await read(), rolled);
      await undo.click();

      const introText = '도입에서 시작되는 긴 문장입니다.\n주인공의 일상과 사건의 단서를 함께 기록합니다.\n마지막 문장까지 미니맵에 표시합니다.';
      const extraTitle = '나중에 반드시 다시 회수할 매우 긴 이름의 추가 블록';
      const shortText = '첫 장면';
      const mediumText = '자유롭게 작성하세요';
      const editor = page.locator('.plot-workroom');
      async function write(title, body) {
        await button(title + ' 내용 편집', dialog).click();
        await editor.getByLabel('작품 맥락 직접 입력').fill(body);
        await button('적용', editor).click();
      }
      await write('도입', introText);
      await write('계기', shortText);
      await write('전개', mediumText);
      assert(await button('계기 내용 편집', dialog).evaluate(node => {
        const banner = node.firstElementChild, style = getComputedStyle(banner);
        return banner.classList.contains('narrative-board-banner') &&
          style.backgroundColor === 'rgb(164, 215, 200)' && style.color === 'rgb(22, 77, 69)' &&
          banner.textContent === '첫 장면';
      }));
      assert.equal(await button('도입 내용 편집', dialog).textContent(), introText);
      // Select keywords and a detail, then confirm each has its own banner.
      await button('전환 내용 편집', dialog).click();
      const choices = editor.locator('[data-stage-choice]');
      const firstChoice = choices.first();
      const firstName = await firstChoice.textContent();
      await firstChoice.click();
      const detailChoice = editor.locator('.plot-stage-details .plot-buttons button').first();
      const detailName = await detailChoice.textContent();
      await detailChoice.click();
      const secondChoice = choices.filter({ hasNotText: firstName }).first();
      const secondName = await secondChoice.textContent();
      await secondChoice.click();
      await button('적용', editor).click();
      assert.deepEqual(await button('전환 내용 편집', dialog).locator('.narrative-board-banner').allTextContents(),
        [firstName, detailName, secondName]);
      await button('도입', dialog).click();
      await add.click();
      assert(await expanded());
      assert.equal(await mini.locator('[data-relation="extra"]').count(), 1);
      assert((await axis()) < baseAxis);
      assert.deepEqual(mainColumns(await miniGeometry()), mainColumns(baseGeometry));
      await add.click();
      assert.deepEqual(mainColumns(await miniGeometry()), mainColumns(baseGeometry));
      const withExtras = [baseRows[0], [''], [''], ...baseRows.slice(1)];
      assert.deepEqual(await rows(), withExtras);
      const expandedSizes = await cardSizes();
      assert(await dialog.locator('.is-companion .narrative-board-block-title').evaluateAll(titles =>
        titles.every(title => title.scrollWidth <= title.clientWidth + 1)));
      assert(mobile ? expandedSizes[0][0] === sizes[0][0] : expandedSizes[0][0] < sizes[0][0]);
      assert(expandedSizes.every(([w, h]) => w > 0 && h >= 44));
      assert(await dialog.locator('.is-extra').evaluateAll(nodes => nodes.every(node =>
        node.offsetHeight < 50 && getComputedStyle(node).backgroundColor === 'rgb(195, 217, 237)' &&
        node.querySelector('.narrative-board-block-title').hidden &&
        node.querySelector('.narrative-board-block-body').textContent === '')));
      assert(await timeline.evaluate(node => {
        const box = node.getBoundingClientRect();
        const extraRows = [...node.querySelectorAll('.narrative-board-row')].filter(row => row.querySelector('.is-extra'));
        if (node.parentElement.scrollWidth !== node.parentElement.clientWidth || extraRows.length !== 2) return false;
        const [first, second] = extraRows.map(row => row.querySelector('.is-extra').getBoundingClientRect());
        return first.left >= box.left && first.bottom < second.top && extraRows.every(row => {
          const extra = row.querySelector('.is-extra').getBoundingClientRect();
          const rail = row.querySelector('.narrative-board-rail.to-extra').getBoundingClientRect();
          const aligned = innerWidth <= 600 ? extra.left >= rail.right + 15 : extra.right === rail.left;
          return aligned && extra.top === rail.top && extra.height === rail.height;
        });
      }));
      const extras = (await read()).blocks.filter(block => block.afterStage === 0);
      const extra = dialog.locator(`[data-block="${extras[1].id}"]`);
      await button('이름 없는 블록 내용 편집', extra).click();
      await editor.getByLabel('제목').fill(extraTitle);
      await editor.getByLabel('내용').fill('여기에 적어 둔 단서');
      await button('적용', editor).click();
      assert.equal(await extra.locator('.narrative-board-block-title').textContent(), extraTitle);
      assert.equal(await extra.locator('.narrative-board-extra-text').textContent(), '여기에 적어 둔 단서');
      assert.equal(await extra.locator('.narrative-board-banner').count(), 0);
      assert.equal(await extra.evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(195, 217, 237)');
      const beforeDelete = await read();
      await remove.click();
      assert.equal((await read()).blocks.length, 12);
      await page.keyboard.press(mobile ? 'Control+z' : 'Meta+z');
      assert.deepEqual(await read(), beforeDelete);
      await page.keyboard.press('Control+Shift+z');
      assert.equal((await read()).blocks.length, 12);
      await undo.click();
      await undo.click();
      assert.deepEqual(await rows(), withExtras);
      await redo.click();
      assert.equal((await read()).blocks.find(block => block.id === extras[1].id).title, extraTitle);

      await button('추가 블록 숨기기', dialog).click();
      assert.deepEqual(await rows(), baseRows);
      assert(!await expanded());
      assert.deepEqual(await miniGeometry(), baseGeometry);
      assert.equal(await axis(), baseAxis);
      assert.equal(await mini.locator('[data-relation="extra"]').count(), 0);
      assert.deepEqual((await read()).blocks, beforeDelete.blocks);
      assert.deepEqual((await read()).links, beforeDelete.links);
      await button('추가 블록 표시', dialog).click();
      assert.deepEqual(await rows(), [baseRows[0], [''], [extraTitle], ...baseRows.slice(1)]);

      await button('전개', dialog).click();
      await add.click();
      const threeExtras = await miniGeometry();
      assert.equal(threeExtras.filter(card => card.lane === 'extra').length, 3);
      assert.deepEqual(mainColumns(threeExtras), mainColumns(baseGeometry));
      const third = threeExtras.find(card => card.lane === 'extra' && card.x > threeExtras.find(stage => stage.title === '전개').x);
      assert(third && third.x < threeExtras.find(card => card.title === '전환').x);
      await undo.click();
      const extrasToDelete = dialog.locator('.narrative-board-block.is-extra .narrative-board-block-title');
      await button('이름 없는 블록 내용 편집', dialog).click();
      await button('취소', editor).click();
      await remove.click();
      assert(await expanded());
      await extrasToDelete.first().click();
      await remove.click();
      assert(!await expanded());
      assert.deepEqual(await miniGeometry(), baseGeometry);
      await undo.click();
      assert(await expanded());
      await redo.click();
      assert(!await expanded());
      await undo.click();
      await undo.click();
      assert.deepEqual((await read()).blocks, beforeDelete.blocks);

      await reset.click();
      const confirm = page.getByRole('dialog', { name: '현재 서사 보드의 작성 내용을 초기화하고 기본 템플릿으로 되돌리겠습니까?' });
      await button('취소', confirm).click();
      assert.deepEqual((await read()).blocks, beforeDelete.blocks);
      await reset.click();
      await button('초기화', confirm).click();
      assert.equal(await cards.count(), 11);
      assert((await read()).blocks.every(block => !block.body));
      await undo.click();
      assert.deepEqual((await read()).blocks, beforeDelete.blocks);
      assert.deepEqual((await read()).links, beforeDelete.links);
      const saved = await read();
      await button('닫기', dialog).click();
      assert.equal(await miniCards.count(), 13);
      assert.equal(await miniCards.filter({ hasText: introText }).count(), 1);
      assert.deepEqual(await miniCards.filter({ hasText: '도입' })
        .locator('.narrative-board-mini-card').evaluate(design), originalMiniDesign);
      assert(await miniCards.filter({ hasText: introText }).evaluate(node => {
        const body = node.querySelector('.narrative-board-mini-body');
        const box = body.getBoundingClientRect(), text = body.firstElementChild.getBoundingClientRect();
        return text.top >= box.top - .5 && text.bottom <= box.bottom + .5 &&
          Math.abs(text.top + text.bottom - box.top - box.bottom) < .5;
      }));
      const miniFont = text => miniCards.filter({ hasText: text }).locator('.narrative-board-mini-body span')
        .evaluate(node => parseFloat(getComputedStyle(node).fontSize));
      const shortFont = await miniFont(shortText);
      assert(shortFont >= 7 && shortFont <= 10);
      const mediumFont = await miniFont(mediumText);
      assert(mediumFont >= 7 && mediumFont <= 8.5 && mediumFont >= await miniFont(introText));
      assert.equal(await miniFont(introText), 7);
      assert(await miniCards.filter({ hasText: introText }).locator('.narrative-board-mini-body span.is-truncated').count() === 1);
      assert(await miniCards.locator('.narrative-board-mini-card.is-extra').evaluateAll(nodes =>
        nodes.every(node => getComputedStyle(node).backgroundColor === 'rgb(195, 217, 237)')));
      const titleFormatting = await miniCards.locator('.narrative-board-mini-title:not([hidden])').evaluateAll(nodes => nodes.map(title => {
        const text = title.firstElementChild;
        const rect = title.getBoundingClientRect(), label = text.getBoundingClientRect();
        return { fits: label.left >= rect.left - .5 && label.right <= rect.right + .5 &&
          label.top >= rect.top - .5 && label.bottom <= rect.bottom + .5,
          whitespace: getComputedStyle(text).whiteSpace, weight: getComputedStyle(title).fontWeight,
          color: getComputedStyle(title).color, align: getComputedStyle(title).textAlign };
      }));
      assert(titleFormatting.every(title => title.fits &&
        title.whitespace === 'nowrap' && title.weight === '400' && title.color !== 'rgb(0, 0, 0)' && title.align === 'right'));
      const geometry = Object.fromEntries((await miniGeometry()).map(card => [card.title, card]));
      const expandedAxis = await axis();
      for (const [stage, companion] of [['도입', '욕구'], ['계기', '목표'], ['클라이맥스', '대가·손실'], ['결말', '보상']]) {
        assert.equal(geometry[stage].x, geometry[companion].x);
        assert(geometry[companion].y + geometry[companion].h < geometry[stage].y);
        assert(geometry[stage].y + geometry[stage].h < expandedAxis);
      }
      const first = geometry[''], second = geometry[extraTitle];
      assert(Math.abs(first.x - (geometry['도입'].x + geometry['계기'].x) / 2) < .01);
      assert.equal(first.x, second.x);
      assert(first.y > expandedAxis && first.y + first.h < second.y);
      assert.deepEqual(mainColumns(await miniGeometry()), mainColumns(baseGeometry));
      assert.equal(await mini.locator('[data-relation="extra"]').count(), 2);
      assert.equal(await mini.locator('circle').count(), 8);

      await page.reload();
      await openBlueprint();
      await mini.click();
      assert.deepEqual(await read(), saved);

      if (mobile) {
        const cdp = await page.context().newCDPSession(page);
        async function swipe(locator, dx, dy) {
          const rect = await locator.boundingBox();
          const startX = rect.x + rect.width / 2;
          const x = Math.round(Math.min(width - 2 - Math.max(dx, 0), Math.max(2 - Math.min(dx, 0), startX)));
          const y = Math.round(rect.y + rect.height / 2);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
          for (let step = 1; step <= 8; step++) {
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints:
              [{ x: x + dx * step / 8, y: y + dy * step / 8 }] });
          }
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        }
        const viewport = dialog.locator('.narrative-board-viewport');
        await viewport.evaluate(node => { node.scrollTop = 0; });
        if (await viewport.evaluate(node => node.scrollHeight > node.clientHeight + 1)) {
          await swipe(viewport, 0, -135);
          await page.waitForFunction(() => document.querySelector('.narrative-board-viewport').scrollTop > 0);
        }
        assert(await dialog.isVisible());
        await viewport.evaluate(node => node.scrollTo({ top: node.scrollTop, behavior: 'instant' }));
        await reset.tap();
        await swipe(confirm.locator('p'), -112, 0);
        await confirm.waitFor({ state: 'hidden' });
        assert(await dialog.isVisible());
        assert.deepEqual(await read(), saved);
        for (const [index, title] of ['근본적 욕구 · Need', '구체적 목표 · Want', '보상', '대가·손실'].entries()) {
          await button(title + ' 내용 편집', dialog).click();
          await editor.getByRole('heading', { name: title, exact: true }).waitFor();
          assert.equal(await editor.evaluate(node => getComputedStyle(node).getPropertyValue('--plot-accent').trim()),
            ['#91C9F3', '#7ADDB9', '#f1cc7c', '#f1cc7c'][index]);
          const field = editor.getByLabel('작품 맥락 직접 입력');
          await field.fill(title + ' 작성 내용');
          if (index === 1) {
            await swipe(field, 110, 0);
            assert(await editor.isVisible());
          }
          await swipe(editor.locator('h2'), index % 2 === 0 ? 108 : -108, 0);
          await editor.waitFor({ state: 'hidden' });
          assert(await dialog.isVisible());
          assert.equal(await button(title + ' 내용 편집', dialog).textContent(), title + ' 작성 내용');
        }
        const edits = await read();
        await swipe(dialog.locator('header h2'), 125, 0);
        await dialog.waitFor({ state: 'hidden' });
        assert.deepEqual(await read(), edits);
        await mini.click();
        await swipe(dialog.locator('header'), -125, 0);
        await dialog.waitFor({ state: 'hidden' });
        await cdp.detach();
      }
      await page.close();
      console.log('PASS two/three-column board, timeline connectors, history and minimap at width', width);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
