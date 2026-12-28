// Exercise the actual navigation functions independently of a browser. The
// companion archive-navigation browser test covers touchscreen and UI wiring.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../js/story-blueprint.js'), 'utf8');
function extract(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + 1);
  assert(a >= 0 && b > a, start);
  return source.slice(a, b);
}
(async () => {
  const trace = [];
  const context = vm.createContext({
    draft: {id:'A', type:'narrative-v3'}, page:'editor', editorFrom:'menu', activeStep:4,
    archive: {open:true, firstElementChild:{}, close(){this.open=false;}},
    isLongBlueprint: () => true, narrativeV2Fields: {load:async()=>{}},
    archiveSlot: e => 'archive:' + e.id, readDraft: () => null, tell: () => {},
    startEditor: (entry, slot, from) => {trace.push(['editor',entry.id,slot,from]); context.draft=entry; context.editorFrom=from; context.activeStep=0;},
    UI_SOUND:{play(){}}, WORKSPACE_BACK_SOUND:'back',
    go: next => {trace.push(['go',next]); context.page=next;},
    goHome:()=>trace.push(['home']), researchChrome:null,
    researchStageParent:'research-stages', steps:()=>Array(9).fill({})
  });
  vm.runInContext(extract('  async function startArchivedEditor(', '  function startEditor(') +
    extract('  function navigateBack(', '  let footerDrag;') +
    extract('  function swipeAction(', '  function cancelSwipe('), context);
  const action = direction => context.swipeAction(direction);
  await context.startArchivedEditor({id:'B',type:'narrative-v3'});
  assert.deepEqual(trace.shift(), ['editor','B','archive:B','menu']);
  assert.equal(context.draft.id, 'B');
  assert.equal(action(1),'back');
  assert.equal(action(-1),1);
  context.activeStep=2; assert.equal(action(1),1); assert.equal(action(-1),3);
  context.activeStep=5; assert.equal(action(1),4); assert.equal(action(-1),6);
  context.activeStep=8; assert.equal(action(-1),null);
  context.activeStep=0; assert.equal(action(1),'back');
  context.navigateBack();
  assert.deepEqual(trace.shift(), ['go','menu']);
  assert.equal(context.draft.id,'B');
  assert.equal(context.archive.open,false);
  // Repeated archive switches never retain an earlier editor as a back target.
  context.page='editor'; context.archive.open=true;
  await context.startArchivedEditor({id:'C',type:'narrative-v3'});
  assert.deepEqual(trace.shift(), ['editor','C','archive:C','menu']);
  context.navigateBack(); assert.deepEqual(trace.shift(), ['go','menu']);
  assert.equal(context.draft.id,'C');
  assert.equal(trace.length,0);
  assert(!source.includes('returnToSuspendedEditor'));
  assert(!source.includes('suspendedEditors'));
  console.log('PASS: archive navigation parent, stage direction, end boundaries, repeated switches');
})().catch(error => { console.error(error); process.exitCode=1; });
