const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname,'../data/plot-structure-v1.js'),'utf8');
const catalog = vm.runInNewContext(source + '\nPLOT_STRUCTURE_V1');
const revised = vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../data/need-creator-v2.js'),'utf8')+'\nNEED_CREATOR_V2');
assert.equal(revised.rows.length,51);
assert.equal(new Set(revised.rows.map(r=>r.group)).size,8);
const ids = new Set();
for (const [key,count] of Object.entries({need:58,want:65,values:29,cards:47})) {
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
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  try {
    for (const width of [393, 852, 1100]) {
      const page = await browser.newPage({ viewport: {width,height:width===852?393:852}, hasTouch:width!==1100,
        isMobile:width!==1100, permissions:['clipboard-read','clipboard-write'], serviceWorkers:'block' });
      page.setDefaultTimeout(10000);
      await page.route(/fonts\.(googleapis|gstatic)\.com/,route=>route.abort());
      await page.goto(process.env.PERF_TEST_URL || 'http://localhost:8000');
      const button = name => page.getByRole('button',{name,exact:true});
      await page.locator('#btn-story-blueprint').click();
      await button('단편 7단계').click();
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
        await button('전체 보기').click();
        await dialog.locator('.narrative-board-block-title').filter({hasText:new RegExp('^'+name+'$')}).click();
      };
      await select('Need');
      const initial = await board();
      assert.equal(await editor.locator('.plot-categories button').count(),8);
      assert.equal(await editor.locator('.plot-branches .plot-node').count(),3);
      assert.equal(await editor.evaluate(node => getComputedStyle(node).color),'rgb(225, 231, 241)');
      assert.equal(await editor.locator('.plot-options-pane').evaluate(node => getComputedStyle(node).overflowY),'auto');
      await editor.getByLabel('메뉴 검색').fill('N03-01');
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
      assert.equal(await completed.evaluate(node=>getComputedStyle(node).textAlign),'center');
      assert.equal(await editor.getByLabel('메뉴 검색').getAttribute('placeholder'),null);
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
      await editor.getByLabel('메뉴 검색').fill('이기기');
      await button('이기기').click();
      await button('블록에 적용').click();
      await select('Need');
      const prior = await board();
      await editor.getByLabel('메뉴 검색').fill('자유');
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
      console.log('PASS plot selections, independent outcomes, migration:',width);
      await page.close();
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
