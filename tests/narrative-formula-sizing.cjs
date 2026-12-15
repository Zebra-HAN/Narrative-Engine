const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const url = process.env.PERF_TEST_URL || 'http://127.0.0.1:8000';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const [width, height, scale] of [[1100,850,1.25], [320,850,3], [850,320,3]]) {
      const page = await browser.newPage({ viewport: { width, height }, isMobile: scale === 3, deviceScaleFactor: scale });
      await page.goto(url);
      const count = await page.evaluate(async () => {
        await document.fonts.ready;
        const screen = document.querySelector('#screen-story-blueprint');
        screen.classList.add('active');
        const grid = document.createElement('div');
        grid.className = 'blueprint-v2-formula';
        grid.id = 'formula-sizing-fixture';
        grid.style.width = 'min(100%, 260px)';
        screen.append(grid);
        const review = NARRATIVE_SHORT_LONG_REVIEW;
        const formulas = [...Object.values(NARRATIVE_UPGRADE_FORMULAS.formulas),
          ...Object.values(review.prelude).map(item => item.base),
          ...Object.values(review.items).flatMap(item => [item.base, ...item.additional])];
        for (const formula of formulas) {
          const sentence = document.createElement('div');
          sentence.className = 'narrative-inline-formula';
          sentence.style.width = '100%';
          sentence.style.boxSizing = 'border-box';
          grid.append(sentence);
          const parts = narrativeFormulaInput.cleanParts(formula.sentence.split(/_{3,}/));
          sentence.append(parts[0]);
          parts.slice(1).forEach((text, index) => {
            narrativeFormulaInput.appendBlank(sentence, {
              text, placeholder: formula.hints[index], value: '', label: formula.hints[index], onInput() {}
            });
          });
        }
        await document.fonts.ready;
        await new Promise(requestAnimationFrame);
        return grid.querySelectorAll('textarea').length;
      });
      // Read Chromium’s native placeholder text, whose layout is inside a closed shadow root.
      const session = await page.context().newCDPSession(page);
      const { root } = await session.send('DOM.getDocument');
      const { nodeId } = await session.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#formula-sizing-fixture' });
      const { node } = await session.send('DOM.describeNode', { nodeId, depth: -1, pierce: true });
      const textNodes = [];
      function collect(node) {
        if (node.nodeName === 'TEXTAREA') {
          const hint = node.shadowRoots[0].children.find(child => child.attributes?.includes('placeholder'));
          if (hint) textNodes.push(hint.children[0].backendNodeId);
        }
        node.children?.forEach(collect);
      }
      collect(node);
      assert.equal(textNodes.length, count);
      const results = await Promise.all(textNodes.map(async backendNodeId => {
        const { object } = await session.send('DOM.resolveNode', { backendNodeId });
        const { result, exceptionDetails } = await session.send('Runtime.callFunctionOn', { objectId: object.objectId, returnByValue: true, functionDeclaration: String(function () {
          const textarea = this.getRootNode().host;
          const clip = textarea.getBoundingClientRect();
          const range = document.createRange();
          range.selectNode(this);
          const lines = [...range.getClientRects()];
          const outside = lines.some(line => line.bottom > clip.bottom + 1 || line.top < clip.top - 1 ||
            line.right > clip.right + 1 || line.left < clip.left - 1);
          if (!outside && lines.length && textarea.placeholder === this.textContent) return null;
          return { text: this.textContent, bounds: clip.toJSON(), lines: lines.map(rect => rect.toJSON()) };
        }) });
        assert.equal(exceptionDetails, undefined);
        return result.value;
      }));
      const clipped = results.filter(Boolean);
      assert.equal(clipped.length, 0, JSON.stringify({ width, height, firstClipped: clipped[0] }));
      console.log(`PASS ${count} formula hints at ${width} × ${height}`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
