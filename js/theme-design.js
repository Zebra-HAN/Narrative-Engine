'use strict';
const narrativeThemePicker = (() => {
  const {cards, routes, guides, films} = window.NarrativeThemeData;
  const groups = [...new Set(cards.map(c=>c.a))].map((area,i)=>({
    area, icon:['circle-user-round','users-round','landmark','sprout','mountain','timer','book-open-text'][i],
    items:[...new Set(cards.filter(c=>c.a===area).map(c=>c.g))]
  }));
  const byId=new Map(cards.map(c=>[c.i,c]));
  const filmById=new Map(films.map(f=>[f.id,f]));
  const norm=s=>String(s??'').normalize('NFC').toLowerCase().replace(/[\s\p{P}]/gu,'');
  const label=c=>c.p?c.t:c.focus||c.q;
  const titleFor=c=>c.p?c.t:c.g+' · 탐구';
  // Legacy saved selections start with the internal research identifier.
  // Keep all research IDs in the data and search index, never in visible text.
  const legacyCard=value=>{
    const match=String(value??'').match(/^\s*(\d{2}[.·]\d{2}|\d{4})(?=\s|·|—|:)/);
    if(!match)return undefined;
    const card=byId.get(norm(match[1]));
    const rest=String(value).slice(match[0].length).trimStart().replace(/^[·—:]\s*/,'');
    return card&&(rest.startsWith(titleFor(card))||/^(문제의식|주제 질문)\s*[—–:：]/m.test(rest))?card:undefined;
  };
  function displayValue(value){
    const text=String(value??'');
    return legacyCard(text)?text.replace(/^\s*(?:\d{2}[.·]\d{2}|\d{4})\s*(?:[·—:]\s*)?/,''):text;
  }
  // One stored string keeps old drafts, archive exports and transfers compatible.
  // Explicit field labels also allow a selection title to be saved on its own.
  function compose(heading,p,q){
    return [heading.trim()&&'선택 항목 — '+heading,p.trim()&&'문제의식 — '+p,q.trim()&&'주제 질문 — '+q].filter(Boolean).join('\n');
  }
  const selectionTitle=(c,asVariant=false)=>label(c)+(asVariant?' · 응용':'');
  const format=(c,q=c.q,p=c.p,asVariant=false)=>compose(selectionTitle(c,asVariant),p,q);
  const oldFormat=(c,q=c.q,p=c.p)=>[titleFor(c),p&&'문제의식 — '+p,q&&'주제 질문 — '+q].filter(Boolean).join('\n');
  function parseValue(value){
    const rows=displayValue(value).split('\n');
    const parts={heading:'',issue:'',question:''};
    let field='heading', structured=false;
    for(const line of rows){
      const match=line.match(/^(선택 항목|문제의식|주제 질문)\s*[—–:：]\s*(.*)$/);
      if(match){field=match[1]==='선택 항목'?'heading':match[1]==='문제의식'?'issue':'question';structured=true;parts[field]+=(parts[field]?'\n':'')+match[2]}
      else parts[field]+=(parts[field]?'\n':'')+line;
    }
    if(!structured){
      const manual=parts.heading;parts.heading='';
      parts[manual.trim().endsWith('?')?'question':'issue']=manual;
    }
    return parts;
  }
  function resolveSelection(value,parts=parseValue(value)){
    const clean=displayValue(value),legacy=legacyCard(value);
    let selected=legacy||cards.find(c=>clean===format(c)||clean===oldFormat(c)||
      (c.example&&(clean===format(c,c.example,c.context||c.p,true)||clean===oldFormat(c,c.example,c.context||c.p))))||null;
    if(!selected&&parts.heading){
      const named=cards.filter(c=>[titleFor(c),selectionTitle(c),selectionTitle(c,true)].includes(parts.heading));
      selected=named.find(c=>parts.question===c.q||c.example&&parts.question===c.example)||(named.length===1?named[0]:null);
    }
    const variant=!!(selected?.example&&(parts.heading===selectionTitle(selected,true)||parts.question===selected.example));
    return {selected,variant};
  }
  function partsFor(value){
    const parts=parseValue(value),{selected,variant}=resolveSelection(value,parts);
    // Old open-question selections used a generic "탐구" title. Display the
    // actual chosen item, even for drafts stored before the three-field layout.
    if(selected&&parts.heading===titleFor(selected))parts.heading=selectionTitle(selected,variant);
    return parts;
  }
  const keys=new Map(cards.map(c=>[c.i,norm([c.n,c.a,c.g,label(c),c.p,c.q,c.focus,c.cmp,c.example,c.oldq,...c.o.flat(),...c.w.map(w=>w[0]),...routes.filter(r=>r.b.some(b=>b[0]===c.i)).map(r=>r.t+' '+r.k)].join(' '))]));
  function n(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e}
  function icon(name){return plotMotiveIcons.icon(name)}
  function button(text,fn,cls=''){const e=n('button',text,cls);e.type='button';e.addEventListener('click',fn);return e}
  function iconButton(name,description,fn,cls=''){const b=button('',fn,cls);b.setAttribute('aria-label',description);b.title=description;b.append(icon(name));return b}
  function mark(b,on){b.setAttribute('aria-pressed',String(on));return b}
  function fold(title,build,symbol='book-open',kind=''){
    const d=n('details',null,'plot-case-disclosure theme-fold'),summary=n('summary'),contents=n('div',null,'theme-fold-content');
    summary.append(icon(symbol),n('span',title),icon('chevron-down'));d.append(summary,contents);
    if(kind)d.dataset.kind=kind;
    let built=false;
    d.addEventListener('toggle',()=>{if(d.open&&!built){built=true;build(contents)}});
    return d;
  }
  // Each column has its own flow: opening a card never stretches the other column.
  function columns(parent,items,build){
    const grid=n('div',null,'theme-columns');
    for(const parity of [0,1]){
      const itemsInColumn=items.filter((_,i)=>i%2===parity);
      const col=n('div',null,'theme-column');
      for(const item of itemsInColumn)col.append(build(item));
      grid.append(col);
    }
    parent.append(grid);
  }
  function open({current,apply,confirmReset}){
    const original=String(current||'');
    let parts=partsFor(original), value=original?compose(parts.heading,parts.issue,parts.question):'';
    let {selected,variant}=resolveSelection(original);
    let area=selected?.a||groups[0].area, group=selected?.g||groups[0].items[0], mode=selected&&!selected.p?'question':'issue';
    let query='',limit=24;
    const past=[],future=[];
    const modal=n('dialog',null,'theme-modal plot-workroom plot-compact plot-board-theme plot-motive');
    modal.setAttribute('aria-label','문제의식 · 주제 질문');
    const header=n('header'),title=n('h2','문제의식 · 주제 질문');
    const searchToggle=iconButton('search','전체 검색',toggleSearch,'theme-search-toggle');
    const close=iconButton('x','닫기',()=>modal.close());
    header.append(title,searchToggle,close);
    const design=n('div',null,'plot-design'),summary=n('div',null,'plot-selection-summary theme-selection'),preview=n('div',null,'plot-result theme-preview');
    // Fit the actual textarea text to its fixed height. Measure the browser's
    // wrapping, not character counts; Korean words, spaces and manual line
    // breaks therefore all use the same rule. Very long user-entered text
    // remains scrollable rather than becoming unreadably small.
    function fitResult(edit) {
      if (!edit.clientWidth || !edit.clientHeight) return;
      edit.style.overflowY='hidden';
      edit.style.paddingBlock='0px';
      edit.style.fontSize='';
      const available=edit.clientHeight;
      const maxSize=parseFloat(getComputedStyle(edit).fontSize)||13;
      const minSize=Math.min(6.5,maxSize);
      // Measure using the actual wrap width and reserve a little vertical
      // breathing room. Reposition the text within a fixed-size field.
      if(edit.value && edit.scrollHeight>available+1){
        let low=minSize,high=maxSize;
        edit.style.fontSize=low+'px';
        if(edit.scrollHeight>available+1){edit.style.overflowY='auto';return}
        for(let i=0;i<8;i++){
          const mid=(low+high)/2;
          edit.style.fontSize=mid+'px';
          if(edit.scrollHeight<=available+1)low=mid;else high=mid;
        }
        edit.style.fontSize=low.toFixed(2)+'px';
      }
      // A temporarily collapsed textarea reveals the true text height even
      // when scrollHeight was previously clamped to its fixed client height.
      edit.style.minHeight='0px';
      edit.style.height='0px';
      const used=edit.scrollHeight;
      edit.style.height='';
      edit.style.minHeight='';
      edit.style.paddingTop=Math.max(0,Math.floor((available-used)/2))+'px';
      edit.scrollTop=0;
    }
    function fitResults(){fitResult(issueEdit);fitResult(questionEdit)}
    function resultField(title,key){
      const row=n('label',null,'theme-result-line'),caption=n('span',title,'theme-result-caption'),edit=n('textarea',null,'theme-result-input theme-result-'+key);
      edit.rows=2;edit.setAttribute('aria-label',title);edit.placeholder=title+' 직접 입력';
      edit.addEventListener('input',()=>{
        if(future.length){future.length=0;syncHistory()}
        parts[key]=edit.value;
        fitResult(edit);
        value=compose(parts.heading,parts.issue,parts.question);
        syncCommit();
      });
      row.append(caption,edit);preview.append(row);
      return edit;
    }
    const issueEdit=resultField('문제의식','issue'),questionEdit=resultField('주제 질문','question');
    const navigation=n('nav',null,'theme-nav'),areaList=n('div',null,'theme-area-list'),groupList=n('div',null,'theme-group-list');
    navigation.setAttribute('aria-label','주제 분류');
    areaList.setAttribute('data-popup-swipe-ignore','');
    groupList.setAttribute('data-popup-swipe-ignore','');
    groupList.setAttribute('aria-label','세부 주제');
    for(const list of [areaList,groupList])list.addEventListener('wheel',event=>{
      if(Math.abs(event.deltaX)>=Math.abs(event.deltaY)||list.scrollWidth<=list.clientWidth)return;
      if(event.cancelable)event.preventDefault();list.scrollLeft+=event.deltaY;
    },{passive:false});
    navigation.append(areaList,groupList);design.append(summary,preview);
    const body=n('div',null,'plot-workroom-content theme-workspace'),right=n('div',null,'plot-options-pane theme-right');
    const searchBar=n('div',null,'theme-search'),search=n('input'),clearSearch=iconButton('x','검색 해제',()=>{search.value=query='';limit=24;searchBar.hidden=true;paintNavigation();paintChoices(true)});
    search.type='search';search.placeholder='전체 질문 검색';search.setAttribute('aria-label','전체 질문 검색');searchBar.append(search,clearSearch);searchBar.hidden=true;
    search.addEventListener('input',()=>{query=search.value.trim();limit=24;paintNavigation();paintChoices(true)});
    const modeBar=n('div',null,'theme-mode'),modeButtons=n('div',null,'theme-tabs'),random=iconButton('shuffle','현재 목록에서 무작위 선택',()=>{const pool=matches();if(pool.length)choose(pool[Math.floor(Math.random()*pool.length)],false,!!query)});
    modeBar.append(modeButtons,random);
    const choices=n('div',null,'plot-choices theme-choices'),inspector=n('div',null,'theme-inspector'),resources=n('div',null,'theme-resources'),research=n('div',null,'theme-research');
    const content=n('div',null,'theme-content');
    content.append(searchBar,modeBar,choices,inspector,resources,research);right.append(navigation,content);body.append(right);
    const footer=n('footer'),reset=button('초기화',resetSelection,'plot-reset'),cancel=button('취소',()=>modal.close()),commit=button('적용',()=>{apply(value);modal.close()});
    const undo=iconButton('undo-2','뒤로가기',()=>restore(past,future),'theme-history theme-undo');
    const redo=iconButton('undo-2','다시 앞으로',()=>restore(future,past),'theme-history theme-redo');
    plotMotiveIcons.action(reset,'reset');plotMotiveIcons.action(commit,'apply');
    footer.append(reset,undo,redo,cancel,commit);modal.append(header,design,body,footer);
    const previewResize=new ResizeObserver(fitResults);
    modal.addEventListener('close',()=>{previewResize.disconnect();modal._swipeCleanup?.();modal.remove()},{once:true});
    function syncCommit(){commit.disabled=!value.trim()&&!original.trim()}
    function syncHistory(){undo.disabled=!past.length;redo.disabled=!future.length}
    function openFolds(root){return [...root.querySelectorAll('details')].filter(d=>d.open).map(d=>d.firstElementChild.textContent)}
    function reopenFolds(root,titles){
      // Build lazy disclosures in document order before restoring the scroll offset.
      const walk=node=>{for(const child of node.children){
        if(child.tagName==='DETAILS'&&titles.includes(child.firstElementChild.textContent)){child.open=true;child.dispatchEvent(new Event('toggle'))}
        walk(child);
      }};walk(root);
    }
    function snapshot(){return {value,selected:selected?.i||null,variant,area,group,mode,query,limit,
      searchOpen:!searchBar.hidden,scroll:right.scrollTop,groupScroll:groupList.scrollLeft,
      inspectorFolds:openFolds(inspector),researchFolds:openFolds(research)}}
    function remember(){
      past.push(snapshot());if(past.length>100)past.shift();
      future.length=0;syncHistory();
    }
    function restore(from,to){
      if(!from.length)return;
      to.push(snapshot());
      const state=from.pop();
      ({value,variant,area,group,mode,query,limit}=state);
      selected=byId.get(state.selected)||null;
      search.value=query;searchBar.hidden=!state.searchOpen;
      paintNavigation();paintPreview();paintChoices();
      reopenFolds(inspector,state.inspectorFolds);reopenFolds(research,state.researchFolds);
      groupList.scrollLeft=state.groupScroll;right.scrollTop=state.scroll;
      syncHistory();
    }
    function toggleSearch(){searchBar.hidden=!searchBar.hidden;if(!searchBar.hidden){search.focus({preventScroll:true})}else if(query){query=search.value='';paintNavigation();paintChoices(true)}}
    function paintPreview(){
      summary.replaceChildren();
      parts=partsFor(value);
      const cells=[['분야',selected?.a],['세부 주제',selected?.g],['선택 항목',parts.heading||(selected?selectionTitle(selected,variant):null)]];
      for(const [h,v] of cells){
        const cell=n('div',null,'plot-node theme-summary-cell'),name=n('strong',v||'미선택');
        name.title=v||'미선택';
        cell.append(n('span',h),name);summary.append(cell);
      }
      issueEdit.value=parts.issue;
      questionEdit.value=parts.question;
      issueEdit.scrollTop=questionEdit.scrollTop=0;
      fitResults();
      syncCommit();
    }
    function paintNavigation(){
      const oldArea=areaList.querySelector('[aria-pressed=true]')?.title;
      const groupScroll=oldArea===area?groupList.scrollLeft:0;
      const areaScroll=areaList.scrollLeft;
      areaList.replaceChildren();
      for(const g of groups){
        const b=mark(button('',()=>{
          if(area===g.area&&!query)return;
          remember();area=g.area;group=g.items[0];query=search.value='';limit=24;
          paintNavigation();paintChoices(true);
        },'theme-area'),!query&&area===g.area);
        b.title=g.area;b.setAttribute('aria-label',g.area);
        b.append(icon(g.icon),n('span',g.area==='인간과 세계의 관계'?'인간과 세계':g.area));areaList.append(b);
      }
      areaList.scrollLeft=areaScroll;
      const g=groups.find(x=>x.area===area);
      groupList.replaceChildren();
      for(const name of g.items){
        const b=mark(button(name,()=>{
          if(group===name&&!query)return;
          remember();group=name;query=search.value='';limit=24;paintNavigation();paintChoices(true);
        },'theme-group'),!query&&group===name);groupList.append(b);
      }
      groupList.scrollLeft=groupScroll;
      for(const list of [areaList,groupList]){
        const active=list.querySelector('[aria-pressed=true]');
        if(active){
          const bounds=list.getBoundingClientRect(),item=active.getBoundingClientRect();
          if(item.left<bounds.left)list.scrollLeft+=item.left-bounds.left;
          else if(item.right>bounds.right)list.scrollLeft+=item.right-bounds.right;
        }
      }
    }
    function matches(){
      if(query){const q=norm(query),terms=query.split(/\s+/).map(norm);return cards.filter(c=>/^(원)?\d{4}$/.test(q)?q.startsWith('원')?c.o.some(([id])=>norm(id)===q.slice(1)):c.i===q:terms.every(t=>keys.get(c.i).includes(t)))}
      return cards.filter(c=>c.a===area&&c.g===group&&(mode==='question'||!!c.p));
    }
    function paintModes(){
      modeButtons.replaceChildren(...[['issue','문제의식'],['question','주제 질문']].map(([id,t])=>mark(button(t,()=>{if(mode===id)return;remember();mode=id;limit=24;paintChoices(true)}),mode===id)));
    }
    function paintChoices(scroll=false){
      const scrollBefore=right.scrollTop;
      const items=matches();paintModes();
      const heading=n('div',null,'theme-choice-heading');heading.append(n('h3',query?'검색 결과':group),n('small',items.length+'개'));
      const grid=n('div',null,'plot-buttons theme-grid '+(mode==='question'||query?'theme-questions':'theme-issues'));
      for(const c of items.slice(0,limit)){
        const b=mark(button('',()=>choose(c,false,!!query),'theme-choice'),c===selected&&!variant);
        b.dataset.themeId=c.i;
        if(query)b.append(n('small',c.g));
        b.append(n('span',mode==='question'?c.q:label(c)));
        grid.append(b);
      }
      choices.replaceChildren(heading,grid);
      if(!items.length)choices.append(n('p',query?'검색 결과가 없어.':'이 주제의 전체 질문은 주제 질문 탭에서 볼 수 있어.','theme-empty'));
      if(items.length>limit)choices.append(button('더 보기',()=>{limit+=24;paintChoices()},'theme-more'));
      random.disabled=!items.length;
      paintInspector();
      right.scrollTop=scrollBefore;
      if(scroll)scrollToChoices();
    }
    function choose(c,asVariant=false,seek=false){
      const nextValue=format(c,asVariant?c.example:c.q,asVariant?(c.context||c.p):c.p,asVariant);
      if(selected!==c||variant!==asVariant||value!==nextValue||seek)remember();
      const oldScroll=right.scrollTop,navHidden=oldScroll>=navigation.offsetHeight-2;
      selected=c;variant=asVariant;value=nextValue;
      if(seek||c.a!==area||c.g!==group||(!c.p&&mode==='issue')){
        area=c.a;group=c.g;if(!c.p)mode='question';query=search.value='';limit=24;paintNavigation();
      }
      paintPreview();paintChoices();
      if(navHidden)right.scrollTop=Math.max(navigation.offsetHeight,oldScroll);
    }
    async function resetSelection(){
      if(confirmReset&&!await confirmReset('문제의식과 주제 질문을 초기화하시겠습니까?'))return;
      remember();selected=null;variant=false;value='';paintPreview();paintChoices();
    }
    function scrollToChoices(){
      // A selection within the content must not bring back the already hidden categories.
      const navEnd=navigation.offsetHeight;
      right.scrollTop=right.scrollTop>=navEnd-2?navEnd:0;
    }
    function relatedButton(c){return button(c.q,()=>{choose(c,false,true);scrollToChoices()},'theme-related')}
    function block(parent,title,text){if(!text)return;parent.append(n('h4',title),n('p',text))}
    function filmPanel(parent,f){
      parent.classList.add('theme-film-analysis');
      const g=guides.find(g=>g.n===f.n);
      block(parent,'문제의식 발생',f.x);block(parent,'빌드업 · '+(g?.title||''),f.p);block(parent,'결정적 장면',f.h);block(parent,'한 가지를 바꾸면?',f.t);block(parent,'표현 방식',f.y);block(parent,'예상 감정',f.z);
      for(const id of f.cards||[]){const c=byId.get(norm(id));if(c)parent.append(relatedButton(c))}
    }
    function filmList(parent,items){columns(parent,items,f=>fold(f.name,b=>filmPanel(b,f),'clapperboard','film'))}
    function paintInspector(){
      inspector.replaceChildren();research.replaceChildren();const c=selected;
      if(!c||(!query&&(c.a!==area||c.g!==group)))return;
      const detail=n('div',null,'plot-detail theme-detail');
      if(c.p){detail.append(n('strong',label(c)),n('p',variant?(c.context||c.p):c.p))}
      else detail.append(n('strong','열린 질문'));
      const qbox=n('div',null,'plot-option theme-question-box'),qh=n('div',null,'plot-option-head');qh.append(n('h3','주제 질문'));qbox.append(qh,mark(button(variant?c.example:c.q,()=>choose(c,variant),'theme-question-card'),true));
      inspector.append(detail,qbox);
      const relatedRoutes=routes.filter(r=>r.b.some(([id])=>id===c.i));
      if(c.w.length||relatedRoutes.length)inspector.append(fold('작품 · 상황 사례',b=>{
        for(const r of relatedRoutes){const box=n('div',null,'plot-case');block(box,r.t,r.h);for(const [id,role] of r.b){const a=byId.get(id);if(a&&a!==c)box.append(button(role,()=>{choose(a,false,true);scrollToChoices()},'theme-related'))}b.append(box)}
        c.w.forEach(([name,scene,id],i)=>{const box=n('div',null,'plot-case');block(box,name,scene);if(c.notes[i])box.append(n('small',c.notes[i].join(' · ')));const f=filmById.get(id);if(f)box.append(fold('장면 분석',x=>filmPanel(x,f),'clapperboard'));b.append(box)})
      }));
      const questionFolds=[];
      if(c.example)questionFolds.push(fold('응용 질문',b=>{block(b,'응용 상황',c.context);b.append(n('p',c.example),button('응용 질문 선택',()=>choose(c,true),'theme-related'))},'lightbulb'));
      if(c.neighbors.some(id=>id!==c.i))questionFolds.push(fold('비슷한 질문',b=>{for(const id of c.neighbors){const a=byId.get(id);if(a&&a!==c)b.append(relatedButton(a))}},'git-compare-arrows'));
      if(questionFolds.length)columns(inspector,questionFolds,fold=>fold);
      if(c.o.length||c.why||c.oldq||c.oldp)research.append(fold('원본 질문 · 연구 기록',b=>{
        if(c.o.length){b.append(n('h4','최초 수집 질문'));c.o.forEach(([,q])=>b.append(n('p',q)))}
        block(b,'이전 문제의식',c.oldp);block(b,'이전 질문',c.oldq);block(b,'정리 이유',c.why);
      },'archive'));
    }
    resources.append(fold('상황별 탐색',b=>{
      columns(b,routes,r=>fold(r.t,x=>{x.append(n('p',r.h));for(const [id,role] of r.b){const c=byId.get(id);if(c)x.append(button(role,()=>{choose(c,false,true);scrollToChoices()},'theme-related'))}},'messages-square'));
    },'route'),fold('창작 원리 · 작품 연구',b=>{
      const modes=[['문제의식 발생','x'],['표현 방식','y'],['감정 조건','z']];
      b.append(fold('빌드업',x=>columns(x,guides,g=>fold(g.title,z=>{block(z,'의도',g.aim);block(z,'구성',g.how);block(z,'적용',g.act);block(z,'점검',g.check);filmList(z,films.filter(f=>f.n===g.n))},'layers')),'layers'));
      for(const [title,key] of modes)b.append(fold(title,x=>columns(x,[...new Set(films.map(f=>f[key]))],v=>fold(v,z=>filmList(z,films.filter(f=>f[key]===v))))));
      b.append(fold('전체 작품 사례',x=>{const inp=n('input'),out=n('div');inp.type='search';inp.placeholder='작품명 검색';inp.setAttribute('aria-label','작품명 검색');const run=()=>{out.replaceChildren();filmList(out,films.filter(f=>norm(f.name).includes(norm(inp.value))))};inp.oninput=run;x.append(inp,out);run()},'clapperboard'));
    },'book-open-text'));
    paintNavigation();paintPreview();paintChoices();syncHistory();
    document.body.append(modal);modal.showModal();
    fitResults();previewResize.observe(preview);
    document.fonts?.ready.then(()=>{if(modal.open)fitResults()});
    paintNavigation();
    attachSwipeToClose(modal,()=>modal.close(),{
      lockDirection:true,suppressSwipeClick:true,nativeVerticalScroll:true,
      canStart:event=>!event.target.closest('textarea,input,[contenteditable]'),
      exitToViewport:true
    });
    close.focus({preventScroll:true});
  }
  return {open,displayValue,partsFor,compose};
})();
