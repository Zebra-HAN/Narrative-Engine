const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const app=fs.readFileSync(require.resolve('../js/app.js'),'utf8');
const played=[], callbacks={};
let random=0, active=true;
const document={querySelector:s=>active&&s.includes('#screen-story-blueprint')?{}:null,
  addEventListener:(kind,fn)=>callbacks[kind]=fn};
const sandbox={document, UI_SOUND:{play:name=>played.push(name)}, _lpDidFire:false,
  CARD_INFO_OPEN_SOUND:'softTouch1',CATEGORY_SELECT_SOUND:'card',Math:Object.assign(Object.create(Math),{random:()=>random})};
const begin=app.indexOf('function initUiSounds()'), end=app.indexOf('\n/* ═',begin);
vm.runInNewContext(app.slice(begin,end)+'\ninitUiSounds();',sandbox);
function press(label,{charm=false,blueprint=true,disabled=false,confirm=false}={}){
  const control={disabled,textContent:label,dataset:{},getAttribute:k=>k==='aria-label'?label:null,
    closest:sel=>sel.includes('#blueprint-back')?null:sel.includes('button')||sel.includes('.plot-workroom')&&blueprint?control:null,
    matches:sel=>(confirm&&sel==='[data-blueprint-reset-confirm]')||(charm&&sel.includes('.charm-item-title'))};
  const target={closest:sel=>sel.includes('#blueprint-back')?null:sel.includes('button')?control:null};
  callbacks.click({target});
}
for(const [label,sound] of [['닫기','cancel1'],['취소','cancel1'],['아니오','cancel1'],['초기화','click'],['초기화 및 기본값','click'],['작성 초기화','click'],['페이지 배분 초기화','click']]){
  played.length=0;press(label);assert.deepEqual(played,[sound]);
}
for(const label of ['설계도 확인','다른 기기에 저장','보관함 저장','보관함에 저장','현재 설계도 보관함에 저장']){
  played.length=0;press(label);assert.deepEqual(played,[]);
}
for(const [r,sound] of [[0,'pongNew1'],[.4,'pongNew3'],[.9,'pong1']]){
  played.length=0;random=r;press('원형 이름',{charm:true});assert.deepEqual(played,[sound]);
}
played.length=0;press('초기화',{confirm:true});assert.deepEqual(played,[]);
played.length=0;press('초기화',{disabled:true});assert.deepEqual(played,[]);
assert(app.includes("touch2: 'sounds/select/touch-2.mp3'"));
assert(app.includes("cancel1: 'sounds/select/cancel-1.mp3'"));
assert(app.includes("delete: 'sounds/se/se_delete.mp3'"));
console.log('PASS blueprint close/reset, save activation silence, three charm effects, disabled handling');

// Exercise the actual confirmation function, not the label alone. It must
// emit exactly once after explicit acceptance and never on cancellation.
const blueprint=fs.readFileSync(require.resolve('../js/story-blueprint.js'),'utf8');
const start=blueprint.indexOf('  async function confirmAction('),stop=blueprint.indexOf('  async function resetDraft()',start);
let actionButtons=[],onClose;
const confirmDialog={open:false,returnValue:'',classList:{toggle(){}},
  querySelector:selector=>selector==='form'?{replaceChildren:(...b)=>actionButtons=b}:{},
  addEventListener:(event,fn)=>{assert.equal(event,'close');onClose=fn},
  showModal(){this.open=true},close(value){this.open=false;if(value!==undefined)this.returnValue=value;const callback=onClose;onClose=null;callback()}};
const confirmSandbox={confirmDialog,UI_SOUND:{play:name=>played.push(name)},button:(label,activate)=>({label,activate,dataset:{}})};
vm.runInNewContext(blueprint.slice(start,stop)+'\nthis.confirmAction=confirmAction;',confirmSandbox);
(async()=>{
  played.length=0;
  let pending=confirmSandbox.confirmAction('초기화할까요?','초기화');
  assert.equal(actionButtons[1].label,'초기화');
  assert(Object.hasOwn(actionButtons[1].dataset,'blueprintResetConfirm'));
  assert.deepEqual(played,[]);
  actionButtons[0].activate();
  assert.equal(await pending,false);assert.deepEqual(played,[]);
  pending=confirmSandbox.confirmAction('초기화할까요?','초기화');
  confirmDialog.close();assert.equal(await pending,false);assert.deepEqual(played,[]);
  pending=confirmSandbox.confirmAction('초기화할까요?','초기화');
  assert.deepEqual(played,[]);
  actionButtons[1].activate();assert.equal(await pending,true);assert.deepEqual(played,['delete']);
  played.length=0;
  pending=confirmSandbox.confirmAction('삭제할까요?','삭제');
  assert(!Object.hasOwn(actionButtons[1].dataset,'blueprintResetConfirm'));
  actionButtons[1].activate();assert.equal(await pending,true);assert.deepEqual(played,[]);
  console.log('PASS reset confirmation: open, cancel, dismiss, accept exactly once; deletion unaffected');
})().catch(error=>{console.error(error);process.exitCode=1});
