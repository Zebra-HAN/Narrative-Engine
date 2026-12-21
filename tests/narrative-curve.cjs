const { openLegacyShort } = require('./legacy-short-fixture.cjs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [393, 1100]) {
      const context = await browser.newContext({
        viewport: { width, height: 852 }, hasTouch: width < 500, isMobile: width < 500,
        permissions: ['clipboard-read', 'clipboard-write']
      });
      const page = await context.newPage();
      await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
      await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
      const screen = page.locator('#screen-story-blueprint');
      const control = (name, root = screen) => root.getByRole('button', { name, exact: true });
      const main = screen.locator('#blueprint-status-main');
      const mini = main.locator('.blueprint-curve-minimap');
      const popup = screen.locator('#blueprint-reader-dialog');
      const drag = async (target, dx, dy, during, started) => {
        const { x, y, width: targetWidth, height } = await target.boundingBox();
        const point = { x: Math.round(x + targetWidth / 2), y: Math.round(y + height / 2) };
        if (width < 500) {
          const cdp = await context.newCDPSession(page);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
          await started?.();
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchMove', touchPoints: [{ x: point.x + dx, y: point.y + dy }]
          });
          await during?.();
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          await cdp.detach();
        } else {
          await page.mouse.move(point.x, point.y);
          await page.mouse.down();
          await started?.();
          await page.mouse.move(point.x + dx, point.y + dy, { steps: 6 });
          await during?.();
          await page.mouse.up();
        }
      };
      const enter = async () => {
        await page.locator('#btn-story-blueprint').click();
        await openLegacyShort(page);
      };
      await enter();
      const originalTop = (await screen.locator('#blueprint-body').boundingBox()).y;
      const tools = screen.locator('.blueprint-status-tools');
      const originalTools = (await tools.boundingBox()).height;
      const percent = await screen.locator('.blueprint-progress-count').textContent();
      await drag(main, -120, 0);
      assert.equal(await control('서사 보드 미니맵').getAttribute('aria-pressed'), 'true');
      await drag(main, -120, 0);
      assert.equal(await control('서사 곡선 미니맵').getAttribute('aria-pressed'), 'true');
      assert.equal((await screen.locator('#blueprint-body').boundingBox()).y, originalTop);
      assert.equal((await tools.boundingBox()).height, originalTools);
      assert.equal(await popup.isVisible(), false, 'swipe must not open the chart');
      assert.equal(await mini.locator('.narrative-curve-guide').count(), 5);
      assert.equal(await mini.locator('.narrative-curve-point').count(), 7);
      assert.equal(await mini.getByText('서사 곡선', { exact: true }).count(), 0);
      const ratio = async () => mini.locator('.narrative-curve-stage').evaluateAll(nodes =>
        nodes[0].getBoundingClientRect().width / nodes[1].getBoundingClientRect().width);
      assert(Math.abs(await ratio() - 1) < .02);
      await drag(mini, 24, 0);
      await mini.evaluate(node => node.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })));
      assert.equal(await popup.isVisible(), false);
      assert.equal(await control('서사 곡선 미니맵').getAttribute('aria-pressed'), 'true');
      await drag(mini, 120, 0);
      await mini.evaluate(node => node.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })));
      assert.equal(await control('서사 보드 미니맵').getAttribute('aria-pressed'), 'true');
      await drag(main, 120, 0);
      assert.equal(await control('작품 상태창').getAttribute('aria-pressed'), 'true');
      assert.equal(await popup.isVisible(), false);
      assert.equal(await tools.locator('.blueprint-curve-expand').isVisible(), false);
      await screen.getByRole('spinbutton', { name: '도입 페이지 수' }).fill('10');
      await screen.getByRole('spinbutton', { name: '도입 페이지 수' }).blur();
      await control('서사 곡선 미니맵').click();
      assert(Math.abs(await ratio() - 1) < .02, 'page count keeps point spacing equal');

      const grip = control('상태 정보 접기 또는 펼치기');
      await tools.click({ position: { x: 82, y: 15 } });
      assert.equal(await grip.getAttribute('aria-expanded'), 'false');
      await drag(tools, 0, 47);
      assert.equal(await grip.getAttribute('aria-expanded'), 'true');
      assert.equal(await control('서사 곡선 미니맵').getAttribute('aria-pressed'), 'true');
      await control('메모').click();
      assert.equal(await grip.getAttribute('aria-expanded'), 'true');
      await control('메모').click();
      await control('전체 설계', tools).click();
      const choices = screen.locator('#blueprint-dialog');
      assert(await choices.isVisible());
      await page.keyboard.press('Escape');
      assert.equal(await grip.getAttribute('aria-expanded'), 'true');

      await tools.getByRole('button', { name: '서사 곡선 상세 열기' }).click();
      assert(await popup.isVisible());
      const heading = popup.getByRole('heading', { name: '서사 곡선' });
      assert(await heading.isVisible());
      assert.match(await heading.evaluate(node => getComputedStyle(node).fontFamily), /Noto Serif KR/);
      assert.equal(await popup.locator('.blueprint-reader-heading, .detail-title-divider').count(), 0);
      const chart = await popup.locator('.narrative-curve-plot').boundingBox();
      assert(chart.height > 350, 'the plot uses the freed title area');
      assert.equal(await control('닫기', popup).evaluate(node => getComputedStyle(node).outlineStyle), 'none');
      const popupBounds = await popup.boundingBox();
      assert(Math.abs(popupBounds.y - (width < 500 ? 204.84 : 183.84)) < 2);
      assert(Math.abs(popupBounds.y + popupBounds.height - 852 * .95) < 2);
      assert.equal(await popup.locator('.curve-toolbar').first().locator('button').count(), 4);
      assert.equal(await popup.locator('.curve-toolbar').getByRole('button', { name: '닫기' }).count(), 0);
      assert.equal(await popup.locator('.narrative-curve-anchor').count(), 35);
      assert.equal(await mini.locator('.narrative-curve-anchor').count(), 0);
      const colors = await popup.locator('.narrative-curve-plot svg rect').evaluateAll(cells =>
        Array.from(new Set(cells.map(cell => getComputedStyle(cell).fill))));
      assert.equal(colors.length, 4);
      assert.deepEqual(await popup.locator('.narrative-curve-level').allTextContents(), ['긍정 / 희망', '중립 / 평온', '부정 / 절망']);
      assert(await control('실행 취소', popup).isDisabled());
      const slider = popup.getByRole('slider', { name: '도입 높낮이' });
      const note = popup.getByRole('textbox', { name: '도입 사건·메모' });
      assert.equal(await note.getAttribute('placeholder'), '입력');
      await note.fill('벽 너머 첫 발견');
      if (width < 500) {
        await page.evaluate(() => {
          Object.defineProperty(visualViewport, 'height', { configurable: true, value: 340 });
          Object.defineProperty(visualViewport, 'offsetTop', { configurable: true, value: 36 });
          visualViewport.dispatchEvent(new Event('resize'));
        });
        const bounds = await popup.boundingBox();
        assert(bounds.y >= 36 && bounds.y + bounds.height <= 376);
        await page.evaluate(() => {
          delete visualViewport.height;
          delete visualViewport.offsetTop;
          visualViewport.dispatchEvent(new Event('resize'));
        });
      }
      const drawing = popup.locator('.narrative-curve-line');
      const previous = await drawing.getAttribute('d');
      const plot = popup.locator('.narrative-curve-plot');
      const interval = (await plot.boundingBox()).height * (233 - 58) / 260 / 4;
      const verifyAlignment = () => slider.evaluate(dot => {
        const box = dot.getBoundingClientRect();
        const point = dot.parentElement.getBoundingClientRect();
        const note = dot.previousElementSibling.getBoundingClientRect();
        return Math.abs(box.x + box.width / 2 - point.x) < 1 &&
          Math.abs(box.y + box.height / 2 - point.y) < 1 &&
          Math.abs(note.x + note.width / 2 - point.x) < 1;
      });
      await drag(slider, 0, -Math.round(interval * .53), async () => {
        assert.equal(await slider.getAttribute('aria-valuenow'), '0');
        assert.equal(await drawing.getAttribute('d'), previous);
        assert(await verifyAlignment());
      }, async () => assert(await verifyAlignment()));
      await drag(slider, 0, -Math.round(interval * 2), async () => {
        assert.equal(await slider.getAttribute('aria-valuenow'), '2');
        assert(await verifyAlignment());
      });
      assert.equal(await slider.getAttribute('aria-valuenow'), '2');
      assert.notEqual(await drawing.getAttribute('d'), previous);
      assert.equal(await note.inputValue(), '벽 너머 첫 발견');
      const curveButton = name => control(name, popup);
      await curveButton('실행 취소').click();
      assert.equal(await slider.getAttribute('aria-valuenow'), '0');
      assert.equal(await note.inputValue(), '벽 너머 첫 발견');
      await popup.getByRole('button', { name: '도입 · 긍정 / 희망 안착', exact: true }).click();
      assert.equal(await slider.getAttribute('aria-valuenow'), '2');
      const deletion = screen.locator('#blueprint-confirm-dialog');
      const formButton = name => control(name, choices);
      await curveButton('저장').click();
      await choices.getByRole('textbox', { name: '그래프 이름' }).fill('첫 그래프');
      await formButton('새 그래프로 저장').click();
      const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('narrative_curve_library_v1')));
      assert.equal((await stored())[0].points[0].note, '벽 너머 첫 발견');

      const label = popup.getByRole('textbox', { name: '1번째 단계 명칭' });
      await label.fill('');
      assert.equal(await popup.locator('.narrative-curve-stage').first().inputValue(), '');
      await curveButton('실행 취소').click();
      assert.equal(await label.inputValue(), '도입');

      await curveButton('점 추가').click();
      await plot.click({ position: { x: 2, y: 140 } });
      assert.equal(await popup.getByRole('slider').count(), 8);
      assert(await page.evaluate(() => !document.activeElement?.matches('input, textarea')));
      assert.equal(await popup.locator('.narrative-curve-stage').first().inputValue(), '');
      await curveButton('실행 취소').click();
      assert.equal(await popup.getByRole('slider').count(), 7);

      await slider.focus();
      await curveButton('점 삭제').click();
      assert.deepEqual(await deletion.locator('button').allTextContents(), ['삭제', '취소']);
      await control('취소', deletion).click();
      assert.equal(await popup.getByRole('slider').count(), 7);
      await curveButton('점 삭제').click();
      await control('삭제', deletion).click();
      await slider.waitFor({ state: 'detached' });
      assert.equal(await popup.getByRole('slider').count(), 6);
      await curveButton('실행 취소').click();
      assert.equal(await slider.getAttribute('aria-valuenow'), '2');
      assert.equal(await note.inputValue(), '벽 너머 첫 발견');

      await curveButton('초기화').click();
      const actions = await deletion.getByRole('button').evaluateAll(nodes => nodes.map(node => {
        const style = getComputedStyle(node);
        const box = node.getBoundingClientRect();
        return [box.width, box.height, style.borderColor];
      }));
      assert.equal(actions.length, 2);
      assert(Math.abs(actions[0][0] - actions[1][0]) < 1 && actions[0][0] > 90);
      assert(actions.every(action => action[1] >= 44));
      assert.equal(actions[1][2], 'rgb(135, 184, 138)');
      await control('예', deletion).click();
      await popup.locator('.narrative-curve-point[aria-valuenow="2"]').waitFor({ state: 'detached' });
      assert.equal(await note.inputValue(), '');
      assert.equal(await slider.getAttribute('aria-valuenow'), '0');
      assert.equal(await label.inputValue(), '도입');
      assert.equal((await stored())[0].points[0].note, '벽 너머 첫 발견');
      await curveButton('기본값').click();
      await control('예', deletion).click();
      await plot.locator('[data-point=introduction]').waitFor({ state: 'detached' });
      await curveButton('실행 취소').click();
      await curveButton('실행 취소').click();
      assert.equal(await note.inputValue(), '벽 너머 첫 발견');
      assert.equal(await slider.getAttribute('aria-valuenow'), '2');

      await note.fill('저장하지 않은 변경');
      await curveButton('불러오기').click();
      let entry = choices.locator('.curve-library-entry');
      await entry.getByRole('button', { name: '이름 변경' }).click();
      await choices.getByRole('textbox', { name: '그래프 이름' }).fill('수정한 그래프');
      await formButton('이름 저장').click();
      await entry.getByRole('button', { name: '복제' }).click();
      assert.equal((await stored()).length, 2);
      await entry.last().getByRole('button', { name: '삭제' }).click();
      await control('삭제', deletion).click();
      await entry.last().getByText('수정한 그래프', { exact: true }).waitFor();
      assert.equal((await stored()).length, 1);
      await entry.getByRole('button', { name: '불러오기' }).click();
      await control('불러오기 계속', deletion).click();
      await choices.waitFor({ state: 'hidden' });
      assert.equal(await note.inputValue(), '벽 너머 첫 발견');
      await note.fill('덮어쓰기 검증');
      await curveButton('저장').click();
      await formButton('덮어쓰기 저장').click();
      assert.equal((await stored())[0].points[0].note, '덮어쓰기 검증');
      await note.fill('벽 너머 첫 발견');
      await control('닫기', popup).click();
      assert(await mini.getByText('벽 너머 첫 발견').count());
      assert.equal(await screen.locator('.blueprint-progress-count').textContent(), percent);

      await control('저장 메뉴').click();
      await control('저장').click();
      await control('다른 기기에 저장').click();
      const transfer = await page.evaluate(() => navigator.clipboard.readText());
      const curve = Object.values(JSON.parse(transfer).data.curve);
      assert.equal(curve.length, 7);
      assert.deepEqual(curve[0], { id: 'introduction', title: '도입', level: 2, note: '벽 너머 첫 발견' });
      await page.reload();
      await enter();
      await control('서사 곡선 미니맵').click();
      await mini.click();
      assert.equal(await slider.getAttribute('aria-valuenow'), '2');
      assert.equal(await note.inputValue(), '벽 너머 첫 발견');
      await control('닫기', popup).click();
      await screen.locator('#blueprint-back').click();
      await control('초단편').click();
      await control('서사 곡선 미니맵').click();
      assert.equal(await mini.locator('.narrative-curve-point').count(), 4);
      assert.equal(await mini.getByText('벽 너머 첫 발견').count(), 0);
      await mini.click();
      await curveButton('불러오기').click();
      await choices.locator('.curve-library-entry').getByRole('button', { name: '불러오기' }).click();
      assert.equal(await note.inputValue(), '덮어쓰기 검증');
      assert.equal(await popup.getByRole('slider').count(), 7);
      await context.close();
      console.log('PASS narrative curve', width);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
