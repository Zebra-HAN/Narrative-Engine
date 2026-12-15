const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [320, 1100]) {
      const context = await browser.newContext({ viewport: { width, height: 850 }, hasTouch: width === 320,
        permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
      const page = await context.newPage();
      await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
      const url = process.env.PERF_TEST_URL || 'http://127.0.0.1:8000';
      await page.goto(url);
      const root = page.locator('#screen-story-blueprint');
      const button = name => root.getByRole('button', { name, exact: true });
      const back = () => root.locator('#blueprint-back').click();
      const enter = async () => {
        await page.locator('#btn-story-blueprint').click();
        await button('장편 18단계').click();
        await button('18단계 서사 구조').click();
        await button('18단계 서사 구조').click();
        await button('01 — 일상 속 욕구').waitFor();
      };
      await enter();
      const counts = await page.evaluate(async () => {
        const data = await loadNarrativeResearch();
        return [Object.keys(data.writing).length, Object.values(data.writing).flatMap(s => s.items).length,
          Object.values(data.writing).flatMap(s => s.formulas).length];
      });
      assert.deepEqual(counts, [18, 37, 91]);
      await button('사전 설정').click();
      await root.getByRole('textbox', { name: '작품 제목', exact: true }).fill('잃어버린 지도');
      await root.getByRole('textbox', { name: '핵심 발상', exact: true }).fill('낡은 지도');
      await root.getByRole('checkbox', { name: '탐구', exact: true }).check();
      await back();
      await button('01 — 일상 속 욕구').click();
      await button('설계도 확인').waitFor();
      const status = root.locator('.blueprint-status-inner').first();
      assert(await status.isVisible());
      assert.equal(await root.locator('.blueprint-management button').count(), 5);
      if (width === 320) {
        const body = root.locator('#blueprint-body');
        const swipe = (from, to) => body.evaluate((node, [start, end]) => {
          const fire = (type, x) => {
            const touch = new Touch({ identifier: 1, target: node, clientX: x, clientY: 340 });
            node.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true,
              touches: type === 'touchend' ? [] : [touch], changedTouches: [touch] }));
          };
          fire('touchstart', start);
          fire('touchmove', end);
          fire('touchend', end);
        }, [from, to]);
        await swipe(255, 100);
        await root.getByRole('heading', { name: '02 — 갈등의 씨앗' }).waitFor();
        await swipe(80, 235);
        await root.getByRole('heading', { name: '01 — 일상 속 욕구' }).waitFor();
      }
      const field = root.locator('.narrative-writing-card').filter({ has: page.getByRole('heading', { name: '현재 상태', exact: true }) });
      const fieldButton = name => field.getByRole('button', { name, exact: true });
      await fieldButton('공식 완성형').click();
      const selector = field.getByRole('combobox', { name: '현재 상태 공식 선택' });
      const blank = index => field.getByRole('textbox', { name: '현재 상태 빈칸 ' + index, exact: true });
      await blank(1).fill('지도를 찾고');
      await selector.selectOption('1');
      await blank(1).fill('지도가 흔하다');
      await selector.selectOption('0');
      assert.equal(await blank(1).inputValue(), '지도를 찾고');
      await blank(2).fill('출입 금지');
      await blank(3).fill('기록을 모은다');
      const flow = await field.locator('.narrative-inline-formula').evaluate(node => {
        const input = node.querySelector('.narrative-formula-blank');
        const textRange = document.createRange();
        textRange.selectNodeContents(node.firstChild);
        const text = textRange.getBoundingClientRect();
        const box = input.getBoundingClientRect();
        return { sameLine: Math.abs(box.top + box.height / 2 - text.top - text.height / 2) < 12,
          inline: box.left > text.left + 10, width: box.width, sentenceWidth: node.clientWidth,
          noOverflow: node.scrollWidth <= node.clientWidth };
      });
      assert(flow.sameLine && flow.inline && flow.noOverflow && flow.width < flow.sentenceWidth / 2, JSON.stringify(flow));
      await fieldButton('공식 문장 등록').click();
      await fieldButton('자유 작성으로 옮기기').click();
      const free = field.getByRole('textbox', { name: '현재 상태 자유 작성' });
      assert((await free.inputValue()).includes('출입 금지'));
      await free.fill('지도 수리공이 골목에서 일한다.');
      await fieldButton('작성 내용 등록').click();
      await fieldButton('항목 생략').click();
      assert.equal(await root.getByRole('textbox', { name: '현재 상태 자유 작성' }).count(), 0);
      await fieldButton('항목 복원').click();
      assert.equal(await free.inputValue(), '지도 수리공이 골목에서 일한다.');

      await button('다음 단계 · 갈등의 씨앗').click();
      const second = root.locator('.narrative-writing-card').filter({ has: page.getByRole('heading', { name: '갈등의 씨앗', exact: true }) });
      await second.getByText('이전 답변 참조 및 삽입', { exact: true }).click();
      const prior = second.locator('.narrative-writing-card').filter({ hasText: '지도 수리공이 골목에서 일한다.' });
      await prior.getByRole('button', { name: '자유 작성에 삽입' }).click();
      assert.equal(await second.getByRole('textbox', { name: '갈등의 씨앗 자유 작성' }).inputValue(), '지도 수리공이 골목에서 일한다.');
      await second.getByRole('button', { name: '작성 내용 등록' }).click();
      await button('이전 단계 · 일상 속 욕구').click();
      await free.fill('고서 수리공이 골목에서 일한다.');
      await fieldButton('작성 내용 등록').click();
      await button('다음 단계 · 갈등의 씨앗').click();
      await second.getByText('참조한 답변이 변경되었습니다. 등록 내용을 다시 검토해 주세요.', { exact: true }).waitFor();
      await button('단계 생략').click();
      await button('단계 복원').click();
      assert.equal(await second.getByRole('textbox', { name: '갈등의 씨앗 자유 작성' }).inputValue(), '지도 수리공이 골목에서 일한다.');
      await button('서사 곡선 미니맵').click();
      await root.locator('.blueprint-curve-expand').click();
      const curveNote = root.getByRole('textbox', { name: '일상 속 욕구 사건·메모' });
      await curveNote.fill('첫 욕구가 드러난다');
      await root.locator('#blueprint-reader-dialog').getByRole('button', { name: '닫기', exact: true }).click();
      await button('보관함에 저장').click();
      await button('설계도 확인').click();
      const reader = page.locator('#blueprint-reader-dialog');
      assert(await reader.isVisible());
      assert.equal(await reader.locator('.blueprint-reader-item').count(), 2);
      await reader.getByRole('button', { name: /현재 상태.*고서 수리공/ }).click();
      await root.getByRole('heading', { name: '01 — 일상 속 욕구' }).waitFor();
      await button('저장 메뉴').click();
      await button('저장').click();
      await button('다른 기기에 저장').click();
      const transfer = await page.evaluate(() => navigator.clipboard.readText());
      assert.equal(JSON.parse(transfer).project.title, '잃어버린 지도');
      assert.equal(JSON.parse(transfer).project.curve.find(point => point.id === '01').note, '첫 욕구가 드러난다');
      await button('저장 메뉴').click();
      await button('보관함').click();
      const archive = page.locator('#blueprint-archive-dialog');
      await archive.getByText('다른 기기 데이터 불러오기', { exact: true }).click();
      await archive.getByRole('textbox', { name: '복사한 설계도 데이터' }).fill(transfer);
      await archive.getByRole('button', { name: '새 설계도로 불러오기' }).click();
      await button('01 — 일상 속 욕구').click();
      assert.equal(await free.inputValue(), '고서 수리공이 골목에서 일한다.');
      await back();
      await button('전체 작성 내용').click();
      await button('마크다운 복사').click();
      assert.match(await page.evaluate(() => navigator.clipboard.readText()), /고서 수리공이 골목에서 일한다\./);
      const downloaded = page.waitForEvent('download');
      await button('MD 다운로드').click();
      assert.equal((await downloaded).suggestedFilename(), '잃어버린 지도.md');
      await page.reload();
      await enter();
      await button('18단계 보관함').click();
      await root.getByRole('button', { name: '저장본 불러오기', exact: true }).first().click();
      await button('01 — 일상 속 욕구').click();
      assert.equal(await free.inputValue(), '고서 수리공이 골목에서 일한다.');
      await fieldButton('공식 완성형').click();
      await selector.selectOption('1');
      assert.equal(await blank(1).inputValue(), '지도가 흔하다');
      const previousWidth = (await blank(1).boundingBox()).width;
      await field.getByText('긴 빈칸 편집', { exact: true }).click();
      await field.getByRole('textbox', { name: '긴 빈칸 내용', exact: true }).fill('첫 줄\n' + '지도가 흔하다 '.repeat(15));
      assert((await blank(1).boundingBox()).width > previousWidth);
      assert.match(await blank(1).inputValue(), /^첫 줄\n/);
      assert(await blank(1).evaluate(node => node.clientHeight > 30 && node.scrollHeight <= node.clientHeight + 1));
      assert(await field.locator('.narrative-inline-formula').evaluate(node => node.scrollWidth <= node.clientWidth));
      await back();
      const settings = root.locator('details').filter({ has: page.getByText('단계 순서와 반복', { exact: true }) });
      await settings.locator('summary').click();
      await settings.getByRole('button', { name: '반복 추가', exact: true }).first().click();
      await button('01 — 일상 속 욕구 · 반복 2').waitFor();
      await settings.getByRole('button', { name: '앞으로', exact: true }).nth(1).click();
      assert.equal(await root.locator('.blueprint-research-stages button').first().textContent(), '01 — 일상 속 욕구 · 반복 2');
      assert.equal(await page.evaluate(() => Object.keys(localStorage)
        .filter(key => key.startsWith('narrative_blueprint_')).length), 0);
      await context.close();
      console.log('PASS narrative workspace', width);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
