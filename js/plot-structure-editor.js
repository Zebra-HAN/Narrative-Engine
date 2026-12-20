'use strict';

const plotStructure = (() => {
  const data = PLOT_STRUCTURE_V1;
  const roles = {
    need: ['Need', '#E8C477', 0, -1], want: ['Want', '#96C3E8', 1, 1],
    reward: ['보상', '#A8D3A2', 6, -1], cost: ['대가/실패', '#E5A39D', 6, 1]
  };
  const rows = role => data[role] || data.values;
  const works = (id, role) => data.cases.filter(c => c.ids.includes(id) && (!c.side || c.side === role));
  const workKey = title => title.split(' (')[0].trim();
  function evidence(source, target) {
    if (!source.plot?.id || !target.plot?.id) return [];
    const pair = [source, target];
    const need = pair.find(b => b.plotRole === 'need'), want = pair.find(b => b.plotRole === 'want');
    if (need && want) return data.cards.filter(c => c.need === need.plot.id && c.want === want.plot.id)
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
    const role = block.plotRole;
    const draft = {...block.plot};
    const need = board.blocks.find(b => b.plotRole === 'need' && b.plotAnchor) ??
      board.blocks.find(b => b.plotRole === 'need');
    let needResult = (role === 'need' ? draft : need?.plot)?.fulfillment || '';
    const popup = element('dialog', undefined, 'plot-workroom');
    popup.style.setProperty('--plot-accent', roles[role][1]);
    popup.style.setProperty('--plot-paper', colors[role]);
    const heading = element('h2', block.title);
    heading.id = 'plot-workroom-title';
    popup.setAttribute('aria-labelledby', heading.id);
    const header = element('header');
    header.append(heading, button('닫기', () => popup.close()));
    const content = element('div', undefined, 'plot-workroom-content');
    content.append(element('p', questions[role]));
    if (role === 'want') content.append(element('p', '현재 Need · ' + (need?.body || need?.plot?.name || '미정')));
    let number = 0;
    function section(title) {
      const area = element('section');
      area.append(element('h3', String(++number).padStart(2,'0') + '. ' + title));
      content.append(area);
      return area;
    }
    function buttons(label, values, current, choose) {
      const group = element('div', undefined, 'plot-buttons');
      group.setAttribute('role','group');
      group.setAttribute('aria-label',label);
      for (const [value,name] of values) {
        const item = button(name, () => {
          for (const child of group.children) child.setAttribute('aria-pressed', String(child === item));
          choose(value);
        });
        item.setAttribute('aria-pressed', String(current === value));
        group.append(item);
      }
      return group;
    }
    function options(label, values, current, choose) {
      const box = element('div', undefined, 'plot-option');
      box.append(element('strong',label),buttons(label,[['','미선택'],...values.map(v=>[v,v])],current,choose));
      return box;
    }
    function field(label, model, key) {
      const input = element('input');
      input.type = 'text';
      input.value = model[key] || '';
      input.oninput = () => { model[key] = input.value; updatePreview(); };
      return labelControl(label,input);
    }
    if (role === 'cost') section('표면적 욕망의 결과').append(options('Want 결과',outcomes,draft.outcome,v => {
      draft.outcome = v;
      updatePreview();
    }));
    const isValue = role === 'reward' || role === 'cost';
    const menu = rows(role);
    const categories = [...new Set(menu.map(row => row.group))];
    const classification = section({need:'욕구 분류',want:'욕망 분류',reward:'보상의 가치 분류',cost:'대가의 가치 분류'}[role]);
    const selection = section({need:'대표 욕구 선택',want:'대표 욕망 선택',reward:'보상 선택',cost:'잃어버린 가치'}[role]);
    const detail = element('div', undefined, 'plot-detail');
    const choices = element('div');
    const fields = section(isValue ? '가치의 변화' : role === 'need' ? '욕구 구체화' : '욕망 구체화');
    const relation = role === 'need' || role === 'want'
      ? section(role === 'need' ? '연관된 표면적 욕망' : 'Need와의 연결') : null;
    const query = element('input');
    query.type = 'search';
    query.placeholder = '이름·정의·연구 ID 검색';
    query.setAttribute('aria-label','메뉴 검색');
    let entries = [];
    if (role === 'cost' && draft.additionalCosts) {
      try { entries = JSON.parse(draft.additionalCosts).filter(entry => entry && typeof entry === 'object' && !Array.isArray(entry) && Object.values(entry).every(value=>typeof value==='string')); } catch {}
    }
    let active = draft;
    let category = menu.find(row => row.id === active.id)?.group || categories[0];
    const categoryButtons = element('div');
    const costList = element('div');
    const recommendations = new Map();
    for (const row of menu) {
      const reasons = board.blocks.filter(other => other !== block).flatMap(other => evidence(other,{plotRole:role,plot:row}));
      if (isValue && need?.plot?.id === 'N03-01' && board.blocks.some(b => b.plotRole === 'want' && b.plot?.id === 'W02-01')) {
        for (const prompt of data.outcomePrompts.filter(p => p[role].includes(row.id))) reasons.push('가상 변주 · '+prompt.condition);
      }
      if (reasons.length) recommendations.set(row.id,reasons);
    }
    let filter = recommendations.size && !draft.id ? 'related' : 'category';
    const categoryControls = () => categoryButtons.replaceChildren(buttons('탐색 분류',categories.map(v=>[v,v]),
      filter === 'category' ? category : '',v => { category=v; filter='category'; query.value=''; categoryControls(); paint(); }));
    classification.append(categoryButtons,query);
    categoryControls();
    query.oninput = () => {filter=query.value.trim() ? 'search' : 'category'; categoryControls(); paint();};
    selection.append(button('연관 추천',()=>{filter='related';query.value='';categoryControls();paint();}),
      button('다른 후보 보기',()=>{filter='alternative';query.value='';categoryControls();paint();}),choices,detail);
    if (role === 'cost') selection.prepend(costList);
    if (role === 'reward' && need) section('근본적 욕구의 결과').append(
      element('p',need.body || need.plot?.name || 'Need 미정'),
      options('충족 여부',fulfillment,needResult,v=>{needResult=v;}));
    const writing = section('최종 내용 작성');
    const body = element('textarea');
    body.value = block.body;
    body.setAttribute('aria-label','작품 맥락 직접 입력');
    const preview = element('p',undefined,'plot-preview');
    writing.append(labelControl('직접 입력',body),element('strong','블록 미리보기'),preview);
    function updatePreview() {
      const costs = role === 'cost' ? [draft,...entries].map(entry=>entry.name).filter(Boolean).join(' · ') : draft.name;
      preview.textContent = body.value || costs || draft.outcome || '아직 작성된 내용이 없습니다.';
    }
    body.oninput = updatePreview;
    function paint() {
      const row = menu.find(item => item.id === active.id);
      const search = query.value.trim().toLowerCase();
      let found = menu.filter(item => filter === 'related' ? recommendations.has(item.id)
        : filter === 'search' ? [item.id,item.name,item.info,item.detail,item[role]].join(' ').toLowerCase().includes(search)
        : item.group === category && (filter !== 'alternative' || item.id !== active.id));
      if (filter === 'related') found = found.slice(0,4);
      choices.replaceChildren(buttons('대표 항목',found.map(item=>[item.id,item.name+(item.status?' (조건부)':'')]),active.id,id=>{
        const picked = menu.find(item=>item.id === id);
        if (active.id !== id) { delete active.subtype; if (isValue) delete active.direction; }
        active.id = id;
        active.name = picked.name;
        paint();
      }));
      if (!found.length) choices.append(element('p','표시할 후보가 없습니다.'));
      detail.replaceChildren();
      if (row) {
        detail.append(element('strong',row.name),element('p',row.info || row[role]));
        for (const reason of recommendations.get(row.id) || []) detail.append(element('p',reason));
        const extra = element('details');
        extra.append(element('summary','세부 자료 · 작품 사례 보기'));
        if (row.detail) extra.append(element('p',row.detail));
        for (const c of works(row.id,role)) extra.append(element('p',c.ref+' · '+c.title+' — '+c.summary+' ('+c.status+')'));
        for (const c of data.cards.filter(c=>c[role]===row.id)) {
          extra.append(element('p',c.id+' · 가상 발상 · '+c.tag+' — '+c.idea+' / '+c.conflict));
          for (const v of data.variants.filter(v=>v[2].startsWith(c.id))) extra.append(element('p',v.join(' · ')));
        }
        detail.append(extra,button('선택값 비우기',()=>{
          delete active.id; delete active.name; delete active.subtype;
          if (isValue) delete active.direction;
          paint();
        }));
      }
      const controls = element('div');
      if (row?.details) controls.append(options('세부 선택',row.details,active.subtype,v=>{active.subtype=v;}));
      const directions = role === 'need' ? ['획득(충족)','유지','회복','해소','변화','강화'] : row?.[role+'Directions'];
      if (directions) controls.append(options('방향',[...new Set([...directions,...(active.direction?[active.direction]:[])])],active.direction,v=>{active.direction=v;}));
      controls.append(field(role==='reward'?'수혜자':role==='cost'?'비용 부담자':'대상',active,'target'));
      if (role==='want') controls.append(field('달성 기준',draft,'criterion'));
      if (role==='need') controls.append(field('세부·보조 욕구',draft,'secondary'),options('충족 여부',fulfillment,needResult,v=>{needResult=v;}));
      if (isValue) controls.append(field('구체값',active,'detail'));
      fields.replaceChildren(fields.firstChild,controls);
      if (relation) {
        const opposite = role === 'need' ? 'want' : 'need';
        const paired = role === 'want' ? need : board.blocks.find(b=>b.plotRole==='want' && b.plotAnchor);
        const cards = data.cards.filter(c=>c[role]===draft.id)
          .sort((a,b)=>Number(b[opposite]===paired?.plot?.id)-Number(a[opposite]===paired?.plot?.id));
        const list = element('div');
        const show = (all = false) => {
          list.replaceChildren();
          for (const card of all ? cards : cards.slice(0,4)) {
            const match = rows(opposite).find(item=>item.id===card[opposite]);
            const selected = card[opposite] === paired?.plot?.id ? '현재 연결 후보 · ' : '';
            list.append(element('p',selected+match.name+' · '+card.tag+' · '+card.idea));
          }
          if (!cards.length) list.append(element('p','선택한 항목에 연결된 연구 후보가 없습니다.'));
        };
        show();
        relation.replaceChildren(relation.firstChild,list);
        if (cards.length > 4) relation.append(button('연결 후보 더 보기',()=>show(true)));
      }
      if (role==='cost') {
        const switchTo = entry => {
          active = entry;
          category = menu.find(item=>item.id===entry.id)?.group || categories[0];
          filter='category'; query.value=''; categoryControls(); paint();
        };
        costList.replaceChildren(buttons('대가 기록',[draft,...entries].map((entry,i)=>[entry,entry.name || '대가 '+(i+1)]),active,switchTo),
          button('대가 추가',()=>{const entry={};entries.push(entry);switchTo(entry);}));
        if(active!==draft) costList.append(button('이 대가 지우기',()=>{entries=entries.filter(entry=>entry!==active);switchTo(draft);}));
      }
      updatePreview();
    }
    paint();
    const footer = element('footer');
    footer.append(button('취소',()=>popup.close()),button('블록에 적용',()=>{
      if (role === 'need') draft.fulfillment = needResult;
      if (role === 'cost') {
        const extra = entries.filter(entry=>Object.values(entry).some(Boolean));
        if (extra.length) draft.additionalCosts = JSON.stringify(extra);
        else delete draft.additionalCosts;
      }
      popup.close();
      apply(draft,body.value,role==='reward' ? need : null,needResult);
    }));
    popup.append(header,content,footer);
    popup.addEventListener('close',()=>popup.remove(),{once:true});
    document.body.append(popup);
    popup.showModal();
  }
  function costSummary(plot) {
    if (!plot?.additionalCosts) return plot?.name;
    try { return [plot.name,...JSON.parse(plot.additionalCosts).map(entry=>entry.name)].filter(Boolean).join(' · '); }
    catch { return plot.name; }
  }
  return {roles,colors,editor,evidence,costSummary};
})();
