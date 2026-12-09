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
    assert.deepEqual(await home.locator('button').allTextContents(),['비밀의 방','서사의 지도','창작 여행']);
    assert.equal(await home.locator('.home-menu-divider').count(),0);
    assert(await home.evaluate(n=>getComputedStyle(n).backgroundImage.includes('forestglow.jpg')));
    assert(await home.evaluate(n=>getComputedStyle(n,'::before').backgroundImage.includes('royal-banner.webp')));
    assert.deepEqual(await home.locator('.home-link').first().evaluate(node=>{
     const s=getComputedStyle(node);
     const banner=getComputedStyle(node.closest('#screen-home'),'::before');
     return [s.animationName,s.animationDuration,s.animationDelay,banner.animationName,banner.animationDuration];
    }),['homeLinkReveal','1.2s','0.2s','homeRoyalBannerDrop','1.4s']);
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
      const pressState=()=>button.evaluate(node=>{
       const label=node.querySelector('.home-menu-label');
       const text=getComputedStyle(label);
       return {scale:new DOMMatrixReadOnly(getComputedStyle(node).transform).a,
        glow:text.textShadow.includes('255, 213, 128'), fill:text.webkitTextFillColor,
        pressed:node.classList.contains('is-pressing')};
      });
      const expected={scale:.96,glow:true,fill:'rgb(240, 219, 178)',pressed:true};
      await touch('touchStart',[point]);
      assert.deepEqual(await pressState(),expected);
      const pressed=await label.screenshot();
      assert(!pressed.equals(initial),'touch adds the restored visual feedback');
      await page.waitForTimeout(5000);
      assert.deepEqual(await pressState(),expected);
      assert((await label.screenshot()).equals(pressed),'pressed glyphs stay visible for five seconds');
      const finish=await label.locator('.home-menu-metallic').elementHandle();
      await finish.evaluate(node=>node.style.display='none');
      const clip=await label.boundingBox();
      const opaque=await page.screenshot({clip});
      await label.evaluate(node=>node.style.visibility='hidden');
      assert(!(await page.screenshot({clip})).equals(opaque),'opaque glyphs remain painted if the gradient layer disappears');
      await label.evaluate(node=>node.style.removeProperty('visibility'));
      await finish.evaluate(node=>node.style.removeProperty('display'));
      await touch('touchMove',[{x:2,y:point.y}]);
      assert.equal((await pressState()).pressed,false);
      await touch('touchCancel');
      await page.waitForFunction(node=>getComputedStyle(node).transform==='none',await button.elementHandle());
      assert.deepEqual(await pressState(),{...expected,scale:1,glow:false,pressed:false});
      await page.mouse.move(point.x,point.y);
      await page.mouse.down();
      assert.deepEqual(await pressState(),expected);
      await page.mouse.move(2,point.y);
      await page.mouse.up();
      await page.waitForFunction(node=>getComputedStyle(node).transform==='none',await button.elementHandle());
      assert.deepEqual(await pressState(),{...expected,scale:1,glow:false,pressed:false});
     }
     await cdp.detach();
    }
    await page.locator('#btn-secret-room').click();
    const room=page.locator('#screen-secret-room');
    const roomButtons=room.locator('.secret-room-link');
    assert.deepEqual(await roomButtons.allTextContents().then(names=>names.map(name=>name.trim())),['현자의 서고','아이디어 광산','인물 조각실']);
    assert.equal(await roomButtons.locator('.secret-room-icon').count(),3);
    assert.equal(await roomButtons.locator('.secret-room-chevron').count(),3);
    assert(await roomButtons.evaluateAll(nodes=>nodes.every(n=>n.getBoundingClientRect().height>=44)));
    await page.locator('#btn-character-shop').click();
    assert(await room.evaluate(n=>n.classList.contains('active')));
    assert.equal(await page.locator('#app-dialog-msg').textContent(),'인물 조각실은 준비 중입니다.');
    await page.locator('#app-dialog-actions button').click();
    assert.equal(await page.evaluate(()=>document.activeElement.id),'btn-character-shop');
    for(const [button,target] of [['btn-creator-notebook','screen-creator-notebook'],['btn-idea-mine','screen-idea-mine'],['btn-story-blueprint','screen-story-blueprint'],['btn-create','screen-create']]){
     if(target==='screen-idea-mine') await page.locator('#btn-secret-room').click();
     await page.locator('#'+button).click();await page.waitForTimeout(450);
     assert(await page.locator('#'+target).evaluate(n=>n.classList.contains('active')),'original navigation remains');
     if (target==='screen-creator-notebook') {
      const notebook=page.locator('#screen-creator-notebook');
      const book=notebook.getByRole('button',{name:'스토리 구조'});
      assert.equal(await notebook.getByRole('heading',{name:'현자의 서고'}).count(),1);
      const books=['스토리 구조','창작 개념','창작 이론','창작 용어 사전','창작 지침서','작품 분석'];
      const covers=notebook.locator('.notebook-book');
      assert.deepEqual(await covers.allTextContents(),books);
      assert.deepEqual(await covers.evaluateAll(nodes=>Array.from(nodes.map(node=>node.offsetTop).reduce(
       (counts,top)=>counts.set(top,(counts.get(top)||0)+1),new Map()
      ).values())),width<620?[2,2,2]:[3,3]);
      await notebook.evaluate(element=>{
       window.storyEntryPaint=new Promise(resolve=>{
        element.addEventListener('click',event=>{
         if(!event.target.closest('.notebook-book'))return;
         requestAnimationFrame(()=>resolve({
          storyActive:document.getElementById('screen-narrative').classList.contains('active'),
          notebookHasBox:element.getClientRects().length>0,
          bookHasBox:element.querySelector('.notebook-book').getClientRects().length>0,
         }));
        },{once:true});
       });
      });
      await book.click();
      assert.deepEqual(await page.evaluate(()=>window.storyEntryPaint),{
       storyActive:true, notebookHasBox:false, bookHasBox:false,
      });
      await page.getByRole('button',{name:'← 서고로'}).click();
      assert.equal(await book.evaluate(n=>document.activeElement===n),true);
      if (width===393 && height===852) {
       for (const title of books.slice(1)) {
        const cover=notebook.getByRole('button',{name:title,exact:true,includeHidden:true});
        await cover.tap();
        const volume=page.locator('.notebook-volume.active');
        assert.equal(await volume.getByRole('heading',{name:title,exact:true}).count(),1);
        assert.equal(await volume.getByRole('button').count(),1);
        assert.equal(await cover.evaluate(n=>n.getClientRects().length),0);
        await volume.getByRole('button',{name:'← 서고로'}).tap();
        assert.equal(await cover.evaluate(n=>document.activeElement===n),true);
       }
      }
      await notebook.getByRole('button',{name:'← 비밀의 방으로'}).click();
      await room.locator('#btn-creator-notebook').waitFor();
      assert.equal(await page.evaluate(()=>document.activeElement.id),'btn-creator-notebook');
     }
     if (target==='screen-idea-mine') {
      await page.locator('#mine-home').click();
      await room.locator('#btn-idea-mine').waitFor();
      assert.equal(await page.evaluate(()=>document.activeElement.id),'btn-idea-mine');
     }
     await page.evaluate(()=>switchScreen('screen-home',null,{type:'instant',skipHomeIntro:true}));
     await page.waitForFunction(()=>[...document.querySelectorAll('#screen-home .home-link')].every(button=>getComputedStyle(button).opacity==='1'));
    }
    assert.deepEqual(errors,[]);
    console.log(`PASS ${engine.name()} ${width}x${height}: three home menus, no dividers, opaque text with a metallic gradient, stable layout, placeholder and original routes`);
    await page.close();
   }
  }finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
