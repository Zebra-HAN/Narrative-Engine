const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../character-workshop/ui.js'),'utf8');
const handlers={},trace=[];
const context={
  document:{addEventListener(type,fn){handlers[type]=fn}},
  window:{},parent:{closeWorkshopSection(){trace.push('menu')},playReturnSound(){trace.push('sound')}},
  dlg:{open:false,close(){this.open=false;trace.push('dialog')}},
  ed:null,page:'gallery',prevPage:'parts',filter:'all',
  render(){trace.push('render')},editorAction(action){trace.push(action)},
  performance:{now:()=>1000}
};
vm.createContext(context);
vm.runInContext(source.slice(source.indexOf('function workshopSwipeBack()')),context);
const target=kind=>({closest(sel){return kind==='stage'&&sel==='.stage'||kind==='input'&&sel.includes('input,textarea')||kind==='tabs'&&sel.includes('.tabs')?this:null}});
function swipe(x,y,dx,dy,kind='normal',multitouch=false){
  const t=(x,y)=>({clientX:x,clientY:y,identifier:1});
  handlers.touchstart({target:target(kind),touches:[t(x,y)]});
  handlers.touchmove({touches:multitouch?[t(x+dx,y+dy),t(x,y)]:[t(x+dx,y+dy)],cancelable:true,preventDefault(){}});
  handlers.touchend({touches:[],changedTouches:[t(x+dx,y+dy)]});
}
for(const page of ['studio','parts','gallery']){
  context.page=page;swipe(35,100,130,7);assert.deepEqual(trace.splice(0),['sound','menu']);
}
context.page='compare';swipe(35,100,130,7);assert.equal(context.page,'parts');assert.deepEqual(trace.splice(0),['sound','render']);
context.ed={};swipe(100,200,130,7,'stage');assert.deepEqual(trace,[],'central drawing gestures never navigate');
swipe(10,200,130,7,'stage');assert.deepEqual(trace.splice(0),['sound','leave'],'edge swipe uses safe editor leave path');
context.dlg.open=true;swipe(20,200,130,7);assert.deepEqual(trace.splice(0),['sound','dialog']);assert.equal(context.dlg.open,false);
context.ed=null;
swipe(35,100,-100,0);swipe(35,100,20,0);swipe(35,100,30,120);
swipe(35,100,130,7,'input');swipe(35,100,130,7,'tabs');swipe(35,100,130,7,'normal',true);
assert.deepEqual(trace,[],'left, small, vertical, inputs, horizontal tab strips and multi-touch do not navigate');
console.log('PASS workshop swipe return, compare/editor/dialog routing and gesture guards');
