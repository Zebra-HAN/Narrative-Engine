'use strict';

const funDesign = (() => {
  const storageKey = 'narrative_fun_design_draft_v1';
  const tabs = ['실전 설계', '발상법', '재미 설계', '핵심 원리', '작품 사례'];
  const attractions = ['사건', '인물', '관계', '세계', '표현'];
  const fields = [
    ['experienceText', '핵심 독자 경험 직접 입력'], ['methodText', '창작 발상법 직접 입력'],
    ['attractionText', '매력의 중심 직접 입력'], ['idea', '작품의 핵심 발상'],
    ['scene', '가장 보여주고 싶은 장면'], ['growthText', '재미의 발전 직접 입력'],
    ['payoffText', '재미의 실현 직접 입력']
  ];
  let draft;

  function readDraft() {
    try {
      const record = JSON.parse(localStorage.getItem(storageKey));
      if (record?.format === 'narrative-fun-design' && record.version === 1 && record.values && typeof record.values === 'object') return record.values;
    } catch {
      // An inaccessible or unreadable draft can still be edited in memory.
    }
    return {};
  }

  function mount(view, ui) {
    const { element, button } = ui;
    draft ??= readDraft();
    const root = element('section', undefined, 'fun-design');
    view.append(root);
    FUN_DESIGN.load().then(data => {
      if (root.isConnected) render(root, data, ui);
    }).catch(() => {
      if (root.isConnected) root.append(button('연구 자료 다시 불러오기', () => {
        root.remove();
        mount(view, ui);
      }, 'fun-action'));
    });
    root.setAttribute('aria-label', '재미의 설계');
  }

  function render(root, data, { element, button, icon, copy, tell }) {
    const tablist = element('div', undefined, 'fun-tabs');
    tablist.setAttribute('role', 'tablist');
    tablist.setAttribute('aria-label', '재미의 설계 메뉴');
    const panel = element('section', undefined, 'fun-panel');
    panel.id = 'fun-tab-panel';
    panel.setAttribute('role', 'tabpanel');
    panel.tabIndex = 0;
    const views = [design, methods, experiences, principles, works];
    const controls = tabs.map((name, index) => {
      const control = button(name, () => openTab(index));
      control.id = 'fun-tab-' + index;
      control.setAttribute('role', 'tab');
      control.setAttribute('aria-controls', panel.id);
      return control;
    });
    tablist.append(...controls);
    root.append(tablist, panel);

    function openTab(index, focus = false) {
      controls.forEach((control, position) => {
        control.setAttribute('aria-selected', String(position === index));
        control.tabIndex = position === index ? 0 : -1;
      });
      panel.setAttribute('aria-labelledby', controls[index].id);
      panel.replaceChildren();
      views[index]();
      root.closest('#blueprint-body').scrollTop = 0;
      if (focus) controls[index].focus({ preventScroll: true });
    }
    tablist.addEventListener('keydown', event => {
      const current = controls.indexOf(event.target);
      if (current < 0) return;
      const next = { ArrowLeft: (current + 4) % 5, ArrowRight: (current + 1) % 5, Home: 0, End: 4 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      openTab(next, true);
    });

    function save(message) {
      try {
        localStorage.setItem(storageKey, JSON.stringify({ format: 'narrative-fun-design', version: 1,
          updatedAt: new Date().toISOString(), values: draft }));
        if (message) tell(message);
      } catch {
        tell('재미 설계를 저장하지 못했습니다. 입력 내용은 이 탭에 남아 있습니다.', true);
      }
    }

    function group(label, options, key) {
      const list = element('div', undefined, 'fun-chips');
      list.setAttribute('role', 'group');
      list.setAttribute('aria-label', label);
      const previous = draft[key];
      for (const value of options) {
        const control = button(value, () => {
          draft[key] = draft[key] === value ? '' : value;
          for (const chip of list.children) chip.setAttribute('aria-pressed', String(chip.textContent === draft[key]));
          save();
        }, 'fun-choice');
        control.setAttribute('aria-pressed', String(previous === value));
        list.append(control);
      }
      return list;
    }

    function design() {
      const byField = Object.fromEntries(fields);
      function field(key) {
        const label = element('label', byField[key]);
        const input = element('textarea');
        input.rows = 2;
        input.value = typeof draft[key] === 'string' ? draft[key] : '';
        input.addEventListener('input', () => { draft[key] = input.value; save(); });
        label.append(input);
        return label;
      }
      const instructions = element('details', undefined, 'fun-fold');
      instructions.append(element('summary', '실전 설계 질문과 1장 기획서'), prose(data.sections[0]));
      const form = element('div', undefined, 'fun-design-form');
      const functions = data.developments.map(([name]) => name);
      const sections = [
        ['핵심 독자 경험', 'experience', data.experiences.map(record => record.title), 'experienceText'],
        ['창작 발상법', 'method', data.methods.map(record => record.title), 'methodText'],
        ['매력의 중심', 'attraction', attractions, 'attractionText'],
        ['재미의 발전', 'growth', functions.slice(0, 3), 'growthText'],
        ['재미의 실현', 'payoff', functions.slice(3), 'payoffText']
      ];
      function entry([title, key, options, input]) {
        const section = element('section', undefined, 'fun-paper');
        section.append(element('h3', title), group(title, options, key), field(input));
        return section;
      }
      const scene = element('section', undefined, 'fun-paper fun-writing');
      scene.append(field('idea'), field('scene'));
      form.append(...sections.slice(0, 3).map(entry), scene, ...sections.slice(3).map(entry));
      const tools = element('div', undefined, 'fun-tools');
      const copyButton = button('설계 내용 복사', () => {
        const labels = { experience: '핵심 독자 경험', method: '창작 발상법', attraction: '매력의 중심',
          growth: '재미의 발전', payoff: '재미의 실현' };
        const values = { ...labels, ...byField };
        const lines = Object.entries(values).filter(([key]) => typeof draft[key] === 'string' && draft[key].trim())
          .map(([key, label]) => '## ' + label + '\n' + draft[key].trim());
        copy(['# 재미의 설계', ...lines].join('\n\n'), '재미 설계 내용을 복사했습니다.', '복사할 재미 설계');
      }, 'fun-action');
      const saveButton = button('저장', () => save('재미 설계를 저장했습니다.'), 'fun-action');
      copyButton.prepend(icon('clipboard'));
      saveButton.prepend(icon('save'));
      tools.append(copyButton, saveButton);
      panel.append(tools, instructions, form);
    }

    function fieldsPanel(title, entries) {
      const detail = element('article', undefined, 'fun-paper fun-detail');
      detail.append(element('h3', title));
      for (const [label, value] of entries.filter(([, value]) => value)) {
        detail.append(element('h4', label), element('p', value));
      }
      return detail;
    }

    function cards(entries, columns, show) {
      const grid = element('div', undefined, 'fun-cards fun-columns-' + columns);
      const spot = element('div', undefined, 'fun-card-detail');
      panel.append(grid, spot);
      const choices = entries.map(record => {
        const control = button(record.title, () => {
          for (const choice of choices) choice.setAttribute('aria-pressed', String(choice === control));
          spot.replaceChildren(show(record));
          spot.scrollIntoView({ block: 'start' });
        }, 'fun-choice');
        control.setAttribute('aria-pressed', 'false');
        if (record.icon) control.prepend(icon(record.icon));
        return control;
      });
      grid.append(...choices);
    }

    function applyChoice(key, record, label) {
      return button(label, () => {
        draft[key] = record.title;
        save();
        openTab(0, true);
      }, 'fun-action');
    }

    function methods() {
      cards(data.methods, 2, record => {
        const detail = fieldsPanel(record.title, [
          ['정의', record.definition], ['핵심 원리', record.principle], ['발상 질문', record.question],
          ['대표 작품 사례', record.example], ['구체적인 적용 방법', record.practice], ['잘못된 적용 및 주의점', record.caution]
        ]);
        detail.append(applyChoice('method', record, '실전 설계에 반영'));
        return detail;
      });
      fold('발상 비교 훈련과 연구 근거', data.sections[2]);
    }

    function experiences() {
      cards(data.experiences, 3, record => {
        const example = data.works.find(work => work.title.replace(/ \[\d+\]$/, '') === record.example);
        const excerpt = [example?.method, example?.experience, example?.analysis].filter(Boolean).join(' → ');
        const detail = fieldsPanel(record.title, [
          ['정의', record.definition], ['대표적 발생 조건', record.condition],
          ['구체적인 장면 설계 방법', record.practice],
          [example?.original ? '오리지널 설계 예시 · 독자 반응 미검증' : '작품 적용 사례 · 연구 해석', record.example + ' — ' + excerpt],
          ['실수하기 쉬운 점', record.caution]
        ]);
        detail.append(applyChoice('experience', record, '핵심 독자 경험으로 선택'));
        return detail;
      });
      fold('정보 제시 순서와 경험의 구분', data.sections[3]);
    }

    function principles() {
      for (const [index, record] of data.principles.entries()) {
        const item = element('details', undefined, 'fun-fold fun-principle');
        item.open = index === 0;
        item.append(element('summary', record.title));
        const detail = fieldsPanel(record.definition, [
          ['창작 방법', record.practice], ['실패 가능성', record.caution], ['점검 질문', record.question]
        ]);
        item.append(detail);
        panel.append(item);
      }
      fold('재미를 발전시키는 5가지 설계 방법', data.sections[5]);
      fold('인물·관계·세계·사건·표현의 매력', data.sections[4]);
      fold('현대성·대중성·참신함의 설계 기준', data.sections[6]);
      fold('작품 품질 점검 및 실전 창작 지침', [data.sections[7], data.sections[10]].join('\n\n'));
      fold('개념 경계와 근거의 범위', data.sections[1].split('### 개념 경계')[1]);
      fold('연구 출처', data.sections[12]);
      const references = element('a', '연구 원문과 출처 · V1.0', 'fun-source');
      references.href = FUN_DESIGN.source;
      references.target = '_blank';
      references.rel = 'noopener';
      panel.append(references);
    }

    function works() {
      const groups = [
        ['완결 작품 분석', data.works.filter(work => !work.original), data.sections[8].split('\n\n')[0]],
        ['오리지널 창작 설계 예시', data.works.filter(work => work.original), data.sections[9].split('\n\n')[0]]
      ];
      for (const [title, entries, context] of groups) {
        panel.append(element('h3', title), element('p', context, 'fun-context'));
        cards(entries, 2, record => fieldsPanel(record.title, [
          ['익숙한 출발점', record.premise], ['핵심 창작 방식', record.method],
          ['가능한 재미·독자 경험', record.experience], ['발상 → 장면 → 결과', record.analysis]
        ]));
      }
      fold('오리지널 설계 원본과 A/B 비교', data.sections[9]);
    }

    function fold(title, content) {
      const detail = element('details', undefined, 'fun-fold');
      detail.append(element('summary', title), prose(content));
      panel.append(detail);
    }

    function prose(content) {
      const article = element('div', undefined, 'fun-paper fun-research');
      for (const block of content.trim().split(/\n\n+/)) {
        const lines = block.split('\n');
        if (lines[0].startsWith('|') && lines[1]?.startsWith('|---')) {
          const rows = lines.map(line => line.trim().slice(1, -1).split('|').map(cell => cell.trim()));
          const entries = element('dl');
          for (const [name, ...cells] of rows.slice(2)) {
            entries.append(element('dt', name), element('dd', cells.join(' · ')));
          }
          article.append(entries);
        } else {
          for (const line of lines) {
            const heading = line.startsWith('### ');
            const paragraph = element(heading ? 'h4' : 'p');
          const text = (heading ? line.slice(4) : line).replaceAll('**', '');
          for (const part of text.split(/(https:\/\/[^\s]+)/g)) {
            if (part.startsWith('https://')) {
              const link = element('a', part);
              link.href = part;
              link.target = '_blank';
              link.rel = 'noopener';
              paragraph.append(link);
            } else paragraph.append(part);
          }
          article.append(paragraph);
          }
        }
      }
      return article;
    }

    openTab(3);
  }

  return { mount };
})();
