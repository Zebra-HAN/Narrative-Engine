(() => {
  'use strict';

  const templates = { short: SHORT_STORY_BLUEPRINT };
  const screen = document.getElementById('screen-story-blueprint');
  const view = document.getElementById('blueprint-view');
  const body = document.getElementById('blueprint-body');
  const header = screen.querySelector('.blueprint-header');
  const status = document.getElementById('blueprint-status');
  const footer = document.getElementById('blueprint-footer');
  const dialog = document.getElementById('blueprint-dialog');
  const notice = document.getElementById('blueprint-notice');
  const prefix = 'narrative_blueprint_v1:';
  const session = new Map();
  const dateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });
  let type = 'short';
  let draft, activeStep, mode, expanded, oneColumn, needsWork, editorFrom;
  let page = 'menu';
  let panelLevel = 1;
  let editorScroll = 0;
  const openExamples = new Set();

  const template = () => templates[type];
  const phases = () => template().phases;
  const steps = () => [...phases(), { id: 'review', title: '최종 검수' }];
  const nameOf = entry => entry.title.trim() || '제목 없는 작품';
  const text = (entry, id) => entry.values[id] ?? '';
  const key = entry => prefix + entry.id;

  function element(tag, content, className) {
    const node = document.createElement(tag);
    if (content !== undefined) node.textContent = content;
    if (className) node.className = className;
    return node;
  }

  function button(label, action, className) {
    const node = element('button', label, className);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  }

  function row(...children) {
    const node = element('div', undefined, 'blueprint-row');
    node.append(...children);
    return node;
  }

  function field(label, control, className = 'blueprint-field') {
    const node = element('label', undefined, className);
    node.append(element('span', label), control);
    return node;
  }

  function tell(message = '', error = false) {
    notice.textContent = message;
    notice.classList.toggle('is-error', error);
  }

  function fresh() {
    const now = new Date().toISOString();
    const id = globalThis.crypto?.randomUUID?.() ?? Date.now() + '-' + Math.random().toString(36).slice(2);
    return {
      id, type, title: '', version: template().version,
      values: {}, omitted: {}, connections: {}, review: {}, memo: '',
      pages: Object.fromEntries(phases().filter(phase => phase.pages).map(phase => [phase.id, phase.pages])),
      createdAt: now, updatedAt: now
    };
  }

  function read(storageKey) {
    const raw = localStorage.getItem(storageKey);
    if (raw === null) return null;
    try {
      const entry = JSON.parse(raw);
      if (entry && entry.id === storageKey.slice(prefix.length) && Object.hasOwn(templates, entry.type)
        && typeof entry.title === 'string' && typeof entry.memo === 'string'
        && Number.isFinite(Date.parse(entry.updatedAt))
        && [entry.values, entry.omitted, entry.connections, entry.review, entry.pages].every(value => value && typeof value === 'object')) return entry;
    } catch {
      // Leave an unreadable record in storage.
    }
    tell('일부 설계도를 읽을 수 없습니다.', true);
    return null;
  }

  function save(entry, message = '') {
    const updated = { ...entry, updatedAt: new Date().toISOString() };
    try {
      localStorage.setItem(key(entry), JSON.stringify(updated));
      entry.updatedAt = updated.updatedAt;
      session.delete(key(entry));
      tell(message);
      return true;
    } catch {
      if (entry === draft) {
        session.set(key(entry), entry);
        tell('저장하지 못했습니다. 입력 내용은 이 탭에 남아 있습니다. 저장을 다시 시도하거나 Markdown으로 내보내세요.', true);
      } else {
        tell('변경 사항을 저장하지 못했습니다. 다시 시도하세요.', true);
      }
      return false;
    }
  }

  function records() {
    const entries = new Map();
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const storageKey = localStorage.key(i);
        if (!storageKey?.startsWith(prefix)) continue;
        const entry = read(storageKey);
        if (entry) entries.set(storageKey, entry);
      }
    } catch {
      tell('보관함을 읽을 수 없습니다. 브라우저의 저장 공간 설정을 확인하세요.', true);
    }
    for (const [storageKey, entry] of session) entries.set(storageKey, entry);
    return [...entries.values()].filter(entry => entry.type === type)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  function visibleItems(phase, selectedMode) {
    return phase.items.filter(item => selectedMode === 'full' || item.core);
  }

  function progress(entry, selectedMode, selectedPhases = phases()) {
    const items = selectedPhases
      .filter(phase => entry.pages[phase.id] !== 0)
      .flatMap(phase => visibleItems(phase, selectedMode))
      .filter(item => !entry.omitted[item.id]);
    const completed = items.filter(item => {
      const value = entry.values[item.id];
      return typeof value === 'string' && value.trim().length > 0;
    }).length;
    return { completed, total: items.length, percent: items.length ? Math.round(completed / items.length * 100) : 0 };
  }

  function allocation(entry) {
    let total = 0;
    const stages = phases().filter(phase => phase.pages).map(phase => {
      const count = entry.pages[phase.id];
      const start = total + 1;
      total += count;
      return { phase, count, range: count ? (count === 1 ? start + 'p' : start + '~' + total + 'p') : '0p · 생략' };
    });
    return { stages, total };
  }

  function pageHeading(title) {
    return element('h2', title);
  }

  function go(next, { keepPosition = false, keepNotice = false, focusBack = true } = {}) {
    const previousScroll = body.scrollTop;
    inputObserver.disconnect();
    page = next;
    const editing = page === 'editor';
    screen.dataset.page = page;
    header.hidden = editing;
    status.hidden = !editing;
    if (!keepNotice) tell();
    view.replaceChildren();
    status.replaceChildren();
    footer.replaceChildren();

    const labels = { menu: '홈', ultra: '서사 설계도', short: '서사 설계도', archive: '단편 / 장편', editor: editorFrom === 'archive' ? '보관함' : '단편 / 장편', reader: '설계도 작성' };
    const back = button('', () => navigateBack(), 'blueprint-back');
    back.id = 'blueprint-back';
    back.setAttribute('aria-label', labels[page] + ' 돌아가기');
    back.append(icon('back'));

    if (page === 'menu') {
      view.append(menu('tiles', menuButton('초단편', 'mini', () => go('ultra')),
        menuButton('단편 / 장편', 'book', () => { type = 'short'; go('short'); })));
    } else if (page === 'ultra') {
      view.append(pageHeading('초단편'), element('p', '4페이지 초단편 설계는 준비 중입니다.'));
    } else if (page === 'short') {
      view.append(menu('list', menuButton('보관함', 'archive', () => go('archive')),
        menuButton('설계도 작성', 'edit', () => startEditor())));
    } else if (page === 'archive') {
      renderArchive();
    } else if (editing) {
      renderEditor(back);
    } else {
      renderReader();
    }
    if (!editing) footer.append(row(back));
    body.scrollTop = keepPosition ? previousScroll : 0;
    fitViewport();
    if (focusBack) back.focus({ preventScroll: true });
  }

  function icon(name) {
    const paths = {
      back: 'M19 12H5m6-6-6 6 6 6',
      mini: 'M7 3h8l4 4v14H5V3zm7 0v5h5M8 12h8m-8 4h5',
      book: 'M12 5C8 2 5 3 3 4v15c4-1 7-1 9 2 2-3 5-3 9-2V4c-2-1-5-2-9 1zm0 0v16',
      archive: 'M3 4h18v5H3zm2 5v11h14V9m-9 4h4',
      edit: 'M11 4H4v16h16v-7m-9 1 1-4 7-7 3 3-7 7z',
      up: 'm6 15 6-6 6 6',
      down: 'm6 9 6 6 6-6'
    };
    const namespace = 'http://www.w3.org/2000/svg';
    const image = document.createElementNS(namespace, 'svg');
    image.setAttribute('viewBox', '0 0 24 24');
    image.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(namespace, 'path');
    path.setAttribute('d', paths[name]);
    image.append(path);
    return image;
  }

  function menuButton(label, image, action) {
    const control = button('', action);
    const badge = element('span', undefined, 'blueprint-icon blueprint-icon-' + image);
    badge.append(icon(image));
    control.append(badge, element('span', label));
    return control;
  }

  function menu(layout, ...buttons) {
    const nav = element('nav', undefined, 'blueprint-menu blueprint-menu-' + layout);
    nav.setAttribute('aria-label', '서사 설계도 메뉴');
    nav.append(...buttons);
    return nav;
  }

  function startEditor(entry, from = 'short') {
    draft = entry ?? fresh();
    activeStep = 0;
    mode = 'core';
    expanded = false;
    oneColumn = false;
    needsWork = false;
    panelLevel = 1;
    editorScroll = 0;
    openExamples.clear();
    editorFrom = from;
    go('editor');
  }

  function renderArchive() {
    view.append(pageHeading('보관함'), element('p', '이 브라우저에 저장됩니다.', 'blueprint-muted'));
    const entries = records();
    if (!entries.length) {
      view.append(element('p', '저장된 설계도가 없습니다.'));
      return;
    }

    for (const entry of entries) {
      const item = element('section', undefined, 'blueprint-archive-item');
      const result = progress(entry, 'full');
      const updated = new Date(entry.updatedAt);
      const titleInput = element('input');
      titleInput.value = entry.title;
      titleInput.type = 'text';
      const rename = element('form', undefined, 'blueprint-row');
      rename.hidden = true;
      rename.append(field('작품명', titleInput), element('button', '변경'), button('취소', () => { rename.hidden = true; }));
      rename.addEventListener('submit', event => {
        event.preventDefault();
        const renamed = { ...entry, title: titleInput.value };
        if (save(renamed, '작품명을 변경했습니다.')) go('archive', { keepPosition: true, keepNotice: true });
      });
      item.append(
        element('h3', nameOf(entry)),
        element('p', `${result.percent}% · ${result.completed}/${result.total} · 최종 수정 ${dateFormat.format(updated)}`, 'blueprint-muted'),
        row(
          button('이어서 작성', () => startEditor(entry, 'archive'), 'blueprint-primary'),
          button('작품명 변경', () => { rename.hidden = false; titleInput.focus(); }),
          button('복제', () => {
            const { id, createdAt, updatedAt } = fresh();
            const copy = { ...structuredClone(entry), id, createdAt, updatedAt, title: nameOf(entry) + ' (복제)' };
            if (save(copy, '설계도를 복제했습니다.')) go('archive', { keepPosition: true, keepNotice: true });
          }),
          button('삭제', async () => {
            if (!await confirmAction(`「${nameOf(entry)}」 설계도를 삭제하시겠습니까?`, '삭제')) return;
            try {
              localStorage.removeItem(key(entry));
              session.delete(key(entry));
              tell('설계도를 삭제했습니다.');
              go('archive', { keepPosition: true, keepNotice: true });
            } catch {
              tell('삭제하지 못했습니다. 다시 시도하세요.', true);
            }
          })
        ),
        rename
      );
      view.append(item);
    }
  }

  function resizeInput(input) {
    input.style.height = 'auto';
    input.style.height = Math.ceil(input.scrollHeight + input.offsetHeight - input.clientHeight) + 'px';
  }

  const inputObserver = new ResizeObserver(entries => {
    for (const { target } of entries) {
      const width = target.clientWidth;
      if (!width || target.dataset.width === String(width)) continue;
      target.dataset.width = width;
      resizeInput(target);
    }
  });

  function textarea(label, value, placeholder, onInput) {
    const input = element('textarea');
    input.rows = 2;
    input.value = value;
    input.placeholder = placeholder;
    input.setAttribute('aria-label', label);
    input.addEventListener('input', () => {
      resizeInput(input);
      onInput(input.value);
      save(draft);
    });
    inputObserver.observe(input);
    return input;
  }

  function revealInBody(target, alignStart = false) {
    const bounds = body.getBoundingClientRect();
    const item = target.getBoundingClientRect();
    if (alignStart || (item.top < bounds.top && item.bottom < bounds.bottom)) {
      body.scrollTop += item.top - bounds.top - 8;
    } else if (item.top >= bounds.top && item.bottom > bounds.bottom - 8) {
      body.scrollTop += Math.min(item.bottom - bounds.bottom + 8, item.top - bounds.top - 8);
    }
  }

  function selectStep(index, { itemId, focusId } = {}) {
    if (index < 0 || index >= steps().length) return;
    activeStep = index;
    expanded = false;
    go('editor', { focusBack: false });
    const target = itemId ? document.getElementById('blueprint-item-' + itemId) : document.getElementById('blueprint-step-' + steps()[index].id);
    const heading = target.querySelector(itemId ? 'h4' : 'h3');
    heading.tabIndex = -1;
    const requested = focusId && document.getElementById(focusId);
    const focus = requested && !requested.disabled ? requested : heading;
    focus.focus({ preventScroll: true });
    if (itemId) revealInBody(target, true);
  }

  function renderAllocation(updateProgress) {
    const panel = element('section', undefined, 'blueprint-allocation');
    const summary = element('p', undefined, 'blueprint-muted');
    const bar = element('div', undefined, 'blueprint-bar');
    bar.setAttribute('aria-label', '페이지 배분 및 단계별 작성 진행률');
    const inputs = element('div', undefined, 'blueprint-page-inputs');
    const controls = allocation(draft).stages.map(({ phase }, index) => {
      const count = element('input');
      const range = element('small');
      count.type = 'number';
      count.min = 0;
      count.step = 1;
      count.inputMode = 'numeric';
      count.value = draft.pages[phase.id];
      count.setAttribute('aria-label', phase.title + ' 페이지 수');
      count.addEventListener('input', () => {
        if (!count.value && !count.validity.badInput) return;
        if (!Number.isSafeInteger(count.valueAsNumber) || count.valueAsNumber < 0 || count.valueAsNumber > Math.floor(Number.MAX_SAFE_INTEGER / phases().length)) {
          count.setCustomValidity('0 이상의 정수로 입력하세요.');
          count.reportValidity();
          return;
        }
        count.setCustomValidity('');
        draft.pages[phase.id] = count.valueAsNumber;
        updateProgress();
        save(draft);
      });
      count.addEventListener('blur', () => {
        count.value = draft.pages[phase.id];
        count.setCustomValidity('');
      });
      const label = field(phase.title, count);
      label.append(range);
      const segment = button('', () => selectStep(index + 1), 'blueprint-segment');
      segment.style.setProperty('--stage-color', phase.color);
      inputs.append(label);
      bar.append(segment);
      return { count, range, segment };
    });
    const restore = button('기본값', async () => {
      if (!await confirmAction(template().pageTarget + 'p 기본값으로 복원하시겠습니까?')) return;
      allocation(draft).stages.forEach(({ phase }, index) => {
        const control = controls[index];
        draft.pages[phase.id] = phase.pages;
        control.count.value = phase.pages;
        control.count.setCustomValidity('');
      });
      updateProgress();
      save(draft);
    });
    panel.append(summary, bar, inputs);
    return {
      panel, restore,
      update() {
        const { stages, total } = allocation(draft);
        summary.textContent = '총 ' + total + 'p';
        inputs.style.gridTemplateColumns = stages.map(({ count }) =>
          'minmax(var(--page-column-min), ' + (total ? 1 + 6 * count / total : 1) + 'fr)').join(' ');
        stages.forEach(({ phase, count, range }, index) => {
          const control = controls[index];
          const result = progress(draft, mode, [phase]);
          control.range.textContent = range;
          control.segment.hidden = count === 0;
          control.segment.textContent = count + 'p';
          control.segment.style.flexGrow = count;
          const fill = result.total ? result.completed / result.total * 100 : 0;
          control.segment.style.setProperty('--fill', fill + '%');
          control.segment.classList.toggle('is-excluded', result.total === 0);
          const progressText = result.total ? `작성 ${result.completed}/${result.total}` : '작성 대상 없음';
          control.segment.title = `${phase.title} ${range} · ${progressText}`;
          control.segment.setAttribute('aria-label', control.segment.title);
          const step = document.getElementById('blueprint-step-' + phase.id);
          if (step) step.querySelector('.blueprint-range').textContent = range;
        });

      }
    };
  }

  function renderItem(item, updateProgress) {
    const section = element('section', undefined, 'blueprint-item blueprint-edit-item');
    section.id = 'blueprint-item-' + item.id;
    const primary = element('div', undefined, 'blueprint-item-primary');
    const aside = element('aside', undefined, 'blueprint-item-aside');
    const title = element('h4', item.title);
    const question = element('p', item.question, 'blueprint-question');
    question.id = 'blueprint-question-' + item.id;
    const input = textarea(item.title, text(draft, item.id), '', value => {
      draft.values[item.id] = value;
      updateProgress();
    });
    input.setAttribute('aria-describedby', question.id);
    const skip = button('생략', () => {
      draft.omitted[item.id] = !draft.omitted[item.id];
      syncOmission();
      updateProgress();
      save(draft);
    });
    skip.setAttribute('aria-label', item.title + ' 생략');
    function syncOmission() {
      const omitted = !!draft.omitted[item.id];
      input.disabled = omitted;
      skip.setAttribute('aria-pressed', omitted);
      section.classList.toggle('is-omitted', omitted);
    }

    const hints = element('div', undefined, 'blueprint-examples');
    hints.id = 'blueprint-examples-' + item.id;
    for (const [heading, value] of [['발상 후보', item.ideas.join(' · ')], ['작품 사례', item.example]]) {
      const line = element('p', undefined, 'blueprint-hints');
      line.append(element('strong', heading), value);
      hints.append(line);
    }
    const example = button('예시', () => {
      if (openExamples.has(item.id)) openExamples.delete(item.id);
      else openExamples.add(item.id);
      syncExample();
    });
    example.setAttribute('aria-label', item.title + ' 예시');
    example.setAttribute('aria-controls', hints.id);
    function syncExample() {
      const open = openExamples.has(item.id);
      hints.hidden = !open;
      example.setAttribute('aria-expanded', open);
      section.classList.toggle('has-examples', open);
    }

    syncOmission();
    syncExample();
    primary.append(title, question, input);
    const controls = element('div', undefined, 'blueprint-item-controls');
    controls.append(skip, example);
    aside.append(controls, hints);
    section.append(primary, aside);
    return section;
  }

  function renderReview() {
    const panel = element('div');
    const filter = element('input');
    filter.type = 'checkbox';
    filter.checked = needsWork;
    const empty = element('p', '보완으로 지정한 항목이 없습니다.', 'blueprint-muted');
    const rows = template().review.map((criterion, index) => {
      const select = element('select');
      template().reviewStates.forEach(state => {
        const option = element('option', state);
        option.value = state;
        select.append(option);
      });
      select.value = draft.review[index] ?? '미검토';
      select.addEventListener('change', () => {
        draft.review[index] = select.value;
        save(draft);
        applyFilter();
      });
      return field(criterion, select, 'blueprint-review-item');
    });
    function applyFilter() {
      needsWork = filter.checked;
      rows.forEach((label, index) => { label.hidden = needsWork && draft.review[index] !== '보완'; });
      empty.hidden = !needsWork || rows.some(label => !label.hidden);
    }
    filter.addEventListener('change', applyFilter);
    applyFilter();
    panel.append(field('보완만 보기', filter, 'blueprint-omit'), ...rows, empty);
    return panel;
  }

  function renderStep(step, index, updateProgress) {
    const section = element('section', undefined, 'blueprint-step');
    section.id = 'blueprint-step-' + step.id;
    const heading = element('h3', step.title);
    heading.tabIndex = -1;
    section.append(row(heading, element('span', '', 'blueprint-range blueprint-muted')));
    if (!step.items) {
      section.append(renderReview());
      return section;
    }
    section.append(element('p', step.purpose, 'blueprint-question'), element('p', step.question, 'blueprint-question'));
    section.append(...visibleItems(step, mode).map(item => renderItem(item, updateProgress)));
    if (index > 0 && index < phases().length - 1) {
      const { title, question } = template().connection;
      const connection = element('section', undefined, 'blueprint-item');
      connection.append(element('h4', title), element('p', question, 'blueprint-question'),
        textarea(title, draft.connections[step.id] ?? '', '', value => { draft.connections[step.id] = value; }));
      section.append(connection);
    }
    return section;
  }

  function renderStatus(title, progressLabel, meter, allocationUI) {
    const main = element('div', undefined, 'blueprint-status-panel');
    main.id = 'blueprint-status-main';
    const inner = element('div', undefined, 'blueprint-status-inner');
    const meterRow = row(meter, allocationUI.restore);
    meterRow.classList.add('blueprint-meter-row');
    inner.append(title, progressLabel, meterRow, allocationUI.panel);
    main.append(inner);

    const memoPanel = element('div', undefined, 'blueprint-status-panel');
    memoPanel.id = 'blueprint-status-memo';
    const memo = textarea('메모', draft.memo, '', value => { draft.memo = value; });
    memoPanel.append(field('메모', memo, 'blueprint-status-inner blueprint-field'));

    const tools = row();
    tools.classList.add('blueprint-status-tools');
    const up = button('', () => setLevel(panelLevel - 1));
    const down = button('', () => setLevel(panelLevel + 1));
    up.append(icon('up'));
    down.append(icon('down'));
    up.setAttribute('aria-label', '상태창 접기');
    down.setAttribute('aria-label', '상태창 펼치기');
    up.setAttribute('aria-controls', 'blueprint-status-main blueprint-status-memo');
    down.setAttribute('aria-controls', 'blueprint-status-main blueprint-status-memo');
    const grip = element('span', undefined, 'blueprint-status-grip');
    grip.setAttribute('aria-hidden', 'true');
    tools.append(up, grip, down);

    function setLevel(level) {
      panelLevel = Math.min(2, Math.max(0, level));
      main.inert = panelLevel === 0;
      memoPanel.inert = panelLevel < 2;
      main.classList.toggle('is-folded', main.inert);
      memoPanel.classList.toggle('is-folded', memoPanel.inert);
      if (panelLevel === 0 && document.activeElement === up) down.focus({ preventScroll: true });
      if (panelLevel === 2 && document.activeElement === down) up.focus({ preventScroll: true });
      up.disabled = panelLevel === 0;
      down.disabled = panelLevel === 2;
    }
    let drag;
    grip.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      drag = { x: event.clientX, y: event.clientY, id: event.pointerId };
      grip.setPointerCapture(event.pointerId);
    });
    grip.addEventListener('pointerup', event => {
      if (drag?.id !== event.pointerId) return;
      const dy = event.clientY - drag.y;
      if (Math.abs(dy) >= 24 && Math.abs(dy) > Math.abs(event.clientX - drag.x)) setLevel(panelLevel + Math.sign(dy));
      drag = null;
    });
    grip.addEventListener('pointercancel', () => { drag = null; });
    status.append(main, memoPanel, tools);
    setLevel(panelLevel);
  }

  function renderEditor(back) {
    const title = element('input');
    title.id = 'blueprint-work-title';
    title.type = 'text';
    title.placeholder = '제목 없음';
    title.setAttribute('aria-label', '작품 제목');
    title.value = draft.title;
    title.addEventListener('input', () => {
      draft.title = title.value;
      save(draft);
    });
    const progressLabel = element('p', undefined, 'blueprint-progress-label');
    const meter = element('progress');
    meter.max = 100;
    meter.setAttribute('aria-label', '진행률');
    const allocationUI = renderAllocation(updateProgress);
    function updateProgress() {
      const result = progress(draft, mode);
      progressLabel.textContent = `진행률 ${result.percent}% (${result.completed}/${result.total})`;
      meter.value = result.percent;
      allocationUI.update();
    }

    renderStatus(title, progressLabel, meter, allocationUI);
    steps().forEach((step, index) => {
      if (expanded || index === activeStep) view.append(renderStep(step, index, updateProgress));
    });
    renderEditorFooter(back);
    updateProgress();
  }

  function renderEditorFooter(back) {
    const previous = button('← 이전 단계', () => selectStep(activeStep - 1, { focusId: previous.id }));
    previous.id = 'blueprint-previous';
    previous.dataset.sound = 'page';
    previous.disabled = activeStep === 0;
    const next = button('다음 단계 →', () => selectStep(activeStep + 1, { focusId: next.id }));
    next.id = 'blueprint-next';
    next.dataset.sound = 'page';
    next.disabled = activeStep === steps().length - 1;
    const read = button('설계도 확인', () => {
      editorScroll = body.scrollTop;
      go('reader');
    }, 'blueprint-primary');
    const major = row(previous, read, next);
    major.classList.add('blueprint-major-actions');

    const stepsNav = element('nav', undefined, 'blueprint-steps-nav');
    stepsNav.setAttribute('aria-label', '단계별 이동');
    let selected;
    const split = { '사전 설계': ['사전', '설계'], '클라이맥스': ['클라이', '맥스'], '최종 검수': ['최종', '검수'] };
    steps().forEach((step, index) => {
      const control = button('', () => selectStep(index, { focusId: control.id }));
      control.id = 'blueprint-nav-' + step.id;
      control.setAttribute('aria-label', step.title);
      control.append(...(split[step.title] ?? [step.title]).map(line => element('span', line)));
      if (index === activeStep) {
        control.setAttribute('aria-current', 'step');
        selected = control;
      }
      stepsNav.append(control);
    });

    const change = button('설계도 변경', () => openChoices('설계도 변경', [
      { label: '핵심 설계', selected: mode === 'core', action: () => changeMode('core') },
      { label: '전체 설계', selected: mode === 'full', action: () => changeMode('full') }
    ]));
    change.id = 'blueprint-change-mode';
    change.setAttribute('aria-haspopup', 'dialog');
    const expand = button(expanded ? '단계 접기' : '전체 펼치기', () => {
      expanded = !expanded;
      go('editor', { focusBack: false });
      document.getElementById('blueprint-expand').focus({ preventScroll: true });
      revealInBody(document.getElementById('blueprint-step-' + steps()[activeStep].id), true);
    });
    expand.id = 'blueprint-expand';
    expand.setAttribute('aria-expanded', expanded);
    const saveMenu = button('저장', () => openChoices('저장 및 내보내기', exportChoices(true)));
    saveMenu.setAttribute('aria-haspopup', 'dialog');
    const management = row(back, button('초기화', resetDraft, 'blueprint-danger'), change, expand, saveMenu);
    management.classList.add('blueprint-management');
    footer.append(major, stepsNav, management);
    stepsNav.scrollLeft = Math.max(0, selected.offsetLeft - (stepsNav.clientWidth - selected.offsetWidth) / 2);
  }

  function changeMode(value) {
    if (mode === value) return;
    mode = value;
    go('editor', { keepPosition: true, focusBack: false });
    document.getElementById('blueprint-change-mode').focus({ preventScroll: true });
  }

  function renderReader() {
    const grid = element('div', undefined, 'blueprint-reader');
    grid.classList.toggle('is-single-column', oneColumn);
    const ranges = new Map(allocation(draft).stages.map(({ phase, range }) => [phase.id, range]));
    const columns = button(oneColumn ? '2열 보기' : '1열 보기', () => {
      oneColumn = !oneColumn;
      grid.classList.toggle('is-single-column', oneColumn);
      columns.textContent = oneColumn ? '2열 보기' : '1열 보기';
    });
    view.append(row(pageHeading('전체 설계서 확인'), columns), element('p', nameOf(draft), 'blueprint-reader-title'), grid);

    phases().forEach((phase, index) => {
      const range = ranges.get(phase.id);
      grid.append(element('h3', range ? `${phase.title} · ${range}` : phase.title));
      phase.items.forEach(item => {
        const card = button('', () => {
          if (!item.core) mode = 'full';
          selectStep(index, { itemId: item.id });
        }, 'blueprint-reader-item');
        card.append(element('strong', item.title + (draft.omitted[item.id] ? ' · 생략' : '')),
          element('span', text(draft, item.id).trim() ? text(draft, item.id) : '—'));
        grid.append(card);
      });
      if (index > 0 && index < phases().length - 1) {
        const connection = element('div', undefined, 'blueprint-reader-wide');
        connection.append(element('strong', template().connection.title), element('p', draft.connections[phase.id] || '—'));
        grid.append(connection);
      }
    });
    grid.append(element('h3', '최종 검수'));
    template().review.forEach((criterion, index) => {
      const item = element('div', undefined, 'blueprint-reader-item');
      item.append(element('strong', criterion), element('span', draft.review[index] ?? '미검토'));
      grid.append(item);
    });
    grid.append(element('h3', '메모'), element('p', draft.memo || '—', 'blueprint-reader-wide'));
    const exportMenu = button('내보내기', () => openChoices('내보내기', exportChoices(false)));
    exportMenu.setAttribute('aria-haspopup', 'dialog');
    view.append(row(exportMenu));
  }

  function markdown() {
    const escape = value => value.replace(/[\\`*_{}\[\]()#+.!|~<>-]/g, '\\$&');
    const block = value => value.trim() ? escape(value).split(/\r?\n/).map(line => '> ' + line).join('\n') : '> —';
    const { stages, total } = allocation(draft);
    const ranges = new Map(stages.map(({ phase, range }) => [phase.id, range]));
    const lines = [`# ${escape(nameOf(draft).replace(/\s+/g, ' '))}`, '',
      `45P 단편만화 설계서 V${draft.version}`, '', '## 페이지 배분', '',
      `총 ${total}p`, '',
      ...stages.map(({ phase, count, range }) => `- ${phase.title}: ${count}p (${range})`)];
    phases().forEach((phase, index) => {
      const range = ranges.get(phase.id);
      lines.push('', `## ${phase.title}${range ? ' · ' + range : ''}`);
      phase.items.forEach(item => {
        lines.push('', `### ${item.title}${draft.omitted[item.id] ? ' · 생략' : ''}`, '', block(text(draft, item.id)));
      });
      if (index > 0 && index < phases().length - 1) {
        lines.push('', '### ' + template().connection.title, '', block(draft.connections[phase.id] ?? ''));
      }
    });
    lines.push('', '## 최종 검수', '', ...template().review.map((criterion, index) => (
      `- ${criterion} — ${draft.review[index] ?? '미검토'}`
    )), '', '## 메모', '', block(draft.memo), '');
    return lines.join('\n');
  }

  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
      tell('클립보드에 복사했습니다.');
    } catch {
      const selection = element('textarea', undefined, 'blueprint-copy-fallback');
      selection.value = value;
      selection.rows = 8;
      selection.readOnly = true;
      selection.setAttribute('aria-label', '복사할 Markdown');
      view.querySelector('.blueprint-copy-fallback')?.remove();
      view.append(selection);
      selection.focus();
      selection.select();
      tell('자동 복사를 사용할 수 없습니다. 선택된 Markdown을 직접 복사하세요.', true);
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([markdown()], { type: 'text/markdown;charset=utf-8' }));
    const link = element('a');
    link.href = url;
    link.download = nameOf(draft).replace(/[\\/:*?"<>|]/g, '_') + '.md';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function openChoices(title, choices) {
    const heading = element('h2', title);
    heading.id = 'blueprint-dialog-title';
    const options = element('div', undefined, 'blueprint-dialog-options');
    for (const { label, selected, action } of choices) {
      const choice = button(label, () => {
        dialog.close();
        action();
      });
      if (selected !== undefined) choice.setAttribute('aria-pressed', selected);
      options.append(choice);
    }
    dialog.replaceChildren(heading, options, button('닫기', () => dialog.close()));
    dialog.showModal();
    (options.querySelector('[aria-pressed="true"]') ?? options.firstElementChild).focus();
  }

  function exportChoices(includeSave) {
    const choices = [
      { label: '마크다운 복사', action: () => copy(markdown()) },
      { label: 'MD 다운로드', action: download },
      { label: 'AI 검수 요청문 복사', action: () => copy(template().aiRequest + '\n\n' + markdown()) }
    ];
    if (includeSave) choices.unshift({
      label: '저장',
      async action() {
        if (await confirmAction('현재 설계도를 저장하시겠습니까?')) save(draft, '보관함에 저장했습니다.');
      }
    });
    return choices;
  }

  async function confirmAction(message, destructiveLabel) {
    const trigger = document.activeElement;
    const overlay = document.getElementById('app-dialog-overlay');
    const popup = overlay.querySelector('.app-dialog');
    const result = showAppConfirm(message, undefined, destructiveLabel);
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('aria-modal', 'true');
    popup.setAttribute('aria-labelledby', 'app-dialog-msg');
    screen.inert = true;
    const controls = [...overlay.querySelectorAll('button')];
    controls[0].focus({ preventScroll: true });
    function keyboard(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeAppDialog(false);
      } else if (event.key === 'Tab') {
        event.preventDefault();
        controls[document.activeElement === controls[0] ? 1 : 0].focus({ preventScroll: true });
      }
    }
    overlay.addEventListener('keydown', keyboard);
    try {
      return await result;
    } finally {
      overlay.removeEventListener('keydown', keyboard);
      for (const attribute of ['role', 'aria-modal', 'aria-labelledby']) popup.removeAttribute(attribute);
      screen.inert = false;
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    }
  }

  async function resetDraft() {
    if (!await confirmAction(`「${nameOf(draft)}」 설계도를 초기화하시겠습니까?`, '초기화')) return;
    const replacement = { ...fresh(), id: draft.id, createdAt: draft.createdAt };
    if (!save(replacement, '현재 설계도를 초기화했습니다.')) {
      tell('초기화할 수 없습니다. 현재 입력 내용은 유지됩니다.', true);
      return;
    }
    draft = replacement;
    activeStep = 0;
    go('editor', { keepNotice: true });
  }

  function navigateBack({ playSound = true } = {}) {
    if (page === 'menu') {
      goHome({ playSound });
      document.getElementById('btn-story-blueprint').focus({ preventScroll: true });
      return;
    }
    const returningFromReader = page === 'reader';
    const parent = { ultra: 'menu', short: 'menu', archive: 'short', editor: editorFrom, reader: 'editor' };
    go(parent[page]);
    if (returningFromReader) body.scrollTop = editorScroll;
  }

  window.StoryBlueprintBackRoute = () => dialog.open ? null : {
    homeReturn: page === 'menu',
    commit: () => navigateBack({ playSound: false })
  };

  let frame = 0;
  let normalHeight = 0;
  let viewportWidth = 0;
  // A keyboard can resize and pan the visual viewport independently of the fixed layout.
  function fitViewport() {
    const viewport = window.visualViewport;
    if (!viewport || !screen.classList.contains('active')) return;
    if (viewportWidth !== window.innerWidth) {
      viewportWidth = window.innerWidth;
      normalHeight = window.innerHeight;
    }
    normalHeight = Math.max(normalHeight, viewport.height);
    const focused = document.activeElement;
    const editing = screen.contains(focused) &&
      focused.matches('textarea:not([readonly]), input:not([type="checkbox"]), select');
    const keyboard = normalHeight - viewport.height > 90 && (editing || screen.classList.contains('has-keyboard'));
    screen.style.setProperty('--blueprint-top', viewport.offsetTop + 'px');
    screen.style.setProperty('--blueprint-height', viewport.height + 'px');
    screen.classList.toggle('has-keyboard', keyboard);
    if (editing) screen.dataset.keyboardFocus = body.contains(focused) ? 'body' : focused.closest('#blueprint-status-memo') ? 'memo' : 'status';

    cancelAnimationFrame(frame);
    if (keyboard && editing && body.contains(document.activeElement)) {
      frame = requestAnimationFrame(() => {
        if (body.contains(document.activeElement)) revealInBody(document.activeElement);
      });
    }
  }

  window.visualViewport?.addEventListener('resize', fitViewport);
  window.visualViewport?.addEventListener('scroll', fitViewport);
  screen.addEventListener('focusin', fitViewport);

  document.getElementById('btn-story-blueprint').addEventListener('click', () => {
    switchScreen(screen.id, null, { type: 'instant' });
    go('menu');
  });
})();
