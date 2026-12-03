const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const fs=require('node:fs/promises');
const path=require('node:path');
(async()=>{
 for(const engine of [chromium,webkit]){
  let browser;
  try{browser=await engine.launch(engine===chromium?{executablePath:'/usr/bin/chromium',args:['--no-sandbox']}:{});}
  catch(e){if(engine===webkit){console.log('SKIP WebKit runtime unavailable');continue;}throw e;}
  try{
   for(const [width,height] of [[320,568],[393,750],[393,852],[430,932],[852,393],[768,1024],[1440,900]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:true,serviceWorkers:'block'}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',async route=>{
     const u=new URL(route.request().url());if(u.hostname!=='home.test')return route.abort();
     const file=path.join(__dirname,'..',u.pathname==='/'?'index.html':decodeURIComponent(u.pathname));
     const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'};
     try{await route.fulfill({body:await fs.readFile(file),contentType:types[path.extname(file)]||'application/octet-stream'});}catch{await route.fulfill({status:404,body:''});}
    });
    await page.goto('https://home.test/');await page.waitForTimeout(1600);
    const home=page.locator('#screen-home');
    await page.evaluate(()=>switchScreen('screen-home',null,{type:'instant'}));await page.waitForTimeout(1450);
    assert.deepEqual(await home.locator('button').allTextContents(),['창조주의 비밀노트','아이디어 광산','캐릭터 모집','창작 여행']);
    assert.equal(await home.locator('.home-menu-divider').count(),0);
    assert(await home.evaluate(n=>getComputedStyle(n).backgroundImage.includes('forestglow.jpg')));
    assert(await home.evaluate(n=>getComputedStyle(n,'::before').backgroundImage.includes('royal-banner.webp')));
    const rects=()=>home.locator('.home-container > *').evaluateAll(ns=>ns.map(n=>{const r=n.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height};}));
    const geometry=await rects();
    assert(geometry.every((r,i)=>r.y>=0&&r.y+r.h<=height&&(!i||r.y>=geometry[i-1].y+geometry[i-1].h)),'menus and ornaments fit without overlap');
    assert(await home.evaluate(n=>n.scrollHeight<=n.clientHeight),'home has no vertical overflow');
    assert(await home.locator('.home-link').evaluateAll(ns=>ns.every(n=>{const s=getComputedStyle(n),r=n.getBoundingClientRect();return s.backgroundImage==='none'&&s.boxShadow==='none'&&n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})),'text buttons have no panels and are reachable');
    for (const label of await home.locator('.home-menu-label').all()) {
     assert(await label.evaluate(node=>{
      const text=getComputedStyle(node);
      const overlay=node.querySelector('.home-menu-metallic');
      const metal=getComputedStyle(overlay,'::before');
      return text.webkitTextFillColor==='rgb(240, 219, 178)'&&text.fontWeight==='400'&&
        text.webkitTextStrokeWidth==='0px'&&text.filter==='none'&&text.textShadow!=='none'&&
        overlay.dataset.label===node.textContent&&metal.backgroundImage.includes('linear-gradient');
     }), 'metallic finish is layered over opaque text');
    }
    if(engine===chromium && width===393 && height===852){
     const cdp=await page.context().newCDPSession(page);
     const touch=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
     for(const button of await home.locator('.home-link').all()){
      const label=button.locator('.home-menu-label');
      const r=await button.boundingBox();
      const point={x:r.x+r.width/2,y:r.y+r.height/2};
      const initial=await label.screenshot();
      await touch('touchStart',[point]);
      assert.deepEqual(await label.screenshot(),initial,'label survives initial touch');
      await page.waitForTimeout(5000);
      assert.deepEqual(await label.screenshot(),initial,'label survives five seconds of touch');
      await touch('touchMove',[{x:2,y:point.y}]);
      assert.deepEqual(await label.screenshot(),initial,'label survives dragging off the button');
      await touch('touchCancel');
      assert.deepEqual(await label.screenshot(),initial,'label survives cancellation');
      await page.mouse.move(point.x,point.y);
      await page.mouse.down();
      assert.deepEqual(await label.screenshot(),initial,'label survives mouse press');
      await page.mouse.move(2,point.y);
      await page.mouse.up();
      assert.deepEqual(await label.screenshot(),initial,'label survives mouse release outside the button');
     }
     await cdp.detach();
    }
    await page.locator('#btn-character-shop').click();
    assert(await home.evaluate(n=>n.classList.contains('active')));
    assert.equal(await page.locator('#app-dialog-msg').textContent(),'캐릭터 모집은 준비 중입니다.');
    await page.locator('#app-dialog-actions button').click();
    assert.equal(await page.evaluate(()=>document.activeElement.id),'btn-character-shop');
    for(const [button,target] of [['btn-creator-notebook','screen-creator-notebook'],['btn-idea-mine','screen-idea-mine'],['btn-create','screen-create']]){
     await page.locator('#'+button).click();await page.waitForTimeout(450);
     assert(await page.locator('#'+target).evaluate(n=>n.classList.contains('active')),'original navigation remains');
     if (target==='screen-creator-notebook') {
      const notebook=page.locator('#screen-creator-notebook');
      const book=notebook.getByRole('button',{name:'스토리 구조'});
      assert.equal(await notebook.locator('.notebook-shelf').count(),2);
      await book.click();
      await page.locator('#screen-narrative.active').waitFor();
      await page.getByRole('button',{name:'← 비밀노트로'}).click();
      assert.equal(await book.evaluate(n=>document.activeElement===n),true);
      await notebook.getByRole('button',{name:'← 홈으로'}).click();
      await page.locator('#screen-home.active').waitFor();
     }
     await page.evaluate(()=>switchScreen('screen-home',null,{type:'instant',skipHomeIntro:true}));
     assert(await home.locator('.home-link').evaluateAll(buttons=>buttons.every(button=>getComputedStyle(button).opacity==='1')));
    }
    assert.deepEqual(errors,[]);
    console.log(`PASS ${engine.name()} ${width}x${height}: four compact menus, no dividers, opaque text with a metallic gradient, stable layout, placeholder and original routes`);
    await page.close();
   }
  }finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
