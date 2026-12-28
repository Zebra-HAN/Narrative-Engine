'use strict';

const narrativeBoard = (() => {
  const svgNS = 'http://www.w3.org/2000/svg';
  const ports = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0], center: [0, 0] };
  const empty = () => ({ version: 1, blocks: [], links: [], groups: [], camera: { x: 0, y: 0, scale: 1 } });
  const id = () => crypto.randomUUID();
  const finite = value => Number.isFinite(value);
  const text = value => typeof value === 'string';
  const color = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  const key = value => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);

  const coordinates = value => value && finite(value.x) && finite(value.y);
  const cameraValid = value => coordinates(value) && finite(value.scale) && value.scale >= .08 && value.scale <= 3;
  const orientationValid = value => ['horizontal', 'vertical'].includes(value);
  const sizeValid = value => coordinates(value) && finite(value.w) && finite(value.h) && value.w >= 145 && value.h >= 95;

  function isValid(board) {
    if (!board || board.version !== 1 || !Array.isArray(board.blocks) || !Array.isArray(board.links) ||
        !Array.isArray(board.groups) || !cameraValid(board.camera) ||
        (board.orientation !== undefined && !orientationValid(board.orientation)) ||
        (board.otherCamera !== undefined && !cameraValid(board.otherCamera)) ||
        (board.snap !== undefined && typeof board.snap !== 'boolean') ||
        (board.slots !== undefined && typeof board.slots !== 'boolean') ||
        (board.slots && !board.line) ||
        (board.line != null && (!finite(board.line.horizontal) || !finite(board.line.vertical))) ||
        (board.hideExtras !== undefined && typeof board.hideExtras !== 'boolean') ||
        (board.points !== undefined && !Array.isArray(board.points))) return false;
    const blockIds = new Set(board.blocks.map(block => block?.id));
    const groupIds = new Set(board.groups.map(group => group?.id));
    const linkIds = new Set(board.links.map(link => link?.id));
    const points = board.points ?? [];
    const pointIds = new Set(points.map(point => point?.id));
    if (pointIds.size !== points.length || (points.length && !board.line) ||
        !points.every(point => point && key(point.id) && !blockIds.has(point.id) && finite(point.along) &&
          (point.other === undefined || finite(point.other)))) return false;
    const endpoint = value => value && (value.port === 'center'
      ? pointIds.has(value.id) : blockIds.has(value.id) && Object.hasOwn(ports, value.port));
    return blockIds.size === board.blocks.length && groupIds.size === board.groups.length && linkIds.size === board.links.length &&
      board.groups.every(group => group && key(group.id) && text(group.title)) &&
      board.blocks.every(block => block && key(block.id) && text(block.title) && text(block.body) && color(block.color) &&
        (block.rollLocked === undefined || typeof block.rollLocked === 'boolean') &&
        (block.rollSelected === undefined || typeof block.rollSelected === 'boolean') &&
        (block.plotRole === undefined || Object.hasOwn(plotStructure.roles, block.plotRole)) &&
        (block.plot === undefined || (block.plot && typeof block.plot === 'object' && !Array.isArray(block.plot) &&
          Object.values(block.plot).every(text))) && ['block', 'memo'].includes(block.kind) && sizeValid(block) &&
        (block.afterStage === undefined || (Number.isInteger(block.afterStage) && block.afterStage >= -1 && block.afterStage <= 6)) &&
        (block.other === undefined || sizeValid(block.other)) &&
        (block.slotPoint === undefined || pointIds.has(block.slotPoint)) &&
        (!board.slots || (isStage(block) ? block.stageSlot >= 0 && block.stageSlot < 7
          : Number.isInteger(block.slot) && block.slot >= 0 && block.slot < 6)) && (block.group === null || groupIds.has(block.group))) &&
      board.links.every(link => link && key(link.id) && endpoint(link.from) && endpoint(link.to) &&
        link.from.id !== link.to.id && color(link.color) && text(link.label) &&
        ['solid', 'dash'].includes(link.style) && ['none', 'one', 'both'].includes(link.direction));
  }

  function element(tag, value, className) {
    const node = document.createElement(tag);
    if (value !== undefined) node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  function svg(tag, attributes = {}) {
    const node = document.createElementNS(svgNS, tag);
    Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
    return node;
  }

  const stagePhases = () => SHORT_STORY_BLUEPRINT.phases.filter(phase => phase.color);
  const isStage = block => Number.isInteger(block.stageSlot);
  const associations = { need: 0, want: 1, cost: 5, reward: 6 };
  const isCompanion = block => block.plotAnchor && Object.hasOwn(associations, block.plotRole);
  const summary = (block, board) => {
    const body = plotStructure.displayBody(block) || plotStructure.costSummary(block.plot) || '';
    const outcome = plotStructure.endingOutcome(block, board);
    return [outcome ? '목표: '+outcome : '', body].filter(Boolean).join(' / ');
  };
  // Share the view-only palette between the main board and minimap.
  // Stored block colors and story data are unchanged.
  const boardPalette = [
    ['#a4cbe5', '#b5d3e7', '#183f60'],
    ['#8bd3c1', '#a4d7c8', '#164d45'],
    ['#b9d58c', '#c6dda5', '#344e23'],
    ['#f0ce80', '#f1d58b', '#614614'],
    ['#f0a28d', '#edb099', '#632f27'],
    ['#d0acdf', '#d5bcdf', '#50335d'],
    ['#b9c4ed', '#c3ceef', '#303f6a']
  ];

  function setCardPalette(node, block, extra) {
    const phase = isCompanion(block) ? associations[block.plotRole]
      : !extra ? block.stageSlot ?? stagePhases().findIndex(item => item.title === block.title) : -1;
    const palette = boardPalette[phase];
    if (palette) {
      ['--board-accent', '--board-banner', '--board-banner-ink'].forEach((name, i) =>
        node.style.setProperty(name, palette[i]));
    }
  }

  // Use the actual selected keyword/detail records to identify banner boundaries.
  // A manual sentence or a slash inside a keyword is never rewritten or discarded.
  function boardBannerTexts(block, board) {
    const body = plotStructure.displayBody(block);
    const outcome = plotStructure.endingOutcome(block, board);
    const result = outcome ? ['목표: ' + outcome] : [];
    const fallback = !body && plotStructure.costSummary(block.plot);
    if (!body && !fallback) return result;
    const plot = block.plot || {};
    if (['reward', 'cost'].includes(block.plotRole)) {
      try {
        const records = [plot, ...JSON.parse(plot.additionalCosts || plot.additionalRewards || '[]')];
        const names = records.map(record => record.subtype || record.name).filter(Boolean);
        if (!body) return result.concat(names.join(' · ') === fallback ? names : [fallback]);
        const values = records.map(record => record.entryText ||
          [record.subtype || record.name, record.direction, record.target, record.detail].filter(Boolean).join(' · ')).filter(Boolean);
        // Keep embedded slashes in a value's own text. Split only complete records.
        if (values.join(' / ') === body) return result.concat(values);
      } catch {}
    }
    if (!body) return result.concat(fallback);
    if (block.plotRole && !plot.stageChoices) return result.concat(body);
    // Retired catalog IDs can still have their original generated text saved.
    const generated = plot.stageGeneratedBody === body;
    const generatedParts = segment => {
      const [main, ...details] = segment.split(' ・ ');
      return [main, ...details.flatMap(detail => detail.split('/'))].filter(Boolean);
    };
    if (!plot.stageChoices) return result.concat(generated ? body.split(/ \| |\n/).flatMap(generatedParts) : [body]);

    const stage = STORY_STAGE_CHOICES_V1.values?.[block.plotRole] ?? STORY_STAGE_CHOICES_V1.stages[block.stageSlot] ??
      STORY_STAGE_CHOICES_V1.stages.find(item => item.stage === block.title);
    if (!stage) return result.concat(generated ? body.split(/ \| |\n/).flatMap(generatedParts) : [body]);
    const parts = new Map();
    try {
      for (const entry of JSON.parse(plot.stageChoices)) {
        if (!Array.isArray(entry.details) || !entry.details.every(detail => typeof detail === 'string')) continue;
        const extraGroup = (stage.extras || []).find(group => group.rows.some(row => row.id === entry.id));
        const row = [...stage.groups, ...(stage.extras || [])].flatMap(group => group.rows).find(row => row.id === entry.id);
        if (!row) continue;
        const base = (extraGroup ? extraGroup.name + ' › ' : '') + row.name;
        const current = base + (entry.details.length ? ' ・ ' + entry.details.join('/') : '');
        const legacy = row.name + (entry.details.length ? ' · ' + entry.details.join(' / ') : '');
        parts.set(current, [base, ...entry.details]);
        parts.set(legacy, [row.name, ...entry.details]);
      }
    } catch { return result.concat(generated ? body.split(/ \| |\n/).flatMap(generatedParts) : [body]); }

    // Only split intact generated segments. Keep manually edited portions verbatim.
    const segments = body.split(/ \| |\n/);
    if (!generated && !segments.some(segment => parts.has(segment))) return result.concat(body);
    return result.concat(segments.flatMap(segment => parts.get(segment) ?? (generated ? generatedParts(segment) : [segment])).filter(Boolean));
  }
  const histories = new WeakMap();

  function coreBlocks() {
    return Object.entries(plotStructure.roles).map(([plotRole, [title, color]]) => ({
      id: id(), kind: 'block', title, color, body: '', group: null, x: 0, y: 0, w: 192, h: 120,
      slot: Math.min(5, associations[plotRole]), plotRole, plotAnchor: true
    }));
  }

  function boardRows(board, hideExtras = false) {
    const phases = stagePhases();
    const stages = Array(phases.length).fill(null);
    const companions = Array.from(phases, () => []);
    const extras = Array.from({ length: phases.length + 1 }, () => []);
    const legacy = [];
    const axis = board.orientation === 'vertical' ? 'y' : 'x';
    for (const block of board.blocks) {
      const index = block.stageSlot ?? (!board.slots
        ? phases.findIndex(phase => phase.title === block.title && phase.color.toLowerCase() === block.color.toLowerCase()) : -1);
      if (isCompanion(block)) companions[associations[block.plotRole]].push(block);
      else if (index >= 0 && index < phases.length && !stages[index]) stages[index] = block;
      else if (!hideExtras) {
        if (block.afterStage !== undefined) extras[block.afterStage + 1].push(block);
        else legacy.push(block);
      }
    }
    legacy.sort((a, b) => a[axis] - b[axis]);
    for (const block of legacy) {
      const center = block[axis] + block[axis === 'x' ? 'w' : 'h'] / 2;
      const preceding = stages.findLastIndex(stage => stage && stage[axis] + stage[axis === 'x' ? 'w' : 'h'] / 2 <= center);
      const after = Number.isInteger(block.slot) ? Math.max(-1, Math.min(6, block.slot)) : preceding;
      extras[after + 1].push(block);
    }
    const rows = extras[0].map(block => ({ block, afterStage: -1 }));
    stages.forEach((stage, index) => {
      if (stage || companions[index].length) {
        const [companion, ...other] = companions[index];
        rows.push({ block: stage, companion, afterStage: index, phase: index });
        other.forEach(block => rows.push({ companion: block, afterStage: index, phase: index }));
      }
      extras[index + 1].forEach(block => rows.push({ block, afterStage: index }));
    });
    return rows;
  }

  function blockColor(block, stage) {
    return isCompanion(block) ? stage?.color ?? stagePhases()[associations[block.plotRole]].color : block.color;
  }

  const swipeDialogs = new Set();

  function attachDialogSwipe(dialog, dismiss = () => dialog.close()) {
    dialog.classList.add('narrative-swipe-dialog');
    swipeDialogs.add(dialog);
    const isTopmost = () => [...swipeDialogs].findLast(item => item.matches(':modal')) === dialog;
    attachSwipeToClose(dialog, () => {
      if (isTopmost()) dismiss();
    }, {
      lockDirection: true,
      suppressSwipeClick: true,
      nativeVerticalScroll: true,
      exitToViewport: true,
      canStart: event => isTopmost() && event.target.closest('dialog') === dialog &&
        !event.target.closest('input, textarea, select, [contenteditable]')
    });
    dialog.addEventListener('close', () => {
      swipeDialogs.delete(dialog);
      dialog._swipeCleanup();
    }, { once: true });
  }

  function fitMiniText(card) {
    const [titleArea, bodyArea] = card.children;
    const title = titleArea.firstElementChild;
    const body = bodyArea.firstElementChild;
    if (!titleArea.hidden && title.textContent) {
      const titleBox = titleArea.getBoundingClientRect();
      const titleWidth = Math.max(0.1, titleBox.width - 3);
      const titleBounds = title.getBoundingClientRect();
      const scale = Math.min(1, titleWidth / titleBounds.width, titleBox.height / titleBounds.height);
      if (scale < 1) title.style.transform = `translateY(-50%) scale(${scale})`;
    }
    if (!body.textContent) return;
    const available = bodyArea.getBoundingClientRect();
    if (available.height <= 0 || available.width <= 0) return;
    // Preserve a readable preview rather than shrinking to microscopic type.
    // The complete, unmodified content remains in the main board.
    const fits = size => {
      body.style.fontSize = size + 'px';
      return body.getBoundingClientRect().height <= available.height + 0.05 &&
        body.scrollWidth <= available.width + 0.5;
    };
    let low = 7;
    let high = Array.from(body.textContent.trim()).length <= 5 ? 10 : 8.5;
    if (fits(high)) return;
    if (!fits(low)) {
      const lineHeight = low * 1.12;
      const lines = Math.max(1, Math.floor((available.height + 0.05) / lineHeight));
      body.classList.add('is-truncated');
      body.style.setProperty('--mini-lines', lines);
      return;
    }
    for (let attempt = 0; attempt < 7; attempt++) {
      const size = (low + high) / 2;
      if (fits(size)) low = size;
      else high = size;
    }
    fits(low);
  }

  function renderMini(target, board) {
    target.replaceChildren();
    if (!board) {
      const blocks = stagePhases().map((stage, stageSlot) => ({ ...stage, stageSlot, id: 'phase-' + stageSlot }));
      board = { ...empty(), blocks: [...blocks, ...coreBlocks()] };
    }
    const rows = boardRows(board, board.hideExtras);
    if (!rows.length) {
      target.append(element('span', '서사 보드 열기', 'narrative-board-mini-empty'));
      return;
    }
    const size = target.getBoundingClientRect();
    const width = size.width > 20 ? size.width - 14 : 360;
    const height = size.height > 20 ? size.height - 6 : 120;
    const art = svg('svg', { viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
    const phaseCount = stagePhases().length;
    const pitch = (width - 4) / phaseCount;
    const stageCenter = phase => 2 + (phase + .5) * pitch;
    const gap = Math.min(4, height / 8);
    const axisPadding = Math.min(3, height / 12);
    const widthLimit = pitch - Math.min(3, pitch / 6);
    const tileHeight = Math.min(widthLimit * .98, (height - gap - axisPadding * 3) / 2.7);
    const tileWidth = Math.min(widthLimit, tileHeight * 2.15);
    const extraHeight = tileHeight * .7;
    const extras = Array.from({ length: phaseCount + 1 }, () => []);
    const stageRows = Array.from({ length: phaseCount }, () => []);
    for (const row of rows) {
      if (row.phase === undefined) extras[row.afterStage + 1].push(row.block);
      else stageRows[row.phase].push(row);
    }
    const expanded = extras.some(group => group.length);
    const contentHeight = 2 * tileHeight + gap + axisPadding + (expanded ? axisPadding + extraHeight : 0);
    const companionY = (height - contentHeight) / 2;
    const stageY = companionY + tileHeight + gap;
    const axisY = stageY + tileHeight + axisPadding;
    const extraY = axisY + axisPadding;
    const tiles = new Map();
    const dots = new Map();
    const axisDots = new Set();
    art.append(svg('path', {
      class: 'narrative-board-mini-axis', d: `M2 ${axisY} H${width - 2}`, stroke: '#d8b975', 'stroke-width': 1
    }));

    function stem(x, from, to, color, relation) {
      art.append(svg('line', { x1: x, x2: x, y1: from, y2: to, stroke: color,
        'stroke-width': .85, 'stroke-opacity': .75, 'data-relation': relation }));
    }

    function place(block, lane, center, y, color, w = tileWidth, h = tileHeight) {
      tiles.set(block.id, { block, lane, center, x: center - w / 2, y, color, w, h });
      if (block.slotPoint) dots.set(block.slotPoint, center);
    }

    stageRows.forEach((group, phase) => {
      const stage = group[0]?.block;
      const center = stageCenter(phase);
      if (stage) {
        place(stage, 'stage', center, stageY, stage.color);
        stem(center, stageY + tileHeight, axisY, stage.color, 'stage');
        axisDots.add(center);
      }
      const companions = group.map(row => row.companion).filter(Boolean);
      if (!companions.length) return;
      const span = tileWidth / companions.length;
      companions.forEach((companion, index) => {
        const x = center - tileWidth / 2 + (index + .5) * span;
        const color = blockColor(companion, stage);
        place(companion, 'companion', x, companionY, color, companions.length === 1 ? tileWidth : span * .9);
        if (stage) stem(x, companionY + tileHeight, stageY, color, 'companion');
      });
    });
    extras.forEach((group, index) => {
      if (!group.length) return;
      // Each interval has its own attachment point. Additional cards use the
      // space below that point, so they never take a column from the stages.
      const center = Math.max(2 + tileWidth / 2, Math.min(width - 2 - tileWidth / 2, stageCenter(index - .5)));
      const spacing = Math.min(3, extraHeight / (2 * group.length));
      const cardHeight = (extraHeight - spacing * (group.length - 1)) / group.length;
      axisDots.add(center);
      group.forEach((block, position) => {
        const y = extraY + position * (cardHeight + spacing);
        place(block, 'extra', center, y, '#c3d9ed', tileWidth, cardHeight);
        stem(center, position === 0 ? axisY : y - spacing, y, '#c3d9ed', 'extra');
      });
    });
    const pointIds = new Set((board.points ?? []).map(point => point.id));
    for (const link of board.links) {
      const tile = tiles.get(link.from.id) ?? tiles.get(link.to.id);
      const dot = pointIds.has(link.from.id) ? link.from.id : link.to.id;
      if (tile && pointIds.has(dot) && !dots.has(dot)) dots.set(dot, tile.center);
    }
    function endpoint(end, other) {
      const tile = tiles.get(end.id);
      if (!tile) return dots.has(end.id) ? { x: dots.get(end.id), y: axisY } : null;
      const otherY = tiles.get(other.id)?.y ?? axisY;
      return { x: tile.center, y: tile.y + (otherY < tile.y ? 0 : tile.h) };
    }
    for (const link of board.links) {
      const source = tiles.get(link.from.id) ?? tiles.get(link.to.id);
      const target = tiles.has(link.from.id) ? link.to : link.from;
      if (source && source.lane !== 'companion' && target.id === source.block.slotPoint &&
          link.style === 'solid' && link.direction === 'none' && !link.label && link.color === source.block.color) continue;
      const a = endpoint(link.from, link.to), b = endpoint(link.to, link.from);
      if (!a || !b) continue;
      const middle = a.y === b.y ? (a.y + axisY) / 2 : axisY;
      const attrs = { d: `M${a.x},${a.y} V${middle} H${b.x} V${b.y}`, fill: 'none',
        stroke: link.color, 'stroke-width': 1 };
      if (link.style === 'dash') attrs['stroke-dasharray'] = '3 2';
      art.append(svg('path', attrs));
    }
    for (const x of new Set([...axisDots, ...dots.values()])) {
      art.append(svg('circle', { cx: x, cy: axisY, r: Math.min(1.5, pitch / 5), fill: '#e9c780' }));
    }
    const cards = [];
    for (const { block, x, y, color, lane, w, h } of tiles.values()) {
      const tile = svg('foreignObject', { x, y, width: w, height: h, 'data-lane': lane });
      const card = element('div', undefined, 'narrative-board-mini-card');
      card.style.setProperty('--block-color', color);
      const title = element('div', undefined, 'narrative-board-mini-title');
      const extra = lane === 'extra';
      const label = extra ? (block.title || '').trim() : plotStructure.displayTitle(block, true);
      const preview = extra ? block.body || '' : summary(block, board);
      card.classList.toggle('is-extra', extra);
      card.classList.toggle('has-name', Boolean(label));
      setCardPalette(card, block, extra);
      title.hidden = extra && !label;
      title.append(element('span', label));
      const body = element('div', undefined, 'narrative-board-mini-body');
      body.append(element('span', preview));
      card.append(title, body);
      tile.append(card);
      art.append(tile);
      cards.push(card);
    }
    target.append(art);
    if (size.width > 20 && size.height > 20) {
      cards.forEach(fitMiniText);
    }
  }

  const icons = {
    undo: 'M9 14 4 9l5-5 M4 9h10a5 5 0 0 1 0 10h-3',
    redo: 'm15 14 5-5-5-5 M20 9H10a5 5 0 0 0 0 10h3',
    reset: 'M4 4v6h6 M4 10a8 8 0 1 1 1 7',
    dice: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M7 7h.01 M17 7h.01 M12 12h.01 M7 17h.01 M17 17h.01',
    close: 'm6 6 12 12 M18 6 6 18',
    add: 'M12 5v14 M5 12h14',
    delete: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v5 M14 11v5',
    lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 15v2',
    unlock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0 M12 15v2',
    check: 'M3 3h18v18H3z M7 12l4 4 6-8',
    box: 'M3 3h18v18H3z',
    hide: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    show: 'M3 3l18 18 M10 6a12 12 0 0 1 2 0c6 0 10 6 10 6a20 20 0 0 1-3 3 M6 7a21 21 0 0 0-4 5s4 6 10 6a11 11 0 0 0 5-1'
  };

  function open(owner, { persist, confirmReset, updateMini, opener }) {
    const dialog = element('dialog', undefined, 'narrative-board-dialog');
    dialog.setAttribute('aria-labelledby', 'narrative-board-title');
    const title = element('h2', '서사 보드');
    title.id = 'narrative-board-title';
    const viewport = element('div', undefined, 'narrative-board-viewport');
    viewport.setAttribute('aria-label', '서사 보드 타임라인');
    const timeline = element('div', undefined, 'narrative-board-timeline');
    viewport.append(timeline);
    const header = element('header', undefined, 'narrative-board-header');
    const actions = element('div');
    const footer = element('footer', undefined, 'narrative-board-footer');

    let board = owner.board ? structuredClone(owner.board) : template();
    let selectedId;
    let selectedPhase;
    const history = histories.get(owner);
    const { undo, redo } = history && history.board === owner.board ? history : { undo: [], redo: [] };

    function save() {
      owner.board = structuredClone(board);
      histories.set(owner, { board: owner.board, undo, redo });
      persist();
      updateMini(owner.board);
    }

    function button(label, run) {
      const control = element('button', label);
      control.type = 'button';
      control.addEventListener('click', run);
      return control;
    }
    function decorate(control, label, icon, showLabel = false) {
      const art = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
      art.append(svg('path', { d: icons[icon], fill: 'none', stroke: 'currentColor',
        'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      control.replaceChildren(art);
      if (showLabel) control.append(element('span', label));
      control.setAttribute('aria-label', label);
      control.title = label;
      return control;
    }

    const undoButton = decorate(button('', () => restore(undo, redo)), '실행 취소', 'undo');
    const redoButton = decorate(button('', () => restore(redo, undo)), '다시 실행', 'redo');
    const reset = decorate(button('', showReset), '초기화', 'reset', true);
    const randomButton = decorate(button('', randomize), '무작위 뽑기', 'dice', true);
    const close = decorate(button('', () => dialog.close()), '닫기', 'close');
    close.className = 'narrative-board-close';
    const addButton = decorate(button('', add), '블록 추가', 'add');
    const removeButton = decorate(button('', remove), '블록 삭제', 'delete');
    actions.append(undoButton, redoButton, close);
    header.append(title, actions);
    const visibilityButton = button('', () => {
      board.hideExtras = !board.hideExtras;
      if (board.hideExtras && !boardRows(board, true).some(row => row.block?.id === selectedId || row.companion?.id === selectedId)) {
        selectedId = undefined;
      }
      save();
      render();
    });
    const toolbar = element('div', undefined, 'board-tools');
    toolbar.append(addButton, removeButton, visibilityButton, reset);
    const presets = element('div', undefined, 'board-presets');
    const draw = element('div', undefined, 'board-draw');
    const cubeFaces = '<g transform="translate(73 16)" stroke-width="2" stroke-linejoin="round"><path fill="#ffe3a2" d="M0 28 47 4 94 28 47 53Z"/><path fill="#c69249" d="M0 28 47 53V105L0 78Z"/><path fill="#885831" d="M94 28 47 53V105L94 78Z"/><g stroke="none" fill="#1a2c40"><ellipse cx="47" cy="28" rx="8" ry="5"/><g transform="skewY(27)"><circle cx="12" cy="42" r="5"/><circle cx="24" cy="54" r="5"/><circle cx="36" cy="66" r="5"/></g></g><g fill="#ffe3a2"><circle cx="59" cy="61" r="4"/><circle cx="70.5" cy="66.5" r="4"/><circle cx="82" cy="49" r="4"/><circle cx="59" cy="84" r="4"/><circle cx="82" cy="72" r="4"/></g></g>';
    function lineCubeIcon() {
      const art = svg('svg', {viewBox:'0 0 24 24', 'aria-hidden':'true', class:'board-cube'});
      art.append(svg('path',{d:'M12 2 22 7.5V17L12 22 2 17V7.5Z M2 7.5 12 13 22 7.5 M12 13V22',fill:'none',stroke:'currentColor','stroke-width':1.5,'stroke-linejoin':'round'}));
      for (const [cx,cy] of [[12,7],[5.5,11],[8.5,17],[15,15],[19,11],[19,17]]) art.append(svg('circle',{cx,cy,r:.85,fill:'currentColor'}));
      return art;
    }
    function cubeIcon() {
      const icon = svg('svg', {viewBox:'69 15 102 110', 'aria-hidden':'true', stroke:'#eac881', class:'board-cube'});
      icon.innerHTML = cubeFaces;
      return icon;
    }
    function shortTitle(block) {
      return plotStructure.displayTitle(block).replace(/ · (Need|Want)$/, '');
    }
    randomButton.innerHTML = '<svg class="art" aria-hidden="true" viewBox="0 0 240 136" fill="none" stroke="#eac881"><ellipse cx="120" cy="67" rx="92" ry="35" transform="rotate(-19 120 67)" opacity=".4"/><circle cx="120" cy="66" r="59" stroke-dasharray="1 5"/>'+cubeFaces+'<path fill="#ffe5a9" d="M39 25l3 11 10 3-10 3-3 11-3-11-10-3 10-3zM192 80l2 9 9 3-9 2-2 9-3-9-8-2 8-3zM194 19v14m-7-7h14"/></svg>';
    randomButton.append(element('span','무작위 뽑기'));
    draw.append(randomButton);
    footer.append(presets, draw);
    dialog.append(header, toolbar, viewport, footer);

    function template() {
      const result = { ...empty(), orientation: 'horizontal', slots: true, plotVersion: 1,
        line: { horizontal: 240, vertical: 288 }, points: [] };
      stagePhases().forEach((stage, stageSlot) => {
        const x = 24 + stageSlot * 240;
        const block = { id: id(), kind: 'block', title: stage.title, body: '', color: stage.color,
          x, y: 48, w: 192, h: 120, group: null, stageSlot, slotPoint: id() };
        result.blocks.push(block);
        result.points.push({ id: block.slotPoint, along: x + 96 });
        result.links.push({ id: id(), from: { id: block.id, port: 's' }, to: { id: block.slotPoint, port: 'center' },
          color: block.color, style: 'solid', direction: 'none', label: '' });
      });
      result.blocks.push(...coreBlocks());
      return result;
    }

    function change(run, position = capturePosition()) {
      undo.push(structuredClone(board));
      redo.length = 0;
      run();
      save();
      render(position);
    }

    function restore(from, to) {
      if (!from.length) return;
      to.push(structuredClone(board));
      const position = capturePosition();
      const hidden = board.hideExtras;
      board = from.pop();
      // Visibility is a view preference, independent of the edit history.
      if (hidden !== undefined) board.hideExtras = hidden;
      selectedId = undefined;
      save();
      render(position);
      if (document.activeElement === document.body || document.activeElement.disabled) {
        (from === undo ? redoButton : undoButton).focus({ preventScroll: true });
      }
    }

    // Center the whole group if it fits, otherwise begin with its first row visible.
    // Leave extra scrolling space before the first and after the last row.
    function centerRows() {
      const first = timeline.firstElementChild, last = timeline.lastElementChild;
      if (!first || !last) return;
      const view = viewport.getBoundingClientRect();
      const start = first.getBoundingClientRect().top;
      const end = last.getBoundingClientRect().bottom;
      const space = Math.max(0, (view.height - (end - start)) / 2);
      viewport.scrollTop += start - view.top - Math.max(10, space);
    }

    function capturePosition(blockId) {
      const view = viewport.getBoundingClientRect();
      const middle = (view.top + view.bottom) / 2;
      const cards = [...timeline.querySelectorAll('[data-block]')];
      const card = cards.find(node => node.dataset.block === blockId) ||
        cards.reduce((closest, node) => {
          const distance = item => Math.abs(item.getBoundingClientRect().top + item.getBoundingClientRect().height / 2 - middle);
          return !closest || distance(node) < distance(closest) ? node : closest;
        }, null);
      return { top: viewport.scrollTop, id: card?.dataset.block,
        offset: card ? card.getBoundingClientRect().top - view.top : 0 };
    }

    function restorePosition(position) {
      if (!position) return;
      viewport.scrollTop = position.top;
      const card = position.id && timeline.querySelector(`[data-block="${position.id}"]`);
      if (card) viewport.scrollTop += card.getBoundingClientRect().top - viewport.getBoundingClientRect().top - position.offset;
    }

    function locked(b) {
      return b.rollLocked ?? Boolean(b.body?.trim() && b.body !== b.plot?.generatedBody && b.body !== b.plot?.stageGeneratedBody);
    }
    function entries() {
      return boardRows(board).flatMap(({block, companion, phase}) => phase === undefined ? [] :
        [block, companion].filter(Boolean).map(b => ({b, phase, key: b.plotRole || phase})));
    }
    const scopes = [
      ['핵심 3개', k => ['need','want',3].includes(k)],
      ['사건 3개', k => [1,4,5].includes(k)],
      ['전체', () => true], ['선택 해제', () => false]
    ];
    for (const [label, match] of scopes) {
      presets.append(button(label, () => {
        for (const {b,key} of entries()) b.rollSelected = match(key);
        save();
        render();
      }));
    }
    function active(b) { return !locked(b) && b.rollSelected === true; }
    function roll(b, phase, previous) {
      const choice = plotStructure.randomChoice(previous ? {...b,...previous} : b, phase);
      for (const key of ['fulfillment','outcome','additionalCosts','additionalRewards']) {
        if (choice && b.plot?.[key] !== undefined) choice.plot[key] = b.plot[key];
      }
      return choice;
    }
    function randomize() {
      const targets = entries().filter(({b}) => active(b));
      if (!targets.length) return;
      const preview = element('dialog', undefined, 'board-roll-preview');
      preview.setAttribute('aria-label','무작위 뽑기 미리보기');
      const list = element('div');
      const bar = element('footer');
      let choices = [];
      function refresh() {
        list.replaceChildren();
        choices = targets.map(({b,phase},i) => {
          const choice = roll(b,phase,choices[i]);
          if (choice) {
            const row = element('section');
            setCardPalette(row,b,false);
            row.append(element('strong',shortTitle(b)));
            if (b.body) row.append(element('small',b.body));
            row.append(element('b',choice.body));
            list.append(row);
          }
          return choice;
        });
      }
      const reroll = button('다시 뽑기',refresh);
      reroll.prepend(lineCubeIcon());
      bar.append(button('취소',()=>preview.close()),reroll,button('적용',()=>{
        change(()=>targets.forEach(({b},i)=>{ if (choices[i]) Object.assign(b,choices[i]); }));
        preview.close();
      }));
      const heading = element('h3','무작위 뽑기');
      heading.prepend(cubeIcon());
      preview.append(heading,list,bar);
      preview.addEventListener('close',()=>preview.remove(),{once:true});
      dialog.append(preview);
      refresh();
      attachDialogSwipe(preview);
      preview.showModal();
    }

    async function showReset() {
      if (!await confirmReset('서사 보드의 작성 내용과 추가 블록을 초기화하고 기본 구성으로 되돌릴까요?')) return;
      selectedId = undefined;
      selectedPhase = undefined;
      change(() => { board = { ...template(), hideExtras: board.hideExtras }; });
      centerRows();
    }

    function add() {
      if (selectedPhase === undefined) return;
      change(() => {
        // Persist the ordering of existing free blocks before inserting into a legacy board.
        const rows = boardRows(board);
        const orderedExtras = [];
        for (const { block, afterStage, phase } of rows) {
          if (!block) continue;
          if (phase !== undefined) block.stageSlot = phase;
          else {
            block.afterStage = afterStage;
            orderedExtras.push(block);
          }
        }
        let index = 0;
        const extras = new Set(orderedExtras);
        board.blocks = board.blocks.map(block => extras.has(block) ? orderedExtras[index++] : block);
        const selected = rows.find(row => row.block?.id === selectedId || row.companion?.id === selectedId);
        const anchorStage = selectedPhase;
        const slot = Math.max(0, Math.min(5, anchorStage));
        const near = selected?.block ?? selected?.companion;
        const block = { id: id(), title: '', body: '', color: '#d1dfef', kind: 'block',
          x: near?.x ?? 0, y: near?.y ?? 0, w: 192, h: 120, slot, afterStage: anchorStage, group: null };
        board.blocks.push(block);
        board.hideExtras = false;
        selectedId = block.id;
      });
      const card = timeline.querySelector(`[data-block="${selectedId}"]`);
      card?.scrollIntoView({ block: 'nearest' });
    }

    function remove() {
      if (!selectedId || removeButton.disabled) return;
      change(() => {
        const removed = board.blocks.find(block => block.id === selectedId);
        const point = removed.slotPoint;
        const privatePoint = point && !board.blocks.some(block => block.id !== selectedId && block.slotPoint === point) && board.links.every(link =>
          (link.from.id !== point && link.to.id !== point) || link.from.id === selectedId || link.to.id === selectedId);
        board.blocks = board.blocks.filter(block => block.id !== selectedId);
        board.links = board.links.filter(link => [link.from.id, link.to.id].every(end =>
          end !== selectedId && (!privatePoint || end !== point)));
        if (privatePoint) board.points = board.points.filter(dot => dot.id !== point);
        if (removed.group && !board.blocks.some(block => block.group === removed.group)) {
          board.groups = board.groups.filter(group => group.id !== removed.group);
        }
        selectedId = undefined;
      });
    }

    function openContent(block, rename) {
      const position = capturePosition(block.id);
      if (rename) select(block.id);
      plotStructure.editor(block, board, { confirmReset, element, button, rename, attachDialogSwipe,
        labelControl: (label, control) => {
          const field = element('label', label);
          field.append(control);
          return field;
        },
        apply: (draft, body, need, fulfillment, linkedResult, name) => {
          change(() => {
            if (name !== undefined) block.title = name;
            if (draft !== undefined) block.plot = draft;
            block.body = body;
            if (!rename && body && body !== draft?.generatedBody && body !== draft?.stageGeneratedBody) block.rollLocked = true;
            if (need && (need.plot?.fulfillment || '') !== fulfillment) need.plot = { ...need.plot, fulfillment };
            if (linkedResult) {
              const target = board.blocks.find(entry => entry.id === linkedResult.id);
              if (!target) return;
              target.body = linkedResult.body;
              if (linkedResult.keepChoices && target.plot?.stageChoices) {
                // A Need suggestion adds a sentence without discarding selected rewards.
                delete target.plot.stageGeneratedBody;
              } else {
                const { additionalCosts, additionalRewards } = target.plot ?? {};
                target.plot = { name: linkedResult.label, generatedBody: linkedResult.body,
                  ...(linkedResult.primaryBody ? { entryText: linkedResult.primaryBody } : {}),
                  ...(linkedResult.outcome ? { outcome: linkedResult.outcome } : {}),
                  ...(additionalCosts !== undefined ? { additionalCosts } : {}),
                  ...(additionalRewards !== undefined ? { additionalRewards } : {}) };
              }
            }
          }, position);
          timeline.querySelector(`[data-block="${block.id}"] button:not([hidden])`)?.focus({ preventScroll: true });
        }
      });
    }

    function select(blockId) {
      selectedId = blockId;
      const current = board.blocks.find(block => block.id === blockId);
      for (const node of timeline.querySelectorAll('[data-block]')) {
        const other = board.blocks.find(block => block.id === node.dataset.block);
        const selected = node.dataset.block === blockId;
        node.classList.toggle('is-selected', selected && node.classList.contains('is-extra'));
        node.classList.remove('plot-related');
        const pick = node.firstElementChild;
        pick.setAttribute('aria-pressed', selected);
        if (pick.hidden) node.lastElementChild.setAttribute('aria-pressed', selected);
      }
      removeButton.disabled = !blockId || !current || isStage(current) || isCompanion(current);
    }

    function render(position = capturePosition()) {
      const rows = boardRows(board, board.hideExtras);
      const grid = document.createDocumentFragment();
      function card(block, { companion = false, stage, phase, rename = false } = {}) {
        const node = element('article', undefined, 'narrative-board-block');
        node.dataset.block = block.id;
        node.classList.toggle('is-companion', companion);
        node.classList.toggle('is-extra', rename);
        node.style.setProperty('--block-color', blockColor(block, stage));
        setCardPalette(node, block, rename);
        const title = rename ? (block.title || '').trim() : shortTitle(block);
        const pick = button(title, () => openContent(block, rename));
        pick.className = 'narrative-board-block-title';
        if (!title) pick.setAttribute('aria-label', '이름 없는 블록 선택');
        const edit = button('', () => openContent(block, rename));
        if (rename) {
          // An unnamed free block has no header row; its entire surface edits the content.
          pick.hidden = !title;
          node.classList.toggle('has-name', Boolean(title));
          const value = block.body || '';
          if (value.trim()) edit.append(element('span', value, 'narrative-board-extra-text'));

        } else {
          for (const value of boardBannerTexts(block, board)) {
            edit.append(element('span', value, 'narrative-board-banner'));
          }
        }
        edit.setAttribute('aria-label', (title || '이름 없는 블록') + ' 내용 편집');
        edit.className = 'narrative-board-block-body';
        node.append(pick, edit);
        if (!rename) {
          const fixed = locked(block);
          node.classList.toggle('roll-fixed',fixed);
          node.classList.toggle('roll-active',active(block));
          const toggle = decorate(button('',()=>{
            block.rollSelected = !active(block);
            save();
            render();
          }),title+' 뽑기 대상',active(block)?'check':'box');
          toggle.className = 'roll-toggle';
          toggle.setAttribute('aria-pressed',String(active(block)));
          const pin = decorate(button('',()=>change(()=>{block.rollLocked = !fixed;})),
            title+(fixed?' 잠금 해제':' 잠금'),fixed?'lock':'unlock');
          pin.className = 'roll-pin';
          const die = decorate(button('',()=>{
            if (locked(block)) return;
            const choice = roll(block,phase);
            if (choice) change(()=>Object.assign(block,choice),capturePosition(block.id));
          }),title+' 다시 뽑기','dice');
          die.replaceChildren(lineCubeIcon());
          die.className = 'roll-die';
          toggle.disabled = die.disabled = fixed;
          node.append(toggle,pin,die);
        }
        return node;
      }
      for (const { block, companion, phase } of rows) {
        const row = element('div', undefined, 'narrative-board-row');
        row.classList.toggle('has-companion', Boolean(companion));
        row.classList.toggle('is-extra-row', phase === undefined);
        const rail = element('div', undefined, 'narrative-board-rail');
        if (phase === undefined) rail.setAttribute('aria-hidden', 'true');
        if (block) {
          row.style.setProperty('--block-color', block.color);
          rail.classList.add(phase === undefined ? 'to-extra' : 'to-stage');
          row.append(card(block, { phase, rename: phase === undefined }));
        }
        if (phase === undefined) rail.append(element('span', ''));
        else {
          const marker = button(String(phase + 1), () => {
            selectedPhase = selectedPhase === phase ? undefined : phase;
            selectedId = undefined;
            render();
          });
          marker.className = 'board-stage-marker';
          marker.setAttribute('aria-label', `${phase + 1}단계 뒤에 블록 추가 위치 지정`);
          marker.setAttribute('aria-pressed', String(selectedPhase === phase));
          rail.append(marker);
        }
        row.append(rail);
        if (companion) row.append(card(companion, { phase, companion: true, stage: block }));
        if (block && companion) row.append(element('span', undefined, 'narrative-board-companion-link'));
        grid.append(row);
      }
      timeline.classList.toggle('has-extras', rows.some(row => row.phase === undefined));
      timeline.replaceChildren(grid);
      select(selectedId);
      addButton.disabled = selectedPhase === undefined;
      const available = entries().filter(({b})=>!locked(b));
      randomButton.disabled = !available.some(({b})=>active(b));
      scopes.forEach(([,match],i)=>presets.children[i].setAttribute('aria-pressed',
        String(available.length > 0 && available.every(({b,key})=>active(b) === match(key)) &&
          (i === 3 || available.some(({key})=>match(key))))));
      undoButton.disabled = !undo.length;
      redoButton.disabled = !redo.length;
      visibilityButton.disabled = !boardRows(board).some(row => row.phase === undefined);
      decorate(visibilityButton, board.hideExtras ? '추가 블록 표시' : '추가 블록 숨기기',
        board.hideExtras ? 'show' : 'hide', true);
      visibilityButton.lastElementChild.textContent = board.hideExtras ? '표시' : '숨기기';
      restorePosition(position);
    }

    function keyboard(event) {
      if (!dialog.open || document.querySelector('.plot-workroom[open], #blueprint-confirm-dialog[open], .board-roll-preview[open]') ||
          event.target.closest('input, textarea, select, [contenteditable]') || event.isComposing) return;
      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (modifier && (key === 'z' || key === 'y')) {
        event.preventDefault();
        if (event.shiftKey || key === 'y') restore(redo, undo);
        else restore(undo, redo);
      } else if (event.key === 'Delete' && selectedId) remove();
    }
    document.addEventListener('keydown', keyboard);
    dialog.addEventListener('close', () => {
      document.removeEventListener('keydown', keyboard);
      dialog.remove();
      opener?.focus({ preventScroll: true });
    }, { once: true });
    document.body.append(dialog);
    render();
    attachDialogSwipe(dialog);
    dialog.showModal();
    if (!owner.board) save();
    else if (!board.plotVersion) {
      board.blocks.push(...coreBlocks().filter(block => !board.blocks.some(entry => entry.plotRole === block.plotRole)));
      board.plotVersion = 1;
      save();
      render();
    }
    close.focus({ preventScroll: true });
    centerRows();
  }

  return { isValid, open, renderMini };
})();
