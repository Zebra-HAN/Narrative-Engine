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
    want:'구체적 목표 — 주인공은 구체적으로 무엇을 이루고자 하는가?',
    reward:'보상 — 이야기의 결과로 무엇을 얻는가?',
    cost:'대가·실패 — 무엇을 잃었으며, 목표는 어떻게 되었는가?'
  };
  const motiveGroups = {
    need: [
      ['생존과 생활',['생존·생활']],
      ['관계와 자아',['관계·유대','자아·존중·자유']],
      ['성장과 경험',['능력·성취·꿈','탐구·경험·즐거움']],
      ['내면과 가치',['마음·상실·의미','가치·공동체']],
      ['소유와 힘',['소유·권력·대립']]
    ],
    want: [
      ['생활과 확보',['일상·경험','획득·처분','안전·회복']],
      ['이동과 발견',['이동·이탈','탐색·진실']],
      ['관계와 사회',['관계·교류','교섭·지위']],
      ['도전과 창조',['성취·성장','창조·변화']],
      ['대립과 갈등',['대립·사회']]
    ]
  };
  const primary = (board, role) => board.blocks.find(b=>b.plotRole===role && b.plotAnchor) || board.blocks.find(b=>b.plotRole===role);
  // Result prompts derive from the author's current motive; these are suggestions, not claims about real works.
  function resultOptions(role, plot={}, body='') {
    const text=(body || [plot.target,plot.subtype||plot.name].filter(Boolean).join(' · ')).trim().replace(/[.!?。]+$/,'');
    if(!text)return [];
    const food=role==='reward' && (plot.id==='A02'||/먹고\s*싶다|마시고\s*싶다/.test(text));
    const ending=text.match(/^(.*?)(먹고|마시고|되고|얻고|되찾고|이기고|만나고|지키고|하고|받고|살고|쉬고)\s*싶다$/);
    const past={'먹고':'먹었다','마시고':'마셨다','되고':'되었다','얻고':'얻었다','되찾고':'되찾았다','이기고':'이겼다','만나고':'만났다','지키고':'지켰다','하고':'했다','받고':'받았다','살고':'살았다','쉬고':'쉬었다'};
    const failed={'먹고':'먹지 못했다','마시고':'마시지 못했다','되고':'되지 못했다','얻고':'얻지 못했다','되찾고':'되찾지 못했다','이기고':'이기지 못했다','만나고':'만나지 못했다','지키고':'지키지 못했다','하고':'하지 못했다','받고':'받지 못했다','살고':'살지 못했다','쉬고':'쉬지 못했다'};
    const success=ending?ending[1]+past[ending[2]]:'바라던 것(“'+text+'”)을 이루었다.';
    const failure=ending?ending[1]+failed[ending[2]]:'목표(“'+text+'”)를 이루지 못했다.';
    if(role==='reward'){
      if(food){
        const target=plot.target || (ending && ending[1].trim().replace(/[을를]$/,'')) || '원하던 음식';
        const clean=plot.target?target:target.replace(/[을를]$/,'');
        const object=clean+(clean.charCodeAt(clean.length-1)>=0xAC00 && clean.charCodeAt(clean.length-1)<=0xD7A3 && (clean.charCodeAt(clean.length-1)-0xAC00)%28?'을':'를');
        return [{label:'직접 충족',body:ending?success:object+' 먹었다.'},{label:'획득',body:object+' 얻었다.'},{label:'뜻밖의 보상',body:'원하던 것보다 더 맛있는 것을 얻었다.'}];
      }
      return [{label:'직접 충족',body:success},{label:'다른 방식으로 충족',body:'“'+text+'”라는 바람을 예상하지 못한 방식으로 이루었다.'},{label:'부분 충족',body:'바라던 것(“'+text+'”)의 일부를 얻었다.'}];
    }
    return [{label:'실패',body:failure,outcome:'실패'},{label:'포기',body:'목표(“'+text+'”)를 스스로 포기했다.',outcome:'포기'},{label:'달성 후 대가',body:success+' 그러나 소중한 것을 잃었다.',outcome:'달성'},{label:'부분 달성',body:'목표(“'+text+'”)의 일부만 이루었다.',outcome:'부분 달성'}];
  }
  const outcomes = ['달성','실패','포기','달성 후 내려놓음','부분 달성','미정','목표 없음·미명시'];
  const motiveTitles = { need: ['근본적 욕구 · Need', '욕구'], want: ['구체적 목표 · Want', '목표'] };
  function displayTitle(block, miniature = false) {
    return Object.hasOwn(motiveTitles, block.plotRole) ? motiveTitles[block.plotRole][miniature ? 1 : 0] : block.title;
  }

  function editor(block, board, {element, button, labelControl, apply, attachDialogSwipe, rename = false}) {
    const role = block.plotRole, isValue = role === 'reward' || role === 'cost';
    const isNeed = role === 'need', isWant = role === 'want', isStage = !role;
    const isMotive = isNeed || isWant;
    const draft = {...block.plot}, need = primary(board,'need'), want = primary(board,'want');
    const source = role==='reward'?need:role==='cost'?want:null;
    const linkedRole = isNeed?'reward':isWant?'cost':null;
    const linkedBlock = linkedRole && primary(board,linkedRole);
    let pendingResult = null;
    const menu = isNeed ? NEED_CREATOR_V2.rows : isStage ? [] : rows(role).filter(r => !r.status);
    const valueLabel = row => isValue ? row[role] || row.name : row.name;
    const categories = [...new Set(menu.map(r => r.group))];
    const popup = element('dialog', undefined, 'plot-workroom plot-compact');
    popup.style.setProperty('--plot-accent', isMotive ? '#f1cc7c' : roles[role]?.[1] || block.color || '#E8C477');
    const header = element('header'), heading = element('h2', displayTitle(block) || '블록 편집');
    heading.id = 'plot-workroom-title'; popup.setAttribute('aria-labelledby', heading.id);
    const close = button('닫기', () => popup.close());
    header.append(heading, close);
    if (isMotive) {
      popup.classList.add('plot-motive');
      close.textContent = '';
      close.setAttribute('aria-label', '닫기');
      close.append(plotMotiveIcons.icon('x'));
    }
    if (isWant) popup.classList.add('plot-want');
    const diagram = element('div', undefined, 'plot-design');
    const root = element('div', undefined, 'plot-root');
    const branches = element('div', undefined, 'plot-branches');
    const line = css => element('div',undefined,'plot-wire '+css);
    const body = element('textarea',undefined,'plot-body');
    if (isMotive) body.rows = 1;
    body.value = block.body || ''; body.setAttribute('aria-label','작품 맥락 직접 입력');
    body.placeholder = isStage ? '이 단계에서 일어나는 일을 작성하세요.' : '완성된 문장을 직접 작성하거나 선택지를 조합하세요.';
    const previewBox = element('div',undefined,'plot-result');
    const resultHead = element('div',undefined,'plot-result-head');
    const resultLabel = element('span', isStage ? '단계 내용' : isNeed ? '완성된 욕구' : isWant ? '보드에 표시될 목표' : '완성된 내용');
    const regenerate = button(isWant?'선택 내용으로 되돌리기':'조합 반영',()=>{body.value=compose();manual=false;pendingResult=null;refresh();drawLinked();});
    resultHead.append(resultLabel, regenerate);
    previewBox.append(resultHead, body);
    if (isMotive) {
      const pencil = button('', () => body.focus());
      pencil.className = 'plot-edit-result';
      pencil.setAttribute('aria-label', '완성 문장 편집');
      pencil.append(plotMotiveIcons.icon('pencil'));
      previewBox.append(pencil);
    }
    const content = element('div',undefined,'plot-workroom-content');
    const footer = element('footer');
    const sidebar = element('nav',undefined,'plot-categories');
    sidebar.setAttribute('aria-label','분류');
    const right = element('div',undefined,'plot-options-pane');
    const choices = element('div', undefined, 'plot-choices'), detail = element('div',undefined,'plot-detail'), controls = element('div');
    const examples = element('div',undefined,'plot-examples');
    const disclosure = isMotive ? element('details', undefined, 'plot-case-disclosure') : examples;
    if (isMotive) {
      const summary = element('summary');
      summary.append(plotMotiveIcons.icon('book-open'), element('span', '창작 발상 사례'),
        plotMotiveIcons.icon('chevron-down'));
      disclosure.append(summary, examples);
    }
    const linked = element('section',undefined,'plot-linked-results');
    let category, active = draft, entries = [], filter = '전체', manual = Boolean(body.value && body.value !== draft.generatedBody);
    let motiveSelectionChanged = isMotive && !body.value && Boolean(draft.subtype || draft.name);
    function updateMotivePreview() {
      motiveSelectionChanged = true;
      manual = false;
      pendingResult = null;
    }
    if(role==='cost' && draft.additionalCosts) try { entries=JSON.parse(draft.additionalCosts).filter(x=>x && typeof x==='object' && !Array.isArray(x) && Object.values(x).every(v=>typeof v==='string')); } catch {}
    const oldIds = id => NEED_CREATOR_V2.legacy[id] || [id];
    const currentRow = () => menu.find(r=>r.id===active.id) || (isNeed ? menu.find(r=>oldIds(active.id).includes(r.id)) : undefined);
    const rowOld = () => isNeed && !menu.some(r=>r.id===active.id) ? data.need.find(r=>r.id===active.id) : undefined;
    category = currentRow()?.group || categories[0];
    const query=element('input');query.type='search';query.setAttribute('aria-label','메뉴 검색');
    const searchBox = element('div', undefined, 'plot-search');
    searchBox.append(query);
    const costList=element('div',undefined,'plot-cost-list');
    const needChoice = row => row?.options?.[active.subtype];
    function selectNeedSubtype(value) {
      const previous = needChoice(currentRow());
      if (active.subtype !== value) {
        const next = currentRow()?.options?.[value];
        if (active.direction && active.directionSource !== 'manual' &&
            (active.directionSource === 'choice' || previous?.directions?.includes(active.direction) ||
             currentRow()?.directionHints?.[active.direction]) && !next?.directions?.includes(active.direction)) {
          delete active.direction; delete active.directionSource;
        }
        if (active.target && active.targetSource !== 'manual' &&
            (active.targetSource === 'choice' || previous?.targets?.includes(active.target) ||
             currentRow()?.targets?.includes(active.target)) && !next?.targets?.includes(active.target)) {
          delete active.target; delete active.targetSource;
        }
      }
      active.subtype = value;
      updateMotivePreview();
    }
    const directions = () => {
      const row=currentRow();
      if(isNeed) return needChoice(row)?.directions || [];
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
          const id=currentRow()?.id, removeDot = x=>x.replace(/[.!?。]+$/, '');
          const relationalFrom = ['B04','B06','B07'].includes(id) || (id==='B05' && name==='신뢰받기');
          const prefix = t && !name.includes(t) ? t+(relationalFrom?'에게 ':'에 관해 ') : '';
          const changeWord = d==='되찾기'?'다시 ':d==='지키기'?'계속 ':d==='늘리기'?'더 ':'';
          if(id==='A01')return (name==='수명 연장'||d==='늘리기'?'수명을 늘리고':'살아남고')+' 싶다.';
          if(id==='A02' && t) return changeWord+particle(t,'을','를')+' '+(name==='갈증 해소'||/^(물|음료|주스)$/.test(t)?'마시고':'먹고')+' 싶다.';
          if(id==='A02') return changeWord+(name==='갈증 해소'?'갈증을 해소하고':name==='맛·미식'?'좋아하는 맛을 즐기고':name==='허기 해소'?'허기를 해소하고':'먹고')+' 싶다.';
          if(id==='C01' && t) {
            const n=name==='인정·명예'?'인정':name==='평판·명예'?'좋은 평판과 명예':name;
            const end=d==='되찾기'?'되찾고':d==='지키기'?'지키고':d==='늘리기'?'더 많이 받고':'받고';
            return t+'에게 '+particle(n,'을','를')+' '+end+' 싶다.';
          }
          if(id==='G01' && t)return particle(t,'을','를')+' 안전하게 지키고 싶다.';
          if(id==='H07' && t)return t+'에게 앙갚음하고 싶다.';
          if(id==='A05' && name==='신변 안전')return prefix+(d==='되찾기'?'안전한 상태를 되찾고':d==='지키기'?'안전하게 지내고':'안전을 확보하고')+' 싶다.';
          if(id==='F07' && name==='미래에 대한 희망') return (t?t+'에 대한 희망':'미래에 대한 희망')+'을 '+(d==='되찾기'?'되찾고':d==='지키기'?'간직하고':'갖고')+' 싶다.';
          if(id==='A03' && name==='수면·피로 회복')return prefix+(d==='지키기'?'충분히 쉴 수 있는 상태를 유지하고':'충분히 쉬고 피로를 풀고')+' 싶다.';
          // Phrase-shaped subtypes already express their direction. Do not append a second verb.
          // Marked fixed-direction choices and editable direct input remain readable.
          const n=removeDot(name);
          if(n.endsWith('싶음')) {
            return prefix+changeWord+n.slice(0,-2)+'싶다.';
          }
          if(n.endsWith('필요함')) return prefix+changeWord+n.slice(0,-3)+'필요하다.';
          if(n.endsWith('바람')) return prefix+n.slice(0,-2)+'바란다.';
          if(n.endsWith('벗어남')) return prefix+n.slice(0,-3)+'벗어나고 싶다.';
          if(n.endsWith('기')) {
            // Conjugate fixed verbal labels using the final stem; use a plain quotation for
            // exceptional labels rather than manufacturing an ungrammatical double predicate.
            const stem=n.slice(0,-1);
            const last=stem.at(-1);
            if(last==='하'||last==='받'||last==='지'||last==='놓'||last==='되'||last==='알'||last==='먹'||last==='살'||last==='찾'||last==='내'||last==='이'||last==='들'||last==='나')return prefix+changeWord+stem+'고 싶다.';
            return prefix+'“'+n+'”라는 바람을 이루고 싶다.';
          }
          if(n.endsWith('회복')||n.endsWith('해소')||n.endsWith('완화')||n.endsWith('극복')||n.endsWith('유지')) {
            const k=n.slice(-2), base=n.slice(0,-2).trim();
            if(base)return prefix+particle(base,'을','를')+' '+k+'하고 싶다.';
          }
          const ending=d==='벗어나기'||d==='해소'?particle(n,'에서','에서')+' 벗어나고'
            :particle(n,'을','를')+' '+(verb[d]||'원하고');
          return prefix+(d?ending+' 싶다.':particle(n,'을','를')+' 원한다.');
        }
        if(isValue) return [a.name,a.direction,a.target,a.detail].filter(Boolean).join(' · ');
        if(isWant) return [name,a.targetSource==='choice'?t:''].filter(Boolean).join(' · ');
        return (t?t+'을 대상으로 ':'')+name+'를 목표로 한다.';
      };
      if(role==='cost') return [draft.outcome,...[draft,...entries].map(one)].filter(Boolean).join(' / ');
      return one(draft);
    }
    function pickGroup(label, values, current, choose, cards = false) {
      const box = element('div', undefined, cards ? 'plot-buttons plot-representative-cards' : 'plot-buttons');
      box.setAttribute('role','group');
      box.setAttribute('aria-label',label);
      for (const [value, label] of values) {
        const control = button(label, () => choose(value));
        control.setAttribute('aria-pressed', String(value === current));
        if (cards) control.replaceChildren(plotMotiveIcons.choice(value), element('span', label));
        box.append(control);
      }
      return box;
    }
    function option(label, values, current, choose, clear = () => choose('')) {
      const wrap = element('section', undefined, 'plot-option');
      const title = element('h3', label);
      if (isMotive) {
        const head = element('div', undefined, 'plot-option-head');
        const reset = button('', clear);
        reset.className = 'plot-clear-choice';
        reset.dataset.clearOption = label;
        reset.setAttribute('aria-label', label + ' 선택 해제');
        reset.disabled = !current;
        reset.append(plotMotiveIcons.icon('x'));
        head.append(title, reset);
        wrap.append(head);
      } else wrap.append(title);
      const options = values.map(value => [value, value]);
      if (!isMotive) options.unshift(['', '미선택']);
      wrap.append(pickGroup(label, options, current, value => choose(value === current ? '' : value)));
      return wrap;
    }
    const wantOptions = element('div');
    const wantTargets = row => row && Object.hasOwn(row.goals, active.subtype) ? row.goals[active.subtype] : [];
    function selectWantSubtype(value) {
      if (active.subtype !== value && active.targetSource === 'choice') {
        delete active.target;
        delete active.targetSource;
      }
      active.subtype = value;
      updateMotivePreview();
    }
    function clearWantChoice(key) {
      if (key === 'subtype') selectWantSubtype('');
      else { delete active[key]; if (key === 'target') delete active.targetSource; updateMotivePreview(); }
      paint();
    }
    function paintWantOptions(row) {
      wantOptions.replaceChildren();
      if (!row) return;
      wantOptions.append(option('세부 목표', Object.keys(row.goals), active.subtype, value => {
        selectWantSubtype(value);
        paint();
      }, () => clearWantChoice('subtype')));
      const targets = wantTargets(row);
      if (targets.length) wantOptions.append(option('대상 후보 (선택)', targets, active.target, value => {
        active.target = value;
        if (value) active.targetSource = 'choice';
        else delete active.targetSource;
        updateMotivePreview();
        paint();
      }, () => clearWantChoice('target')));
    }
    function boxEdit(label,key,container) {
      const box=element('label',undefined,'plot-node');
      const input=element(isNeed || isWant ? 'textarea' : 'input');
      if (input.tagName === 'TEXTAREA') input.rows = 1;
      else input.type = 'text';
      input.value=active[key]||'';input.placeholder='직접 입력';
      input.setAttribute('aria-label',label);
      input.addEventListener('input',()=>{
        if (isWant && key === 'subtype') {
          selectWantSubtype(input.value);
          if (wantOptions.isConnected) paintWantOptions(currentRow());
          sync();drawLinked();
          return;
        }
        if (isNeed && key === 'subtype') {
          selectNeedSubtype(input.value);
          for (const [label,k] of [['방향','direction'],['대상','target']]) {
            const field=branches.querySelector('[aria-label="'+label+'"]');
            if (field) field.value=active[k]||'';
          }
          paintNeedOptions(currentRow());
          sync();drawLinked();
          return;
        }
        active[key]=input.value;
        if (isNeed) {
          if(key === 'target' || key === 'direction') active[key+'Source']='manual';
          updateMotivePreview();
          const clear = controls.querySelector(`[data-clear-option="${label}"]`);
          if (clear) clear.disabled = !input.value;
        }
        if(key==='name'&&currentRow()?.name!==input.value) {
          delete active.id;
          if (isWant) {
            selectWantSubtype('');
            const subtype = branches.querySelector('[aria-label="세부 목표"]');
            if (subtype) subtype.value = '';
            if (wantOptions.isConnected) paintWantOptions(null);
          }
        } else if (isWant && key==='name') updateMotivePreview();
        pendingResult=null;sync();drawLinked();
      });
      box.append(element('span',label),input);container.append(box);
    }
    function fitText() {
      if (!isMotive || !popup.open) return;
      for (const field of diagram.querySelectorAll('textarea')) {
        field.style.height = 'auto';
        field.style.height = field.scrollHeight + 'px';
      }
    }
    function sync(){
      if(!manual&&!isStage&&(!isMotive||motiveSelectionChanged))body.value=compose();
      regenerate.hidden=!manual||isStage||(isMotive&&!compose());
      fitText();
    }
    function refresh(){
      root.replaceChildren();
      branches.replaceChildren();
      if (isStage) {
        if (block.title) root.append(element('strong',block.title));
      } else {
        boxEdit(isNeed?'근본적 욕구':isWant?'구체적 목표':role==='reward'?'보상':'대가·실패','name',root);
        boxEdit(isValue?'구체값':'세부 '+(isWant?'목표':'욕구'),isValue?'detail':'subtype',branches);
        if (!isWant) {
          boxEdit('방향','direction',branches);
          boxEdit(role==='reward'?'수혜자':role==='cost'?'비용 부담자':'대상','target',branches);
        }
      }
      sync();
    }
    body.addEventListener('input',()=>{manual=true;pendingResult=null;sync();drawLinked();});
    function clearSelection(all=false){
      const keep=all?[]:['fulfillment','outcome','additionalCosts'];
      for(const k of Object.keys(active))if(!keep.includes(k))delete active[k];
      if (isMotive) updateMotivePreview();
      else { body.value='';manual=false; }
      pendingResult=null;
    }
    function selectRow(row){
      if(currentRow()?.id===row.id){clearSelection();}
      else {
        clearSelection();
        active.id=row.id;active.name=valueLabel(row);category=row.group;
      }
      query.value='';paint();
    }
    function paintCategories(){
      sidebar.replaceChildren();
      if(isStage)return;
      const groups=motiveGroups[role]||[['',categories]];
      for (const [index, [label, names]] of groups.entries()) {
        const group = isMotive ? element('div', undefined, 'plot-category-group') : sidebar;
        if (label) {
          const heading = element('div', undefined, 'plot-category-heading');
          if (isMotive) heading.append(plotMotiveIcons.group(role, index));
          heading.append(element('span', label));
          group.append(heading);
        }
        for (const name of names.filter(name => categories.includes(name))) {
          const control = button(name, () => { category = name; query.value = ''; paint(); });
          control.setAttribute('aria-pressed', String(name === category && !query.value));
          group.append(control);
        }
        if (isMotive) sidebar.append(group);
      }
    }
    function drawLinked(){
      linked.replaceChildren();
      if(!(linkedRole||source))return;
      const resultRole=linkedRole||role, options=resultOptions(resultRole,linkedRole?draft:source.plot,linkedRole?body.value:source.body);
      if (isWant) linked.hidden = !currentRow() || !linkedBlock || !options.length;
      if(linkedRole && (!linkedBlock||!options.length))return;
      linked.append(element('h3',linkedRole?(isNeed?'보상 연결':'대가·실패 연결'):(role==='reward'?'Need에서 이어지는 보상':'Want에서 이어지는 대가·실패')));
      if(source)linked.append(element('p',source.body||source.plot?.name||'앞의 항목을 먼저 작성해 줘.'));
      if(!options.length)return;
      if(linkedRole)linked.append(element('small','선택 후 블록에 적용하면 '+(isNeed?'보상':'대가·실패')+'도 함께 채워집니다.'));
      for(const item of options){
        const selected=linkedRole ? pendingResult?.body===item.body : body.value===item.body;
        const b=button(item.label+' · '+item.body,()=>{
          if(linkedRole){pendingResult=selected?null:item;drawLinked();}
          else {active=draft;clearSelection();if(selected){delete draft.outcome;}else{draft.name=item.label;body.value=item.body;manual=true;if(item.outcome)draft.outcome=item.outcome;}sync();paint();}
        });
        b.setAttribute('aria-pressed',String(selected));linked.append(b);
      }
    }
    function applySample(row,sample,exampleBody){
      clearSelection();active.id=row.id;active.name=row.name;active.subtype=sample.subtype||'';active.direction=sample.direction||'';active.target=sample.target||'';category=row.group;query.value='';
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
      examples.replaceChildren();
      if (!isMotive) examples.append(element('h3', '창작 발상 사례'));
      examples.append(pickGroup('사례 종류',['전체','가상 발상','실제 작품'].map(x=>[x,x]),filter,v=>{filter=v===filter?'전체':v;drawExamples(row);}));
      if(!row){examples.append(element('p','대표 항목을 선택하세요.'));return;}
      const fake=[], real=[];
      if(isNeed){
        if(row.example) fake.push(caseCard('가상 발상','',row.example,row.name,null));
        if(row.sample) fake.push(caseCard('가상 발상','',row.sample.idea,[row.name,row.sample.direction,row.sample.target].filter(Boolean).join(' · '),()=>applySample(row,row.sample)));
        for(const c of NEED_CREATOR_V2.cases.filter(c=>c.id===row.id))real.push(caseCard('실제 작품',c.title,c.summary,[c.sample.subtype,c.sample.direction,c.sample.target].filter(Boolean).join(' · '),()=>applySample(row,c.sample),c.url));
      }
      if(isWant){
        for(const c of data.cards.filter(c=>c.want===row.id))fake.push(caseCard('가상 발상','',c.idea+' / '+c.conflict,row.name+' · '+c.tag,null));
      }
      if(!isNeed)for(const c of works(row.id,role).filter(c=>c.status==='기존' && !/작은 거인|서큐버스|마루하다카|카츠|오리지널/.test(c.title)))real.push(caseCard('실제 작품',c.title,c.summary,null,null));
      const list=[...(filter!=='실제 작품'?fake:[]),...(filter!=='가상 발상'?real:[])];
      examples.append(...list);
      if(!list.length)examples.append(element('p','이 항목에 표시할 사례가 없습니다.'));
    }
    function paintNeedOptions(row) {
      controls.replaceChildren();
      if (!row) return;
      if (row.details?.length) controls.append(option('세부 욕구', row.details, active.subtype,
        value => { selectNeedSubtype(value); paint(); }));
      const choice=needChoice(row);
      function choose(key,value) {
        active[key]=value;
        if(value) active[key+'Source']='choice'; else delete active[key+'Source'];
        updateMotivePreview(); paint();
      }
      if(choice?.directions?.length) controls.append(option('방향',choice.directions,active.direction,v=>choose('direction',v)));
      if(choice?.targets?.length) controls.append(option('대상',choice.targets,active.target,v=>choose('target',v)));
    }
    function paint(){
      paintCategories();
      if(isStage){refresh();return;}
      const selected = currentRow(), search = query.value.trim().toLowerCase();
      const found = menu.filter(row => search
        ? [row.name, row.info, row.id, ...(row.details || [])].join(' ').toLowerCase().includes(search)
        : row.group === category);
      const cards = pickGroup('대표 항목', found.map(row => [row.id, valueLabel(row)]), selected?.id,
        id => selectRow(menu.find(row => row.id === id)), isMotive);
      choices.replaceChildren();
      if (isMotive) choices.append(element('h3', isNeed ? '근본적 욕구' : '구체적 목표'));
      choices.append(cards);
      const row=found.some(r=>r.id===selected?.id)?selected:undefined;
      detail.replaceChildren();
      if(row)detail.append(element('strong',row.name),element('p',row.info||row[role]||''));
      if(row && rowOld())detail.append(element('small','기존 기록: '+rowOld().name+' · 새 항목을 선택하기 전까지 보존됩니다.'));
      controls.replaceChildren();
      if (isWant && row) {
        paintWantOptions(row);
        controls.append(wantOptions);
      } else if (isNeed) {
        paintNeedOptions(row);
      } else if (row?.details?.length) {
        controls.append(option('세부 욕구',row.details,active.subtype,v=>{active.subtype=v;pendingResult=null;paint();}));
      }
      const ds=!isMotive&&row?directions():[];
      if(ds.length)controls.append(option('방향',ds,active.direction,v=>{active.direction=v;pendingResult=null;paint();}));
      if(!isMotive && row?.targets?.length)controls.append(option('대상',row.targets,active.target,v=>{active.target=v;pendingResult=null;paint();}));
      if(isWant && row && need?.body)controls.append(element('small','현재 Need · '+need.body));
      if(role==='cost'){
        controls.prepend(option('목표 결과',outcomes,draft.outcome,v=>{draft.outcome=v;paint();}));
        costList.replaceChildren(pickGroup('대가 기록',[draft,...entries].map((e,i)=>[e,e.name||'대가 '+(i+1)]),active,e=>{active=e;category=currentRow()?.group||categories[0];paint();}),button('대가 추가',()=>{active={};entries.push(active);paint();}));
        if(active!==draft)costList.append(button('이 대가 지우기',()=>{entries=entries.filter(e=>e!==active);active=draft;paint();}));
      }
      disclosure.hidden=!row;
      if(row)drawExamples(row);else examples.replaceChildren();
      refresh();drawLinked();
      if (isWant && !row) linked.hidden = true;
      if (isNeed) linked.hidden = !row || !body.value;
    }
    const name = element('input');
    name.type = 'text';
    name.value = block.title;
    if (rename) {
      const field = labelControl('블록 이름', name);
      field.classList.add('plot-block-name');
      right.append(field);
    }
    query.oninput=paint;
    if(isStage){
      diagram.append(root,previewBox);
      const prompt=['주인공의 일상과 현재 상황','이야기를 움직이게 하는 사건','목표를 향한 행동과 갈등','판세나 인식이 바뀌는 사건','가장 어려운 상황과 선택','결정적인 행동과 충돌','사건의 결과와 변화'][block.stageSlot]||'이 블록의 내용을 작성하세요.';
      right.append(element('p',prompt));content.classList.add('plot-stage-content');content.append(right);
    } else {
      if (isMotive) {
        const summary = element('div', undefined, 'plot-selection-summary');
        summary.append(root, branches);
        diagram.append(summary, previewBox);
      } else {
        diagram.append(root,line('down'),branches,line('up'),previewBox);
        right.append(searchBox);
      }
      right.append(...(isValue?[linked]:[]),choices,detail,costList,controls,disclosure,...(linkedRole?[linked]:[]));
      content.append(sidebar,right);
    }
    if(isNeed||isWant){
      const reset=button('초기화',()=>{active=draft;clearSelection(true);entries=[];filter='전체';category=categories[0];query.value='';paint();});
      reset.classList.add('plot-reset');footer.append(reset);
    }
    function commit(linkedResult) {
      if(role==='cost'){const extra=entries.filter(e=>Object.values(e).some(Boolean));if(extra.length)draft.additionalCosts=JSON.stringify(extra);else delete draft.additionalCosts;}
      if (isMotive && body.value === block.body) {
        if (block.plot?.generatedBody !== undefined) draft.generatedBody = block.plot.generatedBody;
      } else if(!isStage){if(manual)delete draft.generatedBody;else draft.generatedBody=body.value;}
      popup.close();
      apply(isStage?block.plot:draft,body.value,null,undefined,linkedResult,rename ? name.value.trim() : undefined);
    }
    function confirmApply(linkedResult) {
      const replacements = [];
      if (isMotive && (block.body || '').trim() && block.body !== body.value) {
        replacements.push([isNeed?'근본적 욕구':'구체적 목표', block.body, body.value]);
      }
      const existing = linkedBlock?.body?.trim();
      if (linkedResult && existing && existing !== linkedResult.body.trim()) {
        replacements.push([isNeed ? '보상' : '대가·실패', existing, linkedResult.body]);
      }
      if (!replacements.length) {
        commit(linkedResult);
        return;
      }
      const confirm = element('dialog', undefined, 'plot-replace-confirm');
      const title = element('h3', '기존 문장을 변경하시겠습니까?');
      title.id = 'plot-replace-confirm-title';
      confirm.setAttribute('aria-labelledby', title.id);
      const preview = element('div', undefined, 'plot-replace-preview');
      for (const [label, previous, next] of replacements) {
        preview.append(element('strong', label), element('p', '기존: ' + previous), element('p', '변경: ' + next));
      }
      const actions = element('footer');
      const cancel = button('취소', () => confirm.close());
      cancel.autofocus = true;
      actions.append(cancel, button('변경', () => {
        confirm.close();
        commit(linkedResult);
      }));
      confirm.append(title, preview, actions);
      confirm.addEventListener('close', () => {
        confirm.remove();
        if (popup.open) applyButton.focus();
      }, {once:true});
      popup.append(confirm);
      attachDialogSwipe(confirm);
      confirm.showModal();
    }
    const applyButton = button('블록에 적용', () => {
      confirmApply(pendingResult && linkedBlock ? {id:linkedBlock.id,...pendingResult} : null);
    });
    footer.append(button('취소',()=>popup.close()), applyButton);
    paint();popup.append(header,diagram,content,footer);
    const editState = () => JSON.stringify([draft, entries, body.value, name.value]);
    const initialState = editState();
    attachDialogSwipe(popup, () => {
      if (editState() === initialState) popup.close();
      // A swipe saves this block only. Linked replacements require their own confirmation.
      else if (isMotive) confirmApply(null);
      else commit(null);
    });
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
  return {roles,colors,editor,evidence,costSummary,displayBody,displayTitle,resultOptions,motiveGroups};
})();
