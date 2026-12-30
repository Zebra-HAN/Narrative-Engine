'use strict';
const narrativeThemePicker = (() => {
  const {cards,routes,guides,films}=window.NarrativeThemeData;
  const norm=s=>String(s??'').toLowerCase().normalize('NFC').replace(/[\s\p{P}]/gu,'');
  const byId=new Map(cards.map(c=>[c.i,c]));
  const areas=[...new Set(cards.map(c=>c.a))];
  const areaNotes=['나의 자유, 성장과 꿈','가족, 친구, 사랑과 신뢰','규칙, 정의, 일과 사회','자연, 생명과 기술','실패, 희생, 용기와 상실','삶과 죽음, 과거와 미래','진실, 기억과 믿음'];
  const keys=new Map(cards.map(c=>[c.i,norm([c.n,c.t,c.g,c.a,c.p,c.q,c.oldq,c.example,c.focus,c.cmp,...c.o.flat(),...c.w.flatMap(w=>w.slice(0,2)),...routes.filter(r=>r.b.some(b=>b[0]===c.i)).map(r=>r.t+' '+r.k)].join(' '))]));
  function n(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e}
  function button(label,fn,cls=''){const e=n('button',label,cls);e.type='button';e.onclick=fn;return e}
  function fold(title,...items){const e=n('details');e.append(n('summary',title),...items);return e}
  function open({current,apply}){
    const modal=n('dialog',null,'theme-modal');modal.setAttribute('aria-label','문제의식 · 주제 질문');
    const header=n('header',null,'theme-bar'), back=button('‹ 뒤로',()=>pop(),'theme-back'), title=n('h2','문제의식 · 주제 질문'),close=button('닫기',()=>modal.close());
    header.append(back,title,close);
    const crumb=n('div',null,'theme-crumb'),body=n('div',null,'theme-body'),foot=n('footer',null,'theme-footer');
    modal.append(header,crumb,body,foot);document.body.append(modal);
    modal.addEventListener('close',()=>modal.remove(),{once:true});
    const stack=[];let state={page:'home'},scroll=0,edited=current||'';
    function go(next){stack.push({state,scroll:body.scrollTop});state=next;draw();body.scrollTop=0}
    function pop(){if(!stack.length)return;const prev=stack.pop();state=prev.state;draw();body.scrollTop=prev.scroll}
    function tile(label,desc,meta,fn,cls=''){const b=button('',fn,'theme-tile '+cls);const txt=n('span',null,'theme-tile-text');txt.append(n('strong',label),n('span',desc,'theme-note'));b.append(txt,n('span',meta||'›','theme-tile-meta'));return b}
    function grid(...items){const g=n('div',null,'theme-grid');g.append(...items);return g}
    function section(label,description){body.append(n('h3',label,'theme-section-title'));if(description)body.append(n('p',description,'theme-lead'))}
    function footerReview(){foot.replaceChildren();foot.hidden=false;foot.append(n('span',edited?'현재 설계도 내용 확인 및 수정':'질문을 찾은 뒤 설계도에 적용하세요.','theme-note'),button(edited?'적용 내용 보기':'직접 작성',()=>go({page:'review',value:edited}),'theme-outline'))}
    function setFoot(...items){foot.replaceChildren(...items);foot.hidden=!items.length}
    function studyModes(){
      return grid(tile('빌드업','질문에 힘을 만드는 장면 순서','10',()=>go({page:'studyGroups',mode:'n'})),
        tile('문제의식 발생','어떤 충돌에서 질문이 생길까','9',()=>go({page:'studyGroups',mode:'x'})),
        tile('표현 방식','대사와 행동, 이미지로 보여 주기','8',()=>go({page:'studyGroups',mode:'y'})),
        tile('감정 조건','무엇이 독자의 마음을 움직일까','9',()=>go({page:'studyGroups',mode:'z'})),
        tile('작품으로 찾기','42개 분석을 작품명으로 검색','42',()=>go({page:'works'}),'theme-wide'));
    }
    function detail(c,role){go({page:'detail',id:c.i,role})}
    function questionList(pool,route){
      const list=n('div',null,'theme-question-list');
      for(const c of pool){const role=route?.b.find(b=>b[0]===c.i)?.[1];
        const b=button('',()=>detail(c,role),'theme-question-row');
        const l=n('div');l.append(n('small',c.n+' · '+(c.p?c.t:c.g+' / 탐구'),'theme-note'),n('strong',c.q));
        if(role)l.append(n('small',role,'theme-accent'));
        b.append(l,n('span','›'));list.append(b)}
      if(!pool.length)list.append(n('p','일치하는 질문이 없어. 다른 검색어를 입력해 봐.','theme-lead'));
      return list;
    }
    function filters(pool,route){
      const shell=n('div'), controls=n('div',null,'theme-pills'),out=n('div');
      let kind=state.kind||'all',limit=state.limit||24;
      function paint(){
        state.kind=kind;state.limit=limit;
        const items=pool.filter(c=>kind==='all'||(kind==='pair'?!!c.p:kind==='explore'?!c.p:!!c.example));
        controls.replaceChildren(...[['all','전체'],['pair','문제의식'],['explore','탐구'],['example','응용']].map(([id,name])=>{let b=button(name,()=>{kind=id;limit=24;paint()});b.setAttribute('aria-pressed',kind===id);return b}));
        const line=n('div',null,'theme-result-bar');line.append(n('span',items.length+'개 질문'),button('무작위',()=>{if(items.length)detail(items[Math.floor(Math.random()*items.length)])},'theme-outline'));
        out.replaceChildren(line,questionList(items.slice(0,limit),route));if(items.length>limit)out.append(button('더 보기',()=>{limit+=24;paint()},'theme-more'));
      }
      shell.append(controls,out);paint();return shell;
    }
    function format(c,q,p){return [c.n+' '+(c.p?c.t:c.g+' · 탐구'),p&&'문제의식 — '+p,'주제 질문 — '+q].filter(Boolean).join('\n')}
    function searchScreen(){
      const input=n('input');input.type='search';input.placeholder='예) 가족, 고양이, 학교, 09·10';input.setAttribute('aria-label','질문 검색');input.value=state.query||'';
      const result=n('div');body.append(input,result);
      function run(){state.query=input.value;const raw=input.value.trim(),q=norm(raw),terms=raw.split(/\s+/).map(norm);
        const pool=cards.filter(c=>/^(원)?\d{4}$/.test(q)?q.startsWith('원')?c.o.some(([id])=>norm(id)===q.slice(1)):c.i===q:terms.every(t=>keys.get(c.i).includes(t)));
        result.replaceChildren(filters(pool))}
      input.oninput=()=>{state.kind='all';state.limit=24;run()};run();
    }
    function filmList(pool){const list=n('div',null,'theme-question-list');for(const f of pool)list.append(tile(f.name,guides.find(g=>g.n===f.n).title,'›',()=>go({page:'film',id:f.id}),'theme-work'));if(!pool.length)list.append(n('p','일치하는 작품이 없어.'));return list}
    function draw(){
      const p=state.page;title.textContent='문제의식 · 주제 질문';back.hidden=!stack.length;body.replaceChildren();setFoot();
      crumb.textContent=({home:'',areas:'주제별 탐색',groups:'주제별 탐색 / '+state.area,list:state.label,situations:'상황별 탐색',search:'전체 질문 검색',detail:'질문 상세',study:'주제 전달 연구',studyGroups:'주제 전달 연구 / 분류',studyList:'주제 전달 연구 / '+state.label,works:'주제 전달 연구 / 작품',film:'작품 장면 분석',review:'설계도에 적용'})[p]||'';
      crumb.hidden=!crumb.textContent;
      if(p==='home'){
        section('무엇을 찾고 있어?','창작에 사용할 질문과 장면을 설계하는 방법을 따로 찾아볼 수 있어.');
        body.append(grid(tile('주제별로 찾기','가족, 자유, 성장, 사회 등','45개 주제',()=>go({page:'areas'}),'theme-main-tile'),
          tile('상황에서 찾기','인물의 처지나 사건으로 질문 발견','12가지 상황',()=>go({page:'situations'}),'theme-main-tile'),
          tile('전체 질문 검색','작품명, 키워드, 번호로 찾기','306개',()=>go({page:'search'}),'theme-main-tile'),
          tile('주제 전달 연구','기존 작품에서 빌드업과 표현을 공부','42개 작품',()=>go({page:'study'}),'theme-main-tile')));
        body.append(button('질문 하나 무작위로 뽑기',()=>detail(cards[Math.floor(Math.random()*cards.length)]),'theme-random'));
        footerReview();
      }else if(p==='areas'){
        section('어떤 영역의 질문을 찾을까?');body.append(grid(...areas.map((a,i)=>tile(a,areaNotes[i],new Set(cards.filter(c=>c.a===a).map(c=>c.g)).size+'개 주제',()=>go({page:'groups',area:a})))));
      }else if(p==='groups'){
        section(state.area,'세부 주제를 고르면 관련된 질문만 보여.');
        const pool=cards.filter(c=>c.a===state.area);body.append(grid(...[...new Set(pool.map(c=>c.g))].map(g=>tile(g,'',pool.filter(c=>c.g===g).length+'개',()=>go({page:'list',label:g,ids:pool.filter(c=>c.g===g).map(c=>c.i)})))));
      }else if(p==='situations'){
        section('어떤 상황에서 시작할까?','비슷한 사건도 바라보는 인물에 따라 질문이 달라져.');
        body.append(grid(...routes.map((r,i)=>tile(r.t,r.b.map(x=>x[1]).join(' · '),r.b.length+'개',()=>go({page:'list',label:r.t,ids:r.b.map(x=>x[0]),route:i})))));
      }else if(p==='list'){
        section(state.label,state.route!=null?routes[state.route].h:'질문을 선택하면 문제의식과 관련 작품을 볼 수 있어.');
        body.append(filters(state.ids.map(i=>byId.get(i)),state.route!=null?routes[state.route]:null));
      }else if(p==='search'){section('전체 질문 검색');searchScreen()
      }else if(p==='detail'){
        const c=byId.get(state.id);section(c.p?c.t:c.g+' · 탐구',c.n+'　/　'+c.a+' · '+c.g);
        if(state.role)body.append(n('p',state.role,'theme-accent'));
        const hero=n('article',null,'theme-detail');if(c.p)hero.append(n('h4','문제의식'),n('p',c.p));hero.append(n('h4','주제 질문'),n('p',c.q,'theme-big-question'));body.append(hero);
        if(c.example){const a=n('article',null,'theme-subcard');a.append(n('h4','응용 질문'),n('p',c.context),n('p',c.example,'theme-big-question'),button('응용 질문으로 적용',()=>go({page:'review',value:format(c,c.example,c.context||c.p)}),'theme-outline'));body.append(a)}
        if(c.neighbors.length>1)body.append(fold('비슷한 질문과의 차이',...c.neighbors.filter(i=>i!==c.i).map(i=>{const a=byId.get(i);return tile(a.n+' '+a.focus,a.q,'›',()=>detail(a))})));
        if(c.w.length){const items=c.w.flatMap(([label,scene,id],i)=>[n('h4',label),n('p',scene),n('p',c.notes[i].join(' · '),'theme-note'),...(films.some(f=>f.id===id)?[button('이 장면의 빌드업 보기',()=>go({page:'film',id}),'theme-outline')]:[])]);body.append(fold('관련 작품 · 결말 포함',...items))}
        if(c.o.length)body.append(fold('최초 수집 질문 '+c.o.length+'개',...c.o.map(([num,q])=>n('p','원 '+num+'　'+q))));
        if(c.why)body.append(fold('수정·응용 이유',...(c.oldq?[n('p',c.oldq)]:[]),n('p',c.why)));
        setFoot(button('이 질문 적용하기',()=>go({page:'review',value:format(c,c.q,c.p)}),'theme-primary'));
      }else if(p==='study'){
        section('주제를 서사로 만드는 법','질문의 내용보다 장면을 어떤 순서로 보여 줄지 공부하는 공간이야.');body.append(studyModes());
      }else if(p==='studyGroups'){
        const m=state.mode;section({n:'빌드업',x:'문제의식 발생',y:'표현 방식',z:'감정 조건'}[m]);
        const vals=m==='n'?guides.map(g=>g.n):[...new Set(films.map(f=>f[m]))];
        body.append(grid(...vals.map(v=>{const g=m==='n'?guides.find(g=>g.n===v):null;const pool=films.filter(f=>f[m]===v);return tile(g?g.title:v,g?g.aim:'',pool.length+'개 작품',()=>go({page:'studyList',mode:m,val:v,label:g?g.title:v}));})));
      }else if(p==='studyList'){
        section(state.label);const g=state.mode==='n'?guides.find(g=>g.n===state.val):null;
        if(g){const b=n('article',null,'theme-detail');b.append(n('h4','어떤 순서로 보여 줄까'),n('p',g.how),n('p',g.act),n('h4','점검할 것'),n('p',g.check));body.append(b)}
        body.append(filmList(films.filter(f=>f[state.mode]===state.val)));
      }else if(p==='works'){
        section('작품 사례','작품명 또는 해당 빌드업 방식으로 검색해 봐. 결말이 포함돼.');
        const input=n('input');input.type='search';input.placeholder='작품명 검색';input.setAttribute('aria-label','작품명 검색');input.value=state.query||'';const out=n('div');body.append(input,out);
        const run=()=>{state.query=input.value;out.replaceChildren(filmList(films.filter(f=>norm(f.name+' '+guides.find(g=>g.n===f.n).title).includes(norm(input.value)))))};input.oninput=run;run();
      }else if(p==='film'){
        const f=films.find(f=>f.id===state.id),g=guides.find(g=>g.n===f.n);section(f.name,'결말 포함');
        const b=n('article',null,'theme-detail');b.append(n('h4','문제의식 발생'),n('p',f.x),n('h4','빌드업 · '+g.title),n('p',f.p),n('div','↓','theme-arrow'),n('p',f.h),n('h4','한 가지를 바꾸면?'),n('p',f.t),n('h4','표현 방식 / 예상 감정'),n('p',f.y+' / '+f.z));body.append(b);
        if(f.cards.length){section('관련 질문');body.append(questionList(f.cards.map(i=>byId.get(norm(i))).filter(Boolean)))}
      }else if(p==='review'){
        section('적용할 내용','작품에 맞게 자유롭게 수정할 수 있어.');
        const input=n('textarea');input.value=state.value;input.rows=8;input.setAttribute('aria-label','설계도에 적용할 내용');input.oninput=()=>state.value=input.value;body.append(input);
        body.append(n('p','적용 버튼을 누르기 전에는 기존 설계도 내용이 유지돼.','theme-note'));
        setFoot(button('기존 내용 복원',()=>{input.value=state.value=edited},'theme-outline'),button('설계도에 적용',()=>{apply(input.value);modal.close()},'theme-primary'));
      }
    }
    // Fixed category workspace; research remains available on demand.
    let area='',group='',chosen=null,query='',mode='pair';
    const preview=n('div',null,'theme-detail theme-preview'), layout=n('div',null,'theme-workspace'),nav=n('aside',null,'theme-nav'),main=n('section',null,'theme-main'),list=n('div',null,'theme-choices'),detailPane=n('div',null,'theme-inspect');
    const search=n('input');search.type='search';search.placeholder='문제의식 · 주제 질문 검색';
    const edit=n('textarea');edit.rows=3;edit.value=edited;edit.setAttribute('aria-label','선택한 내용');
    const controls=n('div',null,'theme-pills');
    const groupBox=n('div',null,'theme-pills');
    function select(c){chosen=c;edit.value=format(c,c.q,c.p);paintDetail();paintList()}
    function pool(){return cards.filter(c=>(!area||c.a===area)&&(!group||c.g===group)&&(mode==='pair'?!!c.p:!c.p)&&(!query||keys.get(c.i).includes(norm(query))))}
    function paintNav(){nav.replaceChildren(n('h4','분류'),...['',...areas].map(a=>{const b=button(a||'전체',()=>{area=a;group='';paintNav();paintGroups();paintList()});b.setAttribute('aria-pressed',a===area);return b}));}
    function paintGroups(){groupBox.replaceChildren(...['',...new Set(cards.filter(c=>!area||c.a===area).map(c=>c.g))].filter(g=>area||!g).map(g=>{const b=button(g||'전체 주제',()=>{group=g;paintGroups();paintList()});b.setAttribute('aria-pressed',g===group);return b}));}
    function paintList(){const items=pool();list.replaceChildren(n('small',items.length+'개','theme-note'));for(const c of items){const b=button(c.p?c.t:c.q,()=>select(c),'theme-choice');b.setAttribute('aria-pressed',chosen?.i===c.i);list.append(b)}}
    function paintDetail(){detailPane.replaceChildren();if(!chosen){detailPane.append(n('p','목록에서 항목을 선택해 봐.','theme-note'));return}const c=chosen;const hero=n('article',null,'theme-detail');if(c.p)hero.append(n('h4','문제의식'),n('p',c.p));hero.append(n('h4','주제 질문'),n('p',c.q,'theme-big-question'));detailPane.append(hero);
      if(c.example)detailPane.append(fold('응용 예시',n('p',c.context),n('p',c.example),button('응용 질문 선택',()=>{edit.value=format(c,c.example,c.context||c.p)})));
      if(c.neighbors.length>1)detailPane.append(fold('관련 질문',...c.neighbors.filter(i=>i!==c.i).map(i=>byId.get(i)).filter(Boolean).map(a=>button(a.q,()=>{select(a)}))));
      if(c.w.length)detailPane.append(fold('작품 사례',...c.w.flatMap(([label,scene,id],i)=>[n('h4',label),n('p',scene),n('p',(c.notes[i]||[]).join(' · ')),...films.filter(f=>f.id===id).map(f=>filmFold(f))])));
      if(c.o.length)detailPane.append(fold('최초 수집 질문',...c.o.map(([id,q])=>n('p',id+' '+q))));
      if(c.why)detailPane.append(fold('수정 이유',n('p',c.oldq),n('p',c.why)));
    }
    function filmFold(f){const g=guides.find(g=>g.n===f.n);return fold(f.name,n('p',f.x),n('h4',g?.title),n('p',f.p),n('p',f.h),n('h4','한 가지를 바꾸면?'),n('p',f.t),n('p',f.y+' / '+f.z))}
    function research(){return fold('창작 원리 및 작품 연구',fold('문제의식 발생',...[...new Set(films.map(f=>f.x))].map(x=>n('p',x))),fold('빌드업',...guides.map(g=>fold(g.title,n('p',g.how),n('p',g.act),n('p',g.check)))),fold('표현 방식',...[...new Set(films.map(f=>f.y))].map(x=>n('p',x))),fold('감정 조건',...[...new Set(films.map(f=>f.z))].map(x=>n('p',x))),fold('작품 사례',...films.map(filmFold)),fold('상황별 탐색',...routes.map(r=>fold(r.t,...r.b.map(([id,role])=>button(role,()=>{const c=byId.get(id);if(c)select(c)}))))))}
    function paintMode(){controls.replaceChildren(...[['pair','문제의식'],['explore','주제 질문']].map(([id,label])=>{const b=button(label,()=>{mode=id;paintMode();paintList()});b.setAttribute('aria-pressed',mode===id);return b}));}
    back.hidden=true;crumb.hidden=true;preview.append(n('h4','선택한 내용'),edit);body.append(preview,layout);layout.append(nav,main);main.append(controls,search,groupBox,list,detailPane,research());search.oninput=()=>{query=search.value;paintList()};paintNav();paintGroups();paintMode();paintList();paintDetail();
    setFoot(button('초기화',()=>{area=group=query='';search.value='';chosen=null;edit.value='';paintNav();paintGroups();paintList();paintDetail()}),button('설계도에 적용',()=>{apply(edit.value);modal.close()},'theme-primary'));
    modal.showModal();close.focus({preventScroll:true});
  }
  return {open};
})();
