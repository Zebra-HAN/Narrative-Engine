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
function press(label,{charm=false,blueprint=true,disabled=false}={}){
  const control={disabled,textContent:label,dataset:{},getAttribute:k=>k==='aria-label'?label:null,
    closest:sel=>sel.includes('#blueprint-back')?null:sel.includes('button')||sel.includes('.plot-workroom')&&blueprint?control:null,
    matches:sel=>charm&&sel.includes('.charm-item-title')};
  const target={closest:sel=>sel.includes('#blueprint-back')?null:sel.includes('button')?control:null};
  callbacks.click({target});
}
for(const [label,sound] of [['닫기','cancel1'],['취소','cancel1'],['아니오','cancel1'],['초기화','delete'],['초기화 및 기본값','delete'],['페이지 배분 초기화','delete']]){
  played.length=0;press(label);assert.deepEqual(played,[sound]);
}
for(const label of ['설계도 확인','다른 기기에 저장','보관함 저장','보관함에 저장','현재 설계도 보관함에 저장']){
  played.length=0;press(label);assert.deepEqual(played,[]);
}
for(const [r,sound] of [[0,'pongNew1'],[.4,'pongNew3'],[.9,'pong1']]){
  played.length=0;random=r;press('원형 이름',{charm:true});assert.deepEqual(played,[sound]);
}
played.length=0;press('초기화',{disabled:true});assert.deepEqual(played,[]);
assert(app.includes("touch2: 'sounds/select/touch-2.mp3'"));
assert(app.includes("cancel1: 'sounds/select/cancel-1.mp3'"));
assert(app.includes("delete: 'sounds/se/se_delete.mp3'"));
console.log('PASS blueprint close/reset, save activation silence, three charm effects, disabled handling');
