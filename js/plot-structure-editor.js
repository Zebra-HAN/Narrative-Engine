'use strict';

const plotStructure = (() => {
  const data = PLOT_STRUCTURE_V1;
  const roles = {
    need: ['Need', '#e3be74', 0, -1], want: ['Want', '#83b9e6', 1, 1],
    reward: ['보상', '#ead798', 6, -1], cost: ['대가/실패', '#9daed8', 6, 1]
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
  const directions = {
    need: ['획득(충족)','유지','회복','해소','변화','강화'],
    reward: ['획득','회복','향상','유지·보호','해소·완화'],
    cost: ['상실','훼손·약화','소모','부담 발생·증가']
  };
  function editor(block, board, {element,button,selectInput,labelControl,apply}) {
    const role = block.plotRole, draft = {...block.plot};
    const panel = element('div', undefined, 'plot-editor');
    const menu = rows(role);
    const recommended = new Map();
    if (role) for (const row of menu) {
      const reasons = board.blocks.flatMap(other => evidence(other, {plotRole:role, plot:row}));
      if (['reward', 'cost'].includes(role) && board.blocks.some(b => b.plotRole==='need' && b.plot?.id==='N03-01') &&
          board.blocks.some(b => b.plotRole==='want' && b.plot?.id==='W02-01')) {
        for (const prompt of data.outcomePrompts.filter(p => p[role].includes(row.id))) {
          reasons.unshift('가상 변주 · 가족의 인정과 대회 우승 · '+prompt.condition);
        }
      }
      if (reasons.length) recommended.set(row.id,reasons);
    }
    let related = recommended.size > 0, alternatives = false, category = '', search = '';
    const current = element('small', '적용된 값 · ' + (block.plot?.name || '미선택'));
    const groups = element('div'), choices = element('div'), detail = element('section');
    function choice(label, key, options) {
      const pairs = [['','미선택'], ...options.map(v => [v,v])];
      return labelControl(label, selectInput(label,draft[key] || '',pairs,v => { draft[key] = v; }));
    }
    function field(label,key) {
      const input = element('input'); input.type = 'text'; input.value = draft[key] || '';
      input.addEventListener('input', () => { draft[key] = input.value; });
      return labelControl(label,input);
    }
    function paint() {
      choices.replaceChildren(); detail.replaceChildren();
      const items = menu.filter(row => (!related || recommended.has(row.id)) && (!category || row.group === category) &&
        (!alternatives || row.id !== block.plot?.id) &&
        [row.name,row.id,row.info,row.detail,row[role]].join(' ').includes(search));
      for (const row of related ? items.slice(0,4) : items) {
        const pick = button(row.status ? row.name + ' (조건부)' : row.name, () => { if (draft.id !== row.id) { delete draft.subtype; if (['reward', 'cost'].includes(role)) delete draft.direction; }
          draft.id=row.id; draft.name=row.name; paint(); });
        pick.setAttribute('aria-pressed', String(draft.id === row.id)); choices.append(pick);
      }
      if (!items.length) choices.append(element('small','해당 후보가 없습니다.'));
      const row = menu.find(r => r.id === draft.id);
      if (!row) return;
      if (['reward', 'cost'].includes(role)) {
        const options = [...row[role + 'Directions']];
        if (draft.direction && !options.includes(draft.direction)) options.push(draft.direction);
        detail.append(choice('방향','direction',options));
      }
      if (row.details) detail.append(choice('세부 선택','subtype',row.details));
      if (row.status) detail.append(element('small',row.status));
      detail.append(element('strong',row.name), element('p',row.info || row[role]));
      for (const reason of recommended.get(row.id) || []) detail.append(element('small',reason));
      const extra = element('details'); extra.append(element('summary','세부 자료 · 작품 사례 보기'));
      if (row.detail) extra.append(element('p',row.detail));
      const examples = works(row.id,role);
      if (!examples.length) extra.append(element('p','연결된 작품 사례 없음'));
      for (const c of examples) extra.append(element('p',c.ref+' · '+c.title+' — '+c.summary+' ('+c.status+')'));
      for (const c of data.cards.filter(c => c[role] === row.id)) {
        extra.append(element('p',c.id+' · 가상 발상 · '+c.tag+' — '+c.idea+' / '+c.conflict));
        for (const v of data.variants.filter(v => v[2].startsWith(c.id))) extra.append(element('small',v.join(' · ')));
      }
      detail.append(extra);
    }
    if (role) {
      const query = element('input'); query.type='search'; query.placeholder='이름·정의 검색'; query.setAttribute('aria-label','메뉴 검색');
      query.oninput=() => {search=query.value.trim(); alternatives=false; related=false; category=''; paint();};
      const groupMenu=selectInput('탐색 분류','',[['','모든 분류'], ...Array.from(new Set(menu.map(r=>r.group)),v=>[v,v])],v=>{
        category=v; alternatives=false; related=false; paint();
      });
      query.addEventListener('input',()=>{ groupMenu.value=''; });
      function show(onlyRelated, other = false) {alternatives=other; related=onlyRelated; category=search=query.value=groupMenu.value=''; paint();}
      groups.append(button('연관 추천',()=>show(true)),button('전체 메뉴',()=>show(false)),groupMenu,query);
      if (block.plot?.id) {
        groups.append(button('다른 후보 보기', () => show(false, true)));
      }
      choices.className='plot-choices';
      panel.append(element('strong',block.title+' · 내용'),current,groups,choices,detail,button('선택값 비우기',()=>{delete draft.id;delete draft.name;delete draft.subtype;if (['reward', 'cost'].includes(role)) delete draft.direction;paint();}));
      if (role==='need') panel.append(choice('방향','direction',directions[role]));
      panel.append(field(role==='reward'?'수혜자':role==='cost'?'비용 부담자':'대상','target'));
      if (role==='want') panel.append(field('달성 기준','criterion'));
      if (role==='need') panel.append(choice('충족 여부','fulfillment',['충족','부분 충족','미충족','미정']),field('세부·보조 욕구','secondary'));
      if (role==='cost') panel.append(choice('Want 결과','outcome',['달성','실패','포기','달성 후 내려놓음','부분 달성','미정','목표 없음·미명시']));
      paint();
    }
    const body = element('textarea'); body.value=block.body; body.setAttribute('aria-label','작품 맥락 직접 입력');
    panel.append(labelControl('직접 입력',body),button('적용',()=>apply(draft,body.value)));
    return panel;
  }
  return {roles,editor,evidence};
})();
