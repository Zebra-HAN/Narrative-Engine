'use strict';

const narrativeWorkbench = (() => {
  const storageKey = 'narrative_workbench_v1';
  let state;
  let stageSettingsOpen = false;

  const id = () => globalThis.crypto?.randomUUID?.() ?? Date.now() + '-' + Math.random().toString(36).slice(2);
  const list = Object.values;
  const setupFields = [['concept', '핵심 발상'], ['cast', '주요 인물'], ['destination', '원하는 도달점']];
  const engines = ['갈등', '탐구', '관계', '경험', '소동'];

  function newProject(data) {
    return {
      id: id(), title: '', setup: {}, engines: [],
      order: data.stages.map(stage => ({ id: stage.number, number: stage.number, items: {} }))
    };
  }

  function open(data) {
    if (!state) {
      const raw = localStorage.getItem(storageKey);
      state = raw ? JSON.parse(raw) : { active: null, drafts: {}, saved: {} };
      if (!state.drafts || !state.saved) { state = undefined; throw new Error('설계도 데이터를 읽을 수 없습니다.'); }
    }
    if (!state.active) {
      const project = newProject(data);
      state.active = project.id;
      state.drafts[project.id] = project;
    }
    return state.drafts[state.active];
  }

  function persist(tell) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      return true;
    } catch {
      tell('기기에 저장하지 못했습니다. 현재 화면에서 내용을 복사할 수 있습니다.', true);
      return false;
    }
  }

  function render(root, page, selectedInstance, data, ui) {
    const { element, button, go, openStage, copy, tell, disclosure } = ui;
    const project = open(data);
    const stageTitle = number => data.stages.find(stage => stage.number === number).name;
    const stageLabel = instance => instance.number + ' — ' + stageTitle(instance.number)
      + (instance.id === instance.number ? '' : ' · 반복 ' + instance.repeat);
    const nameOf = project => project.title.trim() || '제목 없는 설계도';
    const controls = (...children) => {
      const node = element('div', undefined, 'blueprint-row');
      node.append(...children);
      return node;
    };
    const answerField = (label, input, value, onInput) => {
      const wrapper = element('label', undefined, 'narrative-writing-field');
      input.value = value ?? '';
      input.addEventListener('input', () => onInput(input.value));
      wrapper.append(element('span', label), input);
      return wrapper;
    };
    const autosave = () => persist(tell);
    const redraw = () => {
      const scroller = root.closest('#blueprint-body');
      const position = scroller.scrollTop;
      go(page);
      requestAnimationFrame(() => {
        if (scroller.closest('main').dataset.page === page) scroller.scrollTop = position;
      });
    };
    const persistAndRedraw = () => { autosave(); redraw(); };
    const config = instance => data.writing[instance.number];
    const resolve = instanceId => project.order.find(instance => instance.id === instanceId);
    const snapshot = () => {
      const values = new Map(setupFields.map(([key, label]) => ['setup:' + key, { label, text: project.setup[key] ?? '' }]));
      values.set('setup:engines', { label: '전개 동력', text: project.engines.join(' · ') });
      for (const instance of project.order) {
        for (const field of config(instance).items) {
          const item = instance.items[field.id];
          values.set(instance.id + ':' + field.id, {
            label: stageLabel(instance) + ' · ' + field.output,
            text: !instance.omitted && !item?.omitted ? item?.answer ?? '' : ''
          });
        }
      }
      return values;
    };

    function saveProject() {
      const previous = state.saved[project.id];
      state.saved[project.id] = { project: structuredClone(project), savedAt: new Date().toISOString() };
      if (persist(tell)) tell('18단계 보관함에 저장되었습니다.');
      else if (previous) state.saved[project.id] = previous;
      else delete state.saved[project.id];
    }

    function writePlan() {
      const form = element('div', undefined, 'narrative-writing-card');
      form.append(answerField('작품 제목', element('input'), project.title, value => { project.title = value; autosave(); }));
      for (const [key, label] of setupFields) {
        form.append(answerField(label, element('textarea'), project.setup[key], value => { project.setup[key] = value; autosave(); }));
      }
      const checks = element('fieldset', undefined, 'narrative-writing-engines');
      checks.append(element('legend', '전개 동력'));
      for (const engine of engines) {
        const check = element('input');
        check.type = 'checkbox';
        check.checked = project.engines.includes(engine);
        check.addEventListener('change', () => {
          project.engines = engines.filter(value => value === engine ? check.checked : project.engines.includes(value));
          autosave();
        });
        const label = element('label');
        label.append(check, engine);
        checks.append(label);
      }
      form.append(checks);
      root.append(form);
    }

    function progressFor(instances) {
      const slots = instances.filter(instance => !instance.omitted)
        .flatMap(instance => config(instance).items.map(field => instance.items[field.id]).filter(item => !item?.omitted));
      const completed = slots.filter(item => item?.answer?.trim()).length;
      return { completed, total: slots.length, percent: slots.length ? Math.round(completed / slots.length * 100) : 0 };
    }

    function stageList() {
      const { completed, total } = progressFor(project.order);
      root.append(element('p', nameOf(project) + ' · 등록 ' + completed + '/' + total,
        'blueprint-muted'), controls(button('사전 설정', () => go('research-plan')),
        button('전체 작성 내용', () => go('research-overview')), button('18단계 보관함', () => go('research-saves')),
        button('보관함에 저장', saveProject)));
      const grid = element('div', undefined, 'blueprint-research-stages');
      for (const instance of project.order) {
        grid.append(button(stageLabel(instance) + (instance.omitted ? ' · 생략' : ''),
          () => openStage(instance.number, instance.id)));
      }
      root.append(grid);
      const settings = disclosure('단계 순서와 반복');
      settings.details.open = stageSettingsOpen;
      settings.details.addEventListener('toggle', () => { stageSettingsOpen = settings.details.open; });
      for (const [index, instance] of project.order.entries()) {
        const line = element('div', undefined, 'narrative-writing-card');
        line.append(element('strong', stageLabel(instance)));
        function move(offset) {
          const destination = index + offset;
          [project.order[index], project.order[destination]] = [project.order[destination], project.order[index]];
          persistAndRedraw();
        }
        const earlier = button('앞으로', () => move(-1));
        const later = button('뒤로', () => move(1));
        earlier.disabled = index === 0;
        later.disabled = index === project.order.length - 1;
        line.append(controls(earlier, later, button('반복 추가', () => {
          const repeat = 1 + project.order.filter(stage => stage.number === instance.number).length;
          project.order.splice(index + 1, 0, { id: id(), number: instance.number, repeat, items: {} });
          persistAndRedraw();
        })));
        settings.content.append(line);
      }
      root.append(settings.details);
    }

    function readTransfer(raw) {
      const envelope = JSON.parse(raw);
      const incoming = envelope?.project;
      const record = value => value && typeof value === 'object' && !Array.isArray(value);
      const texts = value => record(value) && Object.values(value).every(text => typeof text === 'string');
      if (envelope?.format !== 'narrative-workbench' || envelope.version !== 1 || !record(incoming) ||
        typeof incoming.title !== 'string' || !texts(incoming.setup) ||
        !Array.isArray(incoming.engines) || !incoming.engines.every(engine => engines.includes(engine)) ||
        (incoming.memo !== undefined && typeof incoming.memo !== 'string') ||
        (incoming.defaultMode !== undefined && !['free', 'formula'].includes(incoming.defaultMode)) ||
        !Array.isArray(incoming.order)) throw new Error('invalid');

      const seen = new Set();
      for (const stage of incoming.order) {
        if (!stage || typeof stage.id !== 'string' || !/^[a-z0-9-]+$/i.test(stage.id) ||
          typeof stage.number !== 'string' || !Object.hasOwn(data.writing, stage.number) ||
          seen.has(stage.id) || !record(stage.items) ||
          (stage.repeat !== undefined && (!Number.isSafeInteger(stage.repeat) || stage.repeat < 2)) ||
          (stage.omitted !== undefined && typeof stage.omitted !== 'boolean')) throw new Error('invalid');
        seen.add(stage.id);
        const spec = config(stage);
        for (const [fieldId, item] of Object.entries(stage.items)) {
          if (!spec.items.some(field => field.id === fieldId) || !record(item) ||
            !['free', 'formula'].includes(item.mode) || !Number.isSafeInteger(item.formula) ||
            !spec.formulas[item.formula] || typeof item.draft !== 'string' || typeof item.answer !== 'string' ||
            !texts(item.refs) || !record(item.blanks) ||
            (item.omitted !== undefined && typeof item.omitted !== 'boolean')) throw new Error('invalid');
          for (const [index, blanks] of Object.entries(item.blanks)) {
            const formula = /^\d+$/.test(index) ? spec.formulas[Number(index)] : undefined;
            if (!formula || !Array.isArray(blanks) || blanks.length !== formula.parts.length - 1 ||
              !blanks.every(blank => typeof blank === 'string')) throw new Error('invalid');
          }
        }
      }
      if (!data.stages.every(stage => incoming.order.some(item => item.id === stage.number && item.number === stage.number)) ||
        (incoming.pages !== undefined && (!record(incoming.pages) || !Object.entries(incoming.pages).every(([key, pages]) =>
          seen.has(key) && Number.isSafeInteger(pages) && pages >= 0 && pages <= 99999)))) throw new Error('invalid');
      if (incoming.curve !== undefined && !narrativeCurve.isValid(incoming.curve, seen)) throw new Error('invalid');
      return incoming;
    }

    function archive(target = root, close = () => {}) {
      target.append(button('새 설계도 만들기', () => {
        const next = newProject(data);
        state.active = next.id;
        state.drafts[next.id] = next;
        autosave();
        close();
        go('research-stages');
      }));
      const transfer = disclosure('다른 기기 데이터 불러오기');
      const input = element('textarea');
      input.rows = 4;
      const message = element('p', '', 'blueprint-muted');
      message.setAttribute('role', 'status');
      transfer.content.append(answerField('복사한 설계도 데이터', input, '', () => {}),
        button('새 설계도로 불러오기', () => {
          let incoming;
          try { incoming = readTransfer(input.value); } catch {
            message.textContent = '18단계 설계도 데이터를 확인해 주세요.';
            return;
          }
          const previous = state.active;
          incoming.id = id();
          state.active = incoming.id;
          state.drafts[incoming.id] = incoming;
          state.saved[incoming.id] = { project: structuredClone(incoming), savedAt: new Date().toISOString() };
          if (!persist(tell)) {
            delete state.saved[incoming.id];
            delete state.drafts[incoming.id];
            state.active = previous;
            return;
          }
          close();
          go('research-stages');
        }), message);
      target.append(transfer.details);
      for (const draft of list(state.drafts)) {
        const saved = state.saved[draft.id];
        const card = element('section', undefined, 'narrative-writing-card');
        card.append(element('h3', nameOf(draft)), element('p',
          saved ? '보관함 저장본 있음' : '임시 작성본', 'blueprint-muted'));
        const resume = button('이어서 작성', () => {
          state.active = draft.id;
          autosave();
          close();
        go('research-stages');
        });
        card.append(controls(resume));
        if (saved) card.lastElementChild.append(button('저장본 불러오기', async () => {
          if (JSON.stringify(draft) !== JSON.stringify(saved.project)
            && !await ui.confirmAction('이 설계도의 임시 작성본을 저장본으로 바꾸시겠습니까?')) return;
          const active = state.active;
          state.active = draft.id;
          state.drafts[draft.id] = structuredClone(saved.project);
          if (persist(tell)) { close(); go('research-stages'); }
          else {
            state.active = active;
            state.drafts[draft.id] = draft;
          }
        }));
        target.append(card);
      }
    }

    function overview(target = root, openItem) {
      const popup = !!openItem;
      target.append(element('p', '생략하지 않은 항목의 등록 답변을 단계 순서대로 표시합니다.', 'blueprint-muted'));
      const lines = ['# ' + nameOf(project).replace(/\r?\n/g, ' '), '', '## 사전 설정'];
      const setup = snapshot();
      for (const [key, label] of [...setupFields, ['engines', '전개 동력']]) {
        const value = setup.get('setup:' + key).text;
        if (!value) continue;
        target.append(element('h3', label), element('p', value, popup ? 'blueprint-reader-text blueprint-reader-wide' : 'narrative-writing-answer'));
        lines.push('', '### ' + label, '', value);
      }
      for (const instance of project.order) {
        if (instance.omitted) continue;
        const entries = config(instance).items.filter(field => setup.get(instance.id + ':' + field.id).text);
        if (!entries.length) continue;
        target.append(element('h3', stageLabel(instance)));
        lines.push('', '## ' + stageLabel(instance));
        for (const field of entries) {
          const value = setup.get(instance.id + ':' + field.id).text;
          const card = popup ? button('', () => openItem(instance, field), 'blueprint-reader-item')
            : element('div', undefined, 'narrative-writing-card');
          card.append(element(popup ? 'strong' : 'h4', field.title), element(popup ? 'span' : 'p', value, popup ? 'blueprint-reader-text' : 'narrative-writing-answer'));
          target.append(card);
          lines.push('', '### ' + field.title, '', value);
        }
      }
      if (project.memo?.trim()) {
        target.append(element('h3', '메모'), element('p', project.memo, popup ? 'blueprint-reader-text blueprint-reader-wide' : 'narrative-writing-answer'));
        lines.push('', '## 메모', '', project.memo);
      }
      const review = disclosure('최종 검토', data.review.map(question => '- ' + question).join('\n'));
      const actions = controls(button('마크다운 복사', () => copy(lines.join('\n') + '\n')), button('MD 다운로드', () => {
        const url = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/markdown;charset=utf-8' }));
        const link = element('a');
        link.href = url;
        link.download = nameOf(project).replace(/[\\/:*?"<>|]/g, '_') + '.md';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }));
      if (popup) {
        for (const node of target.children) {
          if (!node.classList.contains('blueprint-reader-item')) node.classList.add('blueprint-reader-wide');
        }
        actions.classList.add('blueprint-reader-wide');
        review.details.classList.add('blueprint-reader-wide');
        target.append(actions);
      } else target.prepend(actions);
      target.append(review.details);
      return lines.join('\n') + '\n';
    }

    if (page === 'research-stages') stageList();
    if (page === 'research-plan') writePlan();
    if (page === 'research-saves') archive();
    if (page === 'research-overview') overview();
    if (page !== 'research-stage') return;

    const instance = resolve(selectedInstance) ?? project.order.find(stage => stage.number === ui.stageNumber);
    const section = element('section', undefined, 'narrative-stage-writing');
    section.append(controls(button(instance.omitted ? '단계 복원' : '단계 생략', () => {
      instance.omitted = !instance.omitted;
      persistAndRedraw();
    }), button('보관함에 저장', saveProject)));
    root.append(section);
    if (!instance.omitted) {
      for (const field of config(instance).items) section.append(renderItem(instance, field));
      const questions = disclosure('창작 유도 질문 · 실전 설계도', config(instance).questions.map(question => '- ' + question).join('\n'));
      section.append(questions.details);
    }

    function renderItem(instance, field) {
      const item = instance.items[field.id] ??= { mode: project.defaultMode ?? 'free', formula: 0, blanks: {}, refs: {}, draft: '', answer: '' };
      const card = element('section', undefined, 'blueprint-item blueprint-edit-item narrative-writing-card');
      card.id = 'blueprint-item-' + instance.id + '-' + field.id;
      const heading = element('div', undefined, 'blueprint-item-heading');
      const title = element('h4', field.title);
      card.classList.toggle('is-omitted', !!item.omitted);
      const modeBar = controls();
      const editor = element('div', undefined, 'narrative-writing-editor');
      const answer = element('p', '', 'narrative-writing-answer');
      const refStatus = element('p', '', 'blueprint-muted');
      const remove = button('등록 내용 지우기', async () => {
        if (!await ui.confirmAction('등록 내용을 지우시겠습니까? 작성 초안과 공식 입력은 유지됩니다.', '삭제')) return;
        item.answer = '';
        autosave();
        updateStatus();
      });
      const label = element('p', field.question, 'blueprint-question');
      const skip = ui.iconButton(item.omitted ? '항목 복원' : '항목 생략', item.omitted ? 'eye' : 'eyeOff', () => {
        item.omitted = !item.omitted;
        autosave();
        card.replaceWith(renderItem(instance, field));
        ui.onProgress();
      }, 'blueprint-skip');
      skip.setAttribute('aria-pressed', !!item.omitted);
      const clear = ui.iconButton('등록 내용 지우기', 'trash', () => remove.click(), 'blueprint-item-clear');
      const tools = element('div', undefined, 'blueprint-item-controls');
      tools.append(skip, clear);
      heading.append(ui.renderArtwork(field.id), title, tools, label);
      card.append(heading);
      if (item.omitted) return card;
      card.append(modeBar, editor, refStatus, answer);
      const free = button('자유 작성형', () => switchMode('free'));
      const formulaButton = button('공식 완성형', () => switchMode('formula'));
      modeBar.append(free, formulaButton);

      function updateStatus() {
        answer.textContent = item.answer ? '등록 내용 · ' + item.answer : '';
        answer.hidden = !item.answer;
        clear.disabled = !item.answer;
        ui.onProgress();
        const prior = snapshot();
        const changed = Object.entries(item.refs).some(([key, text]) => prior.get(key)?.text !== text);
        refStatus.hidden = !changed;
        refStatus.textContent = changed ? '참조한 답변이 변경되었습니다. 등록 내용을 다시 검토해 주세요.' : '';
      }

      function register(value) {
        if (!value.trim()) { tell('등록할 내용을 입력하세요.', true); return; }
        item.answer = value;
        updateStatus();
        if (persist(tell)) tell('작성 내용을 등록했습니다.');
      }

      function switchMode(mode) {
        item.mode = mode;
        autosave();
        renderEditor();
      }

      function renderEditor() {
        free.setAttribute('aria-pressed', item.mode === 'free');
        formulaButton.setAttribute('aria-pressed', item.mode === 'formula');
        editor.replaceChildren();
        if (item.mode === 'free') {
          const text = ui.textarea(field.title + ' 자유 작성', item.draft, '', value => { item.draft = value; }, autosave);
          text.rows = 4;
          editor.append(text, button('작성 내용 등록', () => register(item.draft)));
          return;
        }
        const formulas = config(instance).formulas;
        const select = element('select');
        formulas.forEach((formula, index) => {
          const option = element('option', formula.name);
          option.value = index;
          select.append(option);
        });
        editor.append(answerField(field.title + ' 공식 선택', select, String(item.formula), value => {
          item.formula = Number(value);
          autosave();
          renderEditor();
          editor.querySelector('select').focus();
        }));
        const { parts } = formulas[item.formula];
        const values = item.blanks[item.formula] ??= Array(parts.length - 1).fill('');
        const assembled = () => parts.map((part, index) => part + (values[index] ?? '')).join('');
        const complete = () => values.every(value => value.trim());
        const sentence = element('p', undefined, 'narrative-inline-formula');
        const preview = element('p', '', 'narrative-writing-answer');
        const inputs = [];
        function syncBlank(index, value) {
          values[index] = value;
          const input = inputs[index];
          input.value = value.replace(/\r?\n/g, ' ');
          const length = [...input.value].reduce((width, char) => width + (/^[\x00-\x7f]$/.test(char) ? 1 : 1.7), 2);
          input.style.setProperty('--blank-size', Math.min(36, Math.max(10, length)) + 'ch');
          preview.textContent = parts.map((part, i) => part + (i in values ? values[i] || '___' : '')).join('');
          saveFormula.disabled = toFree.disabled = !complete();
        }
        const saveFormula = button('공식 문장 등록', () => register(assembled()));
        const toFree = button('자유 작성으로 옮기기', async () => {
          const value = assembled();
          if (item.draft.trim() && item.draft !== value
            && !await ui.confirmAction('현재 자유 작성 초안을 공식 문장으로 바꾸시겠습니까?')) return;
          item.draft = value;
          switchMode('free');
        });
        for (const [index, text] of parts.entries()) {
          sentence.append(text);
          if (index >= values.length) continue;
          const blank = element('input', undefined, 'narrative-formula-blank');
          blank.placeholder = '빈칸 ' + (index + 1);
          blank.setAttribute('aria-label', field.title + ' 빈칸 ' + (index + 1));
          blank.addEventListener('input', () => { syncBlank(index, blank.value); autosave(); });
          inputs.push(blank);
          sentence.append(blank);
        }
        values.forEach((value, index) => syncBlank(index, value));
        const longEdit = disclosure('긴 빈칸 편집');
        const blankPicker = element('select');
        for (let index = 0; index < values.length; index++) {
          const option = element('option', '빈칸 ' + (index + 1));
          option.value = index;
          blankPicker.append(option);
        }
        const longText = element('textarea');
        longEdit.content.append(answerField('편집할 빈칸', blankPicker, '0', value => { longText.value = values[value]; }),
          answerField('긴 빈칸 내용', longText, values[0], value => {
            syncBlank(Number(blankPicker.value), value);
            autosave();
          }));
        longEdit.details.addEventListener('toggle', () => {
          if (longEdit.details.open) longText.value = values[blankPicker.value];
        });
        editor.append(sentence, preview, longEdit.details, controls(saveFormula, toFree));
      }

      const references = disclosure('이전 답변 참조 및 삽입');
      references.content.append(element('p', config(instance).prior, 'blueprint-muted'));
      references.details.addEventListener('toggle', () => {
        if (!references.details.open) return;
        references.content.replaceChildren(element('p', config(instance).prior, 'blueprint-muted'));
        const previousIds = project.order.slice(0, project.order.indexOf(instance)).map(stage => stage.id);
        for (const [key, value] of snapshot()) {
          if (!value.text || (!key.startsWith('setup:') && !previousIds.includes(key.split(':')[0]))) continue;
          const entry = element('div', undefined, 'narrative-writing-card');
          entry.append(element('strong', value.label), element('p', value.text, 'narrative-writing-answer'),
            button('자유 작성에 삽입', () => {
              item.draft += (item.draft ? '\n' : '') + value.text;
              item.refs[key] = value.text;
              switchMode('free');
              updateStatus();
            }));
          references.content.append(entry);
        }
        if (references.content.children.length === 1) references.content.append(element('p', '등록된 앞선 답변이 없습니다.'));
        if (!refStatus.hidden) references.content.append(button('재검토 완료', () => {
          const current = snapshot();
          for (const key of Object.keys(item.refs)) item.refs[key] = current.get(key)?.text ?? '';
          autosave();
          updateStatus();
        }));
      });
      card.append(references.details);
      renderEditor();
      updateStatus();
      return card;
    }
    return {
      project, index: project.order.indexOf(instance), saveProject, archive, overview,
      progress: () => progressFor(project.order), progressFor,
      steps: project.order.map(stage => ({ id: stage.id, number: stage.number, title: stageLabel(stage) })),
      choose(index) {
        const stage = project.order[index];
        if (stage) openStage(stage.number, stage.id);
      },
      updateChrome: () => {},
      persist: autosave,
      resetModes(mode) {
        for (const stage of project.order) {
          for (const entry of list(stage.items)) entry.mode = mode;
        }
        project.defaultMode = mode;
        persistAndRedraw();
      },
      async resetAnswers() {
        if (!await ui.confirmAction('현재 18단계 작성 내용을 초기화하시겠습니까? 보관함 저장본은 유지됩니다.')) return;
        for (const stage of project.order) stage.items = {};
        project.setup = {};
        project.engines = [];
        project.memo = '';
        delete project.curve;
        persistAndRedraw();
      }
    };

  }

  return { render, order: data => open(data).order };
})();
