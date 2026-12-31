'use strict';

const plotStructure = (() => {
  const data = PLOT_STRUCTURE_V1;
  const roles = {
    need: ['Need', '#E8C477', 0, -1], want: ['Want', '#96C3E8', 1, 1],
    reward: ['보상', '#A8D3A2', 6, -1], cost: ['대가·손실', '#E5A39D', 6, 1]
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
    cost:'대가·손실 — 무엇을 치렀거나 잃었는가?'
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
    const success=ending?ending[1]+past[ending[2]]:'바라던 것(“'+text+'”)을 이루었다.';
    if(role==='reward'){
      if(food){
        const target=plot.target || (ending && ending[1].trim().replace(/[을를]$/,'')) || '원하던 음식';
        const clean=plot.target?target:target.replace(/[을를]$/,'');
        const object=clean+(clean.charCodeAt(clean.length-1)>=0xAC00 && clean.charCodeAt(clean.length-1)<=0xD7A3 && (clean.charCodeAt(clean.length-1)-0xAC00)%28?'을':'를');
        return [{label:'직접 충족',body:ending?success:object+' 먹었다.'},{label:'획득',body:object+' 얻었다.'},{label:'뜻밖의 보상',body:'원하던 것보다 더 맛있는 것을 얻었다.'}];
      }
      return [{label:'직접 충족',body:success},{label:'다른 방식으로 충족',body:'“'+text+'”라는 바람을 예상하지 못한 방식으로 이루었다.'},{label:'부분 충족',body:'바라던 것(“'+text+'”)의 일부를 얻었다.'}];
    }
    return [];
  }
  const outcomes = ['달성','실패','포기','달성 후 내려놓음','부분 달성','미정','목표 없음·미명시'];
  const motiveTitles = { need: ['근본적 욕구 · Need', '욕구'], want: ['구체적 목표 · Want', '목표'] };
  function valueText(a) {
    if (a.entryText) return a.entryText;
    return [a.subtype||a.name,a.direction,a.target,a.detail].filter(Boolean).join(' · ');
  }
  function endingOutcome(block, board) {
    if (block.stageSlot !== 6 && !(block.stageSlot === undefined && block.title === '결말' && !block.plotRole)) return '';
    if (Object.hasOwn(block.plot || {}, 'outcome')) return block.plot.outcome;
    const legacy = primary(board, 'cost')?.plot?.outcome;
    return outcomes.includes(legacy) ? legacy : '';
  }
  function displayTitle(block, miniature = false) {
    if (block.plotRole === 'cost' && ['대가/실패','대가·실패','대가·손실'].includes(block.title)) return '대가·손실';
    return Object.hasOwn(motiveTitles, block.plotRole) ? motiveTitles[block.plotRole][miniature ? 1 : 0] : block.title;
  }

  // Free blocks have their own minimal editor, even if named after a story stage.
  function extraEditor(block, {element, button, labelControl, apply, confirmReset, attachDialogSwipe}) {
    const popup = element('dialog', undefined, 'plot-workroom plot-compact plot-board-theme plot-extra-editor');
    popup.style.setProperty('--plot-accent', '#f1cc7c');
    const header = element('header'), heading = element('h2', '추가 블록 편집');
    heading.id = 'plot-workroom-title';
    popup.setAttribute('aria-labelledby', heading.id);
    const close = button('', () => popup.close());
    close.setAttribute('aria-label', '닫기');
    close.append(plotMotiveIcons.icon('x'));
    header.append(heading, close);
    const name = element('input');
    name.type = 'text';
    name.value = block.title || '';
    const body = element('textarea');
    body.value = block.body || '';
    const fields = element('div', undefined, 'plot-extra-fields');
    fields.append(labelControl('제목', name), labelControl('내용', body));
    const footer = element('footer');
    const reset = button('초기화', async () => {
      if (!await confirmReset('추가 블록의 제목과 내용을 초기화할까요?')) return;
      name.value = '';
      body.value = '';
    });
    reset.classList.add('plot-reset');
    plotMotiveIcons.action(reset,'reset');
    const commit = () => {
      popup.close();
      apply(block.plot, body.value, null, undefined, null, name.value.trim());
    };
    footer.append(reset, button('취소', () => popup.close()), plotMotiveIcons.action(button('적용', commit),'apply'));
    popup.append(header, fields, footer);
    const initial = JSON.stringify([name.value, body.value]);
    attachDialogSwipe(popup, () => {
      if (JSON.stringify([name.value, body.value]) === initial) popup.close();
      else commit();
    });
    popup.addEventListener('close', () => popup.remove(), {once: true});
    document.body.append(popup);
    close.autofocus = true;
    popup.showModal();
  }

  const verb = {'얻기':'얻고','지키기':'지키고','되찾기':'되찾고','벗어나기':'벗어나고','바꾸기':'바꾸고','늘리기':'늘리고','획득(충족)':'얻고','획득':'얻고','유지':'지키고','회복':'되찾고','해소':'해소하고','변화':'바꾸고','강화':'늘리고'};
  const particle = (s,a,b) => {const n=s.charCodeAt(s.length-1)-0xAC00;return s+(n>=0&&n<11172&&n%28?a:b);};
  function composeNeed(a, id) {
    const name=a.subtype||a.name||'', d=a.direction||'', t=a.target||'';
    if (!name) return '';
    const removeDot = x=>x.replace(/[.!?。]+$/, '');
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

  // A board-wide roll selects one independent representative per built-in block.
  // Persist the same choice IDs and generated text as the individual editor.
  function randomChoice(block, phase, random = Math.random) {
    const pick = list => {
      const other = list.filter(r => r.id !== block.plot?.id && r.name !== block.body);
      const pool = other.length ? other : list;
      return pool[Math.floor(random() * pool.length)];
    };
    const role = block.plotRole;
    if (role === 'need' || role === 'want') {
      const row = pick(role === 'need' ? NEED_CREATOR_V2.rows.filter(r => !r.status) : rows(role).filter(r => !r.status));
      if (!row) return null;
      const plot = { id: row.id, name: row.name };
      const body = role === 'need' ? composeNeed(plot, row.id) : row.name;
      return { body, plot: { ...plot, generatedBody: body } };
    }
    const catalog = STORY_STAGE_CHOICES_V1.values?.[role] ?? STORY_STAGE_CHOICES_V1.stages[phase];
    // Combination/detail groups are deliberately excluded: each roll is a single idea.
    const row = pick(catalog?.groups.flatMap(group => group.rows) || []);
    if (!row) return null;
    const body = row.name;
    return { body, plot: { stageChoices: JSON.stringify([{id: row.id, details: []}]), stageGeneratedBody: body } };
  }

  function editor(block, board, {element, button, labelControl, apply, confirmReset, attachDialogSwipe, rename = false}) {
    if (rename) return extraEditor(block, {element, button, labelControl, apply, confirmReset, attachDialogSwipe});
    const role = block.plotRole, isValue = role === 'reward' || role === 'cost';
    const isNeed = role === 'need', isWant = role === 'want', isStage = !role || isValue;
    const isMotive = isNeed || isWant;
    const stageData = isValue ? STORY_STAGE_CHOICES_V1.values[role] : isStage ? (Number.isInteger(block.stageSlot)
      ? STORY_STAGE_CHOICES_V1.stages[block.stageSlot]
      : STORY_STAGE_CHOICES_V1.stages.find(s => s.stage === block.title)) : null;
    const draft = {...block.plot}, need = primary(board,'need'), want = primary(board,'want');
    const isEnding = !role && (block.stageSlot === 6 || (block.stageSlot === undefined && block.title === '결말'));
    const themed = isMotive || isValue || Boolean(stageData) || isEnding;
    const originalEndingOutcome = isEnding ? endingOutcome(block,board) : '';
    const linkedRole = isNeed?'reward':null;
    const extraKey = role==='reward'?'additionalRewards':'additionalCosts';
    const valueName=role==='reward'?'보상':'대가·손실';
    const linkedBlock = linkedRole && primary(board,linkedRole);
    let pendingResult = null;
    const menu = isNeed ? NEED_CREATOR_V2.rows.filter(r => !r.status || r.id === draft.id) : isStage ? [] : rows(role).filter(r => (!r.status || r.id === draft.id) && (!isValue || r[role+'Choices']?.length));
    const valueLabel = row => row.name;
    const categories = [...new Set(menu.map(r => r.group))];
    const popup = element('dialog', undefined, 'plot-workroom plot-compact');
    popup.style.setProperty('--plot-accent', isWant ? '#7ADDB9' : isNeed ? '#91C9F3' : themed ? '#f1cc7c' : roles[role]?.[1] || block.color || '#E8C477');
    const header = element('header'), heading = element('h2', displayTitle(block) || '블록 편집');
    heading.id = 'plot-workroom-title'; popup.setAttribute('aria-labelledby', heading.id);
    const close = button('닫기', () => popup.close());
    header.append(heading, close);
    if (isMotive) popup.classList.add('plot-motive');
    if (themed) {
      popup.classList.add('plot-board-theme');
      close.textContent = '';
      close.setAttribute('aria-label', '닫기');
      close.append(plotMotiveIcons.icon('x'));
    }
    if (isWant) popup.classList.add('plot-want');
    if (isNeed) popup.classList.add('plot-need');
    if (isValue && !stageData) popup.classList.add('plot-value');
    if (isEnding) popup.classList.add('plot-ending');
    if (stageData) popup.classList.add('plot-stage-menu');
    const diagram = element('div', undefined, 'plot-design');
    const root = element('div', undefined, 'plot-root');
    const branches = element('div', undefined, 'plot-branches');
    const body = element('textarea',undefined,'plot-body');
    if (isMotive) body.rows = 1;
    body.value = block.body || ''; body.setAttribute('aria-label','작품 맥락 직접 입력');
    // Older value records could be displayed from their fields without a body.
    if (isValue && !body.value && !draft.stageChoices) {
      let oldEntries = [];
      try {
        const parsed = JSON.parse(draft[extraKey] || '[]');
        if (Array.isArray(parsed)) oldEntries = parsed.filter(Boolean);
      } catch {}
      body.value = [draft, ...oldEntries].map(valueText).filter(Boolean).join(' / ');
    }
    body.placeholder = isValue ? '선택한 내용에 세부 내용을 덧붙일 수 있어요.' : isStage ? '이 단계에서 일어나는 일을 작성하세요.' : '완성된 문장을 직접 작성하거나 선택지를 조합하세요.';
    const previewBox = element('div',undefined,'plot-result');
    const resultHead = element('div',undefined,'plot-result-head');
    const resultLabel = element('span', isValue ? valueName : isStage ? '단계 내용' : isNeed ? '완성된 욕구' : isWant ? '보드에 표시될 목표' : '완성된 내용');
    const regenerate = button(isWant?'선택 내용으로 되돌리기':'조합 반영',()=>{body.value=compose();manual=false;pendingResult=null;refresh();drawLinked();});
    resultHead.append(resultLabel, regenerate);
    previewBox.append(resultHead, body);
    if (themed) {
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
    function caseDisclosure(label, contents, className = '') {
      const box = element('details', undefined, 'plot-case-disclosure ' + className);
      const summary = element('summary');
      summary.append(plotMotiveIcons.icon('book-open'), element('span', label), plotMotiveIcons.icon('chevron-down'));
      box.append(summary, contents);
      return box;
    }
    const disclosure = themed ? caseDisclosure('창작 발상 사례', examples) : examples;
    const linked = element('section',undefined,'plot-linked-results');
    const endingCaseList = element('div');
    const endingCases = caseDisclosure('실제 작품 사례 (스포일러 포함)', endingCaseList, 'plot-ending-cases');
    let category, active = draft, entries = [], filter = '전체', manual = Boolean(body.value && body.value !== draft.generatedBody);
    const extras = stageData?.extras || [];
    const groups = [...(stageData?.groups || []), ...extras];
    const stageRows = groups.flatMap(g => g.rows);
    const labels = new Map(extras.flatMap(g => g.rows.map(row => [row.id,g.name])));
    const stageRow = id => stageRows.find(r => r.id === id);
    let stageSelected = [], stageFocused, stageGroup = stageData?.groups[0]?.name;
    let stageChanged = false, stageAuto = !body.value || body.value === draft.stageGeneratedBody;
    if (stageData && draft.stageChoices) {
      try {
        const parsed = JSON.parse(draft.stageChoices);
        if (Array.isArray(parsed)) stageSelected = parsed.filter(e => e && typeof e.id === 'string' &&
          Array.isArray(e.details) && e.details.every(d => typeof d === 'string'));
      } catch {}
      stageFocused = stageSelected.find(e => stageRow(e.id))?.id;
      if (stageFocused) stageGroup = groups.find(g => g.rows.some(r => r.id === stageFocused)).name;
    }
    // A saved draft may still reference a retired stage option.
    // Keep the actual writing as manual text instead of regenerating from stale IDs.
    const catalog = stageData?.keywordVersion;
    if (catalog && stageSelected.some(e => !stageRow(e.id))) {
      stageSelected = stageSelected.filter(e => stageRow(e.id));
      stageAuto = !body.value;
    }
    const searchBox = element('label', undefined, 'plot-search kw-search');
    let filterGroup = '', available = [];
    const randomPick = button('무작위', () => {
      const row = available[Math.floor(Math.random() * available.length)];
      if (!row) return;
      stageFocused = row.id;
      stageSelected.push({id:row.id,details:[]});
      stageChange();
      choices.querySelector('[data-stage-choice="'+row.id+'"]')?.scrollIntoView({block:'nearest'});
    });
    randomPick.title = '현재 목록에서 선택하지 않은 키워드 하나 추가';
    function dismissDetails() {
      stageFocused = undefined;
      detail.replaceChildren();
    }
    if (catalog) {
      stageFocused = undefined;
      close.autofocus = true;
      popup.addEventListener('click', e => {
        if (!e.target.closest('button,input,textarea,select')) dismissDetails();
      });
      const scrollDismiss = e => {
        if (Math.abs(e.deltaY) > 1 && !detail.contains(e.target)) dismissDetails();
      };
      popup.addEventListener('wheel', scrollDismiss, {passive:true});
      let start;
      popup.addEventListener('touchstart', e => {
        start = detail.contains(e.target) ? null : e.touches[0];
      }, {passive:true});
      popup.addEventListener('touchmove', e => {
        if (!start) return;
        const dy = Math.abs(e.touches[0].clientY - start.clientY);
        if (dy > 10 && dy > Math.abs(e.touches[0].clientX - start.clientX)) {
          dismissDetails();
          start = null;
        }
      }, {passive:true});
    }
    function drawKeywords() {
      available = [];
      const term = query.value.trim().toLowerCase();
      sidebar.replaceChildren();
      const tabs = [{name:'', icon:'layers', rows:stageRows}, ...groups];
      for (const group of tabs) {
        if (group === extras[0]) sidebar.append(element('strong','조합','kw-extra-title'));
        const tab = button('', () => {
          dismissDetails();
          filterGroup = group.name;
          query.value = '';
          drawKeywords();
          right.scrollTop = 0;
          const current = sidebar.querySelector('[aria-pressed=true]');
          current?.focus({preventScroll:true});
          current?.scrollIntoView({block:'nearest',inline:'nearest'});
        });
        if (!group.name) tab.append(plotMotiveIcons.icon(group.icon));
        tab.append(element('span',group.name || '전체'));
        if (extras.includes(group) && group.rows.some(r=>stageSelected.some(e=>e.id===r.id)))
          tab.classList.add('kw-has-choice');
        tab.setAttribute('aria-pressed',String(filterGroup === group.name));
        sidebar.append(tab);
      }
      choices.replaceChildren();
      for (const group of groups) {
        if (!filterGroup && !term && extras.includes(group)) continue;
        if (filterGroup && group.name !== filterGroup) continue;
        const matches = group.rows.filter(row =>
          [group.name,row.name,row.desc,...row.details].some(v=>v.toLowerCase().includes(term)));
        if (!matches.length) continue;
        const title = element('h3',group.name);
        title.prepend(plotMotiveIcons.icon(group.icon));
        const grid = element('div',undefined,'kw-grid');
        for (const row of matches) {
          const selected = stageSelected.find(e=>e.id===row.id);
          if (!selected) available.push(row);
          const item = button(row.name, () => {
            if (selected && (!row.details.length || stageFocused === row.id)) {
              stageSelected = stageSelected.filter(e=>e!==selected);
              stageFocused = undefined;
            } else {
              stageFocused = row.id;
              if (!selected) stageSelected.push({id:row.id,details:[]});
            }
            stageChange();
            const current = choices.querySelector('[data-stage-choice="'+row.id+'"]');
            current?.focus({preventScroll:true});
            current?.scrollIntoView({block:'nearest',inline:'nearest'});
          });
          item.dataset.stageChoice = row.id;
          item.title = row.desc;
          if (row.name.length >= 6) item.classList.add('kw-long');
          item.setAttribute('aria-pressed',String(!!selected));
          grid.append(item);
        }
        choices.append(title,grid);
      }
      randomPick.disabled = !available.length;
      if (!choices.childElementCount) choices.append(element('p','검색 결과가 없습니다. 다른 키워드로 검색해 보세요.'));
    }
    const stageSummary = element('div', undefined, 'plot-stage-selected');
    const stageCaseList = element('div');
    const stageCases = caseDisclosure('단계별 실제 작품 사례 (스포일러 포함)', stageCaseList, 'plot-stage-cases');
    const stageParts = () => stageSelected.map(e => {
      const row = stageRow(e.id);
      if (catalog) return (labels.has(e.id) ? labels.get(e.id) + ' › ' : '') + row.name + (e.details.length ? ' ・ ' + e.details.join('/') : '');
      return row ? (e.details.length ? row.name + ' · ' + e.details.join(' / ') : row.name) : e.details.join(' / ');
    }).filter(Boolean);
    const stageText = () => stageParts().join(catalog ? ' | ' : '\n');
    let previousParts = stageParts();
    if (catalog && stageAuto && stageSelected.length && body.value !== stageText()) {
      body.value = stageText();
      stageChanged = true;
    }
    function stageChange() {
      stageChanged = true;
      if (stageAuto) body.value = stageText();
      else if (catalog) {
        // Only update intact keyword segments. Leave free-form writing untouched.
        const next = stageParts();
        const changed = next.filter(t=>!previousParts.includes(t));
        const removed = previousParts.filter(t=>!next.includes(t));
        const parts = body.value.split(' | ').filter(Boolean);
        for (const old of removed) {
          const at = parts.indexOf(old);
          if (at >= 0) parts.splice(at,1,...changed.splice(0,1));
        }
        body.value = parts.concat(changed.filter(t=>!parts.includes(t))).join(' | ');
      }
      previousParts = stageParts();
      paint();
    }
    function drawStageMenu() {
      if (!stageData) return;
      if (catalog) drawKeywords();
      else {
      sidebar.replaceChildren();
      for (const g of stageData.groups) {
        const control = button(g.name, () => {
          stageGroup = g.name;
          stageFocused = stageSelected.find(e => g.rows.some(r => r.id === e.id))?.id;
          paint();
        });
        control.setAttribute('aria-pressed', String(g.name === stageGroup));
        control.replaceChildren(plotMotiveIcons.supportingGroup(g.name), element('span', g.name));
        sidebar.append(control);
      }
      }
      if (!catalog) {
      stageSummary.replaceChildren();
      const selectedList = element('div', undefined,'plot-stage-selected-list');
      for (const e of stageSelected) {
        const label = stageRow(e.id)?.name || e.id;
        const chip = button(label, () => {
          stageSelected = stageSelected.filter(x => x !== e);
          if (stageFocused === e.id) stageFocused = undefined;
          stageChange();
        });
        chip.setAttribute('aria-label', label + ' 선택 제거');
        chip.append(plotMotiveIcons.icon('x'));
        selectedList.append(chip);
      }
      stageSummary.append(selectedList);
      if (stageSelected.length && !stageAuto) {
        const addText = button('선택 내용 추가', () => {
          const existing = new Set(body.value.split('\n'));
          const add = stageText().split('\n').filter(x=>x && !existing.has(x));
          if (!add.length) return;
          body.value = [body.value, ...add].filter(Boolean).join('\n');
          stageChanged = true;
          paint();
        });
        stageSummary.append(element('small','직접 작성한 문장은 유지됩니다. 선택 내용을 추가하려면 아래 버튼을 누르세요.'),addText);
      }
      const group = stageData.groups.find(g => g.name === stageGroup) || stageData.groups[0];
      choices.replaceChildren(element('h3',group.name));
      const buttons = element('div',undefined,'plot-buttons plot-representative-cards plot-stage-representatives');
      for (const row of group.rows) {
        const item = button(row.name, () => {
          stageFocused = row.id;
          if (!stageSelected.some(e=>e.id===row.id)) {
            stageSelected.push({id:row.id,details:[]}); stageChange();
          } else paint();
        });
        item.replaceChildren(plotMotiveIcons.stageChoice(row.id), element('span', row.name));
        item.dataset.stageChoice = row.id;
        item.classList.toggle('plot-stage-focused', stageFocused === row.id);
        item.setAttribute('aria-pressed',String(stageSelected.some(e=>e.id===row.id)));
        buttons.append(item);
      }
      choices.append(buttons);
      }
      detail.replaceChildren();
      const selected = stageSelected.find(e=>e.id===stageFocused);
      const activeRow = stageRow(stageFocused);
      if (selected && activeRow && activeRow.details.length) {
        const box = element('section', undefined,'plot-option plot-stage-details');
        box.append(element('h3',activeRow.name+' · 세부 선택'));
        if (catalog) {
          const hide = button('',dismissDetails);
          hide.className = 'kw-dismiss';
          hide.setAttribute('aria-label','세부 선택 닫기');
          hide.append(plotMotiveIcons.icon('x'));
          box.append(hide);
        }
        if (catalog) box.append(element("p",activeRow.desc));
        const detailButtons = element('div',undefined,'plot-buttons');
        for (const d of activeRow.details) {
          const control = button(d, () => {
            selected.details = selected.details.includes(d) ? selected.details.filter(x=>x!==d) : [...selected.details,d];
            stageChange();
          });
          control.setAttribute('aria-pressed',String(selected.details.includes(d)));
          detailButtons.append(control);
        }
        balanceButtons(detailButtons);
        box.append(detailButtons); detail.append(box);
      }
      if (catalog) return;
      stageCaseList.replaceChildren();
      const i = STORY_STAGE_CHOICES_V1.stages.indexOf(stageData);
      const candidates = STORY_STAGE_CHOICES_V1.cases.filter(c => c.stageMatches[i].length &&
        (!stageFocused || c.stageMatches[i].includes(stageFocused)));
      if (!candidates.length) stageCaseList.append(element('small','현재 항목에 연결된 확인 사례는 아직 없습니다.'));
      for (const c of candidates) {
        const summary = c.steps[i].replace(/P\d{2}-\d{2}\s*/g,'');
        const card = caseCard('실제 작품 · 단계 해석',c.title,summary,c.note || c.format,null,null);
        for (const [index,url] of c.sources.entries()) {
          const a=element('a','출처 '+(index+1));a.href=url;a.target='_blank';a.rel='noopener noreferrer';card.append(a);
        }
        stageCaseList.append(card);
      }
    }
    let motiveSelectionChanged = isMotive && !body.value && Boolean(draft.subtype || draft.name);
    let valueSelectionChanged = isValue && !body.value && Boolean(draft.subtype || draft.name);
    let endingSelectionChanged = false;
    let outcomeValue = originalEndingOutcome;
    function updateValuePreview() { valueSelectionChanged = true; manual = false; }
    function updateMotivePreview() {
      motiveSelectionChanged = true;
      manual = false;
      pendingResult = null;
    }
    if(isValue && !stageData && draft[extraKey]) try { entries=JSON.parse(draft[extraKey]).filter(x=>x && typeof x==='object' && !Array.isArray(x) && Object.values(x).every(v=>typeof v==='string')); } catch {}
    const oldIds = id => NEED_CREATOR_V2.legacy[id] || [id];
    const currentRow = () => menu.find(r=>r.id===active.id) || (isNeed ? menu.find(r=>oldIds(active.id).includes(r.id)) : isValue ? data.values.find(r=>r.id===active.id) : undefined);
    const rowOld = () => isNeed && !menu.some(r=>r.id===active.id) ? data.need.find(r=>r.id===active.id) : undefined;
    category = currentRow()?.group || categories[0];
    const query=element('input');query.type='search';query.setAttribute('aria-label','메뉴 검색');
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
    function compose() {
      const one = a => {
        const name=a.subtype||a.name||'', d=a.direction||'', t=a.target||'';
        if(isValue) return valueText(a);
        if(!name) return '';
        if(isNeed) return composeNeed(a, currentRow()?.id);
        if(isWant) return [name,a.targetSource==='choice'?t:''].filter(Boolean).join(' · ');
        return (t?t+'을 대상으로 ':'')+name+'를 목표로 한다.';
      };
      if(isValue) return [draft,...entries].map(one).filter(Boolean).join(' / ');
      return one(draft);
    }
    function balanceButtons(box) {
      const items = Array.from(box.children);
      const n = items.length;
      if (!n) return;
      const lines = Math.ceil(n / 3);
      const short = Math.floor(n / lines);
      const extra = n % lines;
      if (extra) {
        const wideCount = short * (lines - extra);
        const longest = new Set(items.slice().sort((a,b)=>b.textContent.length-a.textContent.length).slice(0,wideCount));
        items.sort((a,b)=>Number(longest.has(a))-Number(longest.has(b)));
        box.replaceChildren(...items);
      }
      box.classList.add('balanced-options');
      items.forEach((item,i)=>{
        const count = i < extra*(short+1) ? short+1 : short;
        item.style.gridColumn = 'span ' + 6/count;
      });
    }
    function pickGroup(label, values, current, choose, cards = false) {
      const box = element('div', undefined, cards ? 'plot-buttons plot-representative-cards' : 'plot-buttons');
      box.setAttribute('role','group');
      box.setAttribute('aria-label',label);
      for (const [value, label] of values) {
        const control = button(label, () => choose(value));
        control.setAttribute('aria-pressed', String(value === current));
        if (cards && isMotive) control.title = menu.find(row => row.id === value)?.info || label;
        if (cards) control.replaceChildren(plotMotiveIcons.choice(value), element('span', label));
        box.append(control);
      }
      if (!cards) balanceButtons(box);
      return box;
    }
    function option(label, values, current, choose, clear = () => choose('')) {
      const wrap = element('section', undefined, 'plot-option');
      const title = element('h3', label);
      if (themed) {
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
      if (!themed) options.unshift(['', '미선택']);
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
      const input=element(themed ? 'textarea' : 'input');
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
        if (isValue) {
          delete active.entryText;
          updateValuePreview();
          if (key === 'subtype') {
            const clear = controls.querySelector('.plot-clear-choice');
            if (clear) clear.disabled = !input.value;
          }
        }
        if (isNeed) {
          if(key === 'target' || key === 'direction') active[key+'Source']='manual';
          updateMotivePreview();
          const clear = controls.querySelector(`[data-clear-option="${label}"]`);
          if (clear) clear.disabled = !input.value;
        }
        if(key==='name'&&currentRow()?.name!==input.value) {
          delete active.id;
          if (isValue) {
            delete active.subtype; delete active.direction;
            const field=branches.querySelector('[aria-label="세부 선택"]');
            if(field)field.value='';
            const legacyDirection=branches.querySelector('[aria-label="기존 방향"]');
            if(legacyDirection)legacyDirection.value='';
            controls.replaceChildren();
          }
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
      if (!themed || !popup.open) return;
      for (const field of diagram.querySelectorAll('textarea')) {
        field.style.height = 'auto';
        field.style.height = field.scrollHeight + 'px';
      }
    }
    function sync(){
      if(!manual&&!isStage&&(isMotive?motiveSelectionChanged:isValue?valueSelectionChanged:true))body.value=compose();
      regenerate.hidden=!manual||isStage||(isMotive&&!compose());
      fitText();
    }
    function refresh(){
      root.replaceChildren();
      branches.replaceChildren();
      if (isStage) {
        if (block.title && !themed) root.append(element('strong',block.title));
      } else {
        boxEdit(isNeed?'근본적 욕구':isWant?'구체적 목표':valueName,'name',root);
        if (isValue) {
          boxEdit('세부 선택','subtype',branches);
          boxEdit('구체 내용 (선택)','detail',branches);
          boxEdit(role==='reward'?'수혜자 (선택)':'비용 부담자 (선택)','target',branches);
          // Only surface a previous direction if one was actually saved.
          if (active.direction) boxEdit('기존 방향','direction',branches);
        } else {
          boxEdit('세부 '+(isWant?'목표':'욕구'),'subtype',branches);
          if (!isWant) {
            boxEdit('방향','direction',branches);
            boxEdit('대상','target',branches);
          }
        }
      }
      sync();
    }
    body.addEventListener('input',()=>{
      manual=true;pendingResult=null;sync();drawLinked();
      if (catalog) {
        stageAuto = !body.value;
        if (stageAuto) { stageSelected=[]; previousParts=[]; dismissDetails(); stageChanged=true; }
        drawStageMenu(); return;
      }
      if (stageData && stageAuto) { stageAuto=false; drawStageMenu(); }
    });
    function clearSelection(all=false){
      const keep=all?[]:['fulfillment','outcome','additionalCosts','additionalRewards'];
      for(const k of Object.keys(active))if(!keep.includes(k))delete active[k];
      if (isMotive) updateMotivePreview();
      else { if (isValue) updateValuePreview(); else { body.value='';manual=false; } }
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
      if(isStage)return;
      sidebar.replaceChildren();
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
          if (isValue) control.replaceChildren(plotMotiveIcons.supportingGroup(name), element('span', name));
          group.append(control);
        }
        if (isMotive) sidebar.append(group);
      }
    }
    function drawLinked(){
      linked.replaceChildren();
      linked.hidden=true;
      if(!linkedRole || !linkedBlock)return;
      const options=resultOptions(linkedRole,draft,body.value);
      if(!options.length)return;
      linked.hidden=false;
      linked.append(element('h3','보상 연결 (선택)'));
      linked.append(element('small','보상을 선택한 뒤 적용하면 보상 블록도 채워집니다. 필요하지 않으면 선택하지 않아도 됩니다.'));
      let extras=[];
      try { extras=JSON.parse(linkedBlock.plot?.additionalRewards || '[]').map(valueText).filter(Boolean); } catch {}
      for(const item of options){
        const keepChoices = !!linkedBlock.plot?.stageChoices;
        const current = linkedBlock.body || '';
        const combined = current.split(' | ').includes(item.body) ? current : [current,item.body].filter(Boolean).join(' | ');
        const result={...item,keepChoices,primaryBody:item.body,body:keepChoices ? combined : [item.body,...extras].join(' / ')};
        const selected=pendingResult?.body===result.body;
        const b=button(item.label+' · '+item.body,()=>{pendingResult=selected?null:result;drawLinked();});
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
    function storyCaseCard(c) {
      const card=caseCard('실제 작품 · 분석',c.title,c.fact,c.format,null,null);
      for(const [label,value] of [['Need',c.need],['Want',c.want],['목표 결과',c.outcome.join(' / ')],['보상',c.reward],['대가·손실',c.cost],['핵심',c.note]]) {
        const line=element('p',undefined,'plot-story-case-line');
        line.append(element('strong',label+' · '),document.createTextNode(value));
        card.append(line);
      }
      c.sources.forEach((url,i)=>{const a=element('a','출처 '+(i+1));a.href=url;a.target='_blank';a.rel='noopener noreferrer';card.append(a);});
      return card;
    }
    function drawEndingCases(){
      endingCaseList.replaceChildren();
      const candidates=(data.storyCases||[]).filter(c=>!outcomeValue||c.outcome.includes(outcomeValue));
      if(!candidates.length)endingCaseList.append(element('p','현재 선택한 결과에 연결된 확인 사례가 없습니다.'));
      else endingCaseList.append(...candidates.map(storyCaseCard));
    }
    function drawExamples(row){
      examples.replaceChildren();
      if (!themed) examples.append(element('h3', '창작 발상 사례'));
      examples.append(pickGroup('사례 종류',['전체','가상 발상','실제 작품'].map(x=>[x,x]),filter,v=>{filter=v===filter?'전체':v;drawExamples(row);}));
      if(!row){examples.append(element('p','대표 항목을 선택하세요.'));return;}
      const fake=[], real=[];
      const curated=(data.storyCases||[]).filter(c=>(c[role+'Ids']||[]).includes(row.id));
      const curatedNames=new Set(curated.map(c=>workKey(c.title)));
      if(isNeed){
        if(row.example) fake.push(caseCard('가상 발상','',row.example,row.name,null));
        if(row.sample) fake.push(caseCard('가상 발상','',row.sample.idea,[row.name,row.sample.direction,row.sample.target].filter(Boolean).join(' · '),()=>applySample(row,row.sample)));
        for(const c of NEED_CREATOR_V2.cases.filter(c=>c.id===row.id&&!curatedNames.has(workKey(c.title))))real.push(caseCard('실제 작품',c.title,c.summary,[c.sample.subtype,c.sample.direction,c.sample.target].filter(Boolean).join(' · '),()=>applySample(row,c.sample),c.url));
      }
      if(isWant){
        for(const c of data.cards.filter(c=>c.want===row.id))fake.push(caseCard('가상 발상','',c.idea+' / '+c.conflict,row.name+' · '+c.tag,null));
      }
      if(!isNeed)for(const c of works(row.id,role).filter(c=>!curatedNames.has(workKey(c.title))&&c.status==='기존' && !/작은 거인|서큐버스|마루하다카|카츠|오리지널/.test(c.title)))real.push(caseCard('실제 작품',c.title,c.summary,null,null));
      const list=[...(filter!=='실제 작품'?fake:[]),...(filter!=='가상 발상'?[...curated.map(storyCaseCard),...real]:[])];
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
      if(isStage){
        if (stageData) drawStageMenu();
        if (isEnding) {
          controls.replaceChildren();
          if (want?.body) controls.append(element('p','현재 Want · '+want.body));
          controls.append(option('목표 결과 (선택)',outcomes,outcomeValue,v=>{outcomeValue=v;endingSelectionChanged=true;paint();}));
          controls.append(element('small','목표 달성 여부는 보상·대가·손실과 별개입니다. 선택하지 않아도 됩니다.'));
          drawEndingCases();
        }
        refresh();return;
      }
      const selected = currentRow(), search = query.value.trim().toLowerCase();
      const found = menu.filter(row => search
        ? [row.name, row.info, row.id, ...(row.details || [])].join(' ').toLowerCase().includes(search)
        : row.group === category);
      const cards = pickGroup('대표 항목', found.map(row => [row.id, valueLabel(row)]), selected?.id,
        id => selectRow(menu.find(row => row.id === id)), themed);
      choices.replaceChildren();
      if (themed) choices.append(element('h3', isNeed ? '근본적 욕구' : isWant ? '구체적 목표' : '대표 ' + valueName));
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
      } else if (isValue && row?.[role+'Choices']?.length) {
        controls.append(option(role==='reward'?'세부 보상':'세부 대가·손실',row[role+'Choices'],active.subtype,v=>{
          active.subtype=v;delete active.direction;delete active.entryText;updateValuePreview();paint();
        }));
      }
      if(isWant && row && need?.body)controls.append(element('small','현재 Need · '+need.body));
      if(isValue){
        costList.replaceChildren(pickGroup(valueName+' 기록',[draft,...entries].map((e,i)=>[e,e.subtype||e.name||valueName+' '+(i+1)]),active,e=>{active=e;category=currentRow()?.group||categories[0];paint();}),button(valueName+' 추가',()=>{if(manual && !entries.length && body.value.trim())draft.entryText=body.value;active={};entries.push(active);paint();}));
        if(active!==draft)costList.append(button('이 기록 지우기',()=>{entries=entries.filter(e=>e!==active);active=draft;updateValuePreview();paint();}));
      }
      disclosure.hidden=!row;
      if(row)drawExamples(row);else examples.replaceChildren();
      refresh();drawLinked();
    }
    const name = element('input');
    name.type = 'text';
    name.value = block.title;
    query.oninput=paint;
    if(isStage){
      diagram.append(...(themed ? [] : [root]), previewBox);
      const prompt=['주인공의 일상과 현재 상황','이야기를 움직이게 하는 사건','목표를 향한 행동과 갈등','판세나 인식이 바뀌는 사건','가장 어려운 상황과 선택','결정적인 행동과 충돌','사건의 결과와 변화'][block.stageSlot]||'이 블록의 내용을 작성하세요.';
      right.append(element('p',stageData?.purpose || prompt));
      if (stageData) {
        if (catalog) {
          popup.classList.add('kw-room');
          query.placeholder = '키워드 검색';
          query.oninput = () => { dismissDetails(); filterGroup=''; drawKeywords(); right.scrollTop=0; };
          searchBox.append(query);
          header.insertBefore(searchBox,close);
          right.append(choices);
          content.append(detail);
        } else right.append(stageSummary,choices,detail,stageCases);
        content.classList.add('plot-stage-catalog');content.prepend(sidebar,right);
      } else {
        content.classList.add('plot-stage-content');content.append(right);
      }
      if(isEnding)right.append(controls,endingCases);
    } else {
      if (themed) {
        const summary = element('div', undefined, 'plot-selection-summary');
        summary.append(root, branches);
        diagram.append(summary, previewBox);
      } else {
        diagram.append(root,branches,previewBox);
      }
      right.append(...(isValue?[costList]:[]),choices,detail,controls,disclosure,...(linkedRole?[linked]:[]));
      content.append(sidebar,right);
    }
    function ask(question, negative, positive, accept, origin, preview) {
      const dialog = element('dialog', undefined, 'plot-replace-confirm');
      const title = element('h3', question);
      dialog.setAttribute('aria-label', question);
      const actions = element('footer');
      const cancel = button(negative, () => dialog.close());
      cancel.autofocus = true;
      const confirm = button(positive, () => {
        dialog.close();
        accept();
      });
      actions.append(cancel, confirm);
      dialog.append(title);
      if (preview) dialog.append(preview);
      dialog.append(actions);
      dialog.addEventListener('close', () => {
        dialog.remove();
        if (popup.open) origin.focus({preventScroll:true});
      }, {once:true});
      popup.append(dialog);
      attachDialogSwipe(dialog);
      dialog.showModal();
    }
    function resetDraft() {
      query.value='';
      if (stageData) {
        if (isValue) {
          for (const key of Object.keys(draft)) if (key !== 'outcome') delete draft[key];
          entries=[];
        }
        if (isEnding) { outcomeValue=''; endingSelectionChanged=true; }
        stageAuto=true;body.value='';filterGroup='';
        delete draft.stageChoices;
        delete draft.stageGeneratedBody;
        stageSelected=[];stageFocused=undefined;stageChange();
        return;
      }
      active=draft;clearSelection(!isValue);entries=[];
      if (isValue) { delete draft[extraKey];body.value=''; }
      filter='전체';category=categories[0];paint();
    }
    if (isNeed || isWant || stageData || isValue) {
      const reset = button('초기화', async () => {
        if (await confirmReset('이 블록의 선택과 입력 내용을 초기화할까요?')) resetDraft();
      });
      reset.classList.add('plot-reset');
      plotMotiveIcons.action(reset,'reset');
      footer.append(reset);
      if (catalog) footer.append(randomPick);
    }
    function commit(linkedResult) {
      if(isValue && !stageData){
        const extra=entries.filter(e=>Object.values(e).some(Boolean));
        if(extra.length)draft[extraKey]=JSON.stringify(extra);else delete draft[extraKey];
      }
      if (stageData) {
        if (isValue && (stageChanged || body.value !== block.body)) {
          delete draft.generatedBody;
          if (!body.value) for (const key of Object.keys(draft)) if (key !== 'outcome') delete draft[key];
        }
        if (stageChanged) {
          if (stageSelected.length) draft.stageChoices=JSON.stringify(stageSelected);
          else delete draft.stageChoices;
          if (stageAuto && body.value) draft.stageGeneratedBody=body.value;
          else delete draft.stageGeneratedBody;
        } else if (draft.stageGeneratedBody !== undefined && body.value !== block.body && body.value !== draft.stageGeneratedBody) {
          delete draft.stageGeneratedBody;
        }
      }
      if(isEnding && (endingSelectionChanged || originalEndingOutcome)) draft.outcome=outcomeValue;
      if ((isMotive || (isValue && !stageData)) && body.value === block.body) {
        if (block.plot?.generatedBody !== undefined) draft.generatedBody = block.plot.generatedBody;
      } else if(!isStage){if(manual)delete draft.generatedBody;else draft.generatedBody=body.value;}
      popup.close();
      const nextPlot = isStage ? (stageData || isEnding ? (Object.keys(draft).length ? draft : block.plot ? {} : undefined) : block.plot) : draft;
      apply(nextPlot,body.value,null,undefined,linkedResult,undefined);
    }
    function confirmApply(linkedResult) {
      const replacements = [];
      if ((isMotive || isValue || (stageData && stageChanged)) && (block.body || '').trim() && block.body !== body.value) {
        replacements.push([stageData?block.title:isNeed?'근본적 욕구':isWant?'구체적 목표':valueName, block.body, body.value]);
      }
      const existing = linkedBlock?.body?.trim();
      if (linkedResult && existing && existing !== linkedResult.body.trim()) {
        replacements.push(['보상', existing, linkedResult.body]);
      }
      if (!replacements.length) {
        commit(linkedResult);
        return;
      }
      const preview = element('div', undefined, 'plot-replace-preview');
      for (const [label, previous, next] of replacements) {
        preview.append(element('strong', label));
        for (const [caption, text, style] of [['기존',previous,'before'],['변경 후',next,'after']]) {
          const card = element('div', undefined, 'plot-compare-' + style);
          card.append(element('b', caption), element('p', text?.trim() ? text : '빈칸'));
          preview.append(card);
        }
      }
      ask('기존 문장을 변경하시겠습니까?', '취소', '변경', () => commit(linkedResult), applyButton, preview);
    }
    const applyButton = button('적용', () => {
      confirmApply(pendingResult && linkedBlock ? {id:linkedBlock.id,...pendingResult} : null);
    });
    plotMotiveIcons.action(applyButton,'apply');
    footer.append(button('취소',()=>popup.close()), applyButton);
    paint();popup.append(header,diagram,content,footer);
    const editState = () => JSON.stringify([draft, entries, body.value, name.value,outcomeValue,stageSelected]);
    const initialState = editState();
    attachDialogSwipe(popup, () => {
      if (editState() === initialState) popup.close();
      // A swipe saves this block only. Linked replacements require their own confirmation.
      else if (isMotive || isValue || (stageData && stageChanged)) confirmApply(null);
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
    const extra = plot?.additionalCosts || plot?.additionalRewards;
    if (!extra) return plot?.subtype || plot?.name;
    try { return [plot.subtype||plot.name,...JSON.parse(extra).map(entry=>entry.subtype||entry.name)].filter(Boolean).join(' · '); }
    catch { return plot.subtype||plot.name; }
  }
  return {roles,colors,editor,evidence,costSummary,displayBody,displayTitle,endingOutcome,resultOptions,motiveGroups,randomChoice};
})();
