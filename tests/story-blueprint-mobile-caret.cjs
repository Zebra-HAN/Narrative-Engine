const { openLegacyShort } = require('./legacy-short-fixture.cjs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({
      viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true, serviceWorkers: 'block'
    });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
    await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
    const screen = page.locator('#screen-story-blueprint');
    const body = screen.locator('#blueprint-body');
    const footer = screen.locator('#blueprint-footer');
    const stages = [
      ['단편 7단계', ['사전 설계', '도입', '계기', '전개', '전환', '위기', '클라이맥스', '결말']],
      ['초단편', ['사전 설계', '제시', '전개', '고조', '귀결']]
    ];

    async function setKeyboard(height, offsetTop) {
      await page.evaluate(({ height, offsetTop }) => {
        for (const [key, value] of Object.entries({ height, offsetTop })) {
          if (value === undefined) delete visualViewport[key];
          else Object.defineProperty(visualViewport, key, { configurable: true, value });
        }
        visualViewport.dispatchEvent(new Event('resize'));
        visualViewport.dispatchEvent(new Event('scroll'));
        // A layout before the footer observer runs exposes any transient loss of scroll range.
        document.getElementById('blueprint-body').scrollHeight;
      }, { height, offsetTop });
    }

    await page.locator('#btn-story-blueprint').tap();
    for (const [type, steps] of stages) {
      if (type === '단편 7단계') await openLegacyShort(page);
      else await screen.getByRole('button', { name: type, exact: true }).tap();
      for (const [index, name] of steps.entries()) {
        await screen.getByRole('navigation').getByRole('button', { name, exact: true }).tap();
        await screen.evaluate((node, inset) => node.style.setProperty('--blueprint-safe-bottom', inset), index % 2 ? '34px' : '0px');
        const grip = screen.getByRole('button', { name: '상태 정보 접기 또는 펼치기' });
        if ((await grip.getAttribute('aria-expanded')) !== String(index % 2 === 0)) await grip.tap();

        const field = body.locator('.blueprint-edit-item textarea:visible').last();
        const label = await field.getAttribute('aria-label');
        await field.focus();
        await setKeyboard(370, 70);
        await footer.waitFor({ state: 'hidden' });
        await field.fill('긴 설계 내용\n'.repeat(42));
        await field.press('End');
        await field.press('Enter');
        await field.pressSequentially('방금 쓴 문장');
        await field.evaluate(node => { node.closest('#blueprint-body').scrollTop = node.closest('#blueprint-body').scrollHeight; });

        if (index % 2 === 0) await field.blur();
        await setKeyboard(640, 20);
        await setKeyboard();
        if (index % 2 !== 0) await field.blur();
        await footer.waitFor({ state: 'visible' });
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const geometry = await field.evaluate(node => {
          const body = node.closest('#blueprint-body');
          const footer = document.getElementById('blueprint-footer');
          return {
            fieldBottom: node.getBoundingClientRect().bottom,
            bodyTop: body.getBoundingClientRect().top,
            footerTop: footer.getBoundingClientRect().top,
            scroll: body.scrollTop, maxScroll: body.scrollHeight - body.clientHeight
          };
        });
        assert(geometry.fieldBottom <= geometry.footerTop && geometry.fieldBottom > geometry.bodyTop,
          JSON.stringify({ type, name, label, ...geometry }));
        assert((await field.inputValue()).endsWith('방금 쓴 문장'));
        const lastAtLimit = await field.evaluate(node => {
          const body = node.closest('#blueprint-body');
          body.scrollTop = body.scrollHeight;
          return node.getBoundingClientRect().bottom <= document.getElementById('blueprint-footer').getBoundingClientRect().top;
        });
        assert(lastAtLimit);

        if (name === '계기') {
          assert.equal(label, '행동 개시');
          await field.focus();
          await setKeyboard(370, 70);
          const editLine = 19;
          await field.evaluate((node, line) => {
            const offset = node.value.split('\n').slice(0, line).join('\n').length + 1;
            node.setSelectionRange(offset, offset);
          }, editLine);
          await field.pressSequentially('중간 편집');
          await field.blur();
          await setKeyboard();
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          const lineVisible = await field.evaluate((node, line) => {
            const bodyTop = node.closest('#blueprint-body').getBoundingClientRect().top;
            const footerTop = document.getElementById('blueprint-footer').getBoundingClientRect().top;
            const style = getComputedStyle(node);
            const lineHeight = parseFloat(style.lineHeight);
            const top = node.getBoundingClientRect().top + node.clientTop + parseFloat(style.paddingTop) + lineHeight * line;
            return top >= bodyTop && top + lineHeight <= footerTop && node.value.split('\n')[line].startsWith('중간 편집');
          }, editLine);
          assert(lineVisible, 'The edited line in the middle of a long field remains visible');

          await body.evaluate(node => {
            node.dispatchEvent(new WheelEvent('wheel'));
            node.scrollTop = 0;
            visualViewport.dispatchEvent(new Event('scroll'));
          });
          await page.evaluate(() => new Promise(requestAnimationFrame));
          assert.equal(await body.evaluate(node => node.scrollTop), 0, 'Manual scroll cancels caret recovery');
        }
      }
      await screen.locator('#blueprint-back').tap();
    }
    console.log('PASS: keyboard dismissal preserves the last edited line in every text-entry phase across both templates.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
