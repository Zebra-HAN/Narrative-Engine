/* Pre-design V16: optional work-local notebook; existing blueprint values are never migrated or overwritten. */
const preDesignV16 = (() => {
  'use strict';
  const data = PRE_DESIGN_V16;
  const labels = ['자유 메모', ...data.intro.map(item => item[0])];
  const icons = ['pre-01-core-concept.webp','pre-02-protagonist.webp','pre-06-core-entertainment.webp','pre-04-desire-motivation.webp','37-lingering-scene.webp'];
  const legacyIds = ['concept','hero','appeal',null,null,'desire','conflict',null,'theme-question','theme-question'];
  const enabled = entry => ['ultra','narrative-v3'].includes(entry?.type);
  const empty = () => ({ text:'', category:0, pinned:false, editing:null, refs:[] });
  const initial = () => ({ version:1, draft:empty(), notes:[], stageRefs:{} });
  const record = value => value && Object.getPrototypeOf(value) === Object.prototype;
  const idOK = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
  const categoryOK = value => Number.isInteger(value) && value >= 0 && value < labels.length;
  const refsOK = value => Array.isArray(value) && value.every(idOK) && new Set(value).size === value.length;
  function valid(s) {
    if (!record(s) || s.version !== 1 || !record(s.draft) || !Array.isArray(s.notes) || !record(s.stageRefs)) return false;
    const validMemo = m => record(m) && typeof m.text === 'string' && categoryOK(m.category) &&
      typeof m.pinned === 'boolean' && refsOK(m.refs);
    if (!validMemo(s.draft) || !(s.draft.editing === null || idOK(s.draft.editing)) ||
      !s.notes.every(n => validMemo(n) && idOK(n.id)) || new Set(s.notes.map(n=>n.id)).size !== s.notes.length) return false;
    const ids = new Set(s.notes.map(n=>n.id));
    return (!s.draft.editing || ids.has(s.draft.editing)) &&
      [s.draft,...s.notes].every(n=>n.refs.every(id=>ids.has(id) && id !== (n.id || n.editing))) &&
      Object.entries(s.stageRefs).every(([key, refs])=>idOK(key) && !Object.hasOwn(Object.prototype,key) &&
        key!=='prototype' && refsOK(refs) && refs.every(id=>ids.has(id)));
  }
  function state(entry) { return entry.preDesign ?? initial(); }
  function sorted(s) { return [...s.notes].sort((a,b)=>Number(b.pinned)-Number(a.pinned)); }
  function written(entry) {
    const s = state(entry);
    const all = sorted(s).map(n=> ({...n, label:labels[n.category]}));
    if (s.draft.text.trim()) {
      const saved = all.find(n=>n.id===s.draft.editing);
      if (!saved || saved.text !== s.draft.text || saved.category !== s.draft.category || saved.pinned !== s.draft.pinned ||
          JSON.stringify(saved.refs)!==JSON.stringify(s.draft.refs)) all.push({...s.draft,label:labels[s.draft.category]+' · 작성 중'});
    }
    return all.sort((a,b)=>Number(b.pinned)-Number(a.pinned));
  }
  function noteText(entry,n) {
    const s=state(entry);
    const references=n.refs.map(id=>s.notes.find(m=>m.id===id)).filter(Boolean);
    return (n.pinned?'★ ':'')+n.text+(references.length?'\n참조: '+references.map(m=>labels[m.category]+' ('+m.id+')').join(', '):'');
  }
  function grouped(entry) {
    const groups=new Map();
    for(const n of written(entry)) {
      const label=(n.pinned?'★ ':'')+n.label;
      if(!groups.has(label)) groups.set(label,[]);
      groups.get(label).push(n);
    }
    return [...groups];
  }
  function exportText(entry) {
    const groups=grouped(entry);
    if (!groups.length) return '';
    return groups.map(([label,notes])=>label+'\n'+notes.map(n=>'- '+noteText(entry,n)+(n.id?' [메모 '+n.id+']':'')).join('\n')).join('\n\n');
  }
  function stageReferenceText(entry,stage) {
    const s=state(entry);
    return (s.stageRefs[stage]||[]).map(id=>s.notes.find(n=>n.id===id)).filter(Boolean)
      .map(n=>labels[n.category]+' [메모 '+n.id+']').join(', ');
  }
  function mount(entry, api) {
    const {element:el, button:btn, icon, textarea, persist, confirm, legacy, navigate, reveal, notice} = api;
    const s=state(entry);
    const root=el('div',undefined,'pre16');
    const save=()=>{entry.preDesign=s;persist();};
    const freshId=()=>globalThis.crypto?.randomUUID?.() ?? Date.now()+'-'+Math.random().toString(36).slice(2);
    let topic=-1, choice=-1, currentExample='', currentFormula='', currentQuestion='', pack=0, refLabel='';
    let tools=el('div',undefined,'pre16-tools');
    const header=el('div',undefined,'pre16-top');
    const memoCount=btn('메모 모음',()=>{notebook.open=true;reveal(notebook);},'pre16-dark');
    memoCount.prepend(icon('book'));
    const start=btn('창작 출발점',()=>seedList(),'pre16-gold');
    start.prepend(icon('sparkle'));
    header.append(start,memoCount);
    const desk=el('section',undefined,'pre16-desk');
    const titleRow=el('div',undefined,'pre16-desk-head');
    const title=el('span','자유 메모','pre16-label');
    const free=btn('자유 메모로',()=>openTopic(-1),'pre16-soft');
    titleRow.append(title,free);
    const question=el('h4','지금 떠오른 게 있어?','pre16-question');
    question.setAttribute('aria-live','polite');
    const info=el('div',undefined,'pre16-meta');
    const extras=el('div',undefined,'pre16-help');
    const refs=el('div',undefined,'pre16-refs');
    const box=textarea('사전 설계 자유 메모',s.draft.text,'단어 하나, 장면 하나, 대사 한마디도 좋아.',value=>{
      s.draft.text=value; refreshCategory();
    },save);
    box.classList.add('pre16-input');
    box.rows=2;
    const action=el('div',undefined,'pre16-controls');
    const category=el('select');category.setAttribute('aria-label','메모 분류');
    labels.forEach((label,index)=>{const opt=el('option',label);opt.value=index;category.append(opt);});
    category.value=s.draft.category;
    category.addEventListener('change',()=>{s.draft.category=Number(category.value);save();refreshCategory();});
    const mark=btn('☆ 꼭 살리기',()=>{s.draft.pinned=!s.draft.pinned;save();refreshCategory();},'pre16-soft');
    const commit=btn('메모 남기기',()=>commitMemo(),'pre16-primary');
    const editing=el('div',undefined,'pre16-editing');
    action.append(mark,commit);
    const catRow=el('label',undefined,'pre16-cat');catRow.append(el('span','저장 분류'),category);
    desk.append(titleRow,question,tools,extras,refs,box,catRow,editing,action);
    const quick=el('nav',undefined,'pre16-quick');
    quick.setAttribute('aria-label','바로 열기');
    [5,6,7].forEach((t,i)=>{
      const b=btn(data.intro[t][0],()=>openTopic(t,true),'pre16-dark');b.prepend(icon(['target','clash','sunrise'][i]));quick.append(b);
    });
    const cards=el('nav',undefined,'pre16-grid');
    cards.setAttribute('aria-label','기본 다섯 항목');
    data.intro.slice(0,5).forEach(([label],i)=>{
      const b=btn('',()=>openTopic(i,true),'pre16-card');
      const img=el('img');img.src='images/core/blueprint/items/'+icons[i];img.alt='';img.width=img.height=60;
      b.append(img,el('span',label));cards.append(b);
    });
    const heading=el('h4','발상을 돕는 질문','pre16-section-title');
    const secondary=el('div',undefined,'pre16-secondary');
    [8,9].forEach((t,i)=>{const b=btn(data.intro[t][0],()=>openTopic(t,true),'pre16-dark');b.prepend(icon(i?'memo':'eye'));secondary.append(b);});
    const themeButton=btn('문제의식 · 주제 질문 찾기',()=>legacy('theme-question',true),'pre16-dark');
    secondary.append(themeButton);
    const notebook=el('details',undefined,'pre16-notebook');
    const summary=el('summary','작성한 메모');
    const notes=el('div',undefined,'pre16-notes');
    notebook.append(summary,notes);
    const jump=btn('본 설계로 이동 →',()=>navigate(),'pre16-dark pre16-next');
    header.append(jump);
    root.append(header,desk,quick,heading,cards,secondary,notebook);
    function refreshCategory() {
      category.value=s.draft.category;
      mark.textContent=(s.draft.pinned?'★':'☆')+' 꼭 살리기';mark.setAttribute('aria-pressed',String(s.draft.pinned));
      commit.textContent=s.draft.editing?'수정 저장':'메모 남기기';
      commit.disabled=!s.draft.text.trim();
      editing.replaceChildren();
      if(s.draft.editing) editing.append(el('span','기존 메모 수정 중'),btn('원문 유지 · 새 메모 쓰기',()=>{
        s.draft.editing=null;save();refreshCategory();
      },'pre16-soft'));
      const referenced=s.draft.refs.map(id=>s.notes.find(n=>n.id===id)).filter(Boolean);
      refs.replaceChildren();
      if(referenced.length) {
        refs.append(el('strong','보며 쓰는 메모'));
        referenced.forEach(n=>{
          const r=el('div',undefined,'pre16-ref');r.append(el('p',n.text),btn('참조 해제',()=>{
            s.draft.refs=s.draft.refs.filter(id=>id!==n.id);save();refreshCategory();
          },'pre16-soft'));refs.append(r);
        });
      }
    }
    function commitMemo() {
      if(!s.draft.text.trim()) return;
      const n={id:s.draft.editing||freshId(),text:s.draft.text,category:s.draft.category,pinned:s.draft.pinned,refs:[...s.draft.refs]};
      const i=s.notes.findIndex(m=>m.id===n.id);
      if(i>=0)s.notes[i]=n;else s.notes.push(n);
      s.draft=empty();box.value='';save();refreshCategory();renderNotes();notice('사전 설계 메모를 남겼습니다.');
      openTopic(-1);
    }
    function renderNotes() {
      memoCount.lastChild?.nodeType===3 && (memoCount.lastChild.textContent='메모 모음 '+s.notes.length);
      summary.textContent='작성한 메모 '+s.notes.length+'개';
      notes.replaceChildren();
      if(!s.notes.length){notes.append(el('p','남긴 메모가 여기에 보여요. 아직 한 줄도 쓰지 않아도 본 설계로 이동할 수 있어요.'));return;}
      const groups=new Map();
      for(const n of sorted(s)) {const key=(n.pinned?'★ ':'')+labels[n.category];if(!groups.has(key))groups.set(key,[]);groups.get(key).push(n);}
      for(const [group,items] of groups) {
        notes.append(el('h5',group));
        for(const n of items) {
          const card=el('article',undefined,'pre16-note');
          const controls=el('div',undefined,'pre16-note-actions');
          const edit=btn('수정',async()=>{
            if(s.draft.text.trim() && (!s.draft.editing || s.draft.editing!==n.id) &&
              !await confirm('작성 중인 메모를 먼저 남기고 선택한 메모를 수정할까요?','메모 남기기'))return;
            if(s.draft.text.trim() && s.draft.editing!==n.id)commitMemo();
            s.draft={text:n.text,category:n.category,pinned:n.pinned,editing:n.id,refs:[...n.refs]};
            box.value=s.draft.text;save();refreshCategory();openTopic(n.category-1,true);
          },'pre16-soft');
          const see=btn('보며 쓰기',()=>{
            if(s.draft.editing===n.id)return;
            if(!s.draft.refs.includes(n.id))s.draft.refs.push(n.id);
            save();refreshCategory();reveal(desk);
          },'pre16-soft');
          const pin=btn(n.pinned?'★':'☆',()=>{n.pinned=!n.pinned;if(s.draft.editing===n.id)s.draft.pinned=n.pinned;save();refreshCategory();renderNotes();},'pre16-soft');
          pin.setAttribute('aria-label',n.pinned?'꼭 살리기 해제':'꼭 살리기');
          const del=btn('삭제',async()=>{
            if(!await confirm('이 메모를 삭제할까요? 연결된 참조도 해제됩니다.','삭제'))return;
            s.notes=s.notes.filter(m=>m.id!==n.id);
            for(const m of [s.draft,...s.notes])m.refs=m.refs.filter(id=>id!==n.id);
            if(s.draft.editing===n.id)s.draft.editing=null;
            for(const k of Object.keys(s.stageRefs))s.stageRefs[k]=s.stageRefs[k].filter(id=>id!==n.id);
            save();refreshCategory();renderNotes();
          },'pre16-delete');
          controls.append(pin,see,edit,del);
          card.append(el('p',n.text),controls);notes.append(card);
        }
      }
    }
    function setQuestion(label,q,formula='',example='') {
      refLabel=label;currentQuestion=q;currentFormula=formula;currentExample=example;
      title.textContent=label;question.textContent=q;extras.replaceChildren();
      const actions=el('div',undefined,'pre16-chips');
      const display=(label,value)=>{const b=btn(label,()=>{
        const prev=extras.querySelector('[data-detail]');
        if(prev?.dataset.detail===label){prev.remove();return;}
        prev?.remove();const p=el('p',value,'pre16-detail');p.dataset.detail=label;extras.append(p);
      },'pre16-soft');actions.append(b);};
      if(formula)display('빈칸 공식',formula);
      if(example)display('예시 보기',example);
      if(actions.children.length)extras.append(actions);
    }
    function chipRow(items) {
      const line=el('div',undefined,'pre16-chips');
      items.forEach(([label,fn])=>line.append(btn(label,fn,'pre16-chip')));
      return line;
    }
    function promptHelp(title,q,example='') {
      setQuestion(title,q,currentFormula,example);
    }
    function showData(label,items) {
      tools.querySelector('.pre16-data')?.remove();
      const pane=el('section',undefined,'pre16-data');
      const head=el('div',undefined,'pre16-datahead');
      head.append(el('strong',label+' · '+items.length+'개'),btn('접기',()=>pane.remove(),'pre16-soft'));
      const search=el('input');search.type='search';search.placeholder='목록에서 찾기';search.setAttribute('aria-label',label+' 검색');
      const list=el('div',undefined,'pre16-datalist');
      const selected=el('div',undefined,'pre16-selected');
      function paint() {
        list.replaceChildren();
        const q=search.value.trim().toLowerCase();
        const subset=items.filter(x=>(x.name+' '+(x.desc||'')).toLowerCase().includes(q));
        subset.forEach(x=>{
          const b=btn(x.name,()=>{
            const was=b.getAttribute('aria-pressed')==='true';
            list.querySelectorAll('[aria-pressed]').forEach(b=>b.setAttribute('aria-pressed','false'));
            selected.replaceChildren();
            if(was)return;
            b.setAttribute('aria-pressed','true');
            selected.append(el('strong',x.name));
            if(x.desc)selected.append(el('p',x.desc));
            if(x.question)selected.append(el('p',x.question,'pre16-data-question'));
            selected.append(btn('이 자료의 질문 보기',()=>{
              promptHelp(x.name,x.question||('‘'+x.name+'’에서 어떤 행동이나 장면을 보여 줄까?'),x.example||x.desc||'');
              pane.remove();
            },'pre16-primary'));
          },'pre16-chip');b.setAttribute('aria-pressed','false');list.append(b);
        });
      }
      search.addEventListener('input',paint);paint();
      pane.append(head,...(items.length>16?[search]:[]),list,selected);
      tools.append(pane);
    }
    const wantRows=()=>PLOT_STRUCTURE_V1.want.filter(x=>!x.status).map(x=>({name:x.name,desc:x.info,question:'같은 조건에서 ‘'+x.name+'’가 목적이라면 무엇을 다르게 선택할까?'}));
    const needRows=()=>NEED_CREATOR_V2.rows.filter(x=>!x.status).map(x=>({name:x.name,desc:x.info||x.detail}));
    const axes=(i)=>NARRATIVE_CARDS.narrative_axes.groups[i].cards.filter(c=>c.name).map(c=>({name:c.name,desc:c.desc}));
    const states=()=>STORY_STAGE_CHOICES_V1.stages.flatMap(s=>s.groups).find(g=>g.name==='최종 상태').rows.map(x=>({name:x.name,desc:x.desc,question:'사건이 끝난 뒤 ‘'+x.name+'’을 어떤 행동으로 확인할까?'}));
    const charms=()=>window.NarrativeCharacterCharmData.cards.filter(c=>c.id.startsWith('F')).map(c=>({name:c.name,desc:c.formula+'\n'+c.description,question:'이 둘 사이에서만 통하는 행동이나 약속은 무엇일까?'}));
    function auxiliary(t) {
      const actions=[];
      if(t===0)actions.push(['검토된 목표 보기',()=>showData('구체적 목표',wantRows())],['무대와 핵심 규칙',()=>promptHelp('무대와 핵심 규칙','여기 사는 사람이라면 아침마다 뭘 미리 준비할까?')]);
      if(t===1) actions.push(['캐릭터 매력 461개',()=>legacy('character-charm',true)],['관계 원형 보기',()=>showData('관계와 상호작용',charms())]);
      if(t===2)actions.push(['독자 경험 12개',()=>showData('독자 경험',data.emotions.map(([name,desc,question,example])=>({name,desc,question,example})))],['독자 역할 12개',()=>showData('독자 역할',data.roles.map((name,i)=>({name,question:data.rq[i]})))]);
      if(t===2)actions.push(['극적 재미 자료',()=>{
        tools.querySelector('.pre16-data')?.remove();
        const pane=el('section',undefined,'pre16-data');
        pane.append(chipRow(NARRATIVE_CARDS.dramatic_fun.groups.map(g=>[g.label,()=>showData(g.label,g.cards.filter(c=>c.name).map(c=>({name:c.name,desc:c.desc||c.description||''})))])));
        tools.append(pane);
      }]);
      if(t===3)actions.push(['서사 내용 45개',()=>showData('서사 내용',axes(0))],['서사 방향 26개',()=>showData('서사 방향',axes(1))]);
      if(t===2||t===4)actions.push(['시점과 정보의 배치',()=>promptHelp('시점과 정보의 배치','독자와 인물 중 누가 먼저 알아차리면 좋겠어?')],['표현의 핵심',()=>promptHelp('표현의 핵심','그 느낌을 가장 잘 살릴 소리, 움직임, 문장은 뭘까?')]);
      if(t===5)actions.push(['근본적 욕구 보기',()=>showData('근본적 욕구',needRows())],['구체적 목표 보기',()=>showData('구체적 목표',wantRows())]);
      if(t===6)actions.push(['갈등의 방향',()=>showData('갈등의 방향',['원하는 건 같은데 방법이 다르다','지키려는 것이 다르다','환경이 뜻대로 되지 않는다','자기 마음이 엇갈린다'].map(name=>({name})))],['기존 갈등 자료',()=>showData('갈등 자료',NARRATIVE_CARDS.conflict.groups.flatMap(g=>g.cards).filter(c=>c.name).map(c=>({name:c.name,desc:c.desc||c.description||''})))]);
      if(t===7)actions.push(['사건의 결과',()=>promptHelp('사건의 결과','무슨 일이 끝났고, 무엇을 얻거나 이루지 못했어?')],['그 뒤 남는 상태',()=>promptHelp('그 뒤 남는 상태','사건은 끝났어. 내일의 삶이나 관계는 어떤 모습이야?')],['최종 상태 16개',()=>showData('최종 상태',states())]);
      if(t===8||t===9)actions.push(['기존 문제의식 · 주제 질문 도구',()=>legacy('theme-question',true)]);
      const lid=t===7?(entry.type==='ultra'?'destination':'ending'):legacyIds[t];
      if(lid && api.hasLegacy(lid) && t!==8 && t!==9)actions.push(['기존 공식과 사례',()=>legacy(lid,false)]);
      if(actions.length)tools.append(chipRow(actions));
    }
    function openTopic(t,move=false,keepCategory=false) {
      topic=t;choice=-1;tools.replaceChildren();extras.replaceChildren();
      // Only an empty editor adopts the opened question's category. A
      // nonempty memo remains in its chosen category until explicitly changed.
      if(!keepCategory && !s.draft.text.trim() && !s.draft.editing && !s.draft.pinned) {
        s.draft.category=t+1;
        if(entry.preDesign)save();
        refreshCategory();
      }
      for(const [i,b] of [...cards.children].entries())b.setAttribute('aria-pressed',String(t===i));
      for(const [i,b] of [...quick.children].entries())b.setAttribute('aria-pressed',String(t===i+5));
      for(const [i,b] of [...secondary.children].slice(0,2).entries())b.setAttribute('aria-pressed',String(t===i+8));
      if(t<0)setQuestion('자유 메모','지금 떠오른 게 있어?');
      else {
        setQuestion(...data.intro[t]);
        if(t<5)tools.append(chipRow(data.choices.slice(t*3,t*3+3).map(([_,name,q],i)=>[name,()=>{
          choice=t*3+i;setQuestion(name,q,data.intro[t][2],data.examples[choice]);
          if(choice===4)legacy('character-charm',true);
        }])));
        auxiliary(t);
      }
      if(move)reveal(desk);
    }
    function seedList() {
      topic=-1;tools.replaceChildren();[...cards.children,...quick.children,...secondary.children].forEach(b=>b.removeAttribute('aria-pressed'));if(!s.draft.text.trim()&&!s.draft.editing&&!s.draft.pinned){s.draft.category=0;if(entry.preDesign)save();refreshCategory();}setQuestion('창작 출발점','마음에 걸리는 재료 하나를 골라 봐.');
      const picks=[pack*6,pack*6+2,pack*6+4];
      tools.append(chipRow(picks.map(i=>[data.seeds[i][0],()=>seedDirections(i)])));
      tools.append(btn('다른 제안',()=>{pack=1-pack;seedList();},'pre16-soft'));
      reveal(desk);
    }
    function seedDirections(i) {
      tools.replaceChildren();setQuestion(data.seeds[i][0],'어떤 방향이 더 궁금해?');
      tools.append(chipRow([i,i+1].map(j=>[data.seeds[j][1],()=>{
        setQuestion(data.seeds[j][1],data.seeds[j][2],'',data.seedEx[j]);
      }])),btn('다른 제안',()=>{pack=1-pack;seedList();},'pre16-soft'));
    }
    refreshCategory();renderNotes();
    // Restoring a saved memo must never silently change its classification.
    openTopic(-1,false,true);refreshCategory();
    return root;
  }
  function stagePanel(entry, stage, {element:el,button:btn,persist}) {
    const s=state(entry);
    if(!s.notes.length && !s.draft.text.trim())return null;
    const panel=el('details',undefined,'pre16-stage-refs');
    panel.append(el('summary','사전 설계 메모 참고'));
    const list=el('div',undefined,'pre16-stage-list');
    for(const n of sorted(s)){
      const card=el('div',undefined,'pre16-stage-note');
      const change=btn('',()=>{
        const set=new Set(s.stageRefs[stage]||[]);
        set.has(n.id)?set.delete(n.id):set.add(n.id);
        s.stageRefs[stage]=[...set];entry.preDesign=s;persist();sync();
      },'pre16-soft');
      function sync(){const active=(s.stageRefs[stage]||[]).includes(n.id);change.textContent=active?'참조 해제':'이 단계에서 참조';change.setAttribute('aria-pressed',String(active));}
      sync();card.append(el('strong',(n.pinned?'★ ':'')+labels[n.category]),el('p',n.text),change);list.append(card);
    }
    if(s.draft.text.trim())list.append(el('p','작성 중 · '+s.draft.text,'pre16-stage-note'));
    panel.append(list);return panel;
  }
  return {enabled,valid,state,written,grouped,noteText,exportText,stageReferenceText,mount,stagePanel};
})();
