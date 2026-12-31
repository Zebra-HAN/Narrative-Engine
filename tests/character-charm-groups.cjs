const assert=require('node:assert/strict');
global.window={};
require('../data/character-charm.js');
require('../data/character-charm-groups.js');
const {cards,categories}=window.NarrativeCharacterCharmData;
const groups=window.NarrativeCharacterCharmGroups;
const ids=cards.map(c=>c.id),assigned=groups.flatMap(g=>g.ids);
assert.equal(cards.length,461);assert.equal(categories.length,12);
assert.equal(groups.length,75);assert.equal(new Set(groups.map(g=>g.id)).size,groups.length);
assert.deepEqual([...assigned].sort(),[...ids].sort());
for(const g of groups){
  assert(categories.some(c=>c.id===g.category));
  assert(g.ids.every(id=>id[0]===g.category));
  assert(g.ids.length>=3 && g.ids.length<=10,g.id);
}
for(const c of categories){
  assert(groups.filter(g=>g.category===c.id).length>=4);
  console.log(c.name,groups.filter(g=>g.category===c.id).map(g=>g.name+' '+g.ids.length).join(' / '));
}
console.log('PASS 461 original IDs each assigned exactly once to 75 browse groups');
