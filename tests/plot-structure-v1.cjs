const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname,'../data/plot-structure-v1.js'),'utf8');
const catalog = vm.runInNewContext(source + '\nPLOT_STRUCTURE_V1');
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
    for (const width of [393, 1100]) {
      const page = await browser.newPage({ viewport: {width,height:852}, hasTouch:width===393,
        isMobile:width===393, permissions:['clipboard-read','clipboard-write'], serviceWorkers:'block' });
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
      assert.equal(await dialog.locator('.plot-choices button').count(),58);
      await dialog.getByLabel('메뉴 검색').fill('N03-01');
      await button('인정').click();
      await dialog.getByLabel('작품 맥락 직접 입력').fill('마을 사람들의 인정을 바란다');
      await button('집중 보기').click();
      await button('적용').click();
      await select('Want');
      assert.equal(await dialog.locator('.plot-choices button').count(),4);
      await button('이기기').click();
      await button('적용').click();
      await select('Need');
      assert(await dialog.locator('.plot-choices').getByRole('button',{name:'인정',exact:true}).count());
      await button('전체 메뉴').click();
      await dialog.getByLabel('메뉴 검색').fill('자유');
      await button('자유').click();
      await select('보상');
      await dialog.getByLabel('메뉴 검색').fill('V10');
      await button('인정·평판').click();
      await dialog.getByLabel('방향',{exact:true}).selectOption('회복');
      await dialog.getByText('세부 자료 · 작품 사례 보기',{exact:true}).click();
      assert((await dialog.locator('.plot-editor details').textContent()).includes('C'));
      await button('적용').click();
      await select('대가/실패');
      await dialog.getByLabel('Want 결과').selectOption('실패');
      await button('적용').click();
      await button('닫기').click();
      const saved = await board();
      assert.equal(saved.blocks.length,11);
      assert.equal(saved.blocks.find(b=>b.plotRole==='reward').plot.direction,'회복');
      assert.equal(saved.blocks.find(b=>b.plotRole==='need').plot.name,'인정');
      assert.equal(saved.blocks.find(b=>b.plotRole==='cost').plot.id,undefined);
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
