'use strict';

const plotStructure = (() => {
  const data = PLOT_STRUCTURE_V1;
  const roles = {
    need: ['Need', '#E8C477', 0, -1], want: ['Want', '#96C3E8', 1, 1],
    reward: ['보상', '#A8D3A2', 6, -1], cost: ['대가/실패', '#E5A39D', 6, 1]
  };
  const rows = role => data[role] || data.values;
  const matchesNeed = (old, current) => old===current || (NEED_CREATOR_V2.legacy[old] || []).includes(current);
  const works = (id, role) => data.cases.filter(c => c.ids.some(old=>role==='need'?matchesNeed(old,id):old===id) && (!c.side || c.side === role));
  const workKey = title => title.split(' (')[0].trim();
  function evidence(source, target) {
    if (!source.plot?.id || !target.plot?.id) return [];
    const pair = [source, target];
    const need = pair.find(b => b.plotRole === 'need'), want = pair.find(b => b.plotRole === 'want');
    if (need && want) return data.cards.filter(c => matchesNeed(c.need,need.plot.id) && c.want === want.plot.id)
      .map(c => c.id + ' · 가상 발상 · ' + c.tag + ' · ' + c.idea);
    const result = pair.find(b => ['reward','cost'].includes(b.plotRole));
    const motive = need || want;
    if (!result || !motive) return [];
    const titles = new Set(works(motive.plot.id, motive.plotRole).map(c => workKey(c.title)));
    return works(result.plot.id, result.plotRole).filter(c => titles.has(workKey(c.title)))
      .map(c => c.ref + ' · 같은 작품의 결과 후보 · ' + c.title + ' · ' + c.status);
  }
  const colors = { need:'#FFF9E9', want:'#F0F7FF', reward:'#F1F9EF', cost:'#FFF2F0' };
  const questions = {
    need:'근본적 욕구 — 주인공이 근본적으로 원하는 것은 무엇인가?',
    want:'표면적 욕망 — 주인공은 구체적으로 무엇을 이루고자 하는가?',
    reward:'보상 — 이야기의 결과로 무엇을 얻는가?',
    cost:'대가·실패 — 무엇을 잃었으며, 목표는 어떻게 되었는가?'
  };
  const fulfillment = ['충족','부분 충족','미충족','미정'];
  const outcomes = ['달성','실패','포기','달성 후 내려놓음','부분 달성','미정','목표 없음·미명시'];
  function editor(block, board, {element, button, labelControl, apply}) {
    const role = block.plotRole, isValue = role === 'reward' || role === 'cost';
    const isNeed = role === 'need', isWant = role === 'want', isStage = !role;
    const draft = {...block.plot}, need = board.blocks.find(b => b.plotRole === 'need' && b.plotAnchor) ??
      board.blocks.find(b => b.plotRole === 'need');
    let needResult = (isNeed ? draft : need?.plot)?.fulfillment || '';
    const menu = isNeed ? NEED_CREATOR_V2.rows : isStage ? [] : rows(role).filter(r => !r.status);
    const categories = [...new Set(menu.map(r => r.group))];
    const popup = element('dialog', undefined, 'plot-workroom plot-compact');
    popup.style.setProperty('--plot-accent', roles[role]?.[1] || block.color || '#E8C477');
    const header = element('header'), heading = element('h2', block.title);
    heading.id = 'plot-workroom-title'; popup.setAttribute('aria-labelledby', heading.id);
    header.append(heading, button('닫기', () => popup.close()));
    if (isNeed || isWant) popup.classList.add('plot-motive');
    const diagram = element('div', undefined, 'plot-design');
    const root = element('div', undefined, 'plot-root');
    const branches = element('div', undefined, 'plot-branches');
    const line = css => element('div',undefined,'plot-wire '+css);
    const body = element('textarea',undefined,'plot-body');
    if (isNeed || isWant) body.rows = 1;
    body.value = block.body || ''; body.setAttribute('aria-label','작품 맥락 직접 입력');
    body.placeholder = isStage ? '이 단계에서 일어나는 일을 작성하세요.' : '완성된 문장을 직접 작성하거나 선택지를 조합하세요.';
    const previewBox = element('div',undefined,'plot-result');
    const resultHead = element('div',undefined,'plot-result-head');
    const resultLabel = element('span', isStage ? '단계 내용' : isNeed ? '완성된 욕구' : isWant ? '완성된 목표' : '완성된 내용');
    const regenerate = button('조합 반영',()=>{body.value=compose();manual=false;refresh();});
    resultHead.append(resultLabel, regenerate); previewBox.append(resultHead,body);
    const content = element('div',undefined,'plot-workroom-content');
    const footer = element('footer');
    const sidebar = element('nav',undefined,'plot-categories');
    sidebar.setAttribute('aria-label','분류');
    const right = element('div',undefined,'plot-options-pane');
    const choices = element('div'), detail = element('div',undefined,'plot-detail'), controls = element('div');
    const examples = element('div',undefined,'plot-examples');
    let category, active = draft, entries = [], filter = '전체', manual = Boolean(body.value && body.value !== draft.generatedBody);
    if(role==='cost' && draft.additionalCosts) try { entries=JSON.parse(draft.additionalCosts).filter(x=>x && typeof x==='object' && !Array.isArray(x) && Object.values(x).every(v=>typeof v==='string')); } catch {}
    const oldIds = id => NEED_CREATOR_V2.legacy[id] || [id];
    const currentRow = () => menu.find(r=>r.id===active.id) || (isNeed ? menu.find(r=>oldIds(active.id).includes(r.id)) : undefined);
    const rowOld = () => isNeed && !menu.some(r=>r.id===active.id) ? data.need.find(r=>r.id===active.id) : undefined;
    category = currentRow()?.group || categories[0];
    const query=element('input');query.type='search';query.setAttribute('aria-label','메뉴 검색');
    const searchBox = element('div', undefined, 'plot-search');
    searchBox.append(query);
    const costList=element('div',undefined,'plot-cost-list');
    const directions = () => {
      const row=currentRow();
      if(isNeed) return Object.keys(row?.directionHints || {}).filter(x=>x!=='기본');
      if(isValue) return row?.[role+'Directions'] || [];
      return [];
    };
    const verb = {'얻기':'얻고','지키기':'지키고','되찾기':'되찾고','벗어나기':'벗어나고','바꾸기':'바꾸고','늘리기':'늘리고','획득(충족)':'얻고','획득':'얻고','유지':'지키고','회복':'되찾고','해소':'해소하고','변화':'바꾸고','강화':'늘리고'};
    const particle = (s,a,b) => {const n=s.charCodeAt(s.length-1)-0xAC00;return s+(n>=0&&n<11172&&n%28?a:b);};
    function compose() {
      const one = a => {
        const name=a.subtype||a.name||'', d=a.direction||'', t=a.target||'';
        if(!name) return '';
        if(isNeed) {
          const id=currentRow()?.id;
          if(id==='C01' && t) return t+'에게 '+particle(a.subtype||'인정','을','를')+' '+(verb[d]||'받고')+' 싶다.';
          if(id==='C06' && t) return t+'와 관련된 '+particle(name,'을','를')+' '+(verb[d]||'얻고')+' 싶다.';
          if(id==='A01')return (d==='늘리기'?'수명을 늘리고':'살아남고')+' 싶다.';
          if(id==='G01' && t)return particle(t,'을','를')+' 안전하게 지키고 싶다.';
          if(id==='H07' && t)return t+'에게 앙갚음하고 싶다.';
          if(d==='벗어나기'||d==='해소') return (t?particle(t,'에서','에서')+' ':'')+'벗어나 '+particle(name,'을','를')+' 되찾고 싶다.';
          return (t?t+'에 관해 ':'')+particle(name,'을','를')+' '+(verb[d]||'충족하고')+' 싶다.';
        }
        if(isValue) return [a.name,a.direction,a.target,a.detail].filter(Boolean).join(' · ');
        return (t?t+'을 대상으로 ':'')+name+'를 목표로 한다.';
      };
      if(role==='cost') return [draft.outcome,...[draft,...entries].map(one)].filter(Boolean).join(' / ');
      return one(draft);
    }
    function pickGroup(label, values, current, choose) {
      const box=element('div',undefined,'plot-buttons');
      box.setAttribute('role','group');box.setAttribute('aria-label',label);
      for(const [v,n] of values){const b=button(n,()=>choose(v));b.setAttribute('aria-pressed',String(v===current));box.append(b);}
      return box;
    }
    function option(label, values, current, choose, allowEmpty=true) {
      const wrap=element('section',undefined,'plot-option');
      wrap.append(element('h3',label),pickGroup(label,[...(allowEmpty?[['','미선택']]:[]),...values.map(v=>[v,v])],current,choose));
      return wrap;
    }
    function boxEdit(label,key,container) {
      const box=element('label',undefined,'plot-node');
      const input=element(isNeed || isWant ? 'textarea' : 'input');
      if (input.tagName === 'TEXTAREA') input.rows = 1;
      else input.type = 'text';
      input.value=active[key]||'';input.placeholder='직접 입력';
      input.setAttribute('aria-label',label);
      input.addEventListener('input',()=>{active[key]=input.value;if(key==='name'&&currentRow()?.name!==input.value)delete active.id;sync();});
      box.append(element('span',label),input);container.append(box);
    }
    function fitText() {
      if (!(isNeed || isWant) || !popup.open) return;
      for (const field of diagram.querySelectorAll('textarea')) {
        field.style.height = 'auto';
        field.style.height = field.scrollHeight + 'px';
      }
    }
    function sync(){
      if(!manual&&!isStage)body.value=compose();
      regenerate.hidden=!manual||isStage;
      fitText();
    }
    function refresh(){root.replaceChildren();branches.replaceChildren();
      if(isStage){root.append(element('strong',block.title));}
      else {
        boxEdit(isNeed?'근본적 욕구':isWant?'구체적 목표':role==='reward'?'보상':'대가·실패','name',root);
        boxEdit(isValue?'구체값':'세부 '+(isWant?'목표':'욕구'),isValue?'detail':'subtype',branches);
        boxEdit(isWant?'달성 기준':'방향',isWant?'criterion':'direction',branches);
        boxEdit(role==='reward'?'수혜자':role==='cost'?'비용 부담자':'대상','target',branches);
      }
      sync();
    }
    body.addEventListener('input',()=>{manual=true;sync();});
    function selectRow(row){
      if(active.id!==row.id){
        active.id=row.id;active.name=row.name;delete active.subtype;delete active.direction;delete active.target;
      }
      paint();
    }
    function paintCategories(){
      sidebar.replaceChildren();
      if(isStage)return;
      for(const name of categories){
        const b=button(name,()=>{category=name;query.value='';paint();});b.setAttribute('aria-pressed',String(name===category&&!query.value));sidebar.append(b);
      }
    }
    function applySample(row,sample,exampleBody){
      active.id=row.id;active.name=row.name;active.subtype=sample.subtype||'';active.direction=sample.direction||'';active.target=sample.target||'';
      if(exampleBody && !manual){body.value=exampleBody;manual=false;}
      paint();
    }
    function caseCard(type,title,summary,tags,click,url){
      const card=element('article',undefined,'plot-case');
      const head=element('div',undefined,'plot-case-head');
      head.append(element('span',type));
      if(title)head.append(element('strong',title));
      card.append(head,element('p',summary));
      if(tags)card.append(element('small',tags));
      if(click){card.tabIndex=0;card.setAttribute('role','button');card.classList.add('plot-case-selectable');card.addEventListener('click',e=>{if(!e.target.closest('a'))click();});card.addEventListener('keydown',e=>{if(e.target===card && ['Enter',' '].includes(e.key)){e.preventDefault();click();}});}
      if(url){const a=element('a','출처');a.href=url;a.target='_blank';a.rel='noopener noreferrer';card.append(a);}
      return card;
    }
    function drawExamples(row){
      examples.replaceChildren(element('h3','창작 발상 사례'));
      examples.append(pickGroup('사례 종류',['전체','가상 발상','실제 작품'].map(x=>[x,x]),filter,v=>{filter=v;drawExamples(row);}));
      if(!row){examples.append(element('p','대표 항목을 선택하세요.'));return;}
      const fake=[], real=[];
      if(isNeed){
        fake.push(caseCard('가상 발상','',row.example,row.name,null));
        fake.push(caseCard('가상 발상','',row.sample.idea,[row.name,row.sample.direction,row.sample.target].filter(Boolean).join(' · '),()=>applySample(row,row.sample)));
        for(const c of NEED_CREATOR_V2.cases.filter(c=>c.id===row.id))real.push(caseCard('실제 작품',c.title,c.summary,[c.sample.subtype,c.sample.direction,c.sample.target].filter(Boolean).join(' · '),()=>applySample(row,c.sample),c.url));
      }
      if(isWant){
        for(const c of data.cards.filter(c=>c.want===row.id))fake.push(caseCard('가상 발상','',c.idea+' / '+c.conflict,row.name+' · '+c.tag,()=>{selectRow(row);body.value=c.idea;manual=true;sync();}));
      }
      if(!isNeed)for(const c of works(row.id,role).filter(c=>c.status==='기존' && !/작은 거인|서큐버스|마루하다카|카츠|오리지널/.test(c.title)))real.push(caseCard('실제 작품',c.title,c.summary,null,null));
      const list=[...(filter!=='실제 작품'?fake:[]),...(filter!=='가상 발상'?real:[])];
      examples.append(...list);
      if(!list.length)examples.append(element('p','이 항목에 표시할 사례가 없습니다.'));
    }
    function paint(){
      paintCategories();
      if(isStage){refresh();return;}
      const row=currentRow(), search=query.value.trim().toLowerCase();
      const found=menu.filter(r=>search?[r.name,r.info,r.id,...(r.details||[]),...(isNeed?Object.entries(NEED_CREATOR_V2.legacy).filter(([k,v])=>v.includes(r.id)).map(([k])=>k):[])].join(' ').toLowerCase().includes(search):r.group===category);
      choices.replaceChildren(pickGroup('대표 항목',found.map(r=>[r.id,r.name]),row?.id,id=>selectRow(menu.find(r=>r.id===id))));
      detail.replaceChildren();
      if(row)detail.append(element('strong',row.name),element('p',row.info||row[role]||''));
      if(rowOld())detail.append(element('small','기존 기록: '+rowOld().name+' · 새 항목을 선택하기 전까지 보존됩니다.'));
      controls.replaceChildren();
      if(row?.details?.length)controls.append(option(isWant?'세부 목표':'세부 욕구',row.details,active.subtype,v=>{active.subtype=v;paint();}));
      const ds=directions();
      if(ds.length)controls.append(option('방향',ds,active.direction,v=>{active.direction=v;paint();}));
      if(isNeed && active.direction && row?.directionHints?.[active.direction])controls.append(element('small',row.directionHints[active.direction]));
      if(row?.targets?.length)controls.append(option('대상',row.targets,active.target,v=>{active.target=v;paint();}));
      if(isWant && need?.body)controls.append(element('small','현재 Need · '+need.body));
      if(isNeed||role==='reward'&&need)controls.append(option('충족 여부',fulfillment,needResult,v=>{needResult=v;paint();}));
      if(role==='cost'){
        controls.prepend(option('목표 결과',outcomes,draft.outcome,v=>{draft.outcome=v;paint();}));
        costList.replaceChildren(pickGroup('대가 기록',[draft,...entries].map((e,i)=>[e,e.name||'대가 '+(i+1)]),active,e=>{active=e;category=currentRow()?.group||categories[0];paint();}),button('대가 추가',()=>{active={};entries.push(active);paint();}));
        if(active!==draft)costList.append(button('이 대가 지우기',()=>{entries=entries.filter(e=>e!==active);active=draft;paint();}));
      }
      drawExamples(row);refresh();
    }
    query.oninput=paint;
    if(isStage){
      diagram.append(root,previewBox);
      const prompt=['주인공의 일상과 현재 상황','이야기를 움직이게 하는 사건','목표를 향한 행동과 갈등','판세나 인식이 바뀌는 사건','가장 어려운 상황과 선택','결정적인 행동과 충돌','사건의 결과와 변화'][block.stageSlot]||'이 블록의 내용을 작성하세요.';
      right.append(element('p',prompt));content.classList.add('plot-stage-content');content.append(right);
    } else {
      diagram.append(root,line('down'),branches,line('up'),previewBox);
      right.append(searchBox,choices,detail,costList,controls,examples);
      content.append(sidebar,right);
    }
    footer.append(button('취소',()=>popup.close()),button('블록에 적용',()=>{
      if(isNeed) draft.fulfillment=needResult;
      if(role==='cost'){const extra=entries.filter(e=>Object.values(e).some(Boolean));if(extra.length)draft.additionalCosts=JSON.stringify(extra);else delete draft.additionalCosts;}
      if(!isStage){if(manual)delete draft.generatedBody;else draft.generatedBody=body.value;}
      popup.close();apply(isStage?block.plot:draft,body.value,role==='reward'?need:null,needResult);
    }));
    paint();popup.append(header,diagram,content,footer);
    popup.addEventListener('close',()=>{
      window.removeEventListener('resize',fitText);
      popup.remove();
    },{once:true});
    document.body.append(popup);popup.showModal();
    fitText();
    window.addEventListener('resize',fitText);
  }
  function displayBody(block) {
    const body = block.body || '';
    return ['need', 'want'].includes(block.plotRole) && body === block.plot?.generatedBody
      ? body.replace(/^주인공은\s+/, '') : body;
  }

  function costSummary(plot) {
    if (!plot?.additionalCosts) return plot?.name;
    try { return [plot.name,...JSON.parse(plot.additionalCosts).map(entry=>entry.name)].filter(Boolean).join(' · '); }
    catch { return plot.name; }
  }
  return {roles,colors,editor,evidence,costSummary,displayBody};
})();
