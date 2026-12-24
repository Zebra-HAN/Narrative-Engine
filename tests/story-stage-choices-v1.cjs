const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {chromium}=require('playwright'),{openLegacyShort}=require('./legacy-short-fixture.cjs');
const data=JSON.parse(JSON.stringify(vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../data/story-stage-choices-v1.js'),'utf8')+'\nSTORY_STAGE_CHOICES_V1')));
const rows=data.stages.flatMap(s=>s.groups.flatMap(g=>g.rows));
assert.equal(data.stages.length,7);assert.equal(rows.length,105);assert.equal(new Set(rows.map(r=>r.id)).size,105);
assert.equal(rows.reduce((n,x)=>n+x.details.length,0),317);assert.equal(data.cases.length,28);
for(const c of data.cases){assert.equal(c.steps.length,7);assert(c.sources.every(x=>x.startsWith('https://')));c.stageMatches.forEach((ids,i)=>ids.forEach(id=>assert(data.stages[i].groups.some(g=>g.rows.some(r=>r.id===id)))));}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
 for(const width of [320,393,1100]){
  const page=await browser.newPage({viewport:{width,height:852},isMobile:width<500,hasTouch:width<500,serviceWorkers:'block'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  await page.goto(process.env.PERF_TEST_URL||'http://127.0.0.1:8000');await page.locator('#btn-story-blueprint').click();await openLegacyShort(page);
  const btn=(n,s=page)=>s.getByRole('button',{name:n,exact:true});
  await btn('서사 보드 미니맵').click();await btn('서사 보드 열기').click();
  const board=page.locator('.narrative-board-dialog'),editor=page.locator('.plot-workroom'),body=editor.getByLabel('작품 맥락 직접 입력');
  await btn('도입 내용 편집',board).click();
  await btn('평온한 일상',editor.locator('.plot-stage-representatives')).click();
  await btn('편안한 생활',editor.locator('.plot-stage-details')).click();
  await btn('블록에 적용',editor).click();
  const saved=await page.evaluate(()=>JSON.parse(localStorage[Object.keys(localStorage).find(k=>k.startsWith('narrative_blueprint_draft_v1:'))]).board);
  assert.equal(saved.blocks.find(b=>b.stageSlot===0).body,'평온한 일상 · 편안한 생활');
  assert.equal(JSON.parse(saved.blocks.find(b=>b.stageSlot===0).plot.stageChoices)[0].id,'P01-01');
  if(width===393){
    await page.reload();await page.locator('#btn-story-blueprint').click();await openLegacyShort(page);
    await btn('서사 보드 미니맵').click();await btn('서사 보드 열기').click();
    await btn('도입 내용 편집',board).click();
    assert.equal(await body.inputValue(),'평온한 일상 · 편안한 생활');
    assert(await btn('평온한 일상 선택 제거',editor).isVisible());
    await page.screenshot({path:'/tmp/stage-menu-mobile.png'});
    await btn('취소',editor).click();
  }
  await btn('닫기').click();
  await page.evaluate(initial=>{
    window.testOwner={board:initial};initial.blocks.find(b=>b.stageSlot===0).body='이미 작성해 둔 도입 문장';delete initial.blocks.find(b=>b.stageSlot===0).plot;
    const ending=initial.blocks.find(b=>b.stageSlot===6);ending.body='기존 결말 문장';ending.plot={outcome:'부분 달성'};
    const want=initial.blocks.find(b=>b.plotRole==='want');want.body='직접 작성한 목표';
    window.originalOther=initial.blocks.filter(b=>b.plotRole).map(b=>structuredClone(b));
    narrativeBoard.open(window.testOwner,{persist(){},updateMini(){}});
  },saved);
  const open=n=>btn(n+' 내용 편집',board).click();
  const state=()=>page.evaluate(()=>structuredClone(window.testOwner.board));
  const confirm=page.getByRole('dialog',{name:'기존 문장을 변경하시겠습니까?'});
  const representativeIcons = new Set();
  const categoryIcons = new Set();
  const examples = new Map([
    ['P02-15', 'tornado'], ['P04-01', 'trending-up'], ['P04-05', 'scan-eye'],
    ['P04-06', 'flip-horizontal-2'], ['P04-07', 'scan-face']
  ]);
  const expectedIcons = await page.evaluate(names => Object.fromEntries(names.map(name =>
    [name, plotMotiveIcons.icon(name).innerHTML])), [...examples.values(), 'circle', 'signpost-big']);
  for(const [i,s] of data.stages.entries()){
    await open(s.stage);assert(await editor.locator('.plot-stage-catalog').isVisible());
    assert.equal(await editor.locator('.plot-result').evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(255, 255, 255)');
    assert.equal(await editor.locator('.plot-categories button:not(:has(svg))').count(),0);
    assert.equal(await editor.getByLabel('메뉴 검색').count(),0);
    assert.equal(await editor.locator('.plot-stage-cases').evaluate(node=>node.open),false);
    for(const g of s.groups){
      await btn(g.name,editor.locator('.plot-categories')).click();
      const entries=editor.locator('.plot-stage-representatives button');
      const categoryIcon = await btn(g.name, editor.locator('.plot-categories')).locator('svg').innerHTML();
      categoryIcons.add(categoryIcon);
      if (g.name === '행동 시작') assert.equal(categoryIcon, expectedIcons['signpost-big']);
      const signatures = await entries.evaluateAll(nodes => nodes.map(node => node.querySelector('svg')?.innerHTML));
      for (const [index, signature] of signatures.entries()) {
        assert(signature && signature !== expectedIcons.circle && !representativeIcons.has(signature), g.rows[index].name);
        representativeIcons.add(signature);
        const example = examples.get(g.rows[index].id);
        if (example) assert.equal(signature, expectedIcons[example]);
      }
      assert.deepEqual(await entries.allTextContents(),g.rows.map(r=>r.name));
      assert(await entries.evaluateAll(nodes=>nodes.every(node=>node.querySelector('svg') &&
        node.scrollWidth<=node.clientWidth+1 && node.scrollHeight<=node.clientHeight+1)));
    }
    const g=s.groups[0],r=g.rows[0];
    await btn(g.name,editor.locator('.plot-categories')).click();await btn(r.name,editor.locator('.plot-stage-representatives')).click();
    assert.deepEqual(await editor.locator('.plot-stage-details button').allTextContents(),r.details);
    await btn(r.details[0],editor.locator('.plot-stage-details')).click();
    if(i===0||i===6){
      assert.equal(await body.inputValue(),i===0?'이미 작성해 둔 도입 문장':'기존 결말 문장');
      await btn('선택 내용 추가',editor).click();assert((await body.inputValue()).includes(r.name+' · '+r.details[0]));
      await btn('블록에 적용',editor).click();await btn('취소',confirm).click();
      assert.equal((await state()).blocks.find(b=>b.stageSlot===i).body,i===0?'이미 작성해 둔 도입 문장':'기존 결말 문장');
      await btn('블록에 적용',editor).click();await btn('변경',confirm).click();
    }else{
      assert.equal(await body.inputValue(),r.name+' · '+r.details[0]);
      const g2=s.groups[1],r2=g2.rows[0];
      await btn(g2.name,editor.locator('.plot-categories')).click();await btn(r2.name,editor.locator('.plot-stage-representatives')).click();
      await btn(r2.details[0],editor.locator('.plot-stage-details')).click();
      assert.equal(await body.inputValue(),r.name+' · '+r.details[0]+'\n'+r2.name+' · '+r2.details[0]);
      await btn('블록에 적용',editor).click();
    }
    const b=(await state()).blocks.find(b=>b.stageSlot===i);
    const choices=JSON.parse(b.plot.stageChoices);assert(choices.some(x=>x.id===r.id&&x.details.includes(r.details[0])));
    await open(s.stage);assert.equal(await body.inputValue(),b.body);assert(await btn(r.name+' 선택 제거',editor).isVisible());
    if(i===6){
      assert.equal(await btn('부분 달성',editor).getAttribute('aria-pressed'),'true');
      assert.equal(await btn('미선택',editor).count(),0);
      await btn('목표 결과 (선택) 선택 해제',editor).click();
      assert.equal(await btn('부분 달성',editor).getAttribute('aria-pressed'),'false');
      assert.equal(await body.inputValue(),b.body);
      assert(await btn(r.name+' 선택 제거',editor).isVisible());
    }
    await editor.locator('.plot-stage-cases summary').click();
    const card=editor.locator('.plot-stage-cases .plot-case').first();
    if(await card.count()){const before=await body.inputValue();await card.locator('.plot-case-head').click();assert.equal(await body.inputValue(),before);assert(await card.locator('a').count());}
    assert(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth+2));
    await btn('취소',editor).click();
  }
  assert.equal(representativeIcons.size, 105);
  assert.equal(categoryIcons.size, 19);
  assert([...categoryIcons].every(icon => !representativeIcons.has(icon)));
  // Selecting or clearing a menu must not rewrite manual text or unrelated blocks.
  await open('도입');const before=await body.inputValue();await btn('선택 초기화',editor).click();assert.equal(await body.inputValue(),before);await btn('블록에 적용',editor).click();
  let b=await state();assert.equal(b.blocks.find(x=>x.stageSlot===0).body,before);assert.equal(b.blocks.find(x=>x.stageSlot===0).plot.stageChoices,undefined);
  // Generated text is cleared only after explicit selection reset and confirmation.
  await open('계기');await btn('선택 초기화',editor).click();assert.equal(await body.inputValue(),'');await btn('블록에 적용',editor).click();await btn('변경',confirm).click();
  b=await state();assert.equal(b.blocks.find(x=>x.stageSlot===1).body,'');assert.equal(b.blocks.find(x=>x.stageSlot===1).plot.stageChoices,undefined);
  assert.deepEqual(b.blocks.filter(x=>x.plotRole),await page.evaluate(()=>window.originalOther));assert.equal(b.blocks.find(x=>x.stageSlot===6).plot.outcome,'부분 달성');
  assert(await page.evaluate(()=>narrativeBoard.isValid(window.testOwner.board)));assert.deepEqual(errors,[]);
  console.log('PASS all 7 stage menu groups, multi-select, independent outcome, existing manual/auto drafts, read-only cases:',width);
  await page.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
