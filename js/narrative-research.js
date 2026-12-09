'use strict';

const narrativeFormulaFilters = { query: '', group: '' };

function enableBlueprintReferenceCard(card) {
  card.classList.add('blueprint-reference-card');
  let press;
  let dragged = false;
  function hasSelection() {
    const selection = window.getSelection();
    return selection && !selection.isCollapsed && selection.getRangeAt(0).intersectsNode(card);
  }
  card.addEventListener('pointerdown', event => {
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, selecting: hasSelection() };
    dragged = false;
  });
  card.addEventListener('pointermove', event => {
    if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) dragged = true;
  });
  card.addEventListener('pointercancel', () => { dragged = true; });
  card.addEventListener('click', event => {
    if (event.target.closest('details') !== card || dragged || press?.selecting || event.defaultPrevented || hasSelection() ||
      event.target.closest('summary, a, button, input, textarea, select, [contenteditable], [role="button"]')) return;
    card.open = !card.open;
  });
  return card;
}

function appendNarrativeMarkdown(parent, text, element) {
  function inline(node, text) {
    for (const [index, chunk] of text.split(/\*\*([^*]+)\*\*/).entries()) {
      if (chunk) node.append(index % 2 ? element('strong', chunk) : chunk);
    }
    return node;
  }

  const lines = text.split('\n');
  for (let i = 0; i < lines.length;) {
    const line = lines[i++].trim();
    if (!line || line === '---') continue;
    if (line.startsWith('|') && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i] ?? '')) {
      i++;
      const table = element('table');
      const head = table.createTHead().insertRow();
      const rows = table.createTBody();
      const cells = row => row.trim().slice(1, -1).split('|').map(value => value.trim());
      for (const cell of cells(line)) {
        const heading = inline(element('th'), cell);
        heading.scope = 'col';
        head.append(heading);
      }
      while (lines[i]?.trim().startsWith('|')) {
        const row = rows.insertRow();
        for (const cell of cells(lines[i++])) inline(row.insertCell(), cell);
      }
      const scroll = element('div', undefined, 'blueprint-research-table');
      scroll.append(table);
      parent.append(scroll);
    } else if (line.startsWith('- ')) {
      const list = element('ul');
      list.append(inline(element('li'), line.slice(2)));
      while (lines[i]?.trim().startsWith('- ')) list.append(inline(element('li'), lines[i++].trim().slice(2)));
      parent.append(list);
    } else {
      parent.append(inline(element('p'), line));
    }
  }
}


