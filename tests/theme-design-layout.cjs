const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args:['--no-sandbox'] });
  try {
    for (const width of [320,393,1100]) {
      const context=await browser.newContext({viewport:{width,height:852},hasTouch:width<500,isMobile:width<500,serviceWorkers:'block'});
      const page=await context.newPage();
      await page.route(/fonts\.(googleapis|gstatic)\.com/,route=>route.abort());
      await page.goto(process.env.PERF_TEST_URL||'http://127.0.0.1:8000');
      await page.locator('#btn-story-blueprint').click();
      await page.getByRole('button',{name:'단편 / 장편',exact:true}).click();
      const screen=page.locator('#screen-story-blueprint');
      const geometry=()=>screen.evaluate(s=>{
        const body=s.querySelector('#blueprint-body'),view=s.querySelector('#blueprint-view');
        return [body.scrollTop,view.firstElementChild.getBoundingClientRect().top,parseFloat(getComputedStyle(view).paddingTop)];
      });
      const before=await geometry();
      const grip=screen.getByRole('button',{name:'상태 정보 접기 또는 펼치기',exact:true});
      const tools=screen.locator('.blueprint-status-tools');
      await tools.press('Enter');assert.equal(await grip.getAttribute('aria-expanded'),'false');assert.deepEqual(await geometry(),before);
      await tools.press('Enter');assert.equal(await grip.getAttribute('aria-expanded'),'true');assert.deepEqual(await geometry(),before);
      const opener=screen.getByRole('button',{name:'문제의식 · 주제 질문 찾기',exact:true});
      await opener.click();
      const modal=page.locator('.theme-modal');
      assert.equal(await modal.locator('.theme-area').count(),7);
      assert.equal(await modal.locator('.theme-area[aria-pressed=true]').getAttribute('title'),'나 자신');
      const layout=await modal.evaluate(m=>{
        const nav=m.querySelector('.theme-nav').getBoundingClientRect(),preview=m.querySelector('.theme-preview').getBoundingClientRect();
        const right=m.querySelector('.theme-right').getBoundingClientRect(),body=m.querySelector('.theme-workspace').getBoundingClientRect();
        const [left,rightField]=m.querySelectorAll(".theme-result-line");
        return {navBelow:nav.top>=preview.bottom,full:Math.abs(right.width-body.width)<2, split:left.getBoundingClientRect().right<=rightField.getBoundingClientRect().left+1};
      });
      assert(layout.navBelow&&layout.full&&layout.split);
      await modal.locator('.theme-choice').first().click();
      const pair=modal.locator('.theme-inspector>.theme-columns');
      if(await pair.locator('.theme-column:not(:empty)').count()===2){
        const boxes=await pair.locator('.theme-column').evaluateAll(cols=>cols.map(c=>({x:c.getBoundingClientRect().x,text:c.textContent})));
        assert(boxes[0].x<boxes[1].x&&boxes[0].text.includes('응용 질문')&&boxes[1].text.includes('비슷한 질문'));
      }
      const original=await modal.locator('.theme-result-issue').inputValue();
      await modal.locator('.theme-area').nth(2).click();
      await modal.locator('.theme-choice').first().click();
      const changed=await modal.locator('.theme-result-issue').inputValue();
      assert.notEqual(original,changed);
      await modal.getByRole('button',{name:'뒤로가기',exact:true}).click();
      assert.equal(await modal.locator('.theme-result-issue').inputValue(),original);
      await modal.getByRole('button',{name:'다시 앞으로',exact:true}).click();
      assert.equal(await modal.locator('.theme-result-issue').inputValue(),changed);
      const routes=modal.locator('.theme-resources>details').first();
      await routes.locator(':scope>summary').click();
      const first=routes.locator('.theme-column').first(),second=routes.locator('.theme-column').last();
      await first.locator('summary').first().click();
      // Scrolling may move the whole view, but the independent right stack does
      // not expand when the left card opens.
      assert.equal(await routes.locator(':scope>.theme-fold-content>.theme-columns>.theme-column').count(),2);
      const hiddenNav=()=>modal.evaluate(m=>m.querySelector('.theme-nav').getBoundingClientRect().bottom<=m.querySelector('.theme-right').getBoundingClientRect().top+2);
      await modal.locator('.theme-right').evaluate(el=>el.scrollTop=el.querySelector('.theme-nav').offsetHeight+1);
      assert(await hiddenNav(),'categories hide with content scroll');
      const otherRelative=await second.evaluate(el=>el.firstElementChild.offsetTop);
      await second.locator('summary').first().click();assert.equal(await second.evaluate(el=>el.firstElementChild.offsetTop),otherRelative);
      assert(await hiddenNav(),"expansion must not reveal category navigation");
      await modal.locator(".theme-right").evaluate(el=>el.scrollTop=0);assert(!await hiddenNav(),"scrolling to start reveals navigation");
      assert(await first.locator('details[open]').count()>0&&await second.locator('details[open]').count()>0);
      await modal.getByRole('button',{name:'초기화',exact:true}).click();
      const confirm=page.locator('#blueprint-confirm-dialog');
      await confirm.getByRole('button',{name:'아니오',exact:true}).click();
      assert.equal(await modal.locator('.theme-result-issue').inputValue(),changed);
      await modal.getByRole('button',{name:'초기화',exact:true}).click();
      await confirm.getByRole('button',{name:'초기화',exact:true}).click();
      assert.equal(await modal.locator('.theme-result-issue').inputValue(),'');
      await modal.getByRole('button',{name:'뒤로가기',exact:true}).click();
      assert.equal(await modal.locator('.theme-result-issue').inputValue(),changed);
      await modal.getByRole('button',{name:'적용',exact:true}).click();
      assert.equal(await screen.locator('.theme-main-field textarea').nth(1).inputValue(),changed);
      await context.close();console.log('PASS theme layout, independent scrolling, history, confirmation and apply:',width);
    }
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
