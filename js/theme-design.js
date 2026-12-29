'use strict';
const narrativeThemePicker = (() => {
  const {cards, routes, guides, films} = window.NarrativeThemeData;
  const norm = s => String(s ?? '').toLowerCase().normalize('NFC').replace(/[\s\p{P}]/gu,'');
  const node = (tag, label, cls) => {
    const e = document.createElement(tag);
    if(label != null) e.textContent=label;
    if(cls) e.className=cls;
    return e;
  };
  const action = (label, fn, cls) => {
    const b=node('button',label,cls); b.type='button'; b.addEventListener('click',fn); return b;
  };
  const select = (label, options) => {
    const s=node('select');s.setAttribute('aria-label',label);
    for(const [id,name] of options) s.add(new Option(name,id));
    return s;
  };
  const fold = (title,...children) => {const d=node('details');d.append(node('summary',title),...children);return d;};
  const keys = new Map(cards.map(c => [c.i,norm([c.n,c.t,c.g,c.a,c.p,c.q,c.oldq,c.example,c.focus,c.cmp,
    ...c.o.flat(), ...c.w.flatMap(w=>w.slice(0,2)),...routes.filter(r=>r.b.some(b=>b[0]===c.i)).map(r=>r.t+' '+r.k)].join(' '))]));
  function open({current,apply}) {
    const dialog=node('dialog',null,'theme-modal');
    dialog.setAttribute('aria-label','문제의식 · 주제 질문');
    const bar=node('header',null,'theme-bar'), heading=node('h2','문제의식 · 주제 질문');
    const close=action('닫기',()=>dialog.close());
    bar.append(heading,close);
    const tabs=node('nav',null,'theme-tabs'), body=node('div',null,'theme-body');
    const browse=action('질문 찾기',()=>show('cards')), study=action('장면 설계 · 42개 작품',()=>show('films'));
    tabs.append(browse,study);
    // Maintain the user's existing text until they explicitly apply a selection.
    const search=node('input');search.type='search';search.placeholder='질문, 작품명, 번호, 키워드 검색';search.setAttribute('aria-label','질문 검색');
    const area=select('영역',[['','전체 영역'],...Array.from(new Set(cards.map(c=>c.a)),a=>[a,a])]);
    const group=select('주제',[['','전체 주제']]);
    const kind=select('종류',[['','전체 종류'],['p','문제의식 · 주제 질문'],['q','탐구 질문'],['w','관련 작품 있음'],['direct','직접 연결된 작품'],['edited','다듬은 질문'],['example','응용 질문 있음']]);
    const situation=select('인물의 처지',[['','모든 상황'],...routes.map((r,i)=>[String(i),r.t])]);
    const count=node('span',null,'theme-count'), list=node('div',null,'theme-list');
    const more=action('더 보기',()=>{limit+=16;drawCards()});
    const random=action('무작위 선택',()=>{const pool=matches();if(!pool.length)return;const c=pool[Math.floor(Math.random()*pool.length)];list.replaceChildren(card(c));count.textContent=pool.length+'개 중 1개';more.hidden=true;list.scrollIntoView({block:'nearest'})});
    const reset=action('초기화',()=>{search.value=area.value=kind.value=situation.value='';groups();limit=16;drawCards()});
    const filters=node('div',null,'theme-filters');filters.append(search,area,group,kind,situation);
    const tools=node('div',null,'theme-tools');tools.append(count,random,reset);
    const cardPane=node('section');cardPane.append(filters,tools,list,more);
    const pattern=select('장면 설계 방식',[['','모든 방식'],...guides.map(g=>[String(g.n),g.title])]);
    const filmSearch=node('input');filmSearch.type='search';filmSearch.placeholder='작품명 검색';filmSearch.setAttribute('aria-label','작품명 검색');
    const filmList=node('div',null,'theme-list'),filmPane=node('section'),filmFilters=node('div',null,'theme-filters');
    filmFilters.append(pattern,filmSearch);filmPane.append(filmFilters,filmList);
    let limit=16;
    function groups(){
      group.replaceChildren(new Option('전체 주제',''));
      for(const g of new Set(cards.filter(c=>!area.value||c.a===area.value).map(c=>c.g)))group.add(new Option(g,g));
    }
    groups();
    function matches() {
      const q=search.value.trim(), exact=norm(q), terms=q.split(/\s+/).map(norm);
      const r=situation.value===''?null:routes[Number(situation.value)];
      const pool=r?r.b.map(([i])=>cards.find(c=>c.i===i)):cards;
      return pool.filter(c=>(!area.value||c.a===area.value)&&(!group.value||c.g===group.value)&&
        (!kind.value||(kind.value==='p'?c.p:kind.value==='q'?!c.p:kind.value==='w'?c.w.length:kind.value==='direct'?c.notes.some(n=>n[0]==='직접'):kind.value==='edited'?c.status==='다듬음':!!c.example))&&
        (/^(원)?\d{4}$/.test(exact)?(exact.startsWith('원')?c.o.some(([n])=>norm(n)===exact.slice(1)):c.i===exact):terms.every(t=>keys.get(c.i).includes(t))));
    }
    function selectCard(c,question,context) {
      const value=[c.n+' '+(c.t==='탐구'?c.g+' · 탐구':c.t),context&&'문제의식 — '+context,'주제 질문 — '+question].filter(Boolean).join('\n');
      draftBox.value=value;
      changed.textContent='선택됨 · 아래 적용 버튼을 누르면 설계도에 반영됩니다.';
      draftBox.scrollIntoView({block:'nearest'});
    }
    function seek(i) {search.value=i;area.value=kind.value=situation.value='';groups();limit=16;show('cards');body.scrollTop=0;}
    function card(c) {
      const e=node('article',null,'theme-card');
      e.dataset.themeId=c.i;
      const r=situation.value===''?null:routes[Number(situation.value)],role=r?.b.find(b=>b[0]===c.i)?.[1];
      e.append(node('small',c.n+' · '+c.g),node('h3',c.t==='탐구'?c.g+' · 탐구':c.t));
      if(role)e.append(node('p',role,'theme-gold'));
      if(c.p)e.append(node('p',c.p));
      e.append(node('p',c.q,'theme-question'),action('이 질문 선택',()=>selectCard(c,c.q,c.p),'theme-primary'));
      if(c.example)e.append(fold('응용 질문',node('p',c.context),node('p',c.example,'theme-question'),action('응용 질문 선택',()=>selectCard(c,c.example,c.context||c.p),'theme-primary')));
      if(c.neighbors.length>1)e.append(fold('비슷한 질문 비교',...c.neighbors.filter(i=>i!==c.i).map(i=>{const n=cards.find(c=>c.i===i);return action(n.n+' '+n.focus+' — '+n.q,()=>seek(i),'theme-peer')})));
      if(c.w.length){
        const d=fold('관련 작품 · 결말 포함');
        c.w.forEach(([label,scene,id],i)=>{d.append(node('h4',label),node('p',scene),node('p',c.notes[i].join(' · '),'theme-note'));const f=films.find(f=>f.id===id);if(f)d.append(action('장면 설계 보기',()=>{filmSearch.value=f.name;pattern.value='';show('films');body.scrollTop=0}))});
        e.append(d);
      }
      if(c.o.length)e.append(fold('최초 수집 질문 '+c.o.length+'개',...c.o.map(([n,q])=>node('p','원 '+n+'　'+q))));
      if(c.why)e.append(fold('수정·응용 이유',...(c.oldq?[node('p',c.oldq)]:[]),node('p',c.why)));
      return e;
    }
    function drawCards(){
      const pool=matches();count.textContent=pool.length+'개';random.disabled=!pool.length;
      list.replaceChildren(...pool.slice(0,limit).map(card));if(!pool.length)list.append(node('p','검색어나 필터를 바꿔 보세요.'));
      more.hidden=pool.length<=limit;
    }
    for(const control of [search,area,group,kind,situation])control.addEventListener(control===search?'input':'change',()=>{
      if(control===area)groups();limit=16;drawCards();
    });
    function drawFilms(){
      filmList.replaceChildren();
      for(const g of guides){
        if(pattern.value&&Number(pattern.value)!==g.n)continue;
        const matches=films.filter(f=>f.n===g.n&&norm(f.name).includes(norm(filmSearch.value)));
        if(!matches.length)continue;
        const d=fold(g.title,node('p',g.aim,'theme-gold'),node('p',g.how),node('p',g.act),node('p',g.check,'theme-note'));
        d.open=!!(pattern.value||filmSearch.value);
        matches.forEach(f=>{
          const w=fold(f.name,node('p',f.p),node('p',f.h),node('h4','한 가지를 바꾸면?'),node('p',f.t),...f.cards.map(n=>action(n+' 질문 보기',()=>seek(norm(n)))));
          w.open=!!filmSearch.value;d.append(w);
        });filmList.append(d);
      }
      if(!filmList.childElementCount)filmList.append(node('p','해당 작품이 없습니다.'));
    }
    pattern.addEventListener('change',drawFilms);filmSearch.addEventListener('input',drawFilms);
    function show(tab){
      browse.setAttribute('aria-pressed',tab==='cards');study.setAttribute('aria-pressed',tab==='films');
      body.replaceChildren(tab==='cards'?cardPane:filmPane);
      tab==='cards'?drawCards():drawFilms();
    }
    const footer=node('footer',null,'theme-footer'),draftBox=node('textarea');
    draftBox.rows=3;draftBox.value=current||'';draftBox.setAttribute('aria-label','설계도에 적용할 내용');draftBox.placeholder='카드를 선택하거나 직접 작성하세요.';
    const changed=node('small','적용하면 현재 항목의 내용이 바뀝니다.');
    const buttons=node('div',null,'theme-tools');
    buttons.append(action('현재 내용 복원',()=>{draftBox.value=current||'';changed.textContent='현재 설계도 내용으로 복원했습니다.'}),action('설계도에 적용',()=>{apply(draftBox.value);dialog.close()},'theme-primary'));
    footer.append(changed,draftBox,buttons);
    dialog.append(bar,tabs,body,footer);document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    show('cards');dialog.showModal();close.focus({preventScroll:true});
  }
  return {open};
})();
