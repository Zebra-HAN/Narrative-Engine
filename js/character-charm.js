'use strict';
const narrativeCharacterCharm = (() => {
  const {cards, categories} = window.NarrativeCharacterCharmData;
  const byId = new Map(cards.map(c => [c.id,c]));
  const nameOf = id => categories.find(c=>c.id===id)?.name || '전체';
  const norm = s => String(s??'').normalize('NFC').toLowerCase().replace(/[\s\p{P}]/gu,'');
  const keys = new Map(cards.map(c=>[c.id,norm([c.id,c.name,c.formula,c.description,nameOf(c.id[0])].join(' '))]));
  const decode = value => [...new Set(String(value??'').split(',').map(s=>s.trim()).filter(id=>byId.has(id)))];
  const displayValue = value => decode(value).map(id=>{const c=byId.get(id);return [c.name,c.formula,c.description].join('\n')}).join('\n\n');
  function n(tag,content,cls){const e=document.createElement(tag);if(content!=null)e.textContent=content;if(cls)e.className=cls;return e}
  function button(label,fn,cls){const b=n('button',label,cls);b.type='button';b.addEventListener('click',fn);return b}
  function mark(b,on){b.setAttribute('aria-pressed',String(on))}
  function formula(c){const row=n('div',null,'charm-formula');c.formula.split('×').forEach((part,i)=>{if(i)row.append(n('span','×','charm-times'));row.append(n('span',part.trim(),'charm-tag'))});return row}
  function renderApplied(dest,value){dest.replaceChildren();const ids=decode(value);if(!ids.length){dest.append(n('p','선택된 캐릭터 매력 없음','charm-empty-applied'));return}for(const id of ids){const c=byId.get(id),card=n('div',null,'charm-applied-card');card.append(n('strong',c.name),formula(c),n('p',c.description));dest.append(card)}}
  function open({current,apply,confirmReset}){
    let chosen=decode(current), group='all', onlySelected=false, previewId=chosen[0]||cards[0].id;
    const modal=n('dialog',null,'plot-workroom plot-compact plot-board-theme charm-modal');modal.setAttribute('aria-label','캐릭터 매력');
    const header=n('header'),heading=n('h2','캐릭터 매력'),search=n('input',null,'charm-search');search.type='search';search.placeholder='명칭 · 공식 검색';search.setAttribute('aria-label','원형 검색');search.hidden=true;
    const searchButton=button('',toggleSearch,'charm-search-toggle');searchButton.setAttribute('aria-label','검색');searchButton.setAttribute('aria-expanded','false');searchButton.append(plotMotiveIcons.icon('search'));
    const close=button('',()=>modal.close());close.setAttribute('aria-label','닫기');close.append(plotMotiveIcons.icon('x'));header.append(heading,search,searchButton,close);
    const summary=n('div',null,'charm-summary'),summaryTop=n('div',null,'charm-summary-top'),category=n('strong',null,'charm-category'),action=button('선택',()=>toggle(previewId),'charm-action');summaryTop.append(category,action);
    const preview=n('div',null,'charm-preview'),title=n('strong',null,'charm-preview-title'),formulaBox=n('div',null,'charm-formula-box'),description=n('p',null,'charm-description');preview.setAttribute('aria-live','polite');preview.append(title,formulaBox,description);summary.append(summaryTop,preview);
    const workspace=n('div',null,'charm-workspace'),rail=n('nav',null,'charm-rail'),results=n('div',null,'charm-results'),listHeading=n('strong'),count=n('span'),resultsHead=n('div',null,'charm-results-head'),list=n('div',null,'charm-list');rail.setAttribute('aria-label','분류');rail.setAttribute('data-popup-swipe-ignore','');resultsHead.append(listHeading,count);results.append(resultsHead,list);workspace.append(rail,results);
    const footer=n('footer'),reset=button('초기화',resetSelection,'charm-reset'),selected=button('선택 목록',showSelected,'charm-selected'),random=button('무작위',randomize,'charm-random'),commit=button('적용',()=>{apply(chosen.join(','));modal.close()},'charm-apply');plotMotiveIcons.action(reset,'reset');plotMotiveIcons.action(selected,'selected');plotMotiveIcons.action(random,'random');plotMotiveIcons.action(commit,'apply');const selectedLabel=selected.lastElementChild,commitLabel=commit.lastElementChild;footer.append(reset,selected,random,commit);modal.append(header,summary,workspace,footer);
    const railButtons=new Map();for(const c of [{id:'all',name:'전체'},...categories]){const b=button(c.name,()=>{group=c.id;onlySelected=false;selectMatching();render(true)});if(c.id==='all')plotMotiveIcons.action(b,'all');railButtons.set(c.id,b);rail.append(b)}
    function filtered(){const q=norm(search.value);return cards.filter(c=>(onlySelected?chosen.includes(c.id):group==='all'||group===c.id[0])&&(!q||keys.get(c.id).includes(q)))}
    function selectMatching(){const arr=filtered();previewId=arr.find(c=>c.id===previewId)?.id||arr[0]?.id||null}
    function syncRail(){const target=onlySelected?null:group;for(const [id,b] of railButtons)mark(b,id===target)}
    let lastPreviewId;
    function paintPreview(){const c=byId.get(previewId),on=chosen.includes(previewId);category.textContent=c?nameOf(c.id[0]):onlySelected?'선택 목록':nameOf(group);title.textContent=c?.name||'원형을 골라 봐';formulaBox.replaceChildren(...(c?[formula(c)]:[]));description.textContent=c?.description||'';if(lastPreviewId!==previewId){preview.scrollTop=0;lastPreviewId=previewId}formulaBox.hidden=description.hidden=!c;action.textContent=on?'선택 해제':'선택';action.disabled=!c;mark(action,on);selectedLabel.textContent='선택 목록'+(chosen.length?' '+chosen.length:'');mark(selected,onlySelected);commitLabel.textContent=chosen.length?'적용 ('+chosen.length+')':'적용';random.disabled=!filtered().some(item=>!chosen.includes(item.id));syncRail()}
    function paintList(resetScroll=false){const arr=filtered();listHeading.textContent=onlySelected?'선택 목록':nameOf(group);count.textContent=arr.length+'개';const fragment=document.createDocumentFragment();for(const c of arr){const row=n('div',null,'charm-item');row.dataset.id=c.id;const label=button(c.name,()=>{previewId=c.id;paintPreview();syncItems()},'charm-item-title'),check=button('',()=>{previewId=c.id;toggle(c.id)},'charm-check');row.append(label,check);fragment.append(row)}if(!arr.length)fragment.append(n('p',onlySelected?'선택한 원형이 없어.':'일치하는 원형이 없어.','charm-empty'));list.replaceChildren(fragment);syncItems();if(resetScroll)list.scrollTop=0}
    function syncItems(){for(const row of list.querySelectorAll('.charm-item')){const id=row.dataset.id,on=chosen.includes(id);row.classList.toggle('is-preview',id===previewId);row.classList.toggle('is-chosen',on);const check=row.lastElementChild, label=row.firstElementChild;label.setAttribute('aria-current',String(id===previewId));check.textContent=on?'✓':'+';check.setAttribute('aria-label',byId.get(id).name+(on?' 선택 해제':' 선택'));mark(check,on)}}
    function render(resetScroll=false){paintPreview();paintList(resetScroll)}
    function toggle(id){if(!id)return;chosen=chosen.includes(id)?chosen.filter(x=>x!==id):[...chosen,id];if(onlySelected){selectMatching();render()}else{paintPreview();syncItems()}}
    function showSelected(){onlySelected=!onlySelected;search.value='';selectMatching();render(true)}
    function toggleSearch(){search.hidden=!search.hidden;searchButton.setAttribute('aria-expanded',String(!search.hidden));if(!search.hidden)search.focus();else{search.value='';selectMatching();render(true);searchButton.focus()}}
    search.addEventListener('input',()=>{selectMatching();render(true)});
    async function resetSelection(){if(!await confirmReset('캐릭터 매력 선택을 초기화하시겠습니까?'))return;chosen=[];group='all';onlySelected=false;search.value='';previewId=cards[0].id;render(true)}
    function randomize(){const pool=filtered().filter(c=>!chosen.includes(c.id));if(!pool.length)return;previewId=pool[Math.floor(Math.random()*pool.length)].id;toggle(previewId);const row=list.querySelector('[data-id="'+previewId+'"]');if(row)row.scrollIntoView({block:'nearest'})}
    modal.addEventListener('close',()=>{modal._swipeCleanup?.();modal.remove()},{once:true});
    document.body.append(modal);render(true);modal.showModal();syncRail();close.focus({preventScroll:true});
    if(typeof attachSwipeToClose==='function')attachSwipeToClose(modal,()=>modal.close(),{lockDirection:true,suppressSwipeClick:true,nativeVerticalScroll:true,canStart:event=>!event.target.closest('input'),exitToViewport:true});
  }
  return {open,renderApplied,displayValue};
})();
