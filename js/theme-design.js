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
  function fold(title,build,symbol='book-open'){
    const d=n('details',null,'plot-case-disclosure theme-fold'),summary=n('summary'),contents=n('div',null,'theme-fold-content');
    summary.append(icon(symbol),n('span',title),icon('chevron-down'));d.append(summary,contents);
    let built=false;
    d.addEventListener('toggle',()=>{if(d.open&&!built){built=true;build(contents)}});
    return d;
  }
  function open({current,apply}){
    const original=String(current||'');
    let parts=partsFor(original), value=original?compose(parts.heading,parts.issue,parts.question):'';
    let {selected,variant}=resolveSelection(original);
    let area=selected?.a||groups[0].area, group=selected?.g||groups[0].items[0], mode=selected&&!selected.p?'question':'issue';
    let query='',limit=24;
    const modal=n('dialog',null,'theme-modal plot-workroom plot-compact plot-board-theme plot-motive');
    modal.setAttribute('aria-label','문제의식 · 주제 질문');
    const header=n('header'),title=n('h2','문제의식 · 주제 질문');
    const searchToggle=iconButton('search','전체 검색',toggleSearch,'theme-search-toggle');
    const close=iconButton('x','닫기',()=>modal.close());
    header.append(title,searchToggle,close);
    const design=n('div',null,'plot-design'),summary=n('div',null,'plot-selection-summary theme-selection'),preview=n('div',null,'plot-result theme-preview');
    function resultField(title,key){
      const row=n('label',null,'theme-result-line'),caption=n('span',title,'theme-result-caption'),edit=n('textarea',null,'theme-result-input theme-result-'+key);
      edit.rows=2;edit.setAttribute('aria-label',title);edit.placeholder=title+' 직접 입력';
      edit.addEventListener('input',()=>{
        parts[key]=edit.value;
        value=compose(parts.heading,parts.issue,parts.question);
        syncCommit();
      });
      row.append(caption,edit);preview.append(row);
      return edit;
    }
    const issueEdit=resultField('문제의식','issue'),questionEdit=resultField('주제 질문','question');
    design.append(summary,preview);
    const body=n('div',null,'plot-workroom-content theme-workspace'),sidebar=n('nav',null,'plot-categories theme-nav'),right=n('div',null,'plot-options-pane theme-right');
    sidebar.setAttribute('aria-label','주제 분류');
    const areaList=n('div',null,'theme-area-list'),groupHeading=n('div',null,'plot-category-heading theme-group-heading'),groupList=n('div',null,'theme-group-list');
    sidebar.append(areaList,groupHeading,groupList);
    const searchBar=n('div',null,'theme-search'),search=n('input'),clearSearch=iconButton('x','검색 해제',()=>{search.value=query='';limit=24;searchBar.hidden=true;paintNavigation();paintChoices(true)});
    search.type='search';search.placeholder='전체 질문 검색';search.setAttribute('aria-label','전체 질문 검색');searchBar.append(search,clearSearch);searchBar.hidden=true;
    search.addEventListener('input',()=>{query=search.value.trim();limit=24;paintNavigation();paintChoices(true)});
    const modeBar=n('div',null,'theme-mode'),modeButtons=n('div',null,'theme-tabs'),random=iconButton('shuffle','현재 목록에서 무작위 선택',()=>{const pool=matches();if(pool.length)choose(pool[Math.floor(Math.random()*pool.length)],false,!!query)});
    modeBar.append(modeButtons,random);
    const choices=n('div',null,'plot-choices theme-choices'),inspector=n('div',null,'theme-inspector'),resources=n('div',null,'theme-resources');
    right.append(searchBar,modeBar,choices,inspector,resources);body.append(sidebar,right);
    const footer=n('footer'),reset=button('초기화',resetSelection,'plot-reset'),cancel=button('취소',()=>modal.close()),commit=button('적용',()=>{apply(value);modal.close()});
    footer.append(reset,cancel,commit);modal.append(header,design,body,footer);
    modal.addEventListener('close',()=>{modal._swipeCleanup?.();modal.remove()},{once:true});
    function syncCommit(){commit.disabled=!value.trim()&&!original.trim()}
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
      syncCommit();
    }
    function paintNavigation(){
      areaList.replaceChildren();
      for(const g of groups){const b=mark(button('',()=>{area=g.area;group=g.items[0];query=search.value='';limit=24;paintNavigation();paintChoices(true)},'theme-area'),!query&&area===g.area);b.title=g.area;b.append(icon(g.icon),n('span',g.area));areaList.append(b)}
      const g=groups.find(x=>x.area===area);
      const changed=groupHeading.textContent!==g.area;
      const scrollTop=changed?0:groupList.scrollTop;
      groupHeading.textContent=g.area;
      groupList.replaceChildren();
      for(const name of g.items){const b=mark(button(name,()=>{group=name;query=search.value='';limit=24;paintNavigation();paintChoices(true)},'theme-group'),!query&&group===name);groupList.append(b)}
      groupList.scrollTop=scrollTop;
    }
    function matches(){
      if(query){const q=norm(query),terms=query.split(/\s+/).map(norm);return cards.filter(c=>/^(원)?\d{4}$/.test(q)?q.startsWith('원')?c.o.some(([id])=>norm(id)===q.slice(1)):c.i===q:terms.every(t=>keys.get(c.i).includes(t)))}
      return cards.filter(c=>c.a===area&&c.g===group&&(mode==='question'||!!c.p));
    }
    function paintModes(){
      modeButtons.replaceChildren(...[['issue','문제의식'],['question','주제 질문']].map(([id,t])=>mark(button(t,()=>{mode=id;limit=24;paintChoices(true)}),mode===id)));
    }
    function paintChoices(scroll=false){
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
      if(scroll)right.scrollTop=0;
    }
    function choose(c,asVariant=false,seek=false){
      selected=c;variant=asVariant;
      value=format(c,variant?c.example:c.q,variant?(c.context||c.p):c.p,variant);
      if(seek||c.a!==area||c.g!==group||(!c.p&&mode==='issue')){
        area=c.a;group=c.g;if(!c.p)mode='question';query=search.value='';limit=24;paintNavigation();
      }
      paintPreview();paintChoices();
    }
    function resetSelection(){
      selected=null;variant=false;value='';paintPreview();paintChoices();
    }
    function relatedButton(c){return button(c.q,()=>{choose(c,false,true);right.scrollTop=0},'theme-related')}
    function block(parent,title,text){if(!text)return;parent.append(n('h4',title),n('p',text))}
    function filmPanel(parent,f){
      const g=guides.find(g=>g.n===f.n);
      block(parent,'문제의식 발생',f.x);block(parent,'빌드업 · '+(g?.title||''),f.p);block(parent,'결정적 장면',f.h);block(parent,'한 가지를 바꾸면?',f.t);block(parent,'표현 방식',f.y);block(parent,'예상 감정',f.z);
      for(const id of f.cards||[]){const c=byId.get(norm(id));if(c)parent.append(relatedButton(c))}
    }
    function filmList(parent,items){for(const f of items)parent.append(fold(f.name,b=>filmPanel(b,f),'clapperboard'))}
    function paintInspector(){
      inspector.replaceChildren();const c=selected;
      if(!c||(!query&&(c.a!==area||c.g!==group)))return;
      const detail=n('div',null,'plot-detail theme-detail');
      if(c.p){detail.append(n('strong',label(c)),n('p',variant?(c.context||c.p):c.p))}
      else detail.append(n('strong','열린 질문'));
      const qbox=n('div',null,'plot-option theme-question-box'),qh=n('div',null,'plot-option-head');qh.append(n('h3','주제 질문'));qbox.append(qh,mark(button(variant?c.example:c.q,()=>choose(c,variant),'theme-question-card'),true));
      inspector.append(detail,qbox);
      const relatedRoutes=routes.filter(r=>r.b.some(([id])=>id===c.i));
      if(c.w.length||relatedRoutes.length)inspector.append(fold('작품 · 상황 사례',b=>{
        for(const r of relatedRoutes){const box=n('div',null,'plot-case');block(box,r.t,r.h);for(const [id,role] of r.b){const a=byId.get(id);if(a&&a!==c)box.append(button(role,()=>{choose(a,false,true);right.scrollTop=0},'theme-related'))}b.append(box)}
        c.w.forEach(([name,scene,id],i)=>{const box=n('div',null,'plot-case');block(box,name,scene);if(c.notes[i])box.append(n('small',c.notes[i].join(' · ')));const f=filmById.get(id);if(f)box.append(fold('장면 분석',x=>filmPanel(x,f),'clapperboard'));b.append(box)})
      }));
      if(c.example)inspector.append(fold('응용 질문',b=>{block(b,'응용 상황',c.context);b.append(n('p',c.example),button('응용 질문 선택',()=>choose(c,true),'theme-related'))},'lightbulb'));
      if(c.neighbors.some(id=>id!==c.i))inspector.append(fold('비슷한 질문',b=>{for(const id of c.neighbors){const a=byId.get(id);if(a&&a!==c)b.append(relatedButton(a))}},'git-compare-arrows'));
      if(c.o.length||c.why||c.oldq||c.oldp)inspector.append(fold('원본 질문 · 연구 기록',b=>{
        if(c.o.length){b.append(n('h4','최초 수집 질문'));c.o.forEach(([,q])=>b.append(n('p',q)))}
        block(b,'이전 문제의식',c.oldp);block(b,'이전 질문',c.oldq);block(b,'정리 이유',c.why);
      },'archive'));
    }
    resources.append(fold('상황별 탐색',b=>{
      for(const r of routes)b.append(fold(r.t,x=>{x.append(n('p',r.h));for(const [id,role] of r.b){const c=byId.get(id);if(c)x.append(button(role,()=>{choose(c,false,true);right.scrollTop=0},'theme-related'))}},'messages-square'));
    },'route'),fold('창작 원리 · 작품 연구',b=>{
      const modes=[['문제의식 발생','x'],['표현 방식','y'],['감정 조건','z']];
      b.append(fold('빌드업',x=>{for(const g of guides)x.append(fold(g.title,z=>{block(z,'의도',g.aim);block(z,'구성',g.how);block(z,'적용',g.act);block(z,'점검',g.check);filmList(z,films.filter(f=>f.n===g.n))},'layers'))},'layers'));
      for(const [title,key] of modes)b.append(fold(title,x=>{for(const v of new Set(films.map(f=>f[key])))x.append(fold(v,z=>filmList(z,films.filter(f=>f[key]===v))))}));
      b.append(fold('전체 작품 사례',x=>{const inp=n('input'),out=n('div');inp.type='search';inp.placeholder='작품명 검색';inp.setAttribute('aria-label','작품명 검색');const run=()=>{out.replaceChildren();filmList(out,films.filter(f=>norm(f.name).includes(norm(inp.value))))};inp.oninput=run;x.append(inp,out);run()},'clapperboard'));
    },'book-open-text'));
    paintNavigation();paintPreview();paintChoices();
    document.body.append(modal);modal.showModal();
    attachSwipeToClose(modal,()=>modal.close(),{
      lockDirection:true,suppressSwipeClick:true,nativeVerticalScroll:true,
      canStart:event=>!event.target.closest('textarea,input,[contenteditable]'),
      exitToViewport:true
    });
    close.focus({preventScroll:true});
  }
  return {open,displayValue,partsFor,compose};
})();
