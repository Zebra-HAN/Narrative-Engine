const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const {EventEmitter} = require('node:events');
class Element {
  constructor(parent=null) {this.parent=parent;this.classList={contains:name=>name==='active'&&this.active};this.active=true;this.inert=false;this.rect={left:100,top:100,right:500,bottom:500};}
  contains(node){for(let n=node;n;n=n.parent)if(n===this)return true;return false}
  getBoundingClientRect(){return this.rect}
}
class HTMLDialogElement extends Element {
  constructor(p){super(p);this.open=true;this.returnValue='accepted'}
  matches(sel){return sel===':modal'&&this.open}
  close(value){this.open=false;this.returnValue=value}
}
const events=new EventEmitter();
const window={};
vm.runInNewContext(fs.readFileSync(require.resolve('../js/popup-dismiss.js'),'utf8'),{
  Element,HTMLDialogElement,window,document:{addEventListener:(type,fn)=>events.on(type,fn)}
});
function event(type,target,x,y,options={}){
  const e={target,clientX:x,clientY:y,isPrimary:true,button:0,pointerId:1,preventDefault(){this.prevented=true},stopImmediatePropagation(){this.stopped=true},...options};
  events.emit(type,e);return e
}
function tap(target,x=50,y=50,options={}){
  event('pointerdown',target,x,y,options);event('pointerup',target,x,y,options);
  return event('click',target,x,y,options)
}
const parent=new HTMLDialogElement(), child=new HTMLDialogElement(parent);
assert.equal(tap(child).stopped,true);assert.equal(child.open,false);assert.equal(child.returnValue,'');assert.equal(parent.open,true);
assert.equal(tap(parent,200,200).stopped,undefined);assert.equal(parent.open,true);
event('pointerdown',parent,200,200);event('pointerup',parent,50,50);assert.equal(event('click',parent,50,50).stopped,undefined);assert.equal(parent.open,true);
event('pointerdown',parent,50,50);event('pointermove',parent,10,10);event('pointerup',parent,10,10);assert.equal(event('click',parent,10,10).stopped,undefined);assert.equal(parent.open,true);
event('pointerdown',parent,50,50);event('pointercancel',parent,50,50);assert.equal(event('click',parent,50,50).stopped,undefined);assert.equal(parent.open,true);
assert.equal(tap(parent,50,50,{button:2}).stopped,undefined);assert.equal(parent.open,true);
assert.equal(tap(parent,50,50,{pointerType:'touch'}).stopped,true);assert.equal(parent.open,false);
const overlay=new Element(), frame=new Element(overlay), panel=new Element(frame), button=new Element(panel);let closed=0;
window.registerPopupOutside(overlay,panel,()=>{closed++;overlay.active=false});
assert.equal(tap(button,200,200).stopped,undefined);assert.equal(closed,0);
assert.equal(tap(frame,50,50).stopped,true);assert.equal(closed,1);
assert.equal(tap(frame,50,50).stopped,undefined);assert.equal(closed,1);
overlay.active=true;overlay.inert=true;assert.equal(tap(frame,50,50).stopped,undefined);assert.equal(closed,1);
console.log('Popup dismissal: nested modal, safe cancel, inside interaction, drag, cancellation, touch and custom overlay cases passed.');
