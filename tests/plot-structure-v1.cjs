const { openLegacyShort } = require('./legacy-short-fixture.cjs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname,'../data/plot-structure-v1.js'),'utf8');
const catalog = vm.runInNewContext(source + '\nPLOT_STRUCTURE_V1');
const revised = vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../data/need-creator-v2.js'),'utf8')+'\nNEED_CREATOR_V2');
assert.equal(revised.rows.length,56);
assert.equal(new Set(revised.rows.map(r=>r.group)).size,8);
const ids = new Set();
for (const [key,count] of Object.entries({need:58,want:73,values:29,cards:47})) {
  assert.equal(catalog[key].length,count);
  for (const row of catalog[key]) {
    assert(!ids.has(row.id),row.id);
    ids.add(row.id);
  }
}
for (const card of catalog.cards) assert(ids.has(card.need) && ids.has(card.want),card.id);
for (const example of catalog.cases) assert(example.ids.every(id=>ids.has(id)),example.ref);
assert.equal(catalog.variants.length,7);
for (const row of catalog.variants) assert(ids.has(row[2].split(' ')[0]),row[0]);


(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [320, 393, 852, 1100]) {
      const page = await browser.newPage({ viewport: {width,height:width===852?393:852}, hasTouch:width!==1100,
        isMobile:width!==1100, permissions:['clipboard-read','clipboard-write'], serviceWorkers:'block' });
      page.setDefaultTimeout(10000);
      await page.route(/fonts\.(googleapis|gstatic)\.com/,route=>route.abort());
      await page.goto(process.env.PERF_TEST_URL || 'http://localhost:8000');
      const button = name => page.getByRole('button',{name,exact:true});
      await page.locator('#btn-story-blueprint').click();
      await openLegacyShort(page);
      await button('서사 보드 미니맵').click();
      const mini = button('서사 보드 열기');
      await mini.click();
      const dialog = page.locator('.narrative-board-dialog');
      const editor = page.locator('.plot-workroom');
      const board = () => page.evaluate(() => {
        const key = Object.keys(localStorage).find(k=>k.startsWith('narrative_blueprint_draft_v1:'));
        const value = JSON.parse(localStorage[key]).board;
        if (!narrativeBoard.isValid(value)) throw Error('invalid work');
        return value;
      });
      const select = async name => {
        const title = { Need: '근본적 욕구 · Need', Want: '구체적 목표 · Want' }[name] || name;
        await dialog.getByRole('button', {name:title+' 내용 편집', exact:true}).click();
      };
      await select('Need');
      const initial = await board();
      assert.equal(await editor.locator('.plot-categories button').count(),8);
      const menuCategories = editor.locator('.plot-categories button');
      let needCount = 0;
      for (const category of await menuCategories.all()) {
        await category.click();
        const options = editor.getByRole('group', { name: '대표 항목' }).getByRole('button');
        needCount += await options.count();
        assert(await options.evaluateAll(nodes => nodes.every(node =>
          node.querySelector('svg') && node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1)));
        assert(await editor.locator('.plot-categories').evaluate(node => node.scrollWidth <= node.clientWidth));
      }
      assert.equal(needCount, 56);
      assert.equal(await editor.locator('.plot-selection-summary .plot-node').count(),4);
      assert.equal(await editor.locator('.plot-wire').count(),0);
      assert.equal(await editor.getByLabel('메뉴 검색').count(),0);
      assert.equal(await editor.locator('.plot-result').evaluate(node => getComputedStyle(node).backgroundColor),'rgb(255, 255, 255)');
      assert.equal(await editor.locator('.plot-options-pane').evaluate(node => getComputedStyle(node).overflowY),'auto');
      await button('자아·존중·자유').click();
      await editor.getByRole('button',{name:'인정·명예',exact:true}).click();
      const completed = editor.getByLabel('작품 맥락 직접 입력');
      const original=await completed.inputValue();
      await editor.getByRole('button',{name:'관계·유대',exact:true}).click();
      assert.equal(await editor.getByRole('group',{name:'세부 욕구'}).count(),0);
      assert.equal(await completed.inputValue(),original);
      await editor.getByRole('button',{name:'자아·존중·자유',exact:true}).click();
      await editor.getByRole('button',{name:'인정·명예',exact:true}).click();
      assert.equal(await completed.inputValue(),'');
      await editor.getByRole('button',{name:'인정·명예',exact:true}).click();
      assert(!((await completed.inputValue()).startsWith('주인공은')));
      assert.equal(await completed.evaluate(node=>getComputedStyle(node).textAlign),'left');
      await button('완성 문장 편집').click();
      assert(await completed.evaluate(node => node === document.activeElement));
      assert(await editor.locator('.plot-edit-result').evaluate(node => {
        const rect = node.getBoundingClientRect(), card = node.parentElement.getBoundingClientRect();
        return rect.x + rect.width / 2 > card.x + card.width / 2 && rect.right <= card.right;
      }));
      const cards = editor.getByRole('group', { name: '대표 항목' });
      assert.equal(await cards.locator('button > svg').count(), await cards.getByRole('button').count());
      assert.equal(await editor.locator('.plot-case-disclosure').evaluate(node => node.open), false);
      await editor.locator('.plot-case-disclosure summary').click();
      assert(await editor.getByRole('group', { name: '사례 종류' }).isVisible());
      await editor.locator('.plot-case-selectable').first().click();
      assert.equal(await editor.getByRole('textbox', { name: '근본적 욕구', exact: true }).inputValue(), '인정·명예');
      await editor.locator('.plot-case-disclosure summary').click();
      for (const [label, value] of [['세부 욕구', '직접 적은 욕구'], ['방향', '지키기'], ['대상', '마을 동료들']]) {
        await editor.getByRole('textbox', { name: label, exact: true }).fill(value);
      }
      await editor.getByRole('textbox', { name: '방향', exact: true }).fill('');
      assert.equal(await editor.getByRole('textbox', { name: '방향', exact: true }).inputValue(), '');
      assert.equal(await editor.getByRole('textbox', { name: '세부 욕구', exact: true }).inputValue(), '직접 적은 욕구');
      assert.equal(await editor.getByRole('textbox', { name: '대상', exact: true }).inputValue(), '마을 동료들');
      assert.equal(await button('미선택').count(), 0);
      const target = editor.getByLabel('대상',{exact:true}).filter({visible:true});
      const targetField = target.and(editor.locator('textarea'));
      await targetField.fill('오랫동안 연락하지 못했던 가족과 마을의 동료들 '.repeat(8));
      for (const field of [targetField,completed]) {
        assert(await field.evaluate(node => node.scrollHeight <= node.clientHeight + 1));
      }
      await targetField.fill('');
      await editor.getByLabel('작품 맥락 직접 입력').fill('마을 사람들의 인정을 바란다');
      await button('블록에 적용').click();
      assert.deepEqual((await board()).camera,initial.camera);
      await select('Want');
      await button('성취·성장').click();
      await button('이기기').click();
      await button('블록에 적용').click();
      await select('Need');
      const prior = await board();
      await button('자아·존중·자유').click();
      await editor.getByRole('button',{name:'자유·선택권',exact:true}).click();
      await button('취소').click();
      assert.deepEqual(await board(),prior);
      await select('보상');
      await editor.getByLabel('메뉴 검색').fill('V10');
      await button('명예·외부 인정 획득').click();
      await button('회복').click();
      await editor.getByRole('button',{name:'실제 작품',exact:true}).click();
      assert.equal(await editor.getByRole('button',{name:'충족',exact:true}).count(),0);
      await button('블록에 적용').click();
      await select('대가/실패');
      await button('실패').click();
      await button('대가 추가').click();
      await editor.getByLabel('메뉴 검색').fill('V19');
      await editor.getByRole('group',{name:'대표 항목'}).getByRole('button').first().click();
      await button('블록에 적용').click();
      await button('닫기').click();
      const saved = await board();
      assert.equal(saved.blocks.length,11);
      assert.equal(saved.blocks.find(b=>b.plotRole==='reward').plot.direction,'회복');
      assert.equal(saved.blocks.find(b=>b.plotRole==='need').plot.name,'인정·명예');
      assert.equal(saved.blocks.find(b=>b.plotRole==='cost').plot.id,undefined);
      assert.equal(JSON.parse(saved.blocks.find(b=>b.plotRole==='cost').plot.additionalCosts)[0].id,'V19');
      assert((await mini.textContent()).includes('마을'));
      await mini.click();
      assert.deepEqual((await board()).blocks,saved.blocks);
      await button('닫기').click();
      await button('저장 메뉴').click();
      await button('저장').click();
      await button('다른 기기에 저장').click();
      const exported = await page.evaluate(async () => JSON.parse(await navigator.clipboard.readText()));
      assert.deepEqual(exported.data.board.blocks,saved.blocks);
      assert.deepEqual(exported.data.board.links,saved.links);
      const migrated = await page.evaluate(source=>{
        const legacy=structuredClone(source);
        legacy.blocks=legacy.blocks.filter(b=>!b.plotRole);
        delete legacy.plotVersion;
        legacy.blocks[0].body='기존 작품 문장';
        const owner={board:legacy}, open=()=>narrativeBoard.open(owner,{persist(){},updateMini(){}});
        open(); document.querySelector('.narrative-board-dialog[open]').close();
        open(); document.querySelector('.narrative-board-dialog[open]').close();
        return owner.board;
      },saved);
      assert.equal(migrated.blocks.length,11);
      assert.equal(migrated.blocks[0].body,'기존 작품 문장');
      assert.deepEqual(migrated.links,saved.links);
      await mini.click();
      const confirm = page.getByRole('dialog', {name:'기존 문장을 변경하시겠습니까?'});
      const byRole = async role => (await board()).blocks.find(b => b.plotRole===role);
      const pickResult = prefix => editor.locator('.plot-linked-results').getByRole('button', {name:new RegExp('^'+prefix+' ·')}).click();

      await select('대가/실패');
      await completed.fill('직접 작성한 기존 대가');
      await button('블록에 적용').click();
      const priorCost = await byRole('cost');
      assert.equal(priorCost.plot.additionalCosts, saved.blocks.find(b=>b.plotRole==='cost').plot.additionalCosts);

      await select('Want');
      await completed.fill('불량아가 되고 싶다');
      await pickResult('실패');
      const beforeApply = await board();
      await button('블록에 적용').click();
      assert(await confirm.isVisible());
      assert((await confirm.textContent()).includes('직접 작성한 기존 대가'));
      assert((await confirm.textContent()).includes('불량아가 되지 못했다'));
      await confirm.getByRole('button',{name:'취소',exact:true}).click();
      assert.equal(await confirm.count(),0);
      assert.equal(await completed.inputValue(),'불량아가 되고 싶다');
      assert.deepEqual(await board(),beforeApply);

      await button('블록에 적용').click();
      if (width === 393) {
        const cdp = await page.context().newCDPSession(page);
        const rect = await confirm.locator('h3').boundingBox();
        const x = Math.round(rect.x + rect.width / 2);
        const y = Math.round(rect.y + rect.height / 2);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        for (let offset = 15; offset <= 120; offset += 15) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + offset, y }] });
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await cdp.detach();
      } else await page.keyboard.press('Escape');
      await confirm.waitFor({state:'hidden'});
      assert.deepEqual(await board(),beforeApply);
      assert(await completed.isVisible());

      await button('블록에 적용').click();
      await confirm.getByRole('button',{name:'변경',exact:true}).click();
      const changed = await byRole('cost');
      assert.equal(changed.body,'불량아가 되지 못했다');
      assert.equal(changed.plot.outcome,'실패');
      assert.equal(changed.plot.additionalCosts,priorCost.plot.additionalCosts);
      await button('실행 취소').click();
      assert.deepEqual(await byRole('cost'),priorCost);
      assert.deepEqual(await byRole('want'),beforeApply.blocks.find(b=>b.plotRole==='want'));

      // A blank linked result needs no replacement prompt of its own; separate costs still survive.
      await select('대가/실패');
      await completed.fill('');
      await button('블록에 적용').click();
      await select('Want');
      await completed.fill('불량아가 되고 싶다');
      await pickResult('실패');
      await button('블록에 적용').click();
      // Want itself now stored the selected '이기기'; its replacement still needs consent.
      assert(await confirm.isVisible());
      assert.deepEqual(await confirm.locator('.plot-replace-preview strong').allTextContents(), ['구체적 목표']);
      await confirm.getByRole('button',{name:'변경',exact:true}).click();
      assert.equal((await byRole('cost')).body,'불량아가 되지 못했다');
      assert.equal((await byRole('cost')).plot.additionalCosts,priorCost.plot.additionalCosts);

      // Reapplying the same result does not prompt. The same guard also covers Need → reward.
      await select('Want');
      await pickResult('실패');
      await button('블록에 적용').click();
      assert.equal(await confirm.count(),0);
      await select('Need');
      await completed.fill('아이스크림을 먹고 싶다');
      await pickResult('획득');
      const priorReward = await byRole('reward');
      assert(priorReward.body.trim());
      await button('블록에 적용').click();
      assert(await confirm.isVisible());
      await confirm.getByRole('button',{name:'변경',exact:true}).click();
      assert.equal((await byRole('reward')).body,'아이스크림을 얻었다.');
      console.log('PASS plot selections, migration, linked confirmation and cost preservation:',width);
      await page.close();
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
