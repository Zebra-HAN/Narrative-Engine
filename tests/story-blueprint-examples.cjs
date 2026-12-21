const { openLegacyShort } = require('./legacy-short-fixture.cjs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({
      viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true, serviceWorkers: 'block'
    });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
    await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
    const screen = page.locator('#screen-story-blueprint');
    const tap = name => screen.getByRole('button', { name, exact: true }).tap();
    const field = name => screen.getByRole('textbox', { name, exact: true });

    await page.locator('#btn-story-blueprint').tap();
    await openLegacyShort(page);
    await field('핵심 발상').fill('작성 중');
    await page.keyboard.press('End');
    assert.equal(await field('핵심 발상').evaluate(node => getComputedStyle(node).outlineStyle), 'solid');
    await field('핵심 발상').evaluate(node => {
      for (const [type, x] of [['touchstart', 210], ['touchmove', 90], ['touchend', 90]]) {
        const touch = new Touch({ identifier: 1, target: node, clientX: x, clientY: 400 });
        node.dispatchEvent(new TouchEvent(type, {
          bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [touch], changedTouches: [touch]
        }));
      }
    });
    assert.deepEqual(await page.locator(':focus').evaluate(node => [node.textContent, getComputedStyle(node).outlineStyle]),
      ['도입', 'none']);
    const activeAllocation = screen.locator('.is-current-stage input');
    assert.notEqual(await activeAllocation.evaluate(node => getComputedStyle(node).boxShadow), 'none');

    await field('훅').fill('작성 중');
    await page.keyboard.press('End');
    await screen.getByRole('button', { name: '저장 메뉴', exact: true }).evaluate(node => node.click());
    const dialog = screen.locator('#blueprint-dialog');
    assert.equal(await dialog.locator(':focus').textContent(), '저장 메뉴');
    assert.equal(await dialog.locator(':focus').evaluate(node => getComputedStyle(node).outlineStyle), 'none');
    await page.keyboard.press('Tab');
    assert.equal(await dialog.locator(':focus').textContent(), '보관함');
    assert.equal(await dialog.locator(':focus').evaluate(node => getComputedStyle(node).outlineStyle), 'none');
    assert.match(await dialog.locator(':focus').evaluate(node => getComputedStyle(node).boxShadow), /inset/);
    await page.keyboard.press('Escape');

    await tap('전개');
    await tap('시도와 결과 예시');
    const examples = screen.locator('#blueprint-examples-attempt');
    assert.deepEqual(await examples.locator('.blueprint-example-label').allTextContents(), ['발상 후보', '작품 사례']);
    assert.deepEqual(await examples.locator('.blueprint-idea-tags li').allTextContents(),
      ['성공', '실패', '부분적 성공', '뜻밖의 결과', '새로운 문제']);
    assert.deepEqual(await examples.locator('.blueprint-work-examples li strong').allTextContents(), ['라따뚜이']);
    assert.equal(await examples.locator('.blueprint-work-examples li').textContent(),
      '라따뚜이 — 레미는 링귀니의 머리카락을 조종해 함께 요리한다.');
    assert.equal(await examples.getByText('관련 창작 원리', { exact: true }).count(), 0);
    const caseExample = examples.locator('.blueprint-work-examples li');
    await examples.getByText('작품 사례', { exact: true }).tap();
    assert(await caseExample.isVisible());
    await caseExample.tap();
    assert(await caseExample.isHidden());
    const principle = examples.locator('.blueprint-principle-card').first();
    const summary = principle.locator('summary');
    const explanation = principle.locator('.blueprint-principle-content p').first();
    await summary.tap();
    assert(await explanation.isVisible());
    assert.equal(await summary.evaluate(node => getComputedStyle(node).webkitTapHighlightColor), 'rgba(0, 0, 0, 0)');
    assert.equal(await summary.evaluate(node => getComputedStyle(node).color), 'rgb(139, 101, 42)');
    assert.equal(await explanation.evaluate(node => getComputedStyle(node).color), 'rgb(62, 83, 109)');
    assert.equal(await explanation.evaluate(node => getComputedStyle(node.nextElementSibling).borderTopWidth), '1px');
    await explanation.evaluate(node => {
      node.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, clientY: 50 }));
      node.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, clientY: 90 }));
      node.click();
    });
    assert(await explanation.isVisible());
    await explanation.evaluate(node => {
      const range = document.createRange();
      range.selectNodeContents(node);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
      node.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      node.click();
    });
    assert(await explanation.isVisible());
    await page.evaluate(() => window.getSelection().removeAllRanges());
    await explanation.tap();
    assert(await explanation.isHidden());
    await field('시도와 결과').focus();
    await page.keyboard.press('End');
    const layout = await examples.evaluate(node => {
      const input = node.previousElementSibling.querySelector('textarea');
      const graphic = node.closest('.blueprint-edit-item').querySelector('.blueprint-item-art');
      const tags = [...node.querySelectorAll('.blueprint-idea-tags li')];
      return {
        outline: parseFloat(getComputedStyle(input).outlineWidth) + parseFloat(getComputedStyle(input).outlineOffset),
        below: node.getBoundingClientRect().top - input.getBoundingClientRect().bottom,
        above: input.getBoundingClientRect().top - graphic.getBoundingClientRect().bottom,
        tagGap: getComputedStyle(tags[0].parentElement).gap,
        overflow: node.scrollWidth > node.clientWidth,
        colors: [node, tags[0], node.querySelector('.blueprint-principle-card')].map(el => getComputedStyle(el).backgroundColor),
        weights: [...node.querySelectorAll('.blueprint-example-label, .blueprint-work-examples li, .blueprint-work-examples strong')]
          .map(el => getComputedStyle(el).fontWeight)
      };
    });
    assert(layout.below > layout.outline && layout.above > layout.outline);
    assert(!layout.overflow);
    assert.equal(layout.tagGap, '3px');
    assert.notEqual(layout.colors[0], layout.colors[1]);
    assert.equal(layout.colors[1], layout.colors[2]);
    assert.deepEqual(layout.weights, ['400', '400', '400', '700']);

    await screen.locator('#blueprint-back').tap();
    await tap('초단편');
    await tap('예시');
    const stories = screen.locator('#blueprint-examples-concept .blueprint-work-examples li');
    assert.deepEqual(await stories.locator('strong').allTextContents(), ['라 루나', 'Partly Cloudy']);
    assert.deepEqual(await stories.allTextContents(), [
      '라 루나 — 달에 쌓인 별을 청소하는 가족.',
      'Partly Cloudy — 위험한 아기 동물들을 만드는 구름과 그것들을 배달하는 황새.'
    ]);
    await screen.locator('#blueprint-back').tap();
    await tap('장편 18단계');
    await tap('창작 원리');
    const standalone = screen.locator('.blueprint-principle-card').first();
    await standalone.locator('summary').tap();
    await standalone.locator('.blueprint-principle-content p').first().tap();
    assert.equal(await standalone.getAttribute('open'), null);
    console.log('PASS: narrow mobile reference layout, multi-work examples, and contextual focus outlines.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