function renderNarrativeResearch(view, page, stageNumber, ui) {
  const { element, button, go, openStage, copy } = ui;
  const title = {
    research: '18단계 서사 구조', 'research-stages': '18단계 서사 구조',
    'research-formulas': '창작 설계 공식', 'research-compass': '창작 나침반',
    'research-plan': '사전 설정', 'research-overview': '전체 작성 내용', 'research-saves': '18단계 보관함'
  };
  const root = element('section', undefined, 'blueprint-research');
  view.append(root);
  if (page === 'research') {
    root.append(element('h2', title[page]),
      element('p', '필요한 단계와 공식을 골라 이야기를 설계하세요.'),
      button(title['research-stages'], () => go('research-stages')),
      button(title['research-formulas'], () => go('research-formulas')),
      button(title['research-compass'], () => go('research-compass')));
    return;
  }

  root.append(element('p', '자료를 불러오는 중입니다.', 'blueprint-muted'));
  loadNarrativeResearch().then(data => {
    if (!root.isConnected) return;
    root.replaceChildren();
    if (page !== 'research-stage') root.append(element('h2', title[page]));

    const appendMarkdown = (parent, text) => appendNarrativeMarkdown(parent, text, element);

    function disclosure(label, text) {
      const details = element('details', undefined, 'blueprint-principle');
      const content = element('div', undefined, 'blueprint-research-content');
      details.append(element('summary', label), content);
      if (text) appendMarkdown(content, text);
      return { details, content };
    }

    const stageName = stage => stage.number + ' — ' + stage.name;
    if (['research-stages', 'research-plan', 'research-overview', 'research-saves'].includes(page)) {
      narrativeWorkbench.render(root, page, null, data, { ...ui, disclosure });
    }

    if (page === 'research-stage') {
      const order = narrativeWorkbench.order(data);
      const selected = order.find(instance => instance.id === ui.instanceId)
        ?? order.find(instance => instance.number === stageNumber);
      const index = order.indexOf(selected);
      let model;
      function renderStage(instance) {
        const stage = data.stages.find(stage => stage.number === instance.number);
        const section = element('section', undefined, 'blueprint-step');
        section.id = 'blueprint-step-' + instance.id;
        const heading = element('h3', stageName(stage) + (instance.repeat ? ' · 반복 ' + instance.repeat : ''));
        heading.tabIndex = -1;
        const intro = element('header', undefined, 'blueprint-step-intro');
        const description = element('div', undefined, 'blueprint-question');
        appendMarkdown(description, stage.core);
        intro.append(heading, element('span', '', 'blueprint-range blueprint-muted'), description);
        section.append(intro);
        const current = narrativeWorkbench.render(section, page, instance.id, data, {
          ...ui, disclosure, onProgress: () => model?.updateChrome()
        });
        if (instance.id === selected.id) model = current;
        const labels = ['창작용 키워드', '극적 재미 공식', '대표 전개 패턴', '창작 유도 질문',
          '빈칸형 창작 설계 공식', '작품 분석 사례', '핵심 연구 발견'];
        const reference = element('section', undefined, 'blueprint-examples blueprint-research-results');
        reference.dataset.researchExamples = instance.id;
        reference.hidden = !ui.examplesVisible(ui.expanded ? selected.id : instance.id);
        reference.append(element('h4', '단계별 발상 지원'));
        for (const source of stage.sections) {
          const category = /^[A-G]\. /.test(source.title) ? labels[source.title.charCodeAt(0) - 65] : source.title;
          const help = disclosure(category, category === '창작용 키워드' ? '' : source.text);
          if (category === '작품 분석 사례') help.content.classList.add('blueprint-research-cases');
          if (category === '창작용 키워드') {
            for (const line of source.text.split('\n')) {
              if (!line.trim()) continue;
              const item = line.match(/^- ([^:]+):\s*(.*)$/);
              if (item) help.content.append(ui.renderExampleGroup(item[1], 'blueprint-idea-tags',
                item[2].split(' · ').map(tag => element('li', tag))));
              else appendMarkdown(help.content, line);
            }
          }
          reference.append(enableBlueprintReferenceCard(help.details));
        }
        section.append(reference);
        root.append(section);
      }
      (ui.expanded ? order : [selected]).forEach(renderStage);
      ui.mountResearchEditor(model);
      const navigation = element('nav', undefined, 'blueprint-row blueprint-research-neighbors');
      navigation.setAttribute('aria-label', '인접 단계');
      for (const [offset, label] of [[-1, '이전 단계'], [1, '다음 단계']]) {
        const target = order[index + offset];
        const targetName = target && data.stages.find(stage => stage.number === target.number).name;
        const control = button(target ? label + ' · ' + targetName : label, () => openStage(target.number, target.id));
        control.disabled = !target;
        navigation.append(control);
      }
      root.append(navigation);
    }

    if (page === 'research-formulas') {
      const search = element('input', undefined, 'blueprint-research-search');
      search.type = 'search';
      search.placeholder = '공식 이름 또는 내용';
      search.setAttribute('aria-label', '공식 검색');
      const group = element('select');
      group.setAttribute('aria-label', '공식 분류');
      const labels = {
        representative: '정예화 대표 공식', early: '초기 수집 후보', additional: '추가 변주·확장 후보'
      };
      for (const [value, name] of [['', '모든 공식'], ...Object.entries(labels)]) {
        const option = element('option', name);
        option.value = value;
        group.append(option);
      }
      search.value = narrativeFormulaFilters.query;
      group.value = narrativeFormulaFilters.group;
      const controls = element('div', undefined, 'blueprint-row blueprint-research-filters');
      const count = element('p', undefined, 'blueprint-muted');
      count.setAttribute('role', 'status');
      const results = element('div', undefined, 'blueprint-research-results');
      controls.append(search, group);
      root.append(controls, count, results);

      function filter() {
        narrativeFormulaFilters.query = search.value;
        narrativeFormulaFilters.group = group.value;
        const query = search.value.normalize('NFC').toLocaleLowerCase('ko').trim();
        const matches = data.formulas.filter(formula => (!group.value || formula.group === group.value) &&
          (formula.name + ' ' + formula.sentence + ' ' + formula.note).normalize('NFC').toLocaleLowerCase('ko').includes(query));
        count.textContent = matches.length ? matches.length + '개 공식 기록' : '검색 결과가 없습니다.';
        results.replaceChildren();
        for (const [key, label] of Object.entries(labels)) {
          const entries = matches.filter(formula => formula.group === key);
          if (!entries.length) continue;
          results.append(element('h3', label));
          for (const formula of entries) {
            const { details, content } = disclosure(formula.name);
            const linked = data.stages.filter(stage => formula.stages.includes(stage.number));
            const sentence = element('blockquote', formula.sentence);
            content.append(element('p', formula.source, 'blueprint-muted'), sentence);
            if (formula.note) content.append(element('h4', '창작 가치와 연구 메모'), element('p', formula.note));
            if (linked.length) {
              content.append(element('p', formula.group === 'additional' ? '관련 단계 후보' : '관련 서사 단계'));
              const links = element('div', undefined, 'blueprint-row');
              for (const stage of linked) links.append(button(stageName(stage), () => openStage(stage.number)));
              content.append(links);
              if (formula.group !== 'additional') {
                const guidance = disclosure('활용 참고 · 관련 단계의 핵심 기능', linked[0].core);
                content.append(guidance.details);
              }
            } else {
              content.append(element('p', '자료에 연결 단계가 명시되어 있지 않습니다.', 'blueprint-muted'));
            }
            content.append(button('빈칸 문장 복사', () => copy(formula.sentence,
              '클립보드에 복사되었습니다.', '복사할 빈칸 문장')));
            results.append(details);
          }
        }
      }
      search.addEventListener('input', filter);
      group.addEventListener('change', filter);
      filter();
    }

    if (page === 'research-compass') {
      for (const section of data.compass) root.append(disclosure(section.title, section.text).details);
      const principles = disclosure('핵심 창작 원리 · 단계별 연구 발견');
      principles.content.append(element('p', '실전 데이터 DB의 단계별 연구 발견입니다. 인수인계에 언급된 종합 분석의 핵심 원리 10개 원문은 이번 자료에 포함되지 않았습니다.'));
      for (const stage of data.stages) {
        const findings = stage.sections.find(section => section.title.startsWith('G. '));
        principles.content.append(disclosure(stageName(stage), findings.text).details);
      }
      root.append(principles.details);
      const sources = disclosure('첨부 연구 자료');
      for (const [name, file] of [['창작용 실전 데이터 DB', '01-creative-data.md'], ['연구 인수인계 및 앱 적용 지침', '03-research-handoff.md']]) {
        const link = element('a', name);
        link.href = 'docs/narrative-research/' + file;
        link.download = '';
        sources.content.append(link);
      }
      root.append(sources.details);
    }
  }).catch(() => {
    if (!root.isConnected) return;
    root.replaceChildren(element('p', '연구 자료를 불러오지 못했습니다.'),
      button('다시 시도', () => go(page)));
  });
}
