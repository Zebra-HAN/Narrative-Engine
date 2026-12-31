const { openLegacyShort } = require('./legacy-short-fixture.cjs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({
      viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, serviceWorkers: 'block'
    });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const storageKey = 'narrative_blueprint_v1:previous-draft';
    const previousDraft = {
      id: 'previous-draft', type: 'short', title: '이전 작품', version: '3.0',
      values: { hook: '문이 열렸다.', relation: '오래된 친구' },
      omitted: { relation: true },
      connections: { introduction: '문이 열려서 출발한다.' }, review: { 0: '보완' }, memo: '이전 메모',
      pages: { introduction: 7, incident: 5, development: 10, turn: 5, crisis: 8, climax: 7, ending: 5 },
      createdAt: '2026-11-28T00:00:00.000Z', updatedAt: '2026-11-29T00:00:00.000Z'
    };
    await page.addInitScript(({ storageKey, previousDraft }) => {
      if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey, JSON.stringify(previousDraft));
    }, { storageKey, previousDraft });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
    await page.goto(process.env.PERF_TEST_URL || 'http://127.0.0.1:8000');
    const screen = page.locator('#screen-story-blueprint');
    const footer = screen.locator('#blueprint-footer');
    const button = name => screen.getByRole('button', { name, exact: true });
    const input = name => screen.getByRole('textbox', { name, exact: true });
    const tap = name => button(name).tap();
    const confirm = name => page.locator('#app-dialog-actions').getByRole('button', { name, exact: true }).tap();
    const fills = () => screen.locator('.blueprint-page-inputs label').evaluateAll(nodes =>
      nodes.map(node => node.style.getPropertyValue('--fill'))
    );

    await page.locator('#screen-home.active').waitFor();
    await page.locator('#btn-story-blueprint').tap();
    assert.equal(await footer.getByRole('button').count(), 1);
    await openLegacyShort(page);
    assert.deepEqual(await footer.locator('.blueprint-management button').evaluateAll(nodes =>
      nodes.map(node => node.getAttribute('aria-label'))),
    ['서사 설계도 돌아가기', '전체 펼치기', '설계도 확인', '저장 메뉴', '현재 설계도 보관함에 저장']);
    assert.equal(await screen.getAttribute('data-page'), 'editor');
    assert.deepEqual(await fills(), Array(7).fill('0%'));
    assert.equal(await input('작품 제목').getAttribute('placeholder'), '제목 없음');
    assert.equal(await input('작품 제목').inputValue(), '');
    const stepNav = screen.getByRole('navigation', { name: '단계별 이동' });
    assert.equal(await footer.getByRole('navigation').count(), 1);
    assert.equal(await screen.getByRole('progressbar').getAttribute('aria-valuenow'), '0');
    assert(await screen.getByText('0/32', { exact: true }).isVisible());
    const targets = await footer.locator('.blueprint-management button').evaluateAll(buttons =>
      buttons.map(button => button.getBoundingClientRect().height)
    );
    assert.equal(targets.length, 5);
    assert(targets.every(height => height >= 60));
    await tap('다음 단계 태그 보기');
    await page.waitForFunction(() => document.querySelector('.blueprint-steps-nav').scrollLeft > 0);
    await stepNav.getByRole('button', { name: '최종 검수' }).tap();
    assert.equal(await stepNav.getByRole('button', { name: '최종 검수' }).getAttribute('aria-current'), 'step');
    await stepNav.getByRole('button', { name: '결말', exact: true }).tap();
    assert.equal(await stepNav.getByRole('button', { name: '결말' }).getAttribute('aria-current'), 'step');
    const pageControls = await screen.getByRole('spinbutton').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
    assert.equal(pageControls.length, 7);
    assert(pageControls.every((control, i) => control.y === pageControls[0].y &&
      control.width >= 30 && (!i || pageControls[i - 1].right <= control.left)));

    await tap('저장 메뉴');
    await tap('저장');
    await tap('닫기');
    await screen.locator('#blueprint-dialog[open]').getByRole('heading', {name:'저장 메뉴', exact:true}).waitFor();
    await tap('닫기');
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('narrative_blueprint_v1:'))), [storageKey]);

    await tap('저장 메뉴');
    await tap('보관함');
    await tap('이어서 작성');
    assert.equal(await input('작품 제목').inputValue(), previousDraft.title);
    assert.equal((await fills())[0], '25%');
    await tap('초기화 및 기본값');
    await tap('기본값');
    const positive = page.locator('#app-dialog-actions').getByRole('button', { name: '예', exact: true });
    assert.equal(await positive.evaluate(node => getComputedStyle(node).borderColor), 'rgb(135, 184, 138)');
    await confirm('아니오');
    assert(await screen.getByText('총 47p', { exact: true }).isVisible());
    const introductionPages = screen.getByRole('spinbutton', { name: '도입 페이지 수' });
    await introductionPages.fill('0');
    assert(await screen.getByText('총 40p', { exact: true }).isVisible());
    assert((await introductionPages.boundingBox()).width >= 30);
    assert.equal((await fills())[0], '0%');
    await introductionPages.fill('7');

    const mode = screen.locator('#blueprint-change-mode');
    assert.equal(await mode.textContent(), '전체 설계');
    const modeBox = await mode.boundingBox();
    const memoBox = await button('메모').boundingBox();
    assert(modeBox.x < memoBox.x);
    assert(await mode.evaluate(node => Math.abs(parseFloat(getComputedStyle(node).fontSize)
      / parseFloat(getComputedStyle(node.parentElement).fontSize) - .68) < .01));
    await mode.tap();
    await screen.getByRole('dialog').getByRole('button', { name: '핵심 설계', exact: true }).tap();
    assert.equal(await mode.textContent(), '핵심 설계');
    await mode.tap();
    await screen.getByRole('dialog').getByRole('button', { name: '전체 설계', exact: true }).tap();
    await screen.getByRole('navigation', { name: '단계별 이동' }).getByRole('button', { name: '도입', exact: true }).tap();
    assert.equal(await screen.getByText('다음 단계와의 연결', { exact: true }).count(), 0);
    assert.equal(await input('훅').getAttribute('placeholder'), '');
    assert.equal(await input('훅').inputValue(), previousDraft.values.hook);
    assert(await screen.locator('#blueprint-item-relation textarea').isHidden());
    const width = (await input('훅').boundingBox()).width;
    await tap('훅 예시');
    const inputBox = await input('훅').boundingBox();
    const examplesBox = await screen.locator('#blueprint-examples-hook').boundingBox();
    assert.equal(inputBox.width, width);
    assert(examplesBox.width > width);
    const art = await screen.locator('#blueprint-item-hook .blueprint-item-art').boundingBox();
    const title = await screen.locator('#blueprint-item-hook .blueprint-item-heading h4').boundingBox();
    assert(art.x + art.width < title.x);
    assert(art.y + art.height <= inputBox.y);
    assert.equal(art.x, inputBox.x);
    assert(art.width <= examplesBox.width * .16);
    assert.equal(await input('훅').evaluate(node => getComputedStyle(node).fontSize), '14px');
    assert(examplesBox.y >= inputBox.y + inputBox.height);
    assert(await screen.locator('#blueprint-examples-intro').isHidden());
    await tap('훅 예시');
    assert(await screen.locator('#blueprint-examples-hook').isHidden());

    for (const name of ['저장 메뉴', '초기화 및 기본값', '전체 설계', '설계도 확인']) {
      await tap(name);
      const popup = screen.getByRole('dialog');
      await popup.waitFor();
      await page.touchscreen.tap(4, 4);
      await popup.waitFor({ state: 'hidden' });
    }
    await tap('훅 작성 내용 삭제');
    const confirmPopup = screen.locator('#blueprint-confirm-dialog');
    await confirmPopup.waitFor();
    await page.touchscreen.tap(4, 4);
    await confirmPopup.waitFor({ state: 'hidden' });
    assert.equal(await input('훅').inputValue(), previousDraft.values.hook);

    // Simulate the panned visual viewport that a mobile keyboard can produce.
    await input('훅').tap();
    await page.evaluate(() => {
      Object.defineProperty(visualViewport, 'offsetTop', { configurable: true, value: 95 });
      Object.defineProperty(visualViewport, 'height', { configurable: true, value: 330 });
      visualViewport.dispatchEvent(new Event('scroll'));
      visualViewport.dispatchEvent(new Event('resize'));
    });
    await footer.waitFor({ state: 'hidden' });
    assert.deepEqual(await screen.evaluate(node => [node.getBoundingClientRect().top, node.clientHeight]), [95, 330]);
    const focused = await input('훅').boundingBox();
    assert(focused.y >= 95 && focused.y + focused.height <= 425);
    await page.evaluate(() => {
      document.activeElement.blur();
      delete visualViewport.offsetTop;
      delete visualViewport.height;
      visualViewport.dispatchEvent(new Event('resize'));
    });
    await footer.waitFor({ state: 'visible' });
    assert.equal((await screen.boundingBox()).y, 0);

    const reader = screen.locator('#blueprint-reader-dialog');
    const scroll = await screen.locator('#blueprint-body').evaluate(node => node.scrollTop);
    await tap('설계도 확인');
    assert(await reader.isVisible());
    await reader.getByRole('button', { name: '닫기', exact: true }).tap();
    assert.equal(await screen.locator('#blueprint-body').evaluate(node => node.scrollTop), scroll);
    const readerTouch = await page.context().newCDPSession(page);
    async function swipeReader(dx, dy = 0) {
      const card = reader.locator('.blueprint-reader-item').first();
      await card.scrollIntoViewIfNeeded();
      const { x, y, width, height } = await card.boundingBox();
      const start = { x: Math.round(x + width * .8), y: Math.round(y + height / 2) };
      await readerTouch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
      for (let i = 1; i <= 6; i++) {
        await readerTouch.send('Input.dispatchTouchEvent', {
          type: 'touchMove', touchPoints: [{ x: start.x + dx * i / 6, y: start.y + dy * i / 6 }]
        });
      }
      if (Math.abs(dx) > 12) {
        assert(await reader.evaluate(node => new DOMMatrixReadOnly(getComputedStyle(node).transform).m41) * dx > 0);
      }
      await readerTouch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await tap('설계도 확인');
    const appearance = await reader.evaluate(node => {
      const card = node.querySelector('.blueprint-reader-item');
      const text = card.querySelector('.blueprint-reader-text');
      const title = getComputedStyle(node.querySelector('.blueprint-reader-title'));
      const category = getComputedStyle(node.querySelector('.blueprint-reader h3'));
      const ornament = node.querySelector('.detail-title-divider');
      return {
        frame: getComputedStyle(node).borderTopColor,
        card: getComputedStyle(card).backgroundImage,
        label: getComputedStyle(card.querySelector('strong')).color,
        body: getComputedStyle(text).backgroundImage,
        ink: getComputedStyle(text).color,
        emptyBody: text.textContent,
        title: title.textAlign,
        category: category.textAlign,
        ornament: ornament.getAttribute('src'),
        columns: getComputedStyle(node.querySelector('.blueprint-reader')).gridTemplateColumns.split(' ').length,
        noOverflow: node.scrollWidth <= node.clientWidth
      };
    });
    assert.equal(appearance.frame, 'rgb(16, 36, 57)');
    assert(appearance.card.includes('rgb(68, 100, 120)'));
    assert.equal(appearance.label, 'rgb(255, 255, 255)');
    assert(appearance.body.includes('rgb(231, 237, 241)'));
    assert.equal(appearance.ink, 'rgb(0, 0, 0)');
    assert.equal(appearance.emptyBody, '');
    assert.equal(appearance.title, 'center');
    assert.equal(appearance.category, 'center');
    assert.deepEqual(await reader.locator('.blueprint-reader-item strong').first().evaluate(node => {
      const style = getComputedStyle(node);
      return [style.textAlign, style.fontWeight];
    }), ['end', '400']);
    assert.equal(appearance.ornament, 'images/core/sub-nav/title_divider.webp');
    assert.equal(appearance.columns, 2);
    assert(appearance.noOverflow);
    await swipeReader(0, -80);
    await page.waitForFunction(() => document.getElementById('blueprint-reader-dialog').scrollTop > 0);
    await swipeReader(35);
    await page.waitForFunction(() => getComputedStyle(document.getElementById('blueprint-reader-dialog')).transform === 'none');
    assert(await reader.isVisible());
    await swipeReader(-90);
    await reader.waitFor({ state: 'hidden' });
    // Reopen independently of Chromium's synthetic touch sequence.
    await button('설계도 확인').click();
    await swipeReader(110);
    await reader.waitFor({ state: 'hidden' });
    assert.equal(await screen.locator('#blueprint-nav-introduction').getAttribute('aria-current'), 'step');
    assert.equal(await screen.locator('#blueprint-body').evaluate(node => node.scrollTop), scroll);
    await button('설계도 확인').click();
    await reader.locator('.blueprint-reader-item').filter({ hasText: '훅' }).click();
    await reader.waitFor({ state: 'hidden' });
    assert.equal(await screen.locator('#blueprint-nav-introduction').getAttribute('aria-current'), 'step');
    await readerTouch.detach();
    await button('훅 작성 내용 삭제').click();
    await confirmPopup.getByRole('button', { name: '취소', exact: true }).tap();
    assert.equal(await input('훅').inputValue(), previousDraft.values.hook);
    await tap('메모');
    const grip = button('상태 정보 접기 또는 펼치기');
    await grip.tap();
    assert.equal(await grip.getAttribute('aria-expanded'), 'false');
    assert.equal(await screen.locator('#blueprint-status-main').evaluate(el => el.inert), true);
    assert.equal(await screen.locator('#blueprint-status-memo').evaluate(node => node.inert), true);
    await tap('메모');
    assert(await input('메모').isVisible());
    await tap('메모');
    await grip.tap();
    assert.equal(await grip.getAttribute('aria-expanded'), 'true');
    await tap('메모');
    assert.equal(await input('메모').inputValue(), previousDraft.memo);
    const reopened = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
    assert.deepEqual(reopened, { ...previousDraft, updatedAt: reopened.updatedAt });

    await tap('주요 인물·관계 생략');
    assert.equal(await input('주요 인물·관계').inputValue(), previousDraft.values.relation);
    assert.equal((await fills())[0], '40%');
    await tap('초기화 및 기본값');
    await tap('기본값');
    await confirm('예');
    const updated = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
    assert.deepEqual(updated, previousDraft);
    await tap('저장 메뉴');
    await tap('저장');
    await tap('보관함 저장');
    const notice = screen.getByRole('status');
    await notice.getByText('보관함에 저장되었습니다.').waitFor();
    assert.equal(await notice.evaluate(node => getComputedStyle(node).borderTopColor), 'rgb(162, 222, 240)');
    const savedEntry = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
    assert.deepEqual(savedEntry, {
      ...previousDraft, mode: 'full', omitted: { relation: false },
      pages: { ...previousDraft.pages, introduction: 5 }, updatedAt: savedEntry.updatedAt
    });
    await page.waitForFunction(() => document.getElementById('blueprint-notice').classList.contains('is-fading'));
    await notice.waitFor({ state: 'hidden' });
    const memoControl = button('메모');
    const mainStatus = screen.locator('#blueprint-status-main');
    const fullHeight = (await mainStatus.boundingBox()).height;
    const memoControlBox = await memoControl.boundingBox();
    const x = memoControlBox.x + memoControlBox.width / 2;
    const y = memoControlBox.y + memoControlBox.height / 2;
    const dragTouch = await page.context().newCDPSession(page);
    const point = (type, points) => dragTouch.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    await point('touchStart', [{ x, y }]);
    await point('touchMove', [{ x, y: y - 30 }]);
    await page.waitForFunction(() => document.getElementById('blueprint-status-main').classList.contains('is-dragging'));
    const partial = (await mainStatus.boundingBox()).height;
    assert(partial < fullHeight && partial > 0);
    await point('touchMove', [{ x, y: y - 12 }]);
    await page.waitForFunction(height => document.getElementById('blueprint-status-main').getBoundingClientRect().height > height, partial);
    await point('touchMove', [{ x, y: y - 56 }]);
    await point('touchEnd', []);
    assert.equal(await grip.getAttribute('aria-expanded'), 'false');
    assert.equal(await memoControl.getAttribute('aria-expanded'), 'false');
    await mainStatus.evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
    assert(await screen.locator('#blueprint-work-title').isHidden());
    const gripBox = await grip.boundingBox();
    const gripPoint = { x: gripBox.x + gripBox.width * .5, y: gripBox.y + gripBox.height * .5 };
    await point('touchStart', [gripPoint]);
    await point('touchMove', [{ ...gripPoint, y: gripPoint.y + 48 }]);
    await page.waitForFunction(() => document.getElementById('blueprint-status-main').getBoundingClientRect().height > 0);
    await point('touchEnd', []);
    assert.equal(await grip.getAttribute('aria-expanded'), 'true');
    assert.equal(await memoControl.getAttribute('aria-expanded'), 'false');
    await mainStatus.evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
    await dragTouch.detach();
    await memoControl.tap();
    await button('훅 작성 내용 삭제').evaluate(node => node.scrollIntoView({ block: 'center' }));
    await tap('훅 작성 내용 삭제');
    await confirmPopup.getByRole('button', { name: '삭제', exact: true }).tap();
    await page.waitForFunction(() => document.querySelector('#blueprint-item-hook textarea').value === '');
    assert.equal(await input('훅').inputValue(), '');
    assert.equal(await input('주요 인물·관계').inputValue(), previousDraft.values.relation);
    assert.equal((await fills())[0], '20%');
    await input('훅').fill(previousDraft.values.hook);
    await input('훅').blur();

    // Exercise navigation on a real Chromium touch surface at points away from the old edge-only zone.
    await page.evaluate(() => {
      window.blueprintSounds = [];
      UI_SOUND.play = name => blueprintSounds.push(name);
    });
    const clearSounds = () => page.evaluate(() => { blueprintSounds.length = 0; });
    const sounds = () => page.evaluate(() => blueprintSounds.slice());
    await tap('메모');
    assert.deepEqual(await sounds(), ['softTouch1']);
    await tap('메모');
    await clearSounds();
    await stepNav.getByRole('button', { name: '계기', exact: true }).tap();
    await stepNav.getByRole('button', { name: '도입', exact: true }).tap();
    assert.deepEqual(await sounds(), ['card', 'card']);
    const cdp = await page.context().newCDPSession(page);
    async function swipe(dx, expectedSound = dx > 0 ? 'softTouch5New' : 'softPage3New', field = false) {
      await clearSounds();
      const workspace = screen.locator('#blueprint-body');
      await workspace.locator('#blueprint-view').evaluate(node =>
        Promise.allSettled(node.getAnimations().map(animation => animation.finished)));
      if (field === true) await input('훅').scrollIntoViewIfNeeded();
      const target = await workspace.evaluate((node, field) => {
        if (!field) node.scrollTop = node.querySelector('#blueprint-scroll-lead').offsetHeight;
        const heading = node.querySelector(field === 'review' ? '.blueprint-review-item span' :
          field ? '#blueprint-item-hook textarea' : '.blueprint-step-intro');
        const box = (heading ?? node).getBoundingClientRect();
        return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + (heading ? box.height / 2 : 25)) };
      }, field);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [target] });
      for (let i = 1; i <= 6; i++) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove', touchPoints: [{ x: target.x + dx * i / 6, y: target.y }]
        });
      }
      const cue = dx > 0 ? '::before' : '::after';
      await page.waitForFunction(cue => {
        const node = document.getElementById('screen-story-blueprint');
        return Number(getComputedStyle(node, cue).opacity) > .8;
      }, cue);
      assert.deepEqual(await sounds(), []);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      assert.deepEqual(await sounds(), [expectedSound]);
      assert(!await screen.evaluate(node => node.matches('.is-back-swiping, .is-forward-swiping')));

    }
    function expectPage(name) {
      return page.waitForFunction(name => document.getElementById('screen-story-blueprint').dataset.page === name, name);
    }

    await stepNav.getByRole('button', { name: '최종 검수', exact: true }).tap();
    const review = screen.locator('.blueprint-review-item select').first();
    await review.selectOption('완료');
    await swipe(105, 'softTouch5New', 'review');
    await screen.locator('#blueprint-nav-ending[aria-current="step"]').waitFor();
    await swipe(-105);
    assert.equal(await review.inputValue(), '완료');
    await stepNav.getByRole('button', { name: '도입', exact: true }).tap();

    const status = screen.locator('#blueprint-status');
    const panelGeometry = locator => locator.evaluate(node => {
      const parent = node.closest('#screen-story-blueprint').getBoundingClientRect();
      const panel = node.getBoundingClientRect();
      return { y: panel.y - parent.y, width: panel.width, height: panel.height };
    });
    const statusBefore = await panelGeometry(status);
    const footerBefore = await panelGeometry(footer);
    await swipe(-105, 'softPage3New', true);
    await screen.locator('#blueprint-nav-incident[aria-current="step"]').waitFor();
    assert.deepEqual(await panelGeometry(status), statusBefore);
    assert.deepEqual(await panelGeometry(footer), footerBefore);
    await swipe(105);
    await screen.locator('#blueprint-nav-introduction[aria-current="step"]').waitFor();
    await swipe(105);
    await screen.locator('#blueprint-nav-prelude[aria-current="step"]').waitFor();

    await screen.evaluate(node => node.style.setProperty('--blueprint-safe-bottom', '34px'));
    const paddedFooter = await footer.boundingBox();
    assert(Math.abs(paddedFooter.y + paddedFooter.height - (footerBefore.y + footerBefore.height)) < 1);
    assert(Math.abs(paddedFooter.height - footerBefore.height - 3) < 1);
    const safeButtons = await footer.locator('.blueprint-management button').evaluateAll(nodes =>
      nodes.map(node => node.getBoundingClientRect().toJSON()));
    assert(safeButtons.every(box => box.height >= 44 && box.bottom <= paddedFooter.y + paddedFooter.height - 34));
    const last = input('도달점');
    await last.evaluate(node => node.scrollIntoView({ block: 'end' }));
    const lastBox = await last.boundingBox();
    assert(lastBox.y + lastBox.height <= paddedFooter.y);
    await last.fill('도달점\n'.repeat(50));
    await last.evaluate(node => {
      node.focus();
      node.setSelectionRange(node.value.length, node.value.length);
      Object.defineProperty(visualViewport, 'height', { configurable: true, value: 330 });
      visualViewport.dispatchEvent(new Event('resize'));
    });
    await footer.waitFor({ state: 'hidden' });
    const editorBody = screen.locator('#blueprint-body');
    await editorBody.evaluate(node => { node.scrollTop = node.scrollHeight; });
    await last.press('Enter');
    await last.press('Enter');
    assert(await last.evaluate(node => {
      const bounds = node.closest('#blueprint-body').getBoundingClientRect();
      const bottom = node.getBoundingClientRect().bottom;
      return bottom > bounds.top && bottom <= bounds.bottom + 1;
    }));
    assert((await last.inputValue()).endsWith('\n\n\n'));
    await last.evaluate(node => {
      node.blur();
      delete visualViewport.height;
      visualViewport.dispatchEvent(new Event('resize'));
    });
    await footer.waitFor({ state: 'visible' });

    await swipe(105, 'softTouch5New');
    await screen.locator('#blueprint-archive-dialog').waitFor({ state: 'visible' });
    await screen.locator('#blueprint-archive-dialog').getByRole('button', { name: '닫기', exact: true }).tap();
    await expectPage('editor');
    await input('작품 제목').fill('초기화 확인용');
    await tap('초기화 및 기본값');
    await tap('초기화');
    await confirm('예');
    assert.equal(await input('작품 제목').inputValue(), '');
    assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey), savedEntry);
    await stepNav.getByRole('button', { name: '사전 설계', exact: true }).tap();
    await swipe(105, 'softTouch5New');
    await expectPage('menu');
    await swipe(105, 'softTouch5New');
    await page.locator('#screen-home.active').waitFor();
    assert(!((await page.locator('meta[name="viewport"]').getAttribute('content')).includes('viewport-fit=cover')));
    await cdp.detach();
    assert.deepEqual(errors, []);
    console.log('PASS story blueprint workspace: compact layout, progress, keyboard geometry, save cancellation and existing draft compatibility.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
