const {openLegacyShort}=require('./legacy-short-fixture.cjs');
const assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
try{
for(const width of [393,1100]){
const page=await browser.newPage({viewport:{width,height:852},isMobile:width<500,hasTouch:width<500,serviceWorkers:'block'});
page.setDefaultTimeout(10000);await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
await page.goto(process.env.PERF_TEST_URL||'http://127.0.0.1:8000');
const btn=(n,s=page)=>s.getByRole('button',{name:n,exact:true});
const editor=page.locator('.plot-workroom'),body=editor.getByLabel('작품 맥락 직접 입력'),group=n=>editor.getByRole('group',{name:n,exact:true}),pick=(n,v)=>btn(v,group(n)).click();
await page.locator('#btn-story-blueprint').click();await openLegacyShort(page);await btn('서사 보드 미니맵').click();await btn('서사 보드 열기').click();
const validation=await page.evaluate(()=>{
 const {storyCases,want,values}=PLOT_STRUCTURE_V1,n=NEED_CREATOR_V2.rows;
 const buckets={needIds:new Set(n.map(x=>x.id)),wantIds:new Set(want.map(x=>x.id)),rewardIds:new Set(values.map(x=>x.id)),costIds:new Set(values.map(x=>x.id))};
 return {count:storyCases.length,allMapped:storyCases.every(c=>Object.entries(buckets).every(([k,ids])=>c[k].every(id=>ids.has(id)))&&c.sources.length&&c.sources.every(u=>u.startsWith('https://'))),noIce:n.every(r=>Object.values(r.options).every(o=>!o.targets.includes('아이스크림')))&&want.every(r=>Object.values(r.goals).every(t=>!t.includes('아이스크림')))};
});
assert.deepEqual(validation,{count:18,allMapped:true,noIce:true});
const open=title=>btn(title+' 내용 편집').click();
const reference=async label=>{
 const c=editor.locator('.plot-case').filter({hasText:label}).filter({hasText:'실제 작품 · 분석'}).first();
 assert(await c.isVisible());assert.equal(await c.getAttribute('role'),null);assert((await c.textContent()).includes('목표 결과'));assert(await c.locator('a').count());
 const before=await body.inputValue();await c.locator('.plot-case-head').click();assert.equal(await body.inputValue(),before);
};
await open('근본적 욕구 · Need');await btn('생존·생활',editor).click();await pick('대표 항목','식욕·갈증·미식');await pick('세부 욕구','맛·미식');
assert.deepEqual(await group('대상').getByRole('button').allTextContents(),['좋아하는 음식','간식','제철 음식','특별한 요리','처음 맛보는 음식']);
await pick('방향','얻기');await pick('대상','제철 음식');assert.equal(await body.inputValue(),'제철 음식을 먹고 싶다.');
await editor.locator('.plot-case-disclosure summary').click();await reference('파이퍼');await btn('취소',editor).click();
await open('구체적 목표 · Want');await btn('일상·경험',editor).click();await pick('대표 항목','먹기');await pick('세부 목표','원하는 맛 먹기');await pick('대상 후보 (선택)','제철 음식');assert.equal(await body.inputValue(),'원하는 맛 먹기 · 제철 음식');
await editor.locator('.plot-case-disclosure summary').click();await reference('파이퍼');await btn('취소',editor).click();
await open('보상');await btn('생명·신체',editor).click();await pick('대표 항목','기본 욕구 충족·체력');await pick('세부 보상','허기 해소');await reference('파이퍼');await btn('취소',editor).click();
await open('대가·손실');await btn('물질·생활',editor).click();await pick('대표 항목','소유물');await pick('세부 대가·손실','물건을 내놓음');await reference('크리스마스 선물');await btn('취소',editor).click();
await open('결말');await editor.locator('.plot-ending-cases summary').click();assert.equal(await editor.locator('.plot-ending-cases .plot-case').count(),18);await btn('목표 없음·미명시',editor).click();assert.equal(await editor.locator('.plot-ending-cases .plot-case').count(),1);await reference('1950-10-02');await btn('취소',editor).click();
console.log('PASS 18 linked non-interactive cases, source links, filter and food menu:',width);await page.close();
}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
