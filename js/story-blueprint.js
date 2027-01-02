(() => {
  'use strict';

  const upgradeType = 'narrative-v3';
  const upgradePhases = NARRATIVE_BLUEPRINT_V2.phases.map(phase => {
    if (!phase.groups) {
      return { ...phase, items: phase.items.map(item => {
        const revised = narrativeV2Fields.review.prelude[item.id];
        return { ...item, question: revised.question, formula: revised.base.sentence };
      }) };
    }
    const { titles, items } = narrativeV2Fields.review;
    const groups = phase.groups.map(group => ({
      ...group, title: titles[group.number],
      items: group.items.map(item => {
        const revised = items[item.id];
        return { ...item, title: revised.title, question: revised.question, formula: revised.base.sentence };
      })
    }));
    return { ...phase, groups, items: groups.flatMap(group => group.items) };
  });
  const templates = {
    short: SHORT_STORY_BLUEPRINT,
    ultra: ULTRA_STORY_BLUEPRINT,
    'narrative-v2': NARRATIVE_BLUEPRINT_V2,
    [upgradeType]: {
      ...NARRATIVE_BLUEPRINT_V2, id: upgradeType, title: '18단계 설계도 — 업그레이드 버전', version: '3.0', phases: upgradePhases
    }
  };
  // Keep shared templates intact and add optional planning tools.
  for (const [type, blueprint] of Object.entries(templates)) {
    templates[type] = { ...blueprint, phases: blueprint.phases.map(phase =>
      phase.id === 'prelude' ? { ...phase, items: [...phase.items.flatMap(item => item.id === 'hero' ? [item, {
        id: 'character-charm', title: '캐릭터 매력', core: true,
        question: '이 인물의 매력을 어떤 원형과 공식으로 설계할까?',
        charmPicker: true
      }] : [item]), {
        id: 'theme-question', title: '문제의식 · 주제 질문', core: true,
        question: '이 작품을 통해 어떤 문제를 발견하고 어떤 질문을 남기고 싶은가?',
        themePicker: true
      }] } : phase) };
  }
  const isLongBlueprint = type => type === 'narrative-v2' || type === upgradeType;
  const narrativeItemNumbers = new Map(NARRATIVE_V2_GROUPS.flat()
    .flatMap(group => group.items).map((item, index) => [item.id, index + 1]));
  const screen = document.getElementById('screen-story-blueprint');
  const view = document.getElementById('blueprint-view');
  const body = document.getElementById('blueprint-body');
  const scrollLead = document.getElementById('blueprint-scroll-lead');
  const header = screen.querySelector('.blueprint-header');
  const status = document.getElementById('blueprint-status');
  const footer = document.getElementById('blueprint-footer');
  const dialog = document.getElementById('blueprint-dialog');
  const reader = document.getElementById('blueprint-reader-dialog');
  const confirmDialog = document.getElementById('blueprint-confirm-dialog');
  document.addEventListener('pointerdown', () => screen.classList.remove('uses-keyboard-navigation'), true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Tab' || (['Enter', ' '].includes(event.key) && event.target.closest?.('button, summary, a[href]'))) {
      screen.classList.add('uses-keyboard-navigation');
    }
  }, true);
  const archive = document.getElementById('blueprint-archive-dialog');
  const notice = document.getElementById('blueprint-notice');
  const prefix = 'narrative_blueprint_v1:';
  const draftPrefix = 'narrative_blueprint_draft_v1:';
  const unsavedDrafts = new Map();
  let draftSlot;
  const dateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });
  const transferDateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'medium' });
  let draft, activeStep, mode, expanded, oneColumn, needsWork, editorFrom;
  let syncExpandedStep;
  let editorUpdateProgress;
  let page = 'menu';
  let researchStage;
  let researchInstance;
  let researchChrome;
  let researchExpanded = false;
  let researchReaderColumns = false;
  let researchReaderTarget;
  const researchExamples = new Set();
  let researchStageParent;
  let statusOpen = true;
  let footerOpen = true;
  let statusPage = 0;
  let memoOpen = false;
  let archiveType;
  let archiveReturn = null;
  let suppressPanelClick = false;
  let suppressStatusSwipeUntil = 0;
  const openExamples = new Set();
  const hasItemTools = () => draft?.type === 'short' || isLongBlueprint(draft?.type);

  const template = () => templates[draft.type];
  const phases = () => template().phases;
  const steps = () => template().review.length ? [...phases(), { id: 'review', title: '최종 검수' }] : phases();
  const nameOf = entry => entry.title.trim() || '제목 없는 작품';
  const text = (entry, id) => {
    const value = entry.values[id] ?? '';
    return id === 'theme-question' ? narrativeThemePicker.displayValue(value) :
      id === 'character-charm' ? narrativeCharacterCharm.displayValue(value) : value;
  };
  const writtenText = (entry, item) => narrativeV2Fields.writtenText(entry, item, text(entry, item.id));
  const key = entry => prefix + entry.id;
  const newSlot = type => draftPrefix + 'new:' + type;
  const archiveSlot = entry => draftPrefix + 'archive:' + entry.id;
  const transferFormat = 'narrative-blueprint';
  const transferVersion = 1;
  const storedMode = entry => entry.mode === 'core' && entry.type === 'short' ? 'core' : 'full';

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

  let noticeFade, noticeClear;
  let noticeTarget = notice;
  function tell(message = '', error = false) {
    clearTimeout(noticeFade);
    clearTimeout(noticeClear);
    const destination = archive.open ? archive.querySelector('.blueprint-archive-notice')
      : reader.open ? reader.querySelector('.blueprint-reader-notice') : notice;
    if (noticeTarget !== destination) noticeTarget.textContent = '';
    noticeTarget = destination;
    destination.classList.remove('is-fading');
    if (message && !error) {
      noticeFade = setTimeout(() => destination.classList.add('is-fading'), 3000);
      noticeClear = setTimeout(() => { destination.textContent = ''; }, 3700);
    }
    destination.textContent = message;
    destination.classList.toggle('is-error', error);
  }

  function fresh(type = draft.type) {
    const { phases, version } = templates[type];
    const now = new Date().toISOString();
    const id = globalThis.crypto?.randomUUID?.() ?? Date.now() + '-' + Math.random().toString(36).slice(2);
    return {
      id, type, title: '', version,
      values: {}, omitted: {}, connections: {}, review: {}, memo: '',
      pages: Object.fromEntries(phases.filter(phase => phase.pages).map(phase => [phase.id, phase.pages])),
      createdAt: now, updatedAt: now
    };
  }

  function parseEntry(raw) {
    try {
      const entry = JSON.parse(raw);
      if (entry && typeof entry.id === 'string' && Object.hasOwn(templates, entry.type)
        && typeof entry.title === 'string' && typeof entry.memo === 'string'
        && Number.isFinite(Date.parse(entry.updatedAt))
        && [entry.values, entry.omitted, entry.connections, entry.review, entry.pages].every(value => value && typeof value === 'object')) return entry;
    } catch {
      // Leave an unreadable record in storage.
    }
    return null;
  }

  function read(storageKey) {
    const raw = localStorage.getItem(storageKey);
    if (raw === null) return null;
    const entry = parseEntry(raw);
    if (entry?.id === storageKey.slice(prefix.length)) return entry;
    tell('일부 설계도를 읽을 수 없습니다.', true);
    return null;
  }

  function readDraft(slot) {
    if (unsavedDrafts.has(slot)) return parseEntry(unsavedDrafts.get(slot).raw);
    try {
      return parseEntry(localStorage.getItem(slot));
    } catch {
      return null;
    }
  }

  function persistDraft(message = '') {
    draft.updatedAt = new Date().toISOString();
    if (mode === 'core' || draft.mode !== undefined) draft.mode = mode;
    const raw = JSON.stringify(draft);
    let previous;
    try {
      previous = localStorage.getItem(draftSlot);
      localStorage.setItem(draftSlot, raw);
      unsavedDrafts.delete(draftSlot);
      if (message || noticeTarget.classList.contains('is-error')) tell(message);
    } catch {
      unsavedDrafts.set(draftSlot, { raw, previous });
      tell('임시 저장하지 못했습니다. 입력 내용은 이 탭에 남아 있습니다. 다시 시도하거나 내보내세요.', true);
    }
  }

  function clearDraft(slot, expected) {
    const raw = JSON.stringify(expected);
    const fallback = unsavedDrafts.get(slot);
    if (fallback?.raw === raw) unsavedDrafts.delete(slot);
    try {
      const stored = localStorage.getItem(slot);
      if (stored === raw || (fallback?.raw === raw && stored === fallback.previous)) {
        localStorage.removeItem(slot);
      }
    } catch {
      // A failed draft cleanup must not undo a successful archive write.
    }
  }

  function writeArchive(entry, message, { preserveUpdatedAt = false } = {}) {
    const updated = { ...entry, updatedAt: preserveUpdatedAt ? entry.updatedAt : new Date().toISOString() };
    try {
      localStorage.setItem(key(entry), JSON.stringify(updated));
      tell(message);
      return updated;
    } catch {
      tell('변경 사항을 보관함에 저장하지 못했습니다. 다시 시도하세요.', true);
      return null;
    }
  }

  function contentsSummary(entry) {
    const blocks = entry.board?.blocks?.length;
    const points = entry.curve && Object.keys(entry.curve).length;
    return [storedMode(entry) === 'core' ? '핵심 설계' : '전체 설계',
      blocks == null ? '기본 보드' : '서사 보드 ' + blocks + '블록',
      points == null ? '기본 곡선' : '서사 곡선 ' + points + '점'].join(' · ');
  }

  function saveToArchive() {
    const snapshot = { ...draft, mode };
    const saved = writeArchive(snapshot, '보관함 저장 완료 · ' + contentsSummary(snapshot));
    if (!saved) return;
    UI_SOUND.play('touch2');
    clearDraft(draftSlot, draft);
    // The open curve and page controls retain the current draft object.
    Object.assign(draft, saved);
    draftSlot = archiveSlot(saved);
  }

  function records(type = archiveType) {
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
    return [...entries.values()].filter(entry => entry.type === type)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  function visibleItems(phase, selectedMode) {
    return phase.items.filter(item => selectedMode === 'full' || item.core);
  }

  function progress(entry, selectedMode, selectedPhases) {
    const phases = selectedPhases ?? templates[entry.type].phases.filter(phase => !preDesignV16.enabled(entry) || phase.id !== 'prelude').filter(phase => !isLongBlueprint(entry.type) || phase.pages);
    const items = phases
      .filter(phase => entry.pages[phase.id] !== 0)
      .flatMap(phase => visibleItems(phase, selectedMode))
      .filter(item => !entry.omitted[item.id] && (!(item.themePicker || item.charmPicker) || String(entry.values[item.id] ?? "").trim()));
    const completed = items.filter(item => {
      const value = entry.values[item.id];
      return (typeof value === 'string' && value.trim().length > 0) ||
        (isLongBlueprint(entry.type) && narrativeV2Fields.hasAnswer(entry, item.id));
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

  const roomPages = ['menu', 'long-menu'];

  function go(next, { keepPosition = false, keepNotice = false, focusBack = true } = {}) {
    const previousScroll = body.scrollTop;
    syncExpandedStep = undefined;
    editorUpdateProgress = undefined;
    cancelSwipe();
    finishFooterDrag(true);
    view.getAnimations().forEach(animation => animation.cancel());
    inputObserver.disconnect();
    percentObserver.disconnect();
    boardMiniObserver.disconnect();
    page = next;
    const editing = page === 'editor' || page === 'research-stage';
    const roomMenu = roomPages.includes(page);
    if (!editing) clearKeyboardGeometry();
    researchChrome = null;
    screen.dataset.page = page;
    screen.toggleAttribute('data-item-tools', page === 'editor' && hasItemTools());
    header.hidden = editing || roomMenu;
    header.querySelector('h1').textContent = page === 'fun-design' ? '재미의 설계' : '서사 설계도';
    footer.classList.toggle('room-menu-footer', roomMenu);
    status.hidden = !editing;
    if (!keepNotice) tell();
    view.toggleAttribute('data-blueprint-paper', page === 'editor' && draft?.type === upgradeType);
    view.replaceChildren();
    status.replaceChildren();
    footer.replaceChildren();

    const labels = { menu: '홈', 'long-menu': '서사 설계도', 'fun-design': '서사 설계도',
      principles: '장편 18단계', research: '장편 18단계',
      'research-stages': '연구 메뉴', 'research-stage': '이전 연구 목록',
      'research-formulas': '연구 메뉴', 'research-compass': '연구 메뉴',
      'research-plan': '18단계 목록', 'research-overview': '18단계 목록', 'research-saves': '18단계 목록',
      editor: '서사 설계도' };
    const back = button('', () => navigateBack(), 'blueprint-back');
    back.id = 'blueprint-back';
    back.setAttribute('aria-label', labels[page] + ' 돌아가기');
    back.append(icon(roomMenu ? 'left' : 'back'));

    if (roomMenu) {
      back.classList.add('room-menu-back', 'pressable');
      const panel = element('div', undefined, 'room-menu-panel');
      const title = { menu: '서사 설계도', 'long-menu': '장편 18단계' }[page];
      panel.append(element('h2', title, 'room-menu-title'));
      const nav = element('nav', undefined, 'blueprint-menu room-menu-links');
      nav.setAttribute('aria-label', title + ' 메뉴');
      if (page === 'menu') {
        nav.classList.add('blueprint-tile-grid');
        nav.append(
          menuButton('장편 18단계', 'milestones', () => go('long-menu'), true),
          menuButton('재미의 설계', 'funSpark', () => go('fun-design'), true),
          menuButton('초단편', 'mini', () => startNewEditor('ultra'), true),
          menuButton('단편 / 장편', 'books', () => startLongEditor('menu', upgradeType), true));
      } else {
        nav.append(
          menuButton('창작 원리', 'target', () => go('principles')),
          menuButton('18단계 서사 구조', 'layout', () => go('research')),
          menuButton('18단계 설계도', 'book', () => startLongEditor()));
      }
      panel.append(nav);
      view.append(panel);
    } else if (page === 'fun-design') {
      funDesign.mount(view, { element, button, icon, copy, tell });
    } else if (page === 'principles') {
      view.append(pageHeading('창작 원리'), ...STORY_BLUEPRINT_PRINCIPLES.map(renderPrinciple));
    } else if (page.startsWith('research')) {
      renderNarrativeResearch(view, page, researchStage, {
        element, button, go, copy, tell, confirmAction, confirmReset, field, iconButton, textarea, renderArtwork,
        renderExampleGroup, renderWorkExample, mountResearchEditor: model => mountResearchEditor(model, back),
        expanded: researchExpanded, examplesVisible: id => researchExamples.has(id),
        instanceId: researchInstance, openStage(number, instanceId) {
        if (page !== 'research-stage') {
          researchStageParent = page;
          footerOpen = true;
        }
        researchExpanded = false;
        researchStage = number;
        researchInstance = instanceId;
        go('research-stage');
      } });
    } else {
      renderEditor(back);
    }
    if (roomMenu) footer.append(back);
    else if (page === 'fun-design') {
      const actions = row(back);
      if (readDraft(newSlot('short'))?.type === 'short') {
        actions.append(button('기존 7단계 초안', () => startNewEditor('short')));
      }
      if (records('short').length) actions.append(button('기존 7단계 보관함', () => openArchive('short')));
      footer.append(actions);
    } else if (!editing) footer.append(row(back));
    if (editing) {
      measureStatus();
      measureFooter();
    }
    body.scrollTop = keepPosition ? previousScroll : editing ? scrollLead.offsetHeight : 0;
    fitViewport();
    if (focusBack) back.focus({ preventScroll: true });
  }

  function icon(name) {
    const paths = {
      funSpark: 'M12 2c0 6 2 8 8 8-6 0-8 2-8 8 0-6-2-8-8-8 6 0 8-2 8-8zM20 15v6m-3-3h6',
      layers: 'm12 3 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5M3 16l9 5 9-5',
      cycle: 'M4 11a8 8 0 0 1 13-6l3 3m0-5v5h-5m5 5a8 8 0 0 1-13 6l-3-3m0 5v-5h5',
      sliders: 'M5 3v18m7-18v18m7-18v18M2 8h6m1 8h6m1-6h6',
      scales: 'M12 3v17m-5 1h10M4 7h16M6 7l-3 7h6L6 7zm12 0-3 7h6l-3-7z',
      gem: 'm3 9 4-5h10l4 5-9 12L3 9zm0 0h18M9 9l3 12 3-12',
      sunrise: 'M3 17h18M6 16a6 6 0 1 1 12 0M12 3v2M4 6l2 2m14-2-2 2M5 21h14',
      bookmark: 'M6 3h12v18l-6-4-6 4z',
      back: 'M19 12H5m6-6-6 6 6 6',
      milestones: 'M4 20h5v-5h5v-5h6M16 6l4 4-4 4M4 15v5',
      books: 'M3 4h5v16H3zm5 2h5v14H8zm6 0 4-2 4 14-4 2z',
      mini: 'M7 3h8l4 4v14H5V3zm7 0v5h5M8 12h8m-8 4h5',
      book: 'M12 5C8 2 5 3 3 4v15c4-1 7-1 9 2 2-3 5-3 9-2V4c-2-1-5-2-9 1zm0 0v16',
      archive: 'M3 4h18v5H3zm2 5v11h14V9m-9 4h4',
      edit: 'M11 4H4v16h16v-7m-9 1 1-4 7-7 3 3-7 7z',
      left: 'm15 5-7 7 7 7',
      memo: 'M4 6h16M4 12h16M4 18h11',
      eyeOff: 'm3 3 18 18M10 10a3 3 0 0 0 4 4M7 7a13 13 0 0 0-5 5c4 6 11 8 16 4m2-2 2-2C18 6 13 4 9 6',
      eye: 'M2 12c5-7 15-7 20 0-5 7-15 7-20 0zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
      trash: 'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7',
      devices: 'M3 4h15v9H3zm2 12h6m5-5h5v10h-5zm2 7h1',
      share: 'M12 16V2m-4 4 4-4 4 4M8 9H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-3',
      document: 'M5 2h9l5 5v15H5zm9 0v6h5M8 12h8m-8 4h7',
      sparkle: 'M19 21l-5-5m2-5a6 6 0 1 1-12 0 6 6 0 0 1 12 0zm3-9c0 3-1 4-4 4 3 0 4 1 4 4 0-3 1-4 4-4-3 0-4-1-4-4z',
      person: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2',
      target: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zm-5 0a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
      clash: 'm13 2-9 12h7l-1 8 10-12h-8z',
      landscape: 'M3 20h18l-6-10-4 5-3-3zm6-13a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
      hook: 'M13 5a2 2 0 1 1 4 0 2 2 0 0 1-4 0zm2 2v9a5 5 0 0 1-10 0v-3m-2 2 2-2 2 2',
      clipboard: 'M8 4H5v17h14V4h-3M8 3h8v4H8zm1 10h6m-6 4h6',
      pencil: 'm4 16-1 5 5-1L21 7l-4-4zM14 6l4 4',
      right: 'm9 5 7 7-7 7',
      reset: 'M20 7v5h-5m5 0a8 8 0 1 0-2 6',
      layout: 'M4 5h16v14H4zm7 0v14m3-9h3m-3 4h3',
      curvePlus: 'M12 5v14M5 12h14',
      curveUndo: 'M9 5 4 10l5 5m-5-5h10a5 5 0 0 1 0 10',
      diagonal: 'M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7',
      expand: 'm7 9 5-5 5 5m-10 6 5 5 5-5',
      collapse: 'm7 5 5 5 5-5m-10 14 5-5 5 5',
      save: 'M4 4h13l3 3v13H4zm4 0v6h8V4M8 20v-6h8v6'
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

  function menuButton(label, image, action, tile = false) {
    const control = button('', action, 'room-menu-link pressable');
    control.append(icon(image), element('span', label));
    if (!tile) control.append(icon('right'));
    return control;
  }

  async function startLongEditor(from = 'long-menu', type = 'narrative-v2') {
    const origin = view.firstElementChild;
    try {
      await narrativeV2Fields.load();
      if (origin === view.firstElementChild) startNewEditor(type, from);
    } catch {
      if (origin === view.firstElementChild) tell('창작 자료를 읽을 수 없습니다. 연결을 확인하고 다시 시도하세요.', true);
    }
  }

  function startNewEditor(type, from = 'menu') {
    const slot = newSlot(type);
    const pending = readDraft(slot);
    startEditor(pending?.type === type ? pending : fresh(type), slot, from);
  }

  async function startArchivedEditor(entry) {
    if (isLongBlueprint(entry.type)) {
      const origin = archive.firstElementChild;
      try { await narrativeV2Fields.load(); } catch {
        if (archive.open && origin === archive.firstElementChild) tell('창작 자료를 읽을 수 없습니다.', true);
        return;
      }
      if (!archive.open || origin !== archive.firstElementChild) return;
    }
    archive.close();
    const slot = archiveSlot(entry);
    const pending = readDraft(slot);
    if (page === 'editor' && entry.id === draft?.id && (pending || JSON.stringify(entry) === JSON.stringify(draft))) return;
    // Continuing a saved work replaces the active editor, not its navigation
    // parent. Swipes and the footer back button must never reopen another work.
    startEditor(pending?.id === entry.id && pending.type === entry.type ? pending : entry, slot, 'menu');
  }

  function startEditor(entry, slot, from) {
    draft = entry;
    draftSlot = slot;
    activeStep = 0;
    mode = storedMode(entry);
    expanded = false;
    oneColumn = false;
    needsWork = false;
    statusOpen = true;
    footerOpen = true;
    statusPage = 0;
    memoOpen = false;
    openExamples.clear();
    editorFrom = from;
    go('editor');
  }

  function renderArchive({ keepPosition = false } = {}) {
    const scroll = archive.scrollTop;
    const heading = pageHeading('보관함');
    heading.id = 'blueprint-archive-title';
    const announcement = archive.querySelector('.blueprint-archive-notice')
      ?? element('p', undefined, 'blueprint-archive-notice blueprint-toast');
    announcement.setAttribute('role', 'status');
    const list = element('div', undefined, 'blueprint-archive-list');
    const importButton = button('데이터 불러오기', openImport);
    importButton.setAttribute('aria-haspopup', 'dialog');
    importButton.prepend(icon('clipboard'));
    const tools = row(heading, importButton, button('닫기', closeArchiveExplicit));
    tools.classList.add('blueprint-archive-tools');
    archive.replaceChildren(tools, announcement, element('p', '이 브라우저에 저장됩니다.', 'blueprint-muted'), list);
    archive.scrollTop = 0;
    const entries = records();
    if (!entries.length) {
      list.append(element('p', '저장된 설계도가 없습니다.'));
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
        try {
          const existing = read(key(entry));
          if (!existing || existing.type !== entry.type) {
            renderArchive();
            tell('보관함의 작품이 변경되었습니다. 목록을 확인해 주세요.', true);
            return;
          }
          if (writeArchive({ ...existing, title: titleInput.value }, '작품명을 변경했습니다.')) {
            renderArchive({ keepPosition: true });
          }
        } catch {
          tell('보관함에 접근할 수 없습니다. 작품명은 유지됩니다.', true);
        }
      });
      item.append(
        element('h3', nameOf(entry)),
        element('p', contentsSummary(entry), 'blueprint-muted'),
        element('p', `${result.percent}% · ${result.completed}/${result.total} · 최종 수정 ${dateFormat.format(updated)}`, 'blueprint-muted'),
        row(
          button('이어서 작성', () => startArchivedEditor(entry), 'blueprint-primary'),
          button('작품명 변경', () => { rename.hidden = false; titleInput.focus(); }),
          button('복제', () => {
            const { id, createdAt, updatedAt } = fresh(entry.type);
            const copy = { ...structuredClone(entry), id, createdAt, updatedAt, title: nameOf(entry) + ' (복제)' };
            if (writeArchive(copy, '설계도를 복제했습니다.')) renderArchive({ keepPosition: true });
          }),
          button('삭제', async () => {
            if (!await confirmAction(`「${nameOf(entry)}」 설계도를 삭제하시겠습니까?`, '삭제')) return;
            try {
              localStorage.removeItem(key(entry));
              tell('설계도를 삭제했습니다.');
              renderArchive({ keepPosition: true });
            } catch {
              tell('삭제하지 못했습니다. 다시 시도하세요.', true);
            }
          })
        ),
        rename
      );
      list.append(item);
    }
    if (keepPosition) archive.scrollTop = scroll;
  }

  function resizeInput(input, caretOffset = null) {
    if (!input.offsetWidth) return;
    // Measure outside the scroll flow so a tall textarea never briefly shrinks
    // to its default rows and clamps the editor's current scroll position.
    const measure = input.cloneNode(false);
    measure.removeAttribute('aria-label');
    measure.setAttribute('aria-hidden', 'true');
    measure.tabIndex = -1;
    measure.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;height:auto;';
    measure.style.width = getComputedStyle(input).width;
    input.parentElement.append(measure);
    const inset = measure.offsetHeight - measure.clientHeight;
    if (!input.matches('.narrative-formula-blank')) {
      measure.value = input.value;
      input.style.height = Math.ceil(measure.scrollHeight + inset) + 'px';
    }
    if (caretOffset !== null) {
      measure.rows = 1;
      measure.value = input.value.slice(0, caretOffset) + '\u200b';
      const caretBottom = input.getBoundingClientRect().top + measure.scrollHeight + inset;
      const { top, bottom } = writingBounds();
      const lineHeight = parseFloat(getComputedStyle(input).lineHeight) || 20;
      if (caretBottom > bottom - 8) body.scrollTop += caretBottom - bottom + 8;
      else if (caretBottom - lineHeight < top + 8) body.scrollTop += caretBottom - lineHeight - top - 8;
    }
    measure.remove();
  }

  const inputObserver = new ResizeObserver(entries => {
    for (const { target } of entries) {
      const width = target.clientWidth;
      if (!width || target.dataset.width === String(width)) continue;
      target.dataset.width = width;
      resizeInput(target);
    }
  });

  function textarea(label, value, placeholder, onInput, persist = persistDraft) {
    const input = element('textarea');
    input.rows = 2;
    input.value = value;
    input.placeholder = placeholder;
    input.setAttribute('aria-label', label);
    input.addEventListener('input', () => {
      if (body.contains(input)) {
        caretAnchor = { input, offset: input.selectionEnd };
        resizeInput(input, caretAnchor.offset);
      } else {
        resizeInput(input);
      }
      onInput(input.value);
      persist();
    });
    inputObserver.observe(input);
    return input;
  }

  function writingBounds() {
    const bounds = body.getBoundingClientRect();
    const bottom = Math.min(bounds.bottom, footer.getBoundingClientRect().top || bounds.bottom);
    const panelBottom = status.getBoundingClientRect().bottom;
    return { top: Math.min(bottom - 28, Math.max(bounds.top, panelBottom)), bottom };
  }

  function revealInBody(target, alignStart = false) {
    const { top, bottom } = writingBounds();
    const item = target.getBoundingClientRect();
    if (alignStart || (item.top < top && item.bottom < bottom)) {
      body.scrollTop += item.top - top - 8;
    } else if (item.top >= top && item.bottom > bottom - 8) {
      body.scrollTop += Math.min(item.bottom - bottom + 8, item.top - top - 8);
    }
  }

  body.addEventListener('scroll', () => syncExpandedStep?.(), { passive: true });

  function selectStep(index, { itemId, focusId } = {}) {
    if (index < 0 || index >= steps().length) return;
    activeStep = index;
    expanded = false;
    // The stage navigation changes only writing content. Rebuilding the top
    // carousel during every swipe resets its translated pages for a frame.
    if (page === 'editor' && draft.type === upgradeType && editorUpdateProgress) {
      syncExpandedStep = undefined;
      cancelSwipe();
      finishFooterDrag(true);
      view.getAnimations().forEach(animation => animation.cancel());
      view.querySelectorAll('textarea').forEach(input => inputObserver.unobserve(input));
      tell();
      view.replaceChildren(renderStep(steps()[index], editorUpdateProgress));
      footer.replaceChildren();
      const back = button('', () => navigateBack(), 'blueprint-back');
      back.id = 'blueprint-back';
      back.setAttribute('aria-label', '서사 설계도 돌아가기');
      renderEditorFooter(back);
      editorUpdateProgress();
      measureStatus();
      measureFooter();
      body.scrollLeft = 0;
      body.scrollTop = scrollLead.offsetHeight;
      fitViewport();
    } else go('editor', { focusBack: false });
    const target = itemId ? document.getElementById('blueprint-item-' + itemId) : document.getElementById('blueprint-step-' + steps()[index].id);
    if (itemId && target.closest('.pre16-legacy')) target.closest('.pre16-legacy').open = true;
    const heading = target.querySelector(itemId ? 'h4' : 'h3');
    heading.tabIndex = -1;
    const requested = focusId && document.getElementById(focusId);
    const focus = requested && !requested.disabled ? requested : heading;
    focus.focus({ preventScroll: true });
    if (itemId) revealInBody(target, true);
  }

  function stageTint(fill) {
    if (fill === 100) return 100;
    if (fill >= 75) return 65;
    if (fill >= 50) return 55;
    if (fill >= 25) return 40;
    return fill > 0 ? 20 : 0;
  }

  function renderAllocation(updateProgress) {
    const panel = element('section', undefined, 'blueprint-allocation');
    const inputs = element('div', undefined, 'blueprint-page-inputs');
    const useStageTint = draft.type !== 'ultra';
    inputs.classList.toggle('has-stage-tint', useStageTint);
    const controls = allocation(draft).stages.map(({ phase }) => {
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
        persistDraft();
      });
      count.addEventListener('blur', () => {
        count.value = draft.pages[phase.id];
        count.setCustomValidity('');
      });
      const label = field(phase.title, count);
      label.append(range);
      label.dataset.stage = phase.id;
      label.style.setProperty('--stage-color', phase.color);
      inputs.append(label);
      return { count, range, label };
    });
    async function restore() {
      if (!await confirmReset(template().pageTarget + '페이지 기본값으로 복원하시겠습니까?')) return;
      allocation(draft).stages.forEach(({ phase }, index) => {
        const control = controls[index];
        draft.pages[phase.id] = phase.pages;
        control.count.value = phase.pages;
        control.count.setCustomValidity('');
      });
      updateProgress();
      persistDraft();
    }
    panel.append(inputs);
    return {
      panel, restore,
      update({ stages, total }) {
        inputs.style.gridTemplateColumns = stages.map(({ count }) =>
          'minmax(var(--page-column-min), ' + (total ? count : 1) + 'fr)').join(' ');
        const currentPhase = phases()[activeStep]?.id;
        stages.forEach(({ phase, range }, index) => {
          const control = controls[index];
          const result = progress(draft, mode, [phase]);
          control.range.textContent = range;
          const fill = result.total ? result.completed / result.total * 100 : 0;
          control.label.style.setProperty('--fill', fill + '%');
          if (useStageTint) control.label.style.setProperty('--stage-tint', stageTint(fill) + '%');
          control.label.classList.toggle('is-current-stage', useStageTint && currentPhase === phase.id);
          control.label.classList.toggle('is-excluded', result.total === 0);
          const progressText = result.total ? `작성 ${result.completed}/${result.total}` : '작성 대상 없음';
          control.count.title = `${phase.title} ${range} · ${progressText}`;
          control.range.id = 'blueprint-pages-' + phase.id;
          control.count.setAttribute('aria-describedby', control.range.id);
          const step = document.getElementById('blueprint-step-' + phase.id);
          if (step) step.querySelector('.blueprint-range').textContent = range;
        });
      }
    };
  }

  const itemArtwork = {
    concept: { symbol: 'sparkle' }, hero: { symbol: 'person' }, intro: { symbol: 'person' },
    desire: { symbol: 'target' }, goal: { symbol: 'target' }, conflict: { symbol: 'clash' },
    context: { symbol: 'landscape' }, hook: { symbol: 'hook' }, progress: { symbol: 'clash' },
    relation: { symbol: 'person' }, bond: { symbol: 'person' }, trigger: { symbol: 'clash' },
    appeal: { symbol: 'sparkle' }, expect: { symbol: 'sparkle' }, experience: { symbol: 'sparkle' },
    ending: { symbol: 'target' }, result: { symbol: 'target' }, decision: { symbol: 'target' },
    stakes: { symbol: 'clash' }, crisis: { symbol: 'clash' }, pressure: { symbol: 'clash' },
    launch: { symbol: 'clash' }, attempt: { symbol: 'target' }, setup: { symbol: 'document' },
    turn: { symbol: 'reset' }, new: { symbol: 'landscape' }, change: { symbol: 'reset' },
    key: { symbol: 'target' }, act: { symbol: 'clash' }, peak: { symbol: 'sparkle' },
    payoff: { symbol: 'target' }, last: { symbol: 'landscape' }
  };

  const travelArt = {
    daily: 'images/narrative/want/w1/ansik.jpg',
    desire: 'images/narrative/want/w1/mylife.jpg',
    attempt: 'images/narrative/want/w2/gang.jpg',
    hero: 'images/character/group/human.jpg',
    idea: 'images/character/race/muse.jpg',
    change: 'images/character/race/phoenix.jpg',
    risk: 'images/narrative/group/want_01.jpg',
    power: 'images/narrative/group/want_02.jpg',
    freedom: 'images/narrative/group/want_03.jpg',
    experience: 'images/narrative/group/want_04.jpg',
    bond: 'images/narrative/group/want_05.jpg',
    reward: 'images/narrative/group/want_06.jpg',
    growth: 'images/narrative/group/want_08.jpg',
    recovery: 'images/narrative/group/want_10.jpg',
    clash: 'images/narrative/group/want_11.jpg',
    secret: 'images/narrative/group/want_12.jpg'
  };
  const shortTravelArt = {
    concept: 'idea', hero: 'hero', desire: 'desire', conflict: 'clash', appeal: 'experience', ending: 'reward',
    hook: 'secret', intro: 'hero', context: 'daily', relation: 'bond', expect: 'idea',
    trigger: 'change', goal: 'desire', stakes: 'risk', launch: 'attempt',
    attempt: 'attempt', experience: 'experience', progress: 'growth', bond: 'bond', setup: 'secret',
    turn: 'change', new: 'secret', crisis: 'risk', pressure: 'power', key: 'idea',
    decision: 'desire', act: 'clash', peak: 'power', payoff: 'reward', result: 'reward',
    change: 'change', last: 'recovery'
  };
  const longTravelArt = [
    ['daily', 'desire', 'hero'], ['clash', 'growth'], ['change', 'freedom'], ['desire', 'attempt'],
    ['risk', 'power'], ['idea', 'attempt'], ['attempt', 'growth'], ['power', 'reward'],
    ['secret', 'hero'], ['secret', 'clash'], ['secret', 'change'], ['idea', 'freedom'],
    ['change', 'power'], ['reward', 'risk'], ['recovery', 'freedom'], ['clash', 'desire'],
    ['growth', 'bond'], ['recovery', 'daily']
  ];

  // Dedicated artwork for all 45 items of the short/long blueprint.
  const dedicatedArtwork = Object.freeze({
    "concept": "pre-01-core-concept.webp",
    "hero": "pre-02-protagonist.webp",
    "character-charm": "pre-03-character-charm.webp",
    "desire": "pre-04-desire-motivation.webp",
    "conflict": "pre-05-core-conflict.webp",
    "appeal": "pre-06-core-entertainment.webp",
    "ending": "pre-07-destination.webp",
    "theme-question": "pre-08-theme-question.webp",
    "S01-01": "01-current-state.webp",
    "S01-02": "02-desire-constraint.webp",
    "S01-03": "03-character-introduction.webp",
    "S02-01": "04-conflict-point.webp",
    "S02-02": "05-value-demonstration.webp",
    "S03-01": "06-trigger-event.webp",
    "S03-02": "07-new-goal-task.webp",
    "S04-01": "08-reaction-motivation.webp",
    "S04-02": "09-resolve-to-act.webp",
    "S05-01": "10-pressure-obstacle.webp",
    "S05-02": "11-narrowed-options.webp",
    "S06-01": "12-solution-clue.webp",
    "S06-02": "13-next-attempt.webp",
    "S07-01": "14-attempt-result.webp",
    "S07-02": "15-experience-accumulation.webp",
    "S08-01": "16-ability-application.webp",
    "S08-02": "17-achievement.webp",
    "S09-01": "18-inner-conflict.webp",
    "S09-02": "19-attitude-to-conflict.webp",
    "S10-01": "20-problem-root.webp",
    "S10-02": "21-new-dilemma.webp",
    "S11-01": "22-truth-test.webp",
    "S11-02": "23-changed-meaning.webp",
    "S12-01": "24-rediscovery.webp",
    "S12-02": "25-new-solution-direction.webp",
    "S13-01": "26-foreshadowing.webp",
    "S13-02": "27-situation-reversal.webp",
    "S14-01": "28-gain-loss.webp",
    "S14-02": "29-remaining-problem.webp",
    "S15-01": "30-acceptance-farewell.webp",
    "S15-02": "31-changed-choice.webp",
    "S16-01": "32-final-obstacle.webp",
    "S16-02": "33-choice-resolution.webp",
    "S17-01": "34-fruit-of-action.webp",
    "S17-02": "35-future-clue.webp",
    "S18-01": "36-changed-daily-life.webp",
    "S18-02": "37-lingering-scene.webp",
  });
  const dedicatedArtworkRoot = 'images/core/blueprint/items/';

  function itemImage(id) {
    if (isLongBlueprint(draft?.type) && dedicatedArtwork[id]) return dedicatedArtworkRoot + dedicatedArtwork[id];
    const stage = /^S(\d+)-(\d+)$/.exec(id);
    return travelArt[stage ? longTravelArt[Number(stage[1]) - 1]?.[Number(stage[2]) - 1] : shortTravelArt[id]];
  }

  function renderArtwork(id, src) {
    const artwork = itemArtwork[id];
    const frame = element('div', undefined, 'blueprint-item-art');
    frame.setAttribute('aria-hidden', 'true');
    if (src) {
      if (src.startsWith(dedicatedArtworkRoot)) frame.classList.add('is-dedicated');
      const image = element('img');
      image.src = src;
      image.loading = 'lazy';
      image.width = image.height = 54;
      image.addEventListener('error', () => image.replaceWith(icon(artwork?.symbol ?? 'document')), { once: true });
      image.alt = '';
      frame.append(image);
    } else {
      frame.append(icon(artwork?.symbol ?? 'document'));
    }
    return frame;
  }

  // Use 45P source IDs to connect equivalent functions in the 4P template.
  const ultraPrincipleLinks = {
    concept: ['concept'], appeal: ['experience'], hero: ['hero'], destination: ['ending', 'result'],
    hook: ['hook'], intro: ['intro', 'context', 'relation'], event: ['attempt', 'experience'],
    expect: ['expect'], develop: ['experience', 'progress'], setup: ['setup'],
    peak: ['peak'], last: ['last'], review: ['review']
  };

  function renderPrinciple(principle) {
    const card = element('details', undefined, 'blueprint-principle blueprint-principle-card');
    card.append(element('summary', principle.id + ' · ' + principle.title));
    const content = element('div', undefined, 'blueprint-principle-content');
    content.append(element('p', principle.description));
    for (const { label, text } of principle.details) {
      const line = element('p');
      line.append(element('strong', label + ': '), text);
      content.append(line);
    }
    card.append(content);
    return enableBlueprintReferenceCard(card);
  }

  function relatedPrinciples(itemId) {
    const ids = draft.type === 'ultra' ? (ultraPrincipleLinks[itemId] ?? [itemId]) : [itemId];
    const matches = STORY_BLUEPRINT_PRINCIPLES.filter(principle => principle.items.some(id => ids.includes(id)));
    if (!matches.length) return null;
    const section = element('div', undefined, 'blueprint-related-principles');
    section.append(...matches.map(renderPrinciple));
    return section;
  }

  function referenceList(title, lines) {
    const details = element('details', undefined, 'blueprint-principle');
    const list = element('ul', undefined, 'blueprint-principle-content');
    list.append(...lines.map(line => element('li', line)));
    details.append(element('summary', title), list);
    return enableBlueprintReferenceCard(details);
  }

  function renderExampleGroup(title, className, entries, collapsible = false) {
    const group = element(collapsible ? 'details' : 'div', undefined, 'blueprint-example-group');
    const list = element('ul', undefined, className);
    list.setAttribute('role', 'list');
    list.append(...entries);
    group.append(element(collapsible ? 'summary' : 'p', title, 'blueprint-example-label'), list);
    return collapsible ? enableBlueprintReferenceCard(group) : group;
  }

  function renderWorkExample(example) {
    const box = element('li');
    const separator = example.indexOf(' — ');
    if (separator < 0) box.textContent = example;
    else box.append(element('strong', example.slice(0, separator)), example.slice(separator));
    return box;
  }

  function renderItem(item, stepId, updateProgress) {
    if (item.charmPicker) {
      const section = element('section', undefined, 'blueprint-item blueprint-edit-item theme-field charm-field');
      section.id = 'blueprint-item-' + item.id;
      const heading = element('div', undefined, 'blueprint-item-heading');
      if (isLongBlueprint(draft?.type)) heading.append(renderArtwork(item.id, itemImage(item.id)));
      heading.append(element('h4', item.title), element('p', item.question, 'blueprint-question'));
      const selected = element('div', undefined, 'charm-applied');
      narrativeCharacterCharm.renderApplied(selected, draft.values[item.id]);
      const choose = button('캐릭터 매력 선택', () => {
        narrativeCharacterCharm.open({
          current: draft.values[item.id], confirmReset,
          apply(value) {
            draft.values[item.id] = value;
            narrativeCharacterCharm.renderApplied(selected, value);
            updateProgress();
            persistDraft();
          }
        });
      }, 'theme-open');
      choose.setAttribute('aria-haspopup', 'dialog');
      section.append(heading, selected, choose);
      return section;
    }
    if (item.themePicker) {
      const section = element('section', undefined, 'blueprint-item blueprint-edit-item theme-field');
      section.id = 'blueprint-item-' + item.id;
      const heading = element('div', undefined, 'blueprint-item-heading');
      const title = element('h4', item.title);
      const question = element('p', item.question, 'blueprint-question');
      const fields = element('div', undefined, 'theme-main-fields');
      const controls = {};
      const parts = narrativeThemePicker.partsFor(text(draft, item.id));
      const definitions = [
        ['heading', '선택 항목', '선택한 항목 또는 직접 입력'],
        ['issue', '문제의식', '발견한 문제를 적어 보세요.'],
        ['question', '주제 질문', '작품이 남기고 싶은 질문을 적어 보세요.']
      ];
      const currentValue = () => narrativeThemePicker.compose(controls.heading.value, controls.issue.value, controls.question.value);
      for (const [key, label, placeholder] of definitions) {
        const field = element('label', undefined, 'theme-main-field');
        const input = textarea(label, parts[key], placeholder, () => {
          draft.values[item.id] = currentValue();
          updateProgress();
        });
        if (key === 'heading') {
          input.rows = 1;
          input.classList.add('theme-main-title');
        }
        controls[key] = input;
        field.append(element('span', label, 'theme-main-caption'), input);
        fields.append(field);
      }
      const choose = button('문제의식 · 주제 질문 찾기', () => {
        narrativeThemePicker.open({
          current: currentValue(),
          confirmReset,
          apply(value) {
            draft.values[item.id] = value;
            const next = narrativeThemePicker.partsFor(value);
            for (const [key, input] of Object.entries(controls)) {
              input.value = next[key];
              resizeInput(input);
            }
            updateProgress();
            persistDraft();
          }
        });
      }, 'theme-open');
      choose.setAttribute('aria-haspopup', 'dialog');
      if (isLongBlueprint(draft?.type)) heading.append(renderArtwork(item.id, itemImage(item.id)));
      heading.append(title, question);
      section.append(heading, fields, choose);
      return section;
    }
    const section = element('section', undefined, 'blueprint-item blueprint-edit-item');
    section.id = 'blueprint-item-' + item.id;
    const heading = element('div', undefined, 'blueprint-item-heading');
    const title = element('h4', item.title);
    const number = narrativeItemNumbers.get(item.id);
    if (number !== undefined) {
      title.prepend(element('span', number + '.', 'blueprint-item-number'), ' ');
    }
    const question = element('p', item.question, 'blueprint-question');
    question.id = 'blueprint-question-' + item.id;
    const input = textarea(item.title, text(draft, item.id), '', value => {
      draft.values[item.id] = value;
      updateProgress();
    });
    input.setAttribute('aria-describedby', question.id);
    const itemTools = hasItemTools();
    const formula = item.formula ? narrativeV2Fields.renderFormula(() => draft, item, {
      element, button, icon,
      showChooser: !(draft.type === upgradeType && stepId === 'prelude'),
      save() {
        updateProgress();
        persistDraft();
      }
    }) : null;
    if (formula) input.setAttribute('aria-label', item.title + ' 추가 작성');
    const skip = button('', () => {
      draft.omitted[item.id] = !draft.omitted[item.id];
      syncOmission();
      updateProgress();
      persistDraft();
    }, 'blueprint-skip');
    skip.setAttribute('aria-label', item.title + ' 생략');
    function syncOmission() {
      const omitted = !!draft.omitted[item.id];
      input.disabled = omitted;
      input.hidden = omitted;
      if (itemTools) inputRow.hidden = omitted;
      refreshHints();
      if (formula) formula.panel.hidden = omitted;
      if (!omitted) resizeInput(input);
      skip.setAttribute('aria-pressed', omitted);
      skip.title = omitted ? '생략 해제' : '생략';
      skip.replaceChildren(icon(omitted ? 'eye' : 'eyeOff'));
      section.classList.toggle('is-omitted', omitted);
    }

    const hints = element('div', undefined, 'blueprint-examples');
    hints.id = 'blueprint-examples-' + item.id;
    hints.hidden = true;
    let reopenUsage;
    if (formula) {
      let loaded = false;
      hints.loadReferences = () => {
        if (loaded) return;
        if (draft.type === upgradeType) {
          const renderPreludeReferences = stepId === 'prelude' ? target => {
            target.append(
              renderExampleGroup('발상 후보', 'blueprint-idea-tags', item.ideas.map(idea => element('li', idea)), true),
              renderExampleGroup('기존 참고 예시', 'blueprint-work-examples', item.example.split(' / ').map(renderWorkExample), true)
            );
            if (item.note) target.append(element('p', item.note, 'blueprint-hints'));
            const related = relatedPrinciples(item.id);
            if (related) target.append(related);
          } : undefined;
          reopenUsage = narrativeV2Fields.renderUpgradeReferences(hints, item, {
            element, button, openWork: openWorkReader, renderPreludeReferences
          });
        } else narrativeV2Fields.renderReferences(hints, item, element);
        loaded = true;
      };
    } else {
      hints.append(
        renderExampleGroup('발상 후보', 'blueprint-idea-tags', item.ideas.map(idea => element('li', idea)), true),
        renderExampleGroup('작품 사례', 'blueprint-work-examples', item.example.split(' / ').map(renderWorkExample), true)
      );
      if (item.note) hints.append(element('p', item.note, 'blueprint-hints'));
      const related = relatedPrinciples(item.id);
      if (related) hints.append(related);
    }
    const inputRow = itemTools ? element('div', undefined, 'blueprint-item-input-row') : input;
    const exampleButton = itemTools ? iconButton(item.title + ' 예시', 'sparkle', () => {
      if (openExamples.has(item.id)) {
        openExamples.delete(item.id);
        refreshHints();
        return;
      }
      const top = exampleButton.getBoundingClientRect().top;
      for (const previous of view.querySelectorAll('.blueprint-item-example[aria-expanded="true"]')) {
        document.getElementById(previous.getAttribute('aria-controls')).hidden = true;
        previous.setAttribute('aria-expanded', 'false');
      }
      openExamples.clear();
      openExamples.add(item.id);
      hints.querySelectorAll('.blueprint-reference-card[open]').forEach(card => { card.open = false; });
      refreshHints();
      body.scrollTop += exampleButton.getBoundingClientRect().top - top;
    }, 'blueprint-item-example') : null;
    if (exampleButton) {
      exampleButton.setAttribute('aria-controls', hints.id);
      inputRow.append(input, exampleButton);
    }

    function refreshHints() {
      const open = itemTools
        ? openExamples.has(item.id) && !draft.omitted[item.id]
        : openExamples.has(expanded ? steps()[activeStep].id : stepId);
      const opening = open && hints.hidden;
      hints.hidden = !open;
      if (opening) {
        hints.loadReferences?.();
        reopenUsage?.();
      }
      exampleButton?.setAttribute('aria-expanded', open);
    }
    const clear = button('', async () => {
      if (!await confirmAction('이 항목의 작성 내용을 삭제하시겠습니까?', '삭제')) return;
      draft.values[item.id] = '';
      formula?.reset();
      input.value = '';
      resizeInput(input);
      updateProgress();
      persistDraft();
    }, 'blueprint-item-clear');
    clear.setAttribute('aria-label', item.title + ' 작성 내용 삭제');
    clear.append(icon('trash'));
    syncOmission();
    const controls = element('div', undefined, 'blueprint-item-controls');
    controls.append(skip, clear);
    heading.append(renderArtwork(item.id, itemTools ? itemImage(item.id) : undefined), title, controls, question);
    section.append(heading, ...(formula ? [formula.panel] : []), inputRow, hints);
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
        persistDraft();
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

  function applyPhaseAccent(node, phase) {
    if (page !== 'editor' || !hasItemTools() || !phase.color) return false;
    node.dataset.phaseAccent = phase.id;
    node.style.setProperty('--phase-color', phase.color);
    return true;
  }

  // Reuse the uploaded gold ornament in three cropped views. The source has
  // an opaque neutral checkerboard; a chroma-to-alpha filter hides only that
  // neutral backing at render time without changing the saved source asset.
  function preludeOrnament(part, box) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', box);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.classList.add('blueprint-prelude-ornament', 'blueprint-prelude-' + part);
    const defs = document.createElementNS(ns, 'defs');
    const filter = document.createElementNS(ns, 'filter');
    const id = 'blueprint-gold-' + part;
    filter.id = id;
    filter.setAttribute('filterUnits', 'userSpaceOnUse');
    filter.setAttribute('x', '0');
    filter.setAttribute('y', '0');
    filter.setAttribute('width', '2048');
    filter.setAttribute('height', '682');
    filter.setAttribute('color-interpolation-filters', 'sRGB');
    const matrix = document.createElementNS(ns, 'feColorMatrix');
    matrix.setAttribute('type', 'matrix');
    matrix.setAttribute('values', '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  4 0 -4 0 -.08');
    filter.append(matrix);
    defs.append(filter);
    const image = document.createElementNS(ns, 'image');
    const url = 'images/core/blueprint/decorations/gold-quill-divider.webp';
    image.setAttribute('href', url);
    image.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', url);
    image.setAttribute('width', '2048');
    image.setAttribute('height', '682');
    image.setAttribute('filter', 'url(#' + id + ')');
    svg.append(defs, image);
    return svg;
  }

  function renderStep(step, updateProgress) {
    const section = element('section', undefined, 'blueprint-step');
    section.id = 'blueprint-step-' + step.id;
    const heading = element('h3', step.title);
    heading.tabIndex = -1;
    const intro = element('header', undefined, 'blueprint-step-intro');
    const range = element('span', '', 'blueprint-range blueprint-muted');
    if (draft.type === upgradeType && step.id === 'prelude') {
      section.classList.add('blueprint-prelude-paper');
      intro.append(preludeOrnament('feather', '900 142 355 320'));
      heading.prepend(preludeOrnament('left-line', '64 325 785 140'));
      heading.append(preludeOrnament('right-line', '1200 325 790 140'));
    }
    if (applyPhaseAccent(section, step)) {
      heading.append(element('span', ' · ', 'blueprint-phase-separator'), range);
      intro.append(heading);
    } else intro.append(heading, range);
    section.append(intro);
    if (!step.items) {
      section.append(renderReview(), relatedPrinciples('review'));
      return section;
    }
    if (step.purpose) intro.append(element('p', step.purpose, 'blueprint-question'));
    if (isLongBlueprint(draft.type) && step === phases()[0] && !preDesignV16.enabled(draft)) {
      intro.append(element('p', '', 'blueprint-question blueprint-v2-prelude-count'));
    }
    if (step.question) intro.append(element('p', step.question, 'blueprint-question'));
    if (step.id === 'prelude' && preDesignV16.enabled(draft)) {
      intro.querySelectorAll('.blueprint-question').forEach(p => p.remove());
      const previous = element('details', undefined, 'pre16-legacy');
      const oldCount = step.items.filter(item => String(writtenText(draft,item) || '').trim()).length;
      previous.append(element('summary', '기존 사전 설계 · 공식과 선택 자료' + (oldCount ? ' (' + oldCount + '개 기록)' : '')));
      const legacyBody = element('div', undefined, 'pre16-legacy-body');
      // Preserve original IDs, values, formulas, omission flags and selection tools.
      if (template().formulas) legacyBody.append(referenceList('재미 유형별 참고 공식', template().formulas),
        referenceList('운용 원칙', template().guidelines));
      legacyBody.append(...visibleItems(step, mode).map(item => renderItem(item, step.id, updateProgress)));
      previous.append(legacyBody);
      const notebook = preDesignV16.mount(draft, {
        element, button, icon, textarea, persist: persistDraft, confirm: confirmAction, notice: tell,
        reveal: target => revealInBody(target, true), navigate: () => selectStep(1),
        hasLegacy: id => step.items.some(item => item.id === id),
        legacy(id, picker) {
          previous.open = true;
          const target = document.getElementById('blueprint-item-' + id);
          if (!target) return;
          if (picker && target.querySelector('.theme-open')) target.querySelector('.theme-open').click();
          else {
            revealInBody(target, true);
            if (!picker) {
              const example = target.querySelector('.blueprint-item-example');
              if (example && example.getAttribute('aria-expanded') !== 'true') example.click();
              else if (!example && target.querySelector('.blueprint-examples')) {
                openExamples.add(step.id);
                target.querySelector('.blueprint-examples').hidden = false;
              }
            }
          }
        }
      });
      section.append(notebook, previous);
      return section;
    }
    if (preDesignV16.enabled(draft) && step.id !== 'prelude') {
      const references = preDesignV16.stagePanel(draft, step.id, { element, button, persist: persistDraft });
      if (references) section.append(references);
    }
    if (step === phases()[0] && template().formulas) {
      section.append(referenceList('재미 유형별 참고 공식', template().formulas),
        referenceList('운용 원칙', template().guidelines));
    }
    if (step.groups) {
      for (const group of step.groups) {
        const block = element('section', undefined, 'blueprint-v2-substage');
        const subheading = element('h4');
        subheading.append(element('span', group.number, 'blueprint-substage-number'),
          element('span', ' ' + group.title));
        block.append(subheading, ...group.items.map(item => renderItem(item, step.id, updateProgress)));
        section.append(block);
      }
    } else section.append(...visibleItems(step, mode).map(item => renderItem(item, step.id, updateProgress)));
    return section;
  }

  function renderStepNavigation(entries = steps(), current = activeStep, choose = selectStep) {
    const shell = element('div', undefined, 'blueprint-step-strip');
    const nav = element('nav', undefined, 'blueprint-steps-nav');
    nav.setAttribute('aria-label', '단계별 이동');
    const arrows = [-1, 1].map(direction => {
      const control = button('', () => {
        nav.scrollBy({
          left: direction * nav.clientWidth * .65,
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
        });
      }, 'blueprint-step-arrow');
      control.setAttribute('aria-label', direction < 0 ? '이전 단계 태그 보기' : '다음 단계 태그 보기');
      control.append(icon(direction < 0 ? 'left' : 'right'));
      return control;
    });
    let selected;
    const controls = entries.map((step, index) => {
      const control = button(step.title, () => choose(index, { focusId: control.id }));
      control.dataset.sound = CATEGORY_SELECT_SOUND;
      control.id = 'blueprint-nav-' + step.id;
      if (index === current) {
        control.setAttribute('aria-current', 'step');
        applyPhaseAccent(control, step);
        selected = control;
      }
      nav.append(control);
      return control;
    });
    function syncArrows() {
      arrows[0].disabled = nav.scrollLeft <= 1;
      arrows[1].disabled = nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 1;
    }
    nav.addEventListener('scroll', syncArrows, { passive: true });
    shell.append(arrows[0], nav, arrows[1]);
    function revealSelected() {
      nav.scrollLeft = selected.offsetLeft - (nav.clientWidth - selected.offsetWidth) / 2;
      syncArrows();
    }
    return {
      shell, revealSelected,
      setCurrent(index) {
        selected.removeAttribute('aria-current');
        selected.removeAttribute('data-phase-accent');
        selected.style.removeProperty('--phase-color');
        selected = controls[index];
        selected.setAttribute('aria-current', 'step');
        applyPhaseAccent(selected, entries[index]);
        revealSelected();
      }
    };
  }

  const boardMiniObserver = new ResizeObserver(entries => {
    for (const { target } of entries) narrativeBoard.renderMini(target, draft?.board);
  });

  function renderStatus(title, count, meter, totalLabel, allocationUI, custom) {
    const main = element('div', undefined, 'blueprint-status-panel');
    main.id = 'blueprint-status-main';
    const inner = element('div', undefined, 'blueprint-status-inner');
    const meterRow = element('div', undefined, 'blueprint-meter-row');
    meterRow.append(count, meter, totalLabel);
    inner.append(meterRow, allocationUI.panel);
    const owner = custom?.project ?? draft;
    const persist = custom?.persist ?? persistDraft;
    const stages = custom?.curveStages ?? (() => allocation(owner).stages.map(({ phase }) =>
      ({ id: phase.id, title: phase.title })));
    const minimap = button('', () => {
      if (performance.now() < suppressStatusSwipeUntil || main.classList.contains('is-sliding')) return;
      openCurve();
    }, 'blueprint-curve-minimap');
    minimap.setAttribute('aria-label', '서사 곡선 상세 열기');
    minimap.setAttribute('aria-haspopup', 'dialog');
    const hasBoard = !custom;
    const curvePage = hasBoard ? 2 : 1;
    statusPage = Math.max(0, Math.min(statusPage, curvePage));
    main.style.setProperty('--status-rest', -100 * statusPage + '%');
    const boardMini = hasBoard ? button('', () => {
      if (performance.now() < suppressStatusSwipeUntil || main.classList.contains('is-sliding')) return;
      narrativeBoard.open(owner, { persist, confirmReset, updateMini: board => narrativeBoard.renderMini(boardMini, board), opener: boardMini });
    }, 'blueprint-board-minimap') : null;
    if (boardMini) {
      boardMini.setAttribute('aria-label', '서사 보드 열기');
      boardMini.setAttribute('aria-haspopup', 'dialog');
      narrativeBoard.renderMini(boardMini, owner.board);
      main.append(inner, boardMini, minimap);
      boardMiniObserver.observe(boardMini);
      minimap.style.setProperty('--status-page-start', '200%');
    } else main.append(inner, minimap);

    function updateMinimap(points = narrativeCurve.pointsFor(owner.curve, stages())) {
      narrativeCurve.render(minimap, points, { element, mini: true });
    }

    function openCurve() {
      reader.classList.add('is-narrative-curve');
      narrativeCurve.open(reader, owner, stages(), {
        element, button, icon, row, dialog, confirm: confirmAction, persist, updateMini: updateMinimap
      });
      const heading = pageHeading('서사 곡선');
      heading.id = 'blueprint-reader-title';
      reader.prepend(row(heading, button('닫기', () => reader.close())));
      reader.scrollTop = 0;
      showEditorPopup(reader);
    }

    const memoPanel = element('div', undefined, 'blueprint-status-panel');
    memoPanel.id = 'blueprint-status-memo';
    const memo = custom?.memo ?? textarea('메모', draft.memo, '', value => { draft.memo = value; });
    memoPanel.append(field('메모', memo, 'blueprint-status-inner blueprint-field'));

    const memoButton = button('메모', () => {
      memoOpen = !memoOpen;
      syncPanels();
    });
    memoButton.setAttribute('aria-controls', memoPanel.id);
    memoButton.setAttribute('aria-label', '메모');
    memoButton.replaceChildren(icon('memo'));
    function toggleStatus() {
      UI_SOUND.play(CARD_INFO_OPEN_SOUND);
      statusOpen = !statusOpen;
      if (!statusOpen) memoOpen = false;
      syncPanels();
    }
    const grip = button('', toggleStatus, 'blueprint-status-grip');
    grip.setAttribute('aria-label', '상태 정보 접기 또는 펼치기');
    grip.setAttribute('aria-controls', main.id);
    const tools = element('div', undefined, 'blueprint-status-tools');
    const change = custom?.mode ?? button(mode === 'full' ? '전체 설계' : '핵심 설계', () => openChoices('설계도 변경', [
      { label: '핵심 설계', selected: mode === 'core', action: () => changeMode('core') },
      { label: '전체 설계', selected: mode === 'full', action: () => changeMode('full') }
    ]));
    change.id = 'blueprint-change-mode';
    if (!custom && isLongBlueprint(draft.type)) change.hidden = true;
    if (!custom) change.disabled = !phases().some(phase => phase.items.some(item => !item.core));
    change.setAttribute('aria-haspopup', 'dialog');
    const tabs = element('div', undefined, 'blueprint-status-tabs');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', '상단 패널 화면');
    const labels = hasBoard ? ['작품 상태창', '서사 보드 미니맵', '서사 곡선 미니맵'] : ['작품 상태창', '서사 곡선 미니맵'];
    const dots = labels.map((label, index) => {
      const dot = button('', () => selectStatusPage(index), 'blueprint-status-dot');
      dot.setAttribute('aria-label', label);
      tabs.append(dot);
      return dot;
    });
    const switcher = element('div', undefined, 'blueprint-status-switcher');
    switcher.append(grip, tabs);
    const expandCurve = iconButton('서사 곡선 상세 열기', 'diagonal', openCurve, 'blueprint-curve-expand');
    expandCurve.setAttribute('aria-haspopup', 'dialog');
    const actions = row(expandCurve, memoButton);
    tools.append(change, switcher, actions);
    tools.tabIndex = 0;
    tools.setAttribute('role', 'group');
    tools.setAttribute('aria-label', '상태 정보 접기 또는 펼치기');
    tools.addEventListener('click', event => {
      if (!event.target.closest('button')) toggleStatus();
    });
    tools.addEventListener('keydown', event => {
      if (event.target !== tools || !['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      toggleStatus();
    });

    function selectStatusPage(index) {
      const next = Math.max(0, Math.min(curvePage, index));
      if (next !== statusPage) UI_SOUND.play(WORKSPACE_BACK_SOUND);
      statusPage = next;
      if (statusPage === curvePage && !minimap.firstElementChild) updateMinimap();
      syncPanels();
    }

    function syncPanels() {
      status.classList.toggle('is-status-folded', !statusOpen);
      main.inert = !statusOpen;
      memoPanel.inert = !memoOpen;
      main.classList.toggle('is-folded', !statusOpen);
      memoPanel.classList.toggle('is-folded', !memoOpen);
      switcher.classList.toggle('has-tabs', statusOpen);
      tabs.hidden = !statusOpen;
      expandCurve.hidden = !statusOpen || statusPage !== curvePage;
      // Clear any old native horizontal scroll offset (including Safari focus scrolling).
      status.scrollLeft = 0;
      main.scrollLeft = 0;
      main.style.setProperty('--status-rest', -100 * statusPage + '%');
      inner.inert = statusPage !== 0;
      if (boardMini) boardMini.inert = statusPage !== 1;
      minimap.inert = statusPage !== curvePage;
      dots.forEach((dot, index) => dot.setAttribute('aria-pressed', index === statusPage));
      grip.setAttribute('aria-expanded', statusOpen);
      memoButton.setAttribute('aria-expanded', memoOpen);
      // The writing reserve is measured outside the fold interaction.
    }

    const titleField = element('div', undefined, 'blueprint-title-field');
    titleField.append(title, icon('pencil'));
    const reset = custom?.reset ?? iconButton('초기화 및 기본값', 'reset', () => openChoices('초기화 및 기본값', [
      { label: '초기화', image: 'reset', action: resetDraft },
      { label: '기본값', image: 'layout', action: allocationUI.restore }
    ]), 'blueprint-top-reset');
    reset.setAttribute('aria-haspopup', 'dialog');
    const titleRow = element('div', undefined, 'blueprint-title-row');
    titleRow.append(titleField, reset);
    inner.prepend(titleRow);
    status.append(main, tools, memoPanel);
    if (statusPage === curvePage) updateMinimap();
    syncPanels();
    enablePanelDrag(main, inner, syncPanels, selectStatusPage, curvePage, () => {
      if (!minimap.firstElementChild) updateMinimap();
    });
  }

  function enablePanelDrag(panel, content, syncPanels, selectStatusPage, lastPage, prepareMinimap) {
    let drag;
    status.onpointerdown = event => {
      if (!event.isPrimary || event.button !== 0) return;
      suppressPanelClick = false;
      if (screen.classList.contains('has-keyboard')) return;
      const input = event.target.closest('input, textarea, select');
      if (input && document.activeElement === input) return;
      const bounds = panel.getBoundingClientRect();
      const panelHit = panel.contains(event.target) ||
        (event.target === status && event.clientY >= bounds.top && event.clientY <= bounds.bottom);
      status.scrollLeft = 0;
      panel.scrollLeft = 0;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY,
        canSlide: statusOpen && panelHit, axis: '' };
    };
    screen.onpointermove = event => {
      if (drag?.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (drag.canSlide && Math.hypot(dx, dy) >= 10) suppressStatusSwipeUntil = performance.now() + 400;
      if (!drag.axis) {
        if (Math.hypot(dx, dy) < 10) return;
        if (Math.abs(dy) >= Math.abs(dx) * 1.25) {
          drag.axis = 'vertical';
          panel.getAnimations().forEach(animation => animation.cancel());
          drag.height = panel.getBoundingClientRect().height;
          drag.max = content.scrollHeight;
          panel.classList.add('is-dragging');
        } else if (drag.canSlide && Math.abs(dx) >= Math.abs(dy) * 1.25) {
          drag.axis = 'horizontal';
          drag.width = panel.clientWidth;
          prepareMinimap();
          panel.classList.add('is-sliding');
        } else return;
        status.setPointerCapture(event.pointerId);
      }
      if (drag.axis === 'horizontal') {
        if (event.cancelable) event.preventDefault();
        status.scrollLeft = 0;
        const start = -statusPage * drag.width;
        panel.style.setProperty('--status-slide', Math.max(-lastPage * drag.width, Math.min(0, start + dx)) + 'px');
      } else {
        panel.style.height = Math.max(0, Math.min(drag.max, drag.height + dy)) + 'px';
      }
    };
    function finish(event, cancelled) {
      if (drag?.id !== event.pointerId) return;
      const gesture = drag;
      drag = null;
      if (!gesture.axis) return;
      suppressPanelClick = true;
      if (gesture.axis === 'horizontal') {
        suppressStatusSwipeUntil = performance.now() + 400;
        const dx = event.clientX - gesture.x;
        const next = !cancelled && Math.abs(dx) >= Math.min(60, gesture.width * .2)
          ? Math.max(0, Math.min(lastPage, statusPage + (dx < 0 ? 1 : -1))) : statusPage;
        // Commit the drag position before reinstating the transition to its resting page.
        panel.getBoundingClientRect();
        panel.classList.remove('is-sliding');
        panel.style.removeProperty('--status-slide');
        selectStatusPage(next);
        return;
      }
      const from = panel.getBoundingClientRect().height;
      const dy = event.clientY - gesture.y;
      if (!cancelled && Math.abs(dy) >= Math.min(36, gesture.max * .3)) {
        if (statusOpen !== (dy > 0)) UI_SOUND.play(CARD_INFO_OPEN_SOUND);
        statusOpen = dy > 0;
        if (!statusOpen) memoOpen = false;
      }
      panel.classList.remove('is-dragging');
      panel.style.removeProperty('height');
      syncPanels();
      if (!reduceMotion.matches) {
        panel.animate({ height: [from + 'px', (statusOpen ? gesture.max : 0) + 'px'] },
          { duration: 180, easing: 'ease-out' });
      }
    }
    screen.onpointerup = event => finish(event, false);
    screen.onpointercancel = event => finish(event, true);
  }

  status.addEventListener('click', event => {
    if (!suppressPanelClick || !event.detail) return;
    suppressPanelClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  function measureStatus() {
    if (!statusOpen || status.querySelector('.is-dragging')) return;
    const main = status.querySelector('#blueprint-status-main');
    if (!screen.hasAttribute('data-item-tools') && main?.getAnimations().length) return;
    const inner = main?.querySelector('.blueprint-status-inner');
    const tools = status.querySelector('.blueprint-status-tools');
    if (!inner || !tools || !status.offsetHeight || !inner.scrollHeight) return;
    const style = getComputedStyle(status);
    const inset = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth']
      .reduce((total, key) => total + parseFloat(style[key]), 0);
    screen.style.setProperty('--blueprint-top-reserve', Math.min(inner.scrollHeight + tools.offsetHeight + inset, screen.clientHeight * .55, 310) + 'px');
  }

  window.addEventListener('resize', measureStatus);

  function measureFooter() {
    const height = footer.offsetHeight;
    const management = footer.querySelector('.blueprint-management');
    if (management?.offsetHeight) screen.style.setProperty('--blueprint-management-height', management.offsetHeight + 'px');
    // Keep the last visible height while the keyboard hides the footer. CSS
    // restores that reserve in the same layout that brings back the footer.
    if (height) screen.style.setProperty('--blueprint-footer-height', height + 'px');
  }

  new ResizeObserver(() => {
    measureFooter();
    if (caretSettle) queueCaretReveal(caretAnchor);
  }).observe(footer);

  function measurePercent(pill) {
    pill.parentElement.style.setProperty('--blueprint-pill-width', Math.ceil(pill.getBoundingClientRect().width) + 'px');
  }

  const percentObserver = new ResizeObserver(entries => {
    for (const { target } of entries) measurePercent(target);
  });

  function createEditorMeter() {
    const totalLabel = element('p', undefined, 'blueprint-total');
    const totalPages = element('span');
    totalLabel.append(element('span', '총 ', 'blueprint-total-prefix'), totalPages);
    const count = element('p', undefined, 'blueprint-progress-count');
    const meter = element('div', undefined, 'blueprint-meter');
    const percent = element('span', undefined, 'blueprint-percent');
    percent.setAttribute('aria-hidden', 'true');
    meter.append(element('span', undefined, 'blueprint-meter-track'), percent);
    meter.setAttribute('role', 'progressbar');
    meter.setAttribute('aria-label', '진행률');
    function update(result, total) {
      totalPages.textContent = total + 'p';
      count.textContent = `${result.completed}/${result.total}`;
      const previous = meter.getAttribute('aria-valuenow');
      if (previous !== String(result.percent)) {
        // Rebuilt meters start at the stored value. Animate only updates to an existing meter.
        meter.classList.toggle('is-progress-animated', previous !== null);
        percent.textContent = result.percent + '%';
        meter.setAttribute('aria-valuenow', result.percent);
        measurePercent(percent);
        meter.style.setProperty('--blueprint-meter-position', percent.textContent);
      }
    }
    percentObserver.observe(percent);
    return { totalLabel, count, meter, update };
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
      persistDraft();
    });
    const { totalLabel, count, meter, update } = createEditorMeter();
    const allocationUI = renderAllocation(updateProgress);
    renderStatus(title, count, meter, totalLabel, allocationUI);
    function updateProgress() {
      const distribution = allocation(draft);
      update(progress(draft, mode), distribution.total);
      allocationUI.update(distribution);
      const setup = view.querySelector('.blueprint-v2-prelude-count');
      if (setup) {
        const { completed, total } = progress(draft, mode, [phases()[0]]);
        setup.textContent = completed + '/' + total + ' 사전 설계 작성';
      }
    }

    editorUpdateProgress = updateProgress;
    steps().forEach((step, index) => {
      if (expanded || index === activeStep) view.append(renderStep(step, updateProgress));
    });
    renderEditorFooter(back);
    updateProgress();
  }

  function renderEditorFooter(back) {
    const read = iconButton('설계도 확인', 'document', () => {
      renderReader();
      showBlueprintReader();
      UI_SOUND.play('touch2');
    });
    read.setAttribute('aria-haspopup', 'dialog');
    const expand = iconButton(expanded ? '단계 접기' : '전체 펼치기', expanded ? 'collapse' : 'expand', () => {
      syncExpandedStep?.();
      expanded = !expanded;
      go('editor', { focusBack: false });
      document.getElementById('blueprint-expand').focus({ preventScroll: true });
      revealInBody(document.getElementById('blueprint-step-' + steps()[activeStep].id), true);
    });
    expand.id = 'blueprint-expand';
    expand.setAttribute('aria-expanded', expanded);
    const openSaveMenu = () => openChoices('저장 메뉴', [
      { label: '보관함', image: 'archive', action: () => openArchive(draft.type, openSaveMenu) },
      { label: '저장', image: 'save', action: () => openChoices('저장 및 내보내기', saveChoices(), { saveTiles: true, back: openSaveMenu }) }
    ]);
    const saveMenu = iconButton('저장 메뉴', 'share', openSaveMenu);
    saveMenu.setAttribute('aria-haspopup', 'dialog');
    const step = steps()[activeStep];
    const action = hasItemTools()
      ? iconButton('현재 설계도 보관함에 저장', 'bookmark', saveToArchive)
      : examplesToggle(openExamples, step.id, expanded);
    action.disabled = !hasItemTools() && !expanded && !step.items;
    const navigation = renderStepNavigation();
    mountEditorFooter(back, expand, read, saveMenu, action, navigation);
    if (expanded && draft.type === upgradeType) {
      const sections = [...view.querySelectorAll('.blueprint-step')];
      syncExpandedStep = () => {
        const { top, bottom } = writingBounds();
        const edge = sections[activeStep].getBoundingClientRect();
        const margin = (bottom - top) * .2;
        // Switch once the current stage has receded to the outer fifth of the viewport.
        const cutoff = edge.bottom <= top + margin ? top + margin
          : edge.top > bottom - margin ? bottom - margin : null;
        if (cutoff === null) return;
        const index = sections.findLastIndex(section => section.getBoundingClientRect().top <= cutoff);
        if (index < 0 || index === activeStep) return;
        activeStep = index;
        navigation.setCurrent(index);
        status.querySelectorAll('.blueprint-page-inputs [data-stage]').forEach(label =>
          label.classList.toggle('is-current-stage', label.dataset.stage === steps()[index].id));
      };
    }
  }

  function examplesToggle(state, activeId, showAll, reveal = false) {
    const examples = iconButton('예시', 'sparkle', () => {
      const open = !state.has(activeId);
      if (open) state.add(activeId);
      else state.delete(activeId);
      examples.setAttribute('aria-expanded', open);
      const hints = view.querySelectorAll('.blueprint-examples');
      hints.forEach(hint => {
        if (open) {
          hint.loadReferences?.();
          hint.querySelectorAll('.blueprint-reference-card[open]').forEach(card => { card.open = false; });
        }
        hint.hidden = !open;
      });
      if (open && reveal && !showAll && hints[0]) revealInBody(hints[0], true);
    });
    examples.setAttribute('aria-expanded', state.has(activeId));
    return examples;
  }

  function mountEditorFooter(back, expand, read, saveMenu, examples, navigation) {
    back.replaceChildren(icon('left'));
    const management = row(back, expand, read, saveMenu, examples);
    management.classList.add('blueprint-management');
    footer.append(navigation.shell, management);
    navigation.shell.tabIndex = 0;
    navigation.shell.setAttribute('role', 'group');
    navigation.shell.setAttribute('aria-label', '하단 기능 패널');
    navigation.shell.addEventListener('click', event => {
      if (footerOpen) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setFooterOpen(true);
    }, true);
    navigation.shell.addEventListener('keydown', event => {
      if (event.target !== navigation.shell || !['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      setFooterOpen(!footerOpen);
    });
    setFooterOpen(footerOpen);
    footer.getAnimations().forEach(animation => animation.cancel());
    navigation.revealSelected();
  }

  function mountResearchEditor(model, back) {
    researchChrome = model;
    const { project, steps: entries, index } = model;
    const current = entries[index];
    const { totalLabel, count, meter, update } = createEditorMeter();
    const title = element('input');
    title.id = 'blueprint-work-title';
    title.placeholder = '제목 없음';
    title.setAttribute('aria-label', '작품 제목');
    title.value = project.title;
    title.addEventListener('input', () => { project.title = title.value; model.persist(); });
    const memo = textarea('메모', project.memo ?? '', '', value => { project.memo = value; }, model.persist);
    const modeButton = button(project.defaultMode === 'formula' ? '공식 완성형' : '자유 작성형', () => {
      openChoices('설계도 변경', [
        { label: '자유 작성형', selected: project.defaultMode !== 'formula', action: () => model.resetModes('free') },
        { label: '공식 완성형', selected: project.defaultMode === 'formula', action: () => model.resetModes('formula') }
      ]);
    });
    modeButton.id = 'blueprint-change-mode';

    const panel = element('section', undefined, 'blueprint-allocation blueprint-research-allocation');
    const allocations = element('div', undefined, 'blueprint-page-inputs has-stage-tint');
    allocations.style.gridTemplateColumns = `repeat(${entries.length}, 52px)`;
    const colors = SHORT_STORY_BLUEPRINT.phases.filter(phase => phase.pages);
    project.pages ??= {};
    const pageControls = entries.map((entry, entryIndex) => {
      const input = element('input');
      input.type = 'number';
      input.min = '0';
      input.inputMode = 'numeric';
      input.value = project.pages[entry.id] ?? '';
      input.setAttribute('aria-label', entry.title + ' 페이지 수');
      const range = element('small');
      const label = field(entry.title.slice(5), input);
      const palette = colors[(Number(entry.number) - 1) % colors.length];
      label.dataset.stage = palette.id;
      label.style.setProperty('--stage-color', palette.color);
      label.classList.toggle('is-current-stage', entryIndex === index);
      label.append(range);
      allocations.append(label);
      input.addEventListener('input', () => {
        const value = input.valueAsNumber;
        if (input.validity.badInput || (input.value && (!Number.isSafeInteger(value) || value < 0 || value > 99999))) return;
        if (input.value) project.pages[entry.id] = value;
        else delete project.pages[entry.id];
        model.updateChrome();
        model.persist();
      });
      input.addEventListener('blur', () => { input.value = project.pages[entry.id] ?? ''; });
      return { input, label, range };
    });
    panel.append(allocations);
    model.updateChrome = () => {
      let total = 0;
      project.order.forEach((stage, i) => {
        const { label, range } = pageControls[i];
        const pages = stage.omitted ? 0 : project.pages[stage.id] ?? 0;
        const result = model.progressFor([stage]);
        const fill = result.total ? 100 * result.completed / result.total : 0;
        label.style.setProperty('--fill', fill + '%');
        label.style.setProperty('--stage-tint', stageTint(fill) + '%');
        label.classList.toggle('is-excluded', !result.total);
        range.textContent = pages ? (pages === 1 ? (total + 1) + 'p' : (total + 1) + '~' + (total + pages) + 'p') : '—';
        const headingRange = document.getElementById('blueprint-step-' + stage.id)?.querySelector('.blueprint-range');
        if (headingRange) headingRange.textContent = pages ? range.textContent : '';
        total += pages;
      });
      update(model.progress(), total);
    };
    const reset = iconButton('초기화 및 기본값', 'reset', () => openChoices('초기화 및 기본값', [
      { label: '작성 초기화', image: 'reset', action: model.resetAnswers },
      { label: '페이지 배분 초기화', image: 'layout', async action() {
        if (!await confirmReset('18단계 페이지 배분을 초기화하시겠습니까?')) return;
        project.pages = {};
        pageControls.forEach(({ input }) => { input.value = ''; });
        model.updateChrome();
        model.persist();
      } }
    ]), 'blueprint-top-reset');
    renderStatus(title, count, meter, totalLabel, { panel }, {
      memo, mode: modeButton, reset, project, persist: model.persist,
      curveStages: () => entries.map(stage => ({ id: stage.id, title: stage.title.slice(5) }))
    });
    model.updateChrome();
    panel.scrollLeft = pageControls[index].label.offsetLeft - panel.clientWidth / 2;
    const expand = iconButton(researchExpanded ? '단계 접기' : '전체 펼치기', researchExpanded ? 'collapse' : 'expand', () => {
      researchExpanded = !researchExpanded;
      go('research-stage');
    });
    expand.setAttribute('aria-expanded', researchExpanded);
    const read = iconButton('설계도 확인', 'document', () => {
      const grid = renderReaderShell(project.title.trim() || '제목 없는 설계도', true);
      model.overview(grid, (instance, field) => {
        reader.close();
        researchReaderTarget = 'blueprint-item-' + instance.id + '-' + field.id;
        model.choose(entries.findIndex(stage => stage.id === instance.id));
      });
      const message = element('p', undefined, 'blueprint-reader-notice blueprint-toast');
      message.setAttribute('role', 'status');
      reader.append(message);
      showEditorPopup(reader);
      UI_SOUND.play('touch2');
    });
    const openSaveMenu = () => openChoices('저장 메뉴', [
      { label: '보관함', image: 'archive', action() {
        archiveReturn = openSaveMenu;
        const announcement = element('p', undefined, 'blueprint-archive-notice blueprint-toast');
        announcement.setAttribute('role', 'status');
        archive.replaceChildren(row(pageHeading('18단계 보관함'), button('닫기', closeArchiveExplicit)), announcement);
        archive.firstElementChild.firstElementChild.id = 'blueprint-archive-title';
        model.archive(archive, () => archive.close());
        showEditorPopup(archive);
      } },
      { label: '저장', image: 'save', action: () => openChoices('저장 및 내보내기', [
        { label: '마크다운 복사', image: 'document', action: () => copy(model.overview(element('div'))) },
        { label: '다른 기기에 저장', image: 'devices', action: () => copy(
          JSON.stringify({ format: 'narrative-workbench', version: 1, project }),
          '복사되었습니다. 다른 기기에서 불러올 수 있습니다.', '복사할 설계도 데이터', 'touch2') },
        { label: '보관함 저장', image: 'archive', action: model.saveProject }
      ], { saveTiles: true, back: openSaveMenu }) }
    ]);
    const saveMenu = iconButton('저장 메뉴', 'share', openSaveMenu);
    for (const control of [read, saveMenu, reset, modeButton]) control.setAttribute('aria-haspopup', 'dialog');
    const examples = examplesToggle(researchExamples, current.id, researchExpanded, true);
    const navigate = renderStepNavigation(entries, index, model.choose);
    mountEditorFooter(back, expand, read, saveMenu, examples, navigate);
    const activeHeading = document.getElementById('blueprint-step-' + current.id)?.querySelector('h3');
    if (researchExpanded && activeHeading) revealInBody(activeHeading, true);
    if (researchReaderTarget) {
      const card = document.getElementById(researchReaderTarget);
      researchReaderTarget = undefined;
      if (card) {
        card.querySelector('button')?.focus({ preventScroll: true });
        revealInBody(card, true);
      }
    }
    measureStatus();
    measureFooter();
    fitViewport();
  }

  function showEditorPopup(popup) {
    popup.showModal();
    attachSwipeToClose(popup, () => popup.close(), {
      lockDirection: true, suppressSwipeClick: true, nativeVerticalScroll: true
    });
    popup.querySelector('button').focus({ preventScroll: true });
  }

  function iconButton(label, image, action, className) {
    const control = button('', action, className);
    control.setAttribute('aria-label', label);
    control.title = label;
    control.append(icon(image));
    return control;
  }

  // Only the explicit Close control returns to the save menu. A backdrop,
  // swipe, Escape or opening another work closes the archive normally.
  function closeArchiveExplicit() {
    const back = archiveReturn;
    archiveReturn = null;
    archive.close();
    back?.();
  }

  function openArchive(type = draft.type, back = null) {
    archiveReturn = back;
    archiveType = type;
    renderArchive();
    archive.showModal();
    attachSwipeToClose(archive, () => archive.close(), {
      lockDirection: true, suppressSwipeClick: true, nativeVerticalScroll: true
    });
  }

  function changeMode(value) {
    if (mode === value) return;
    mode = value;
    persistDraft();
    go('editor', { keepPosition: true, keepNotice: true, focusBack: false });
    document.getElementById('blueprint-change-mode').focus({ preventScroll: true });
  }

  function showBlueprintReader() {
    reader.showModal();
    attachSwipeToClose(reader, () => reader.close(), {
      lockDirection: true, suppressSwipeClick: true, nativeVerticalScroll: true
    });
    reader.querySelector('button').focus({ preventScroll: true });
  }

  function renderReaderShell(title, research = false, work = false) {
    const grid = element('div', undefined, 'blueprint-reader');
    let single = research ? researchReaderColumns : oneColumn;
    grid.classList.toggle('is-single-column', single);
    const columns = button(single ? '2열 보기' : '1열 보기', () => {
      single = !single;
      if (research) researchReaderColumns = single;
      else if (!work) oneColumn = single;
      grid.classList.toggle('is-single-column', single);
      columns.textContent = single ? '2열 보기' : '1열 보기';
    });
    reader.classList.remove('is-narrative-curve');
    const heading = pageHeading(work ? '작품 전체 서사' : '전체 설계서 확인');
    heading.id = 'blueprint-reader-title';
    const close = button('닫기', () => reader.close());
    reader.replaceChildren(row(heading, columns, close), renderReaderWorkTitle(title), grid);
    reader.scrollTop = 0;

    return grid;
  }

  function renderReaderWorkTitle(title) {
    const workHeading = element('div', undefined, 'blueprint-reader-heading');
    const ornament = element('img', undefined, 'detail-title-divider');
    ornament.src = 'images/core/sub-nav/title_divider.webp';
    ornament.alt = '';
    ornament.draggable = false;
    ornament.width = 2099;
    ornament.height = 180;
    workHeading.append(element('p', title, 'blueprint-reader-title'), ornament);
    return workHeading;
  }

  function openWorkReader(work, itemId, opener) {
    if (typeof NARRATIVE_WORK_RESTORE === 'undefined') {
      tell('작품 본문을 불러오지 못했습니다. 앱을 다시 열어 최신 버전을 확인해 주세요.', true);
      return;
    }
    const scroll = body.scrollTop;
    work = narrativeV2Fields.workKey(work);
    const grid = renderReaderShell(narrativeV2Fields.workTitle(work), false, true);
    const { items, stages, reviewedItems, prelude } = narrativeV2Fields.workExamples(work);
    const { stories, statuses } = NARRATIVE_WORK_RESTORE;
    const supplement = Object.hasOwn(stories, work) ? stories[work] : {};
    const annotations = Object.hasOwn(statuses, work) ? statuses[work] : {};
    const normalize = text => text.normalize('NFC').replace(/\s+/g, ' ').trim();
    const shown = new Set();
    let highlighted;

    function appendCases(target, cases, showNames = false, existingNote = '') {
      const entries = new Set(existingNote ? [normalize(existingNote)] : []);
      for (const example of cases) {
        const text = element('p', undefined, 'blueprint-reader-text blueprint-work-reader-example');
        const sentence = narrativeV2Fields.exampleSentence(example.sentence, example.values, element);
        const key = normalize(sentence.textContent);
        if (entries.has(key) || (showNames && shown.has(key))) continue;
        entries.add(key);
        shown.add(key);
        if (showNames || example.additional) text.append(element('span', example.name, 'blueprint-work-reader-formula'));
        text.append(sentence);
        if (example.note) text.append(element('span', '해석 안내 · ' + example.note, 'blueprint-case-interpretation'));
        target.append(text);
      }
    }

    function workCard(item) {
      const card = element('section', undefined, 'blueprint-reader-item blueprint-work-reader-item');
      card.dataset.item = item.id;
      card.append(element('strong', item.title));
      if (item.id === itemId) {
        highlighted = card;
        card.classList.add('is-work-reader-highlighted');
      }
      return card;
    }

    if (prelude.size) {
      const setup = upgradePhases[0];
      grid.append(element('h3', setup.title));
      for (const item of setup.items) {
        const example = prelude.get(item.id);
        if (!example) continue;
        const card = workCard(item);
        appendCases(card, [example]);
        grid.append(card);
      }
    }
    const hasMainStory = Object.keys(supplement).length > 0 || Object.keys(annotations).length > 0
      || [...items.values(), ...stages.values()].some(entries => entries.length);
    for (const phase of hasMainStory ? upgradePhases.filter(phase => phase.groups) : []) {
      grid.append(element('h3', phase.title));
      for (const group of phase.groups) {
        grid.append(element('h4', group.number + ' ' + group.title, 'blueprint-reader-wide'));
        for (const item of group.items) {
          const card = workCard(item);
          const note = reviewedItems.has(item.id) ? '' : supplement[item.id];
          const annotation = reviewedItems.has(item.id) ? null : annotations[item.id];
          if (note) {
            shown.add(normalize(note));
            card.append(element('p', note, 'blueprint-reader-text blueprint-work-reader-note'));
          }
          if (annotation) card.append(element('p', annotation.join(' · '), 'blueprint-reader-text'));
          appendCases(card, items.get(item.id), false, note);
          if (card.children.length === 1) card.append(element('p', '원본 내용 없음', 'blueprint-reader-text'));
          grid.append(card);
        }
        const shared = stages.get(group.number);
        if (shared.length) {
          const card = element('section', undefined, 'blueprint-reader-item blueprint-reader-wide');
          card.append(element('strong', '단계 공통 사례'));
          appendCases(card, shared, true);
          if (card.children.length > 1) grid.append(card);
        }
      }
    }
    reader.addEventListener('close', () => {
      if (opener.isConnected) opener.focus({ preventScroll: true });
      body.scrollTop = scroll;
    }, { once: true });
    showBlueprintReader();
    if (highlighted) {
      const bounds = highlighted.getBoundingClientRect();
      const viewport = reader.getBoundingClientRect();
      reader.scrollTop += bounds.top + bounds.height / 2 - viewport.top - reader.clientHeight / 2;
    }
  }

  function renderReader() {
    const grid = renderReaderShell(nameOf(draft));
    const ranges = new Map(allocation(draft).stages.map(({ phase, range }) => [phase.id, range]));
    phases().forEach((phase, index) => {
      const range = ranges.get(phase.id);
      grid.append(element('h3', range ? `${phase.title} · ${range}` : phase.title));
      let previousNumber;
      if (phase.id === 'prelude' && preDesignV16.enabled(draft)) {
        for (const [label, entries] of preDesignV16.grouped(draft)) {
          grid.append(element('h4', label, 'blueprint-reader-wide'));
          for (const memo of entries) {
            const card = button('', () => { reader.close(); selectStep(index); }, 'blueprint-reader-item');
            card.append(element('strong', memo.pinned ? '★ 꼭 살리기' : label),
              element('span', preDesignV16.noteText(draft, memo), 'blueprint-reader-text'));
            grid.append(card);
          }
        }
      } else if (preDesignV16.enabled(draft)) {
        const reference = preDesignV16.stageReferenceText(draft, phase.id);
        if (reference) grid.append(element('p', '사전 설계 참조: ' + reference, 'blueprint-reader-wide'));
      }
      phase.items.forEach(item => {
        if (phase.id === 'prelude' && preDesignV16.enabled(draft) &&
          !String(writtenText(draft, item) || '').trim() && !draft.omitted[item.id]) return;
        if (item.stageNumber && previousNumber !== item.stageNumber) {
          previousNumber = item.stageNumber;
          const group = phase.groups.find(group => group.number === previousNumber);
          grid.append(element('h4', group.number + ' ' + group.title, 'blueprint-reader-wide'));
        }
        const card = button('', () => {
          reader.close();
          if (!item.core && mode !== 'full') {
            mode = 'full';
            persistDraft();
          }
          selectStep(index, { itemId: item.id });
        }, 'blueprint-reader-item');
        card.append(element('strong', item.title + (draft.omitted[item.id] ? ' · 생략' : '')),
          element('span', writtenText(draft, item), 'blueprint-reader-text'));
        grid.append(card);
      });
    });
    if (template().review.length) grid.append(element('h3', '최종 검수'));
    template().review.forEach((criterion, index) => {
      const item = element('div', undefined, 'blueprint-reader-item');
      item.append(element('strong', criterion), element('span', draft.review[index] ?? '미검토', 'blueprint-reader-text'));
      grid.append(item);
    });
    grid.append(element('h3', '메모'), element('p', draft.memo, 'blueprint-reader-text blueprint-reader-wide'));
    const exportMenu = button('내보내기', () => openChoices('내보내기', exportChoices()));
    exportMenu.setAttribute('aria-haspopup', 'dialog');
    const message = element('p', undefined, 'blueprint-reader-notice blueprint-toast');
    message.setAttribute('role', 'status');
    reader.append(row(exportMenu), message);
  }

  function markdown() {
    const escape = value => value.replace(/[\\`*_{}\[\]()#+.!|~<>-]/g, '\\$&');
    const block = value => value.trim() ? escape(value).split(/\r?\n/).map(line => '> ' + line).join('\n') : '> —';
    const { stages, total } = allocation(draft);
    const ranges = new Map(stages.map(({ phase, range }) => [phase.id, range]));
    const lines = [`# ${escape(nameOf(draft).replace(/\s+/g, ' '))}`, '',
      `${template().title} V${draft.version}`, '', '## 페이지 배분', '',
      `총 ${total}p`, '',
      ...stages.map(({ phase, count, range }) => `- ${phase.title}: ${count}p (${range})`)];
    phases().forEach(phase => {
      const range = ranges.get(phase.id);
      lines.push('', `## ${phase.title}${range ? ' · ' + range : ''}`);
      if (preDesignV16.enabled(draft)) {
        if (phase.id === 'prelude') {
          for (const [label, entries] of preDesignV16.grouped(draft)) {
            lines.push('', '### ' + label);
            for (const memo of entries) lines.push('', block(preDesignV16.noteText(draft, memo)) + (memo.id ? '\n> [메모 ' + memo.id + ']' : ''));
          }
        } else {
          const reference = preDesignV16.stageReferenceText(draft, phase.id);
          if (reference) lines.push('', '사전 설계 참조: ' + escape(reference));
        }
      }
      for (const group of phase.groups ?? [{ items: phase.items }]) {
        if (group.title) lines.push('', `### ${group.number} ${group.title}`);
        for (const item of group.items) {
          if (phase.id === 'prelude' && preDesignV16.enabled(draft) &&
            !String(writtenText(draft,item) || '').trim() && !draft.omitted[item.id]) continue;
          lines.push('', `${group.title ? '####' : '###'} ${item.title}${draft.omitted[item.id] ? ' · 생략' : ''}`, '', block(writtenText(draft, item)));
        }
      }
      const previousConnection = draft.connections[phase.id];
      if (typeof previousConnection === 'string' && previousConnection.trim()) {
        lines.push('', '### ' + (template().connection?.title ?? '다음 단계와의 연결'), '', block(previousConnection));
      }
    });
    if (template().review.length) lines.push('', '## 최종 검수', '', ...template().review.map((criterion, index) => (
      `- ${criterion} — ${draft.review[index] ?? '미검토'}`
    )));
    lines.push('', '## 메모', '', block(draft.memo), '');
    return lines.join('\n');
  }

  reader.addEventListener('close', () => reader._swipeCleanup?.());
  archive.addEventListener('close', () => { if (!archive.open) { archiveReturn = null; archive._swipeCleanup?.(); } });

  function copyText() {
    const { stages, total } = allocation(draft);
    const ranges = new Map(stages.map(({ phase, range }) => [phase.id, range]));
    const section = (title, content) => '【' + title + '】\n\n' + content;
    const item = (title, value) => '- ' + title + (value ? '\n' + value : '');
    const contents = [
      draft.title.trim() ? draft.title : nameOf(draft),
      template().title + ' V' + draft.version,
      section('페이지 배분', ['총 ' + total + 'p', '',
        ...stages.map(({ phase, count, range }) => '- ' + phase.title + ': ' + count + 'p (' + range + ')')].join('\n'))
    ];
    for (const phase of phases()) {
      const range = ranges.get(phase.id);
      const entries = (phase.groups ?? [{ items: phase.items }]).flatMap(group => [
        ...(group.title ? [group.number + ' ' + group.title] : []),
        ...group.items.filter(entry => phase.id !== 'prelude' || !preDesignV16.enabled(draft) || String(writtenText(draft, entry) || '').trim() || draft.omitted[entry.id]).map(entry => item(entry.title + (draft.omitted[entry.id] ? ' · 생략' : ''), writtenText(draft, entry)))
      ]);
      if (preDesignV16.enabled(draft)) {
        const content = phase.id === 'prelude' ? preDesignV16.exportText(draft) : preDesignV16.stageReferenceText(draft, phase.id);
        if (content) entries.unshift(phase.id === 'prelude' ? content : '사전 설계 참조: ' + content);
      }
      const connection = draft.connections[phase.id];
      if (typeof connection === 'string' && connection.trim()) {
        entries.push(item(template().connection?.title ?? '다음 단계와의 연결', connection));
      }
      contents.push(section(phase.title + (range ? ' · ' + range : ''), entries.join('\n\n')));
    }
    if (template().review.length) contents.push(section('최종 검수', template().review.map((criterion, index) =>
      '- ' + criterion + ' · ' + (draft.review[index] ?? '미검토')).join('\n')));
    return contents.join('\n\n') + '\n\n【메모】' + (draft.memo ? '\n\n' + draft.memo : '');
  }

  async function copy(value, success = '클립보드에 복사되었습니다.', label = '복사할 Markdown', successSound = null) {
    try {
      await navigator.clipboard.writeText(value);
      if (successSound) UI_SOUND.play(successSound);
      tell(success);
    } catch {
      const selection = element('textarea', undefined, 'blueprint-copy-fallback');
      selection.value = value;
      selection.rows = 8;
      selection.readOnly = true;
      selection.setAttribute('aria-label', label);
      const destination = reader.open ? reader : view;
      destination.querySelector('.blueprint-copy-fallback')?.remove();
      destination.append(selection);
      selection.focus();
      selection.select();
      tell('자동 복사를 사용할 수 없습니다. 선택된 내용을 직접 복사하세요.', true);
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

  function openChoices(title, choices, { saveTiles = false, back = null } = {}) {
    const heading = element('h2', title);
    heading.id = 'blueprint-dialog-title';
    heading.tabIndex = -1;
    heading.autofocus = true;
    const options = element('div', undefined, 'blueprint-dialog-options');
    for (const { label, selected, action, image } of choices) {
      const choice = button(label, () => {
        dialog.close();
        action();
      });
      if (image) choice.prepend(icon(image));
      if (selected !== undefined) choice.setAttribute('aria-pressed', selected);
      options.append(choice);
    }
    options.classList.toggle('blueprint-save-tiles', saveTiles);
    options.classList.toggle('blueprint-choice-tiles', choices.every(choice => choice.image));
    dialog.replaceChildren(heading, options, button('닫기', () => { dialog.close(); back?.(); }));
    if (saveTiles && page === 'editor') {
      heading.after(element('p', '보관함 저장과 기기 이동에는 본문과 현재 보드·곡선이 함께 담겨요. 마크다운은 읽기용이에요.', 'blueprint-muted'));
    }
    dialog.showModal();
    heading.focus({ preventScroll: true });
  }

  function exportChoices() {
    return [
      { label: '마크다운 복사', action: () => copy(copyText()) },
      { label: 'MD 다운로드', action: download },
      { label: 'AI 검수 요청문 복사', action: () => copy(template().aiRequest + '\n\n' + markdown()) }
    ];
  }

  function copyProject() {
    const data = { ...draft, mode };
    const raw = JSON.stringify({ format: transferFormat, version: transferVersion, data });
    // Check the exact serialized payload with the receiving device's reader.
    try {
      decodeTransfer(raw);
    } catch (error) {
      tell('기기 이동용 데이터 확인 실패 · ' + error.message, true);
      return;
    }
    return copy(raw, '복사 완료 · ' + contentsSummary(data), '설계도 전체 데이터', 'touch2');
  }

  function saveChoices() {
    return [
      { label: '마크다운 복사', image: 'document', action: () => copy(copyText()) },
      { label: '다른 기기에 저장', image: 'devices', action: copyProject },
      { label: '보관함 저장', image: 'archive', action: saveToArchive }
    ];
  }

  function decodeTransfer(value) {
    if (!value.trim()) throw new Error('설계도 데이터를 붙여넣어 주세요.');
    let envelope;
    try {
      envelope = JSON.parse(value);
    } catch {
      throw new Error('설계도 데이터가 아니거나 일부가 손상되었습니다. 전체 데이터를 다시 복사해 주세요.');
    }
    if (envelope?.format !== transferFormat) throw new Error('설계도 데이터 형식이 아닙니다.');
    if (envelope.version !== transferVersion) throw new Error('지원하지 않는 이동 데이터 버전입니다.');
    const entry = envelope.data;
    const validType = typeof entry?.type === 'string' && Object.hasOwn(templates, entry.type);
    if (!validType || entry.version !== templates[entry.type].version) {
      throw new Error('지원하지 않는 설계도 유형 또는 버전입니다.');
    }
    const { id, type, title, version, values, omitted, connections, review, memo, pages, createdAt, updatedAt } = entry;
    const settings = templates[type];
    const validMap = (map, validate) => map && Object.getPrototypeOf(map) === Object.prototype &&
      Object.entries(map).every(([name, value]) =>
        !Object.hasOwn(Object.prototype, name) && name !== 'prototype' && validate(value));
    const isText = value => typeof value === 'string';
    const isDate = value => isText(value) && Number.isFinite(Date.parse(value));
    const requiredPages = settings.phases.filter(phase => phase.pages).map(phase => phase.id);
    const validPage = value => Number.isSafeInteger(value) && value >= 0 &&
      value <= Math.floor(Number.MAX_SAFE_INTEGER / settings.phases.length);
    if (!isText(id) || !/^[a-zA-Z0-9_-]{1,128}$/.test(id) || !isText(title) || !isText(memo) ||
        !isDate(createdAt) || !isDate(updatedAt) || !['full', 'core'].includes(entry.mode) ||
        (entry.mode === 'core' && type !== 'short') ||
        !validMap(values, isText) || !validMap(omitted, value => typeof value === 'boolean') ||
        !validMap(connections, isText) || !validMap(review, value => settings.reviewStates.includes(value)) ||
        !validMap(pages, validPage) || !requiredPages.every(id => Object.hasOwn(pages, id)) ||
        (entry.curve !== undefined && !narrativeCurve.isValid(entry.curve, new Set(requiredPages))) ||
        (entry.board !== undefined && !narrativeBoard.isValid(entry.board)) ||
        (entry.preDesign !== undefined && (!preDesignV16.enabled(entry) || !preDesignV16.valid(entry.preDesign))) ||
        (isLongBlueprint(type) && entry.formulaEntries !== undefined && !narrativeV2Fields.valid(entry.formulaEntries, type))) {
      throw new Error('설계도 복원에 필요한 정보가 누락되었거나 손상되었습니다.');
    }
    return { id, type, title, version, mode: entry.mode, values, omitted, connections, review, memo, pages, createdAt, updatedAt,
      ...(entry.curve === undefined ? {} : { curve: entry.curve }),
      ...(entry.board === undefined ? {} : { board: entry.board }),
      ...(entry.preDesign === undefined ? {} : { preDesign: entry.preDesign }),
      ...(isLongBlueprint(type) && entry.formulaEntries !== undefined ? { formulaEntries: entry.formulaEntries } : {}) };
  }

  function openImport() {
    const title = element('h2', '설계도 데이터 불러오기');
    title.id = 'blueprint-dialog-title';
    const instructions = element('p', '‘다른 기기에 저장’으로 복사한 데이터를 붙여넣어 주세요. 본문과 함께 서사 보드·곡선도 불러옵니다.');
    const input = element('textarea', undefined, 'blueprint-transfer-input');
    input.rows = 5;
    input.spellcheck = false;
    input.setAttribute('aria-label', '붙여넣을 설계도 데이터');
    const message = element('p', undefined, 'blueprint-transfer-error');
    message.setAttribute('role', 'status');
    const paste = button('클립보드에서 붙여넣기', async () => {
      try {
        const value = await navigator.clipboard.readText();
        if (!input.isConnected || !dialog.open) return;
        if (value) {
          input.value = value;
          message.textContent = '';
        } else {
          message.textContent = '클립보드가 비어 있습니다.';
        }
      } catch {
        message.textContent = '클립보드를 읽을 수 없습니다. 입력란에 직접 붙여넣어 주세요.';
      }
    });
    const submit = button('불러오기', () => {
      try {
        importTransfer(decodeTransfer(input.value), message);
      } catch (error) {
        message.textContent = error.message;
      }
    }, 'blueprint-primary');
    dialog.replaceChildren(title, instructions, input, paste, message,
      row(button('취소', () => dialog.close()), submit));
    dialog.showModal();
  }

  function importTransfer(entry, message) {
    let previousRaw;
    let stored;
    try {
      previousRaw = localStorage.getItem(key(entry));
      stored = previousRaw === null ? null : read(key(entry));
    } catch {
      message.textContent = '보관함을 읽을 수 없습니다. 브라우저의 저장 공간 설정을 확인하세요.';
      return;
    }
    const hasPendingDraft = () => {
      const archived = readDraft(archiveSlot(entry));
      const unsaved = readDraft(newSlot(entry.type));
      return archived?.id === entry.id ? archived : unsaved?.id === entry.id ? unsaved : null;
    };
    const pending = hasPendingDraft();
    const live = page === 'editor' && draft?.id === entry.id ? draft : null;
    const dirty = !!(pending || live && (!stored || JSON.stringify(live) !== JSON.stringify(stored)));
    if (previousRaw === null && !dirty) {
      finishImport(entry, message);
      return;
    }

    const title = element('h2', '동일한 작품이 이미 보관함에 존재합니다.');
    title.id = 'blueprint-dialog-title';
    const date = value => transferDateFormat.format(new Date(value));
    const local = pending ?? stored ?? live;
    const info = element('p', local
      ? '현재 기기: ' + date(local.updatedAt) + ' / 불러오는 데이터: ' + date(entry.updatedAt)
      : '기존 데이터의 수정 날짜를 확인할 수 없습니다.');
    const older = local && Date.parse(entry.updatedAt) < Date.parse(local.updatedAt);
    const warning = older
      ? element('p', '불러오려는 데이터가 현재 저장된 작품보다 오래되었습니다. 기존 작품을 업데이트하시겠습니까?', 'blueprint-transfer-error')
      : null;
    // An older transfer must not erase existing records it cannot represent.
    const merged = { ...entry };
    for (const field of ['board', 'curve', 'preDesign']) {
      if (entry[field] === undefined && stored?.[field] !== undefined) merged[field] = stored[field];
    }
    const update = button('기존 작품 업데이트', () => {
      try {
        if (localStorage.getItem(key(entry)) !== previousRaw || hasPendingDraft()) {
          message.textContent = '보관함의 작품이 변경되었습니다. 창을 닫고 다시 불러와 주세요.';
          return;
        }
        finishImport(merged, message);
      } catch {
        message.textContent = '보관함에 접근할 수 없습니다. 기존 작품은 유지됩니다.';
      }
    });
    update.disabled = dirty || !stored || stored.type !== entry.type;
    const choice = element('div', undefined, 'blueprint-dialog-options');
    choice.append(update, button('별도 작품으로 저장', () => {
      const { id } = fresh(entry.type);
      finishImport({ ...entry, id }, message);
    }), button('취소', () => dialog.close()));
    message.textContent = dirty ? '이 작품에 저장되지 않은 변경 사항이 있습니다. 별도 작품으로 저장할 수 있습니다.'
      : update.disabled ? '이 작품은 별도 작품으로 저장할 수 있습니다.' : '';
    const summary = element('p', '가져올 데이터 · ' + contentsSummary(entry) +
      (merged.board !== entry.board || merged.curve !== entry.curve || merged.preDesign !== entry.preDesign
        ? ' (업데이트 시 누락된 보드·곡선·사전 설계 메모는 기존 기록 유지)' : ''));
    dialog.replaceChildren(title, info, summary, ...(warning ? [warning] : []), message, choice);
    choice.lastElementChild.focus({ preventScroll: true });
  }

  function finishImport(entry, message) {
    if (!writeArchive(entry, '설계도 데이터를 불러왔습니다.', { preserveUpdatedAt: true })) {
      message.textContent = '설계도를 저장하지 못했습니다. 저장 공간을 확인하고 다시 시도해 주세요.';
      return;
    }
    // A clean editor for the same ID must not later write the pre-import copy.
    if (draft?.id === entry.id) {
      draft = structuredClone(entry);
      mode = storedMode(entry);
      activeStep = 0;
      if (page === 'editor') go('editor', { keepNotice: true, focusBack: false });
    }
    archiveType = entry.type;
    dialog.close();
    renderArchive();
  }

  const confirmReset = message => confirmAction(message, '초기화');

  async function confirmAction(message, destructiveLabel) {
    const reset = destructiveLabel === '초기화';
    const deletion = destructiveLabel === '삭제';
    if (reset || deletion || archive.open || reader.open || dialog.open) {
      if (confirmDialog.open) return false;
      confirmDialog.classList.toggle('blueprint-reset-confirm', reset);
      confirmDialog.querySelector('.app-dialog-msg').textContent = message;
      const actions = confirmDialog.querySelector('form');
      const cancel = button(destructiveLabel && !reset && !deletion ? '취소' : '아니오', () => confirmDialog.close());
      cancel.className = 'app-dialog-btn app-dialog-btn-cancel';
      const accept = button(destructiveLabel ?? '예', () => confirmDialog.close('accepted'));
      accept.className = 'app-dialog-btn ' + (deletion || reset ? 'app-dialog-btn-danger' : 'app-dialog-btn-confirm');
      if (reset) accept.dataset.blueprintResetConfirm = '';
      actions.replaceChildren(cancel, accept);
      confirmDialog.returnValue = '';
      return new Promise(resolve => {
        confirmDialog.addEventListener('close', () => {
          const accepted = confirmDialog.returnValue === 'accepted';
          // Every blueprint reset (including the curve) passes through here.
          // Never play on opening the menu, cancelling, or dismissing the dialog.
          if (accepted && reset) UI_SOUND.play('delete');
          resolve(accepted);
        }, { once: true });
        cancel.autofocus = true;
        confirmDialog.showModal();
      });
    }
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
    if (!await confirmReset('설계도 본문과 메모, 페이지 배분을 초기화할까요? 서사 보드와 곡선은 유지됩니다.')) return;
    const { id, createdAt, board, curve } = draft;
    draft = { ...fresh(), id, createdAt, mode, curve, ...(board === undefined ? {} : { board }) };
    persistDraft('현재 설계도를 초기화했습니다.');
    activeStep = 0;
    go('editor', { keepNotice: true });
  }

  function navigateBack() {
    UI_SOUND.play(WORKSPACE_BACK_SOUND);
    if (page === 'menu') {
      goHome({ playSound: false, focusId: 'btn-story-blueprint' });
      return;
    }
    const parent = { 'long-menu': 'menu', 'fun-design': 'menu', principles: 'long-menu',
      editor: editorFrom, research: 'long-menu',
      'research-stages': 'research', 'research-stage': researchStageParent,
      'research-formulas': 'research', 'research-compass': 'research',
      'research-plan': 'research-stages', 'research-overview': 'research-stages', 'research-saves': 'research-stages' };
    go(parent[page]);
  }

  let footerDrag;
  let suppressFooterClickUntil = 0;

  function setFooterOpen(open) {
    footerOpen = open;
    footer.classList.toggle('is-folded', !open);
    const strip = footer.querySelector('.blueprint-step-strip');
    const management = footer.querySelector('.blueprint-management');
    if (strip) strip.setAttribute('aria-expanded', open);
    if (management) {
      if (!open && management.contains(document.activeElement)) strip?.focus({ preventScroll: true });
      management.inert = !open;
    }
  }

  function canDragFooter() {
    return (page === 'editor' || page === 'research-stage') && footer.offsetHeight > 0 &&
      !screen.inert && !dialog.open && !archive.open && !reader.open && !confirmDialog.open;
  }

  function footerReach(target, x, y) {
    if (!canDragFooter()) return false;
    const bounds = body.getBoundingClientRect();
    const reach = footerOpen ? Math.min(165, bounds.height * .18) : Math.min(232, bounds.height * .28);
    if (y < bounds.bottom - reach || x < bounds.left + 14 || x > bounds.right - 14) return false;
    // The expanded hit area uses empty space around writing cards, never their controls.
    return window.getSelection()?.isCollapsed !== false &&
      !target.closest('.blueprint-item, .blueprint-review-item, .narrative-writing-card, .blueprint-examples, button, input, textarea, select, summary, label, a, h2, h3, h4, p, [contenteditable]');
  }

  function beginFooterDrag(x, y, pointerId) {
    suppressFooterClickUntil = 0;
    footerDrag = { x, y, pointerId, live: false };
  }

  function trackFooterDrag(x, y, event) {
    const gesture = footerDrag;
    if (!gesture) return false;
    const dx = x - gesture.x;
    const dy = y - gesture.y;
    if (!gesture.live) {
      if (Math.hypot(dx, dy) < 10) return false;
      if (Math.abs(dy) < Math.abs(dx) * 1.35 || (footerOpen ? dy < 0 : dy > 0) ||
          (gesture.pointerId === undefined && !event.cancelable)) {
        footerDrag = null;
        return false;
      }
      const management = footer.querySelector('.blueprint-management');
      const safe = parseFloat(getComputedStyle(screen).getPropertyValue('--blueprint-safe-bottom')) || 0;
      gesture.travel = management.offsetHeight + parseFloat(getComputedStyle(footer).rowGap) - safe;
      const transform = getComputedStyle(footer).transform;
      gesture.start = transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42;
      gesture.live = true;
      footer.classList.add('is-dragging');
      if (gesture.pointerId !== undefined) screen.setPointerCapture(gesture.pointerId);
      cancelSwipe();
    }
    if (event.cancelable) event.preventDefault();
    gesture.distance = dy;
    const offset = Math.max(0, Math.min(gesture.travel, gesture.start + dy));
    screen.style.setProperty('--blueprint-footer-offset', offset + 'px');
    return true;
  }

  function finishFooterDrag(cancelled = false) {
    const gesture = footerDrag;
    footerDrag = null;
    if (!gesture?.live) return;
    suppressFooterClickUntil = performance.now() + 350;
    const distance = gesture.distance;
    const commit = !cancelled && Math.abs(distance) >= Math.min(32, gesture.travel * .4);
    // Commit the pointer position before CSS animates the remaining travel.
    footer.getBoundingClientRect();
    footer.classList.remove('is-dragging');
    screen.style.removeProperty('--blueprint-footer-offset');
    setFooterOpen(commit ? distance < 0 : footerOpen);
  }

  screen.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || !canDragFooter()) return;
    suppressFooterClickUntil = 0;
    if (footer.contains(event.target) || (event.pointerType === 'mouse' && body.contains(event.target) &&
      footerReach(event.target, event.clientX, event.clientY))) beginFooterDrag(event.clientX, event.clientY, event.pointerId);
  });
  screen.addEventListener('pointermove', event => {
    if (footerDrag?.pointerId === event.pointerId) trackFooterDrag(event.clientX, event.clientY, event);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    screen.addEventListener(type, event => {
      if (type === 'lostpointercapture' && event.target !== screen) return;
      if (footerDrag?.pointerId === event.pointerId) finishFooterDrag(type !== 'pointerup');
    });
  }
  screen.addEventListener('click', event => {
    if (!event.detail || performance.now() >= suppressFooterClickUntil) return;
    if (!footer.contains(event.target) && !body.contains(event.target) && event.target !== screen) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  // Only the central surface tracks a swipe. Title, stage tags and footer keep
  // their own controls, while central buttons cooperate with swipe recognition.
  let swipe;
  let suppressSwipeClickUntil = 0;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function swipeAction(direction) {
    if (page === 'research-stage' && researchChrome) {
      const { index, steps: entries } = researchChrome;
      return direction > 0 ? (index === 0 ? 'back' : index - 1) : (index < entries.length - 1 ? index + 1 : null);
    }
    if (page !== 'editor') return direction > 0 ? 'back' : null;
    if (direction > 0) return activeStep === 0 ? 'back' : activeStep - 1;
    return activeStep < steps().length - 1 ? activeStep + 1 : null;
  }

  function cancelSwipe() {
    swipe?.button?.classList.remove('is-swipe-origin');
    swipe = null;
    view.style.removeProperty('transform');
    screen.classList.remove('is-back-swiping', 'is-forward-swiping', 'is-stage-entering');
  }

  body.addEventListener('touchstart', event => {
    cancelSwipe();
    suppressSwipeClickUntil = 0;
    if (event.touches.length !== 1 || screen.inert || dialog.open || reader.open || archive.open) return;
    const touch = event.touches[0];
    if (footerReach(event.target, touch.clientX, touch.clientY)) beginFooterDrag(touch.clientX, touch.clientY);
    else suppressFooterClickUntil = 0;
    const reviewControl = event.target.closest('.blueprint-review-item');
    const formulaControl = event.target.closest('.blueprint-v2-formula :is(.blueprint-v2-picker, .narrative-formula-blank)');
    if (!reviewControl && !formulaControl && event.target.closest('input, select, label, [contenteditable], .narrative-formula-blank')) return;
    const field = event.target.closest('textarea');
    if (field && document.activeElement === field && field.selectionStart !== field.selectionEnd) return;
    const button = page === 'editor' || page === 'research-stage' ? event.target.closest('button') : null;
    view.getAnimations().forEach(animation => animation.cancel());
    swipe = { x: touch.clientX, y: touch.clientY, direction: 0, field, button, formulaControl, started: performance.now(),
      focused: !!field && document.activeElement === field };
  }, { passive: true });

  body.addEventListener('touchmove', event => {
    if (event.touches.length !== 1) {
      if (footerDrag?.pointerId === undefined) finishFooterDrag(true);
      return cancelSwipe();
    }
    const touch = event.touches[0];
    if (footerDrag?.pointerId === undefined && trackFooterDrag(touch.clientX, touch.clientY, event)) return;
    if (!swipe) return;
    const dx = touch.clientX - swipe.x;
    const dy = touch.clientY - swipe.y;
    if (!swipe.direction) {
      if (swipe.field && (performance.now() - swipe.started > 300 ||
        (document.activeElement === swipe.field && swipe.field.selectionStart !== swipe.field.selectionEnd))) return cancelSwipe();
      if (Math.hypot(dx, dy) < (swipe.focused ? 22 : swipe.field ? 14 : 10)) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.25) return cancelSwipe();
      const direction = Math.sign(dx);
      swipe.canNavigate = swipeAction(direction) !== null;
      if (!swipe.canNavigate && !swipe.button && !swipe.formulaControl) return cancelSwipe();
      swipe.direction = direction;
      swipe.button?.classList.add('is-swipe-origin');
      if (swipe.canNavigate) screen.classList.add(dx > 0 ? 'is-back-swiping' : 'is-forward-swiping');
    }
    if (event.cancelable) event.preventDefault();
    if (swipe.canNavigate && !reduceMotion.matches && (page === 'editor' || page === 'research-stage')) {
      const offset = Math.max(0, dx * swipe.direction);
      view.style.transform = 'translateX(' + (swipe.direction * Math.min(offset * .55, body.clientWidth * .35)) + 'px)';
    }
  }, { passive: false });

  body.addEventListener('touchend', event => {
    if (footerDrag?.pointerId === undefined) finishFooterDrag();
    const gesture = swipe;
    cancelSwipe();
    if (!gesture?.direction) return;
    // A recognized drag must not activate the native picker or focus a blank.
    if (gesture.formulaControl && event.cancelable) event.preventDefault();
    suppressSwipeClickUntil = performance.now() + 300;
    if (!gesture.canNavigate) return;
    const { clientX, clientY } = event.changedTouches[0];
    const distance = (clientX - gesture.x) * gesture.direction;
    const threshold = gesture.focused ? 76 : Math.min(72, body.clientWidth * .16);
    if (distance < threshold || Math.abs(clientY - gesture.y) > distance * .75) return;
    const action = swipeAction(gesture.direction);
    if (action === 'back') {
      navigateBack();
    } else if (action !== null) {
      UI_SOUND.play(gesture.direction > 0 ? WORKSPACE_BACK_SOUND : WORKSPACE_PAGE_SOUND);
      if (page === 'research-stage') researchChrome.choose(action);
      else selectStep(action);
      if (!reduceMotion.matches) {
        screen.classList.add('is-stage-entering');
        const animation = view.animate([
          { transform: 'translateX(' + (-gesture.direction * body.clientWidth * .45) + 'px)', opacity: .55 },
          { transform: 'translateX(0)', opacity: 1 }
        ], { duration: 240, easing: 'cubic-bezier(.2,.7,.25,1)' });
        const finish = () => screen.classList.remove('is-stage-entering');
        animation.addEventListener('finish', finish, { once: true });
        animation.addEventListener('cancel', finish, { once: true });
      }
    }
  }, { passive: false });
  body.addEventListener('touchcancel', () => {
    if (footerDrag?.pointerId === undefined) finishFooterDrag(true);
    cancelSwipe();
  }, { passive: true });
  body.addEventListener('click', event => {
    if (event.detail && performance.now() < suppressSwipeClickUntil) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  let caretFrame = 0;
  let caretSettle = 0;
  let caretAnchor;
  let normalHeight = 0;
  let viewportWidth = 0;
  function queueCaretReveal(anchor) {
    cancelAnimationFrame(caretFrame);
    if (!anchor) return;
    caretFrame = requestAnimationFrame(() => {
      if (screen.classList.contains('active') && body.contains(anchor.input) &&
        !dialog.open && !reader.open && !archive.open) {
        resizeInput(anchor.input, anchor.offset);
      }
    });
  }

  function stopCaretSettle() {
    clearTimeout(caretSettle);
    caretSettle = 0;
    cancelAnimationFrame(caretFrame);
  }

  function clearKeyboardGeometry() {
    screen.style.removeProperty('--blueprint-top');
    screen.style.removeProperty('--blueprint-height');
    screen.classList.remove('has-keyboard');
  }

  // A keyboard can resize and pan the visual viewport independently of the fixed layout.
  function fitViewport() {
    const viewport = window.visualViewport;
    if (!viewport || !screen.classList.contains('active') ||
      (page !== 'editor' && page !== 'research-stage')) return;
    if (viewportWidth !== window.innerWidth) {
      viewportWidth = window.innerWidth;
      normalHeight = window.innerHeight;
    }
    normalHeight = Math.max(normalHeight, viewport.height);
    const focused = document.activeElement;
    const editing = screen.contains(focused) &&
      focused.matches('textarea:not([readonly]), input:not([type="checkbox"]), select');
    const wasKeyboard = screen.classList.contains('has-keyboard');
    const keyboard = normalHeight - viewport.height > 90 && (editing || wasKeyboard);
    if (keyboard) {
      screen.style.setProperty('--blueprint-top', viewport.offsetTop + 'px');
      screen.style.setProperty('--blueprint-height', viewport.height + 'px');
      screen.classList.add('has-keyboard');
    } else if (wasKeyboard) clearKeyboardGeometry();
    if (editing) screen.dataset.keyboardFocus = body.contains(focused) ? 'body' : focused.closest('#blueprint-status-memo') ? 'memo' : 'status';

    if (keyboard !== wasKeyboard && !keyboard) measureFooter();
    if (!keyboard && (wasKeyboard || caretSettle)) {
      // The keyboard can blur the field before resizing, or resize first while
      // the field still has focus. Keep the last input location through both.
      clearTimeout(caretSettle);
      caretSettle = setTimeout(() => { caretSettle = 0; }, 180);
      queueCaretReveal(caretAnchor);
    } else if (keyboard && editing && body.contains(focused)) {
      if (focused.matches('textarea')) {
        queueCaretReveal({ input: focused, offset: focused.selectionEnd });
      } else {
        cancelAnimationFrame(caretFrame);
        caretFrame = requestAnimationFrame(() => {
          if (document.activeElement === focused) revealInBody(focused);
        });
      }
    }
  }

  window.visualViewport?.addEventListener('resize', fitViewport);
  window.visualViewport?.addEventListener('scroll', fitViewport);
  window.addEventListener('resize', fitViewport);
  screen.addEventListener('focusin', event => {
    if (body.contains(event.target) && event.target.matches('textarea:not([readonly])')) {
      stopCaretSettle();
      caretAnchor = { input: event.target, offset: event.target.selectionEnd };
    }
    fitViewport();
  });
  body.addEventListener('input', event => {
    const input = event.target;
    if (!input.matches('.narrative-formula-blank') || document.activeElement !== input) return;
    caretAnchor = { input, offset: input.selectionEnd };
    queueCaretReveal(caretAnchor);
  });
  body.addEventListener('focusout', event => {
    if (caretAnchor?.input === event.target && !screen.classList.contains('has-keyboard')) {
      queueCaretReveal(caretAnchor);
    }
  });
  body.addEventListener('touchmove', () => {
    if (caretSettle) stopCaretSettle();
  }, { passive: true });
  body.addEventListener('wheel', stopCaretSettle, { passive: true });

  document.getElementById('btn-story-blueprint').addEventListener('click', () => {
    go('menu', { focusBack: false });
    switchScreen(screen.id, () => {
      document.getElementById('blueprint-back').focus({ preventScroll: true });
    }, { type: 'instant' });
  });
})();

