'use strict';

const narrativeBoard = (() => {
  const svgNS = 'http://www.w3.org/2000/svg';
  const ports = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0], center: [0, 0] };
  const transposedPort = { n: 'w', w: 'n', s: 'e', e: 's', center: 'center' };
  const gridSize = 24;
  const snap = value => Math.round(value / gridSize) * gridSize;
  const flipped = orientation => orientation === 'horizontal' ? 'vertical' : 'horizontal';
  const summary = block => plotStructure.displayBody(block) || plotStructure.costSummary(block.plot) || block.plot?.outcome || '';
  const legacyColors = {need:'#e3be74', want:'#83b9e6', reward:'#ead798', cost:'#9daed8'};
  const titleColor = block => block.plotRole && legacyColors[block.plotRole] === block.color?.toLowerCase()
    ? plotStructure.roles[block.plotRole][1] : block.color;
  const paper = block => plotStructure.colors[block.plotRole] || '#f7f9fc';
  const palette = ['#e7bd6c', '#7dcbd9', '#a8d7a0', '#c8acf0', '#f2a4aa', '#d1dfef'];
  const limit = (value, min, max) => Math.min(max, Math.max(min, value));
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
        (block.plotRole === undefined || Object.hasOwn(plotStructure.roles, block.plotRole)) &&
        (block.plot === undefined || (block.plot && typeof block.plot === 'object' && !Array.isArray(block.plot) &&
          Object.values(block.plot).every(text))) && ['block', 'memo'].includes(block.kind) && sizeValid(block) &&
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

  function bounds(blocks) {
    const left = Math.min(...blocks.map(block => block.x));
    const top = Math.min(...blocks.map(block => block.y));
    return { left, top, width: Math.max(...blocks.map(block => block.x + block.w)) - left,
      height: Math.max(...blocks.map(block => block.y + block.h)) - top };
  }

  function point(block, port) {
    const [dx, dy] = ports[port];
    return { x: block.x + block.w * (1 + dx) / 2, y: block.y + block.h * (1 + dy) / 2, dx, dy };
  }

  function curve(start, end) {
    const bend = limit(Math.hypot(end.x - start.x, end.y - start.y) * .36, 24, 170);
    const a = { x: start.x + start.dx * bend, y: start.y + start.dy * bend };
    const b = { x: end.x + end.dx * bend, y: end.y + end.dy * bend };
    return { path: `M${start.x},${start.y} C${a.x},${a.y} ${b.x},${b.y} ${end.x},${end.y}`,
      midX: (start.x + 3 * a.x + 3 * b.x + end.x) / 8,
      midY: (start.y + 3 * a.y + 3 * b.y + end.y) / 8 };
  }

  function anchor(board, entry) {
    const horizontal = board.orientation === 'horizontal';
    const fixed = board.line[board.orientation];
    return { id: entry.id, x: horizontal ? entry.along : fixed, y: horizontal ? fixed : entry.along, w: 0, h: 0 };
  }

  function drawLinks(target, board, onPick, active, editing) {
    const byId = new Map([...board.blocks, ...(board.points ?? []).map(entry => anchor(board, entry))].map(block => [block.id, block]));
    target.replaceChildren();
    for (const link of board.links) {
      const from = byId.get(link.from.id), to = byId.get(link.to.id);
      if (!from || !to) continue;
      const start = point(from, link.from.port), end = point(to, link.to.port);
      const horizontal = board.orientation === 'horizontal';
      const sameLane = from.w && to.w && (isStage(from) === isStage(to)) && board.slots;
      let route = curve(start, end);
      if (sameLane) {
        const cross = board.line[board.orientation] + (isStage(from) ? -34 : 34);
        const toward = isStage(from) ? 1 : -1;
        const waypoint = (position, block) => horizontal
          ? { x: position.dx ? position.x + position.dx * 12 : position.x,
            y: position.dy === -toward ? position.y - toward * 12 : cross,
            outside: position.dy === -toward ? block.x + block.w + 12 : null }
          : { y: position.dy ? position.y + position.dy * 12 : position.y,
            x: position.dx === -toward ? position.x - toward * 12 : cross,
            outside: position.dx === -toward ? block.y + block.h + 12 : null };
        const A = waypoint(start, from), B = waypoint(end, to);
        const d = (v, source, reverse) => {
          const sequence = horizontal
            ? (v.outside === null ? [[v.x, source.y], [v.x, cross]] : [[source.x, v.y], [v.outside, v.y], [v.outside, cross]])
            : (v.outside === null ? [[source.x, v.y], [cross, v.y]] : [[v.x, source.y], [v.x, v.outside], [cross, v.outside]]);
          return (reverse ? sequence.reverse() : sequence).map(([x, y]) => `L${x},${y}`).join(' ');
        };
        route = { path: `M${start.x},${start.y} ${d(A,start,false)} ${d(B,end,true)} L${end.x},${end.y}`,
          midX: horizontal ? (start.x + end.x) / 2 : cross,
          midY: horizontal ? cross : (start.y + end.y) / 2 };
      }
      const { path, midX, midY } = route;
      const group = svg('g', { class: 'narrative-board-link' });
      const related = (from.id === editing || to.id === editing) && plotStructure.evidence(from,to).length;
      const attrs = { d: path, fill: 'none', stroke: link.color, 'stroke-width': link.id === active || related ? 4 : 2.5 };
      if (link.style === 'dash') attrs['stroke-dasharray'] = '8 6';
      if (onPick && link.direction !== 'none') {
        const markerId = 'board-arrow-' + link.id;
        const marker = svg('marker', { id: markerId, viewBox: '0 0 10 10', refX: 9, refY: 5,
          markerWidth: 5, markerHeight: 5, orient: 'auto-start-reverse' });
        marker.append(svg('path', { d: 'M1 1 L9 5 L1 9 Z', fill: link.color }));
        group.append(marker);
        attrs['marker-end'] = `url(#${markerId})`;
        if (link.direction === 'both') attrs['marker-start'] = attrs['marker-end'];
      }
      group.append(svg('path', attrs));
      if (onPick) {
        const hit = svg('path', { d: path, fill: 'none', stroke: 'transparent', 'stroke-width': 16,
          tabindex: 0, role: 'button', 'aria-label': link.label || '연결선 선택', class: 'narrative-board-link-hit' });
        hit.addEventListener('click', () => onPick(link.id));
        hit.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onPick(link.id); }
        });
        group.append(hit);
        if (link.label) {
          const vertical = Math.abs(end.y - start.y) > Math.abs(end.x - start.x);
          const label = svg('text', { x: midX + (vertical ? 10 : 0), y: midY + (vertical ? 4 : -8),
            'text-anchor': vertical ? 'start' : 'middle' });
          label.textContent = link.label;
          group.append(label);
        }
      }
      target.append(group);
    }
  }

  const glyphWidth = char => /[\x00-\x7f]/.test(char) ? 6.3 : 11.5;
  const previewWidth = title => Array.from(title).reduce((sum, char) => sum + glyphWidth(char), 0);
  function previewLabel(title, maxWidth) {
    const label = title.trim() || '제목 없음';
    const characters = Array.from(label);
    if (previewWidth(label) <= maxWidth) return label;
    let remaining = maxWidth - 10;
    let result = '';
    for (const char of characters) {
      remaining -= glyphWidth(char);
      if (remaining < 0) break;
      result += char;
    }
    return result + '…';
  }

  const stagePhases = () => SHORT_STORY_BLUEPRINT.phases.filter(phase => phase.color);
  const isStage = block => Number.isInteger(block.stageSlot);
  const slotAxis = board => board.orientation === 'horizontal' ? 'x' : 'y';
  const slotExtent = axis => axis === 'x' ? 'w' : 'h';

  function coreBlocks() {
    return Object.entries(plotStructure.roles).map(([plotRole,[title,color,index]]) => ({
      id:id(), kind:'block', title, color, body:'', group:null, x:0, y:0, w:192, h:120,
      slot:Math.min(index,5), plotRole, plotAnchor:true
    }));
  }

  function arrangeSlots(board) {
    const axis = slotAxis(board), cross = axis === 'x' ? 'y' : 'x';
    const extent = slotExtent(axis), depth = slotExtent(cross);
    const stages = stagePhases().map((_, index) => board.blocks.find(block => block.stageSlot === index));
    const lanes = stages.slice(1).map((_, index) => board.blocks.filter(block => !isStage(block) && !block.plotAnchor && block.slot === index));
    function place(block, center, side) {
      if (!block) return;
      block[axis] = center - block[extent] / 2;
      block[cross] = board.line[board.orientation] + (side < 0 ? -72 - block[depth] : 72);
      const dot = board.points.find(point => point.id === block.slotPoint);
      if (dot) dot.along = center;
    }
    let position = 120;
    place(stages[0], position, -1);
    lanes.forEach((blocks, index) => {
      const widest = Math.max(0, ...blocks.map(block => block[extent]));
      const edge = Math.max(stages[index]?.[extent] ?? 192, stages[index + 1]?.[extent] ?? 192);
      const pitch = Math.max(240, (blocks.length + 1) * (Math.max(widest, edge) + 28));
      blocks.forEach((block, at) => place(block, position + pitch * (at + 1) / (blocks.length + 1), 1));
      position += pitch;
      place(stages[index + 1], position, -1);
    });
    for (const block of board.blocks.filter(b => b.plotAnchor && plotStructure.roles[b.plotRole])) {
      const [, , index, side] = plotStructure.roles[block.plotRole];
      const stage = stages[index];
      const center = stage ? stage[axis] + stage[extent] / 2 : 120 + index * 240;
      place(block, center, side);
      if (side < 0) block[cross] -= (stage?.[depth] || 120) + 28;
    }
  }

  function renderMini(target, board) {
    target.replaceChildren();
    if (!board) {
      const blocks = stagePhases().map((stage, stageSlot) => ({...stage, stageSlot, id:'phase-'+stageSlot}));
      board = {...empty(), orientation:'horizontal', line:{horizontal:0,vertical:0}, blocks:[...blocks,...coreBlocks()]};
    }
    if (!board.blocks.length && !board.line) {
      target.append(element('span', '서사 보드 열기', 'narrative-board-mini-empty'));
      return;
    }
    const size = target.getBoundingClientRect();
    const width = size.width > 20 ? size.width - 14 : 360;
    const height = size.height > 20 ? size.height - 10 : 120;
    const art = svg('svg', { viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
    const phases = stagePhases();
    const representatives = phases.map((phase, index) => board.blocks.find(block => block.stageSlot === index ||
      (!board.slots && block.title === phase.title && block.color.toLowerCase() === phase.color.toLowerCase())));
    const represented = new Set(representatives.filter(Boolean).map(block => block.id));
    const remaining = board.blocks.filter(block => !represented.has(block.id) && !block.plotAnchor);
    const hasCore = board.blocks.some(block => block.plotAnchor);
    const tiles = new Map();
    const gap = 3, margin = 2;
    const column = (width - margin * 2 + gap) / phases.length;
    const row = (height - 9) / 3;
    const axisY = 2 * row + 5;
    const topHeight = row;
    const bottomY = axisY + 7;
    const bottomHeight = Math.max(15, height - bottomY - 2);
    const axis = slotAxis(board);

    function tile(block, x, y, w, h) {
      const box = { ...block, x, y, w, h };
      tiles.set(block.id, box);
      return box;
    }
    representatives.forEach((block, index) => {
      if (block) tile(block, margin + index * column, row + 3, column - gap, topHeight);
    });
    for (const block of board.blocks.filter(b => b.plotAnchor && plotStructure.roles[b.plotRole])) {
      const [, , index, side] = plotStructure.roles[block.plotRole];
      tile(block, margin + index * column, side < 0 ? 0 : bottomY, column - gap, side < 0 ? row : bottomHeight);
    }
    const freeStart = hasCore ? 2 * column : margin, freeWidth = hasCore ? 4 * column : width - margin * 2;
    const capacity = Math.max(1, Math.min(12, Math.floor(freeWidth / 48)));
    const showCount = remaining.length > capacity ? capacity - 1 : remaining.length;
    const degree = new Map();
    for (const link of board.links) {
      for (const end of [link.from, link.to]) degree.set(end.id, (degree.get(end.id) ?? 0) + 1);
    }
    const visible = remaining.toSorted((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0))
      .slice(0, showCount).sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0) || a[axis] - b[axis]);
    if (visible.length < remaining.length) visible.push({ id: 'overflow', title: '+' + (remaining.length - visible.length) });
    const lowerWidth = Math.min(column - gap, freeWidth / (visible.length || 1) - gap);
    let end = freeStart;
    visible.forEach((block, index) => {
      const upperBound = freeStart + freeWidth - (visible.length - index) * (lowerWidth + gap) + gap;
      const preferred = block.slot === undefined ? margin + index * (lowerWidth + gap)
        : margin + (block.slot + 1) * column - lowerWidth / 2;
      const x = limit(preferred, end, Math.max(end, upperBound));
      tile(block, x, bottomY, lowerWidth, bottomHeight);
      end = x + lowerWidth + gap;
    });

    const dots = new Map();
    for (const block of tiles.values()) {
      if (block.slotPoint) dots.set(block.slotPoint, block.x + block.w / 2);
    }
    const knownPoints = new Set((board.points ?? []).map(dot => dot.id));
    for (const link of board.links) {
      const block = tiles.get(link.from.id) ?? tiles.get(link.to.id);
      const dot = knownPoints.has(link.from.id) ? link.from.id : knownPoints.has(link.to.id) ? link.to.id : null;
      if (block && dot && !dots.has(dot)) dots.set(dot, block.x + block.w / 2);
    }
    if (board.line) art.append(svg('path', { d: `M2 ${axisY} H${width - 2}`, stroke: '#d8b975', 'stroke-width': 2 }));
    function endpoint(end, opposite) {
      const block = tiles.get(end.id);
      if (!block) return dots.has(end.id) ? { x: dots.get(end.id), y: axisY } : null;
      const other = tiles.get(opposite.id);
      const targetY = other ? other.y + other.h / 2 : axisY;
      return { x: block.x + block.w / 2, y: targetY < block.y + block.h / 2 ? block.y : block.y + block.h };
    }
    for (const link of board.links) {
      const a = endpoint(link.from, link.to), b = endpoint(link.to, link.from);
      if (!a || !b || (!tiles.has(link.from.id) && !tiles.has(link.to.id))) continue;
      const middle = a.y === b.y ? (a.y + axisY) / 2 : axisY;
      const attrs = { d: `M${a.x},${a.y} V${middle} H${b.x} V${b.y}`, fill: 'none',
        stroke: link.color, 'stroke-width': 1.2 };
      if (link.style === 'dash') attrs['stroke-dasharray'] = '3 2';
      art.append(svg('path', attrs));
    }
    for (const x of dots.values()) art.append(svg('circle', { cx: x, cy: axisY, r: 2.6, fill: '#e9c780' }));
    for (const block of tiles.values()) {
      const { x, y, w, h } = block;
      const titleHeight = 13;
      art.append(svg('rect', { x, y, width: w, height: h, rx: 3, fill: paper(block) }));
      art.append(svg('rect', { x, y, width: w, height: titleHeight, rx: 2, fill: titleColor(block) ?? '#b9c9dc' }));
      const available = (w - 3) * 11;
      const titleSize = limit(available / Math.max(1, previewWidth(block.title)), 8, 9);
      const title = svg('text', { x: x + w / 2, y: y + 9.5, 'text-anchor': 'middle',
        'font-size': titleSize, fill: '#111111' });
      title.textContent = previewLabel(block.title, available / titleSize + .01);
      art.append(title);
      const words = Array.from(summary(block).replace(/\s+/g, ' ').trim());
      const lines = Math.max(0, Math.min(3, Math.floor((h - titleHeight - 2) / 10)));
      for (let index = 0; index < lines && words.length; index++) {
        let available = (w - 5) * 11 / 8.5;
        let line = '';
        while (words.length && available >= glyphWidth(words[0])) {
          const char = words.shift();
          line += char;
          available -= glyphWidth(char);
        }
        const body = svg('text', { x: x + 2.5, y: y + titleHeight + 8 + index * 10, 'font-size': 8.5, fill: '#111111' });
        body.textContent = index === lines - 1 && words.length ? line.slice(0, -1) + '…' : line;
        art.append(body);
      }
    }
    target.append(art);
  }

  function open(owner, { persist, updateMini, opener }) {
    const existing = !!owner.board;
    const mobile = matchMedia('(pointer: coarse), (max-width: 600px)').matches;
    const board = owner.board ? structuredClone(owner.board) : empty();
    board.orientation ??= 'horizontal';
    board.snap ??= true;
    board.points ??= [];
    board.line ??= null;
    let focusCamera;
    let selectedPoint;
    let selection = new Set();
    let selectedLink;
    let mode = 'select';
    let multiple = false;
    let pending;
    let editingBlock;
    const undo = [], redo = [];
    const dialog = element('dialog', undefined, 'narrative-board-dialog');
    dialog.setAttribute('aria-labelledby', 'narrative-board-title');
    const header = element('header', undefined, 'narrative-board-header');
    const title = element('h2', '서사 보드');
    title.id = 'narrative-board-title';
    const toolbar = element('div', undefined, 'narrative-board-toolbar');
    const viewport = element('div', undefined, 'narrative-board-viewport');
    viewport.tabIndex = 0;
    viewport.setAttribute('aria-label', '서사 보드 캔버스');
    const world = element('div', undefined, 'narrative-board-world');
    const layer = svg('svg', { class: 'narrative-board-edges' });
    const links = svg('g'), preview = svg('path', { class: 'narrative-board-link-preview' });
    layer.append(links, preview);
    viewport.append(layer, world);
    const inspector = element('section', undefined, 'narrative-board-inspector');
    inspector.hidden = true;
    inspector.setAttribute('aria-label', '선택 항목 편집');
    const hint = element('p', '', 'narrative-board-hint');
    hint.setAttribute('role', 'status');
    const close = button('닫기', () => dialog.close());
    const fullscreen = button('전체 화면', () => {
      const full = dialog.classList.toggle('is-fullscreen');
      fullscreen.textContent = full ? '창으로 복귀' : '전체 화면';
      fullscreen.setAttribute('aria-pressed', full);
    });
    fullscreen.className = 'narrative-board-window-toggle';
    fullscreen.setAttribute('aria-pressed', false);
    const rotated = () => dialog.classList.contains('is-board-rotated') && matchMedia('(orientation: portrait)').matches;
    const landscape = button('가로 작업', () => {
      const enabled = dialog.classList.toggle('is-board-rotated');
      landscape.textContent = enabled ? '가로 작업 해제' : '가로 작업';
      landscape.setAttribute('aria-pressed', enabled);
      fitKeyboard();
    });
    landscape.className = 'narrative-board-landscape-toggle';
    landscape.hidden = !mobile;
    landscape.setAttribute('aria-pressed', false);
    const reset = button('초기화', showReset);
    const actions = element('div');
    actions.append(reset, landscape, fullscreen, close);
    header.append(title, actions);
    const chrome = element('div', undefined, 'narrative-board-chrome');
    chrome.append(header, toolbar);
    dialog.append(chrome, viewport, inspector, hint);

    function button(label, run) {
      const control = element('button', label);
      control.type = 'button';
      control.addEventListener('click', run);
      return control;
    }

    function showReset() {
      const overlay = element('div', undefined, 'narrative-board-confirm');
      const panel = element('section', undefined, 'narrative-board-confirm-panel');
      panel.setAttribute('role', 'alertdialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-labelledby', 'board-reset-question');
      const message = element('p', '현재 서사 보드의 작성 내용을 초기화하고 기본 템플릿으로 되돌리겠습니까?');
      message.id = 'board-reset-question';
      function finish() {
        overlay.remove();
        for (const child of dialog.children) child.inert = false;
        reset.focus();
      }
      const cancel = button('취소', finish);
      const accept = button('초기화', () => {
        finish();
        edit(() => {
          const { orientation } = board;
          Object.assign(board, empty(), { orientation, slots: true, line: null, points: [],
            otherCamera: undefined, snap: true });
          addTemplate();
        });
        fit();
      });
      for (const child of dialog.children) child.inert = true;
      const buttons = element('div');
      buttons.append(cancel, accept);
      panel.append(message, buttons);
      overlay.append(panel);
      dialog.append(overlay);
      overlay.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(); }
        if (event.key === 'Tab') {
          event.preventDefault();
          (document.activeElement === cancel ? accept : cancel).focus();
        }
      });
      cancel.focus();
    }

    function snapshot() {
      const { blocks, links, groups, line, points, orientation, camera, otherCamera, snap, slots } = board;
      return structuredClone({ blocks, links, groups, line, points, orientation, camera, otherCamera, snap, slots });
    }
    function remember(previous = snapshot()) {
      undo.push(previous);
      if (undo.length > 60) undo.shift();
      redo.length = 0;
      syncTools();
    }
    function save() {
      owner.board = structuredClone(focusCamera ? {...board, camera:focusCamera} : board);
      persist();
      updateMini(owner.board);
    }
    function edit(change) {
      remember();
      change();
      for (const block of board.blocks) {
        if (block.slotPoint && !board.links.some(link =>
          (link.from.id === block.id && link.to.id === block.slotPoint) ||
          (link.to.id === block.id && link.from.id === block.slotPoint))) delete block.slotPoint;
      }
      arrangeSlots(board);
      save();
      render();
    }
    function restore(from, to) {
      if (!from.length) return;
      to.push(snapshot());
      Object.assign(board, from.pop());
      selection.clear();
      selectedPoint = selectedLink = editingBlock = pending = undefined;
      save();
      render();
    }
    const undoButton = button('실행 취소', () => restore(undo, redo));
    const redoButton = button('다시 실행', () => restore(redo, undo));
    const multi = button('다중 선택', () => {
      multiple = !multiple;
      setMode('select');
    });
    const modes = [['select', '선택'], ['pan', '이동'], ['link', '연결']].map(([value, label]) =>
      [value, button(label, () => setMode(value))]);
    const group = button('그룹화', () => {
      if (selection.size < 2) return;
      edit(() => {
        const groupId = id();
        board.groups.push({ id: groupId, title: '새 그룹' });
        board.blocks.filter(block => selection.has(block.id)).forEach(block => { block.group = groupId; });
        pruneGroups();
      });
    });
    const direction = selectInput('보기 방향', board.orientation, [['horizontal', '가로형'], ['vertical', '세로형']], changeOrientation);
    const phases = stagePhases();
    const slotPicker = selectInput('추가할 구간', '0', phases.slice(0, -1).map((phase, index) =>
      [String(index), phase.title + ' – ' + phases[index + 1].title]), () => {});
    const gridToggle = button('격자 정렬', () => {
      board.snap = !board.snap;
      save();
      syncTools();
    });
    const addPoint = button('+ 접점', () => {
      tools.open = false;
      setMode('point');
    });
    const loadTemplate = button('템플릿 추가', () => {
      tools.open = false;
      edit(addTemplate);
      fit();
    });
    const zoom = element('span', '', 'narrative-board-zoom');
    zoom.setAttribute('aria-label', '배율');
    const tools = element('details', undefined, 'narrative-board-more');
    tools.append(element('summary', '편집 도구'), multi, group, addPoint, gridToggle, loadTemplate, undoButton, redoButton);
    toolbar.append(slotPicker, button('+ 블록', () => add('block')), button('+ 메모', () => add('memo')),
      ...modes.map(([, control]) => control), tools, direction,
      button('−', () => zoomCenter(.8)), zoom, button('+', () => zoomCenter(1.25)), button('전체 보기', fit));
    toolbar.querySelectorAll('button').forEach(control => {
      if (control.textContent === '−') control.setAttribute('aria-label', '축소');
      if (control.textContent === '+') control.setAttribute('aria-label', '확대');
    });

    function syncTools() {
      undoButton.disabled = !undo.length;
      direction.value = board.orientation;
      gridToggle.setAttribute('aria-pressed', board.snap);
      redoButton.disabled = !redo.length;
      group.disabled = selection.size < 2;
      multi.setAttribute('aria-pressed', multiple);
      modes.forEach(([value, control]) => control.setAttribute('aria-pressed', mode === value));
      viewport.dataset.mode = mode;
      hint.textContent = pending?.rewire ? '새로 연결할 접점을 선택하세요.'
        : pending ? '도착 블록의 접점을 선택하세요.'
          : mode === 'point' ? '스토리 라인에 접점을 놓을 위치를 누르세요.'
            : mode === 'link' ? '블록의 접점 두 곳을 차례로 선택하거나 접점 사이를 드래그하세요.'
            : !board.blocks.length ? '블록이나 메모를 추가해 시작하세요.'
              : mode === 'pan' ? '캔버스를 드래그해 이동하세요.'
                : selection.size ? `${selection.size}개 선택됨` : '빈 공간을 드래그해 이동할 수 있어요.';
    }
    function setMode(value) {
      mode = value;
      pending = undefined;
      render();
    }
    function choose(block, additive = multiple) {
      selectedPoint = selectedLink = undefined;
      if (!additive) selection.clear();
      if (additive && selection.has(block)) selection.delete(block);
      else selection.add(block);
      editingBlock = selection.size === 1 ? [...selection][0] : undefined;
      refreshSelection();
    }

    function pruneGroups() {
      board.groups = board.groups.filter(entry => board.blocks.some(block => block.group === entry.id));
    }
    function removeSelection() {
      if (selectedPoint) {
        edit(() => {
          board.points = board.points.filter(entry => entry.id !== selectedPoint);
          board.blocks.filter(block => block.slotPoint === selectedPoint).forEach(block => { delete block.slotPoint; });
          board.links = board.links.filter(link => link.from.id !== selectedPoint && link.to.id !== selectedPoint);
          selectedPoint = pending = undefined;
        });
      } else if (selectedLink) {
        edit(() => {
          board.links = board.links.filter(link => link.id !== selectedLink);
          selectedLink = pending = undefined;
        });
      } else if (selection.size) {
        edit(() => {
          const removed = board.blocks.filter(block => selection.has(block.id));
          const privatePoints = new Set(removed.map(block => block.slotPoint).filter(Boolean));
          for (const link of board.links) {
            if (privatePoints.has(link.from.id) && !selection.has(link.to.id)) privatePoints.delete(link.from.id);
            if (privatePoints.has(link.to.id) && !selection.has(link.from.id)) privatePoints.delete(link.to.id);
          }
          board.points = board.points.filter(dot => !privatePoints.has(dot.id));
          board.blocks = board.blocks.filter(block => !selection.has(block.id));
          board.links = board.links.filter(link => !privatePoints.has(link.from.id) && !privatePoints.has(link.to.id));
          board.links = board.links.filter(link => !selection.has(link.from.id) && !selection.has(link.to.id));
          pruneGroups();
          selection.clear();
          editingBlock = pending = undefined;
        });
      }
    }
    function ensureLine() {
      if (board.line) return;
      const frame = board.blocks.length ? bounds(board.blocks) : null;
      const horizontal = board.orientation === 'horizontal';
      const offset = frame ? Math.ceil((horizontal ? frame.top + frame.height : frame.left + frame.width) / gridSize) * gridSize : 0;
      board.line = horizontal ? { horizontal: offset + 240, vertical: 288 } : { horizontal: 240, vertical: offset + 288 };
    }

    function otherLayout(block) {
      const { x, y, w, h } = block;
      return block.other ?? { x: y + (h - w) / 2, y: x + (w - h) / 2, w, h };
    }

    function ensureSlotPoint(block, legacy = false) {
      if (board.points.some(dot => dot.id === block.slotPoint)) return;
      const connected = board.links.filter(link => link.from.id === block.id || link.to.id === block.id);
      const candidates = connected.map(link => link.from.id === block.id ? link.to : link.from)
        .filter(endpoint => endpoint.port === 'center');
      const owned = candidates.find(endpoint => board.links.every(link => {
        if (link.from.id !== endpoint.id && link.to.id !== endpoint.id) return true;
        return link.from.id === block.id || link.to.id === block.id;
      }));
      if (owned) {
        block.slotPoint = owned.id;
        return;
      }
      // Shared legacy anchors retain their positions and relationships.
      if (legacy && candidates.length) return;
      const dot = { id: id(), along: 0 };
      block.slotPoint = dot.id;
      board.points.push(dot);
      board.links.push({ id: id(), from: { id: block.id,
        port: board.orientation === 'horizontal' ? (isStage(block) ? 's' : 'n') : (isStage(block) ? 'e' : 'w') },
        to: { id: dot.id, port: 'center' }, color: block.color, style: 'solid', direction: 'none', label: '' });
    }

    function migrateSlots() {
      if (board.slots === true) return false;
      ensureLine();
      const axis = slotAxis(board), extent = slotExtent(axis);
      const center = block => block[axis] + block[extent] / 2;
      const sorted = board.blocks.toSorted((a, b) => center(a) - center(b));
      const phases = stagePhases();
      const representatives = new Map();
      phases.forEach((phase, index) => {
        const match = sorted.find(block => block.title === phase.title && block.color.toLowerCase() === phase.color.toLowerCase());
        if (match) {
          match.stageSlot = index;
          representatives.set(index, match);
        }
      });
      board.blocks = sorted;
      const free = sorted.filter(block => !isStage(block));
      free.forEach((block, index) => {
        const preceding = [...representatives].filter(([, stage]) => center(stage) <= center(block)).at(-1);
        block.slot = preceding ? Math.min(5, preceding[0]) : representatives.size ? 0
          : Math.min(5, Math.floor(6 * index / free.length));
      });
      board.slots = true;
      for (const block of board.blocks) ensureSlotPoint(block, true);
      arrangeSlots(board);
      return true;
    }

    function slotAt(position) {
      const axis = slotAxis(board), extent = slotExtent(axis);
      const stages = stagePhases();
      let edge = 120;
      for (let index = 0; index < stages.length - 1; index++) {
        const current = board.blocks.find(block => block.stageSlot === index);
        const next = board.blocks.find(block => block.stageSlot === index + 1);
        const blocks = board.blocks.filter(block => block.slot === index && !isStage(block) && !block.plotAnchor);
        edge += Math.max(240, (blocks.length + 1) * (Math.max(current?.[extent] ?? 192,
          next?.[extent] ?? 192, ...blocks.map(block => block[extent])) + 28));
        if (position < edge) return index;
      }
      return 5;
    }

    function moveIntoSlot(blocks, target, position, axis) {
      const extent = slotExtent(axis);
      const ids = new Set(blocks.map(block => block.id));
      const moved = blocks.toSorted((a, b) => a[axis] - b[axis]);
      const remaining = board.blocks.filter(block => !ids.has(block.id));
      const after = remaining.findIndex(block => !isStage(block) && !block.plotAnchor && block.slot === target &&
        block[axis] + block[extent] / 2 > position);
      moved.forEach(block => { block.slot = target; delete block.plotAnchor; });
      remaining.splice(after < 0 ? remaining.length : after, 0, ...moved);
      board.blocks = remaining;
    }

    function addCore() {
      for (const block of coreBlocks()) {
        if (!board.blocks.some(b => b.plotRole === block.plotRole)) board.blocks.push(block);
      }
      board.plotVersion = 1;
    }

    function addTemplate() {
      ensureLine();
      board.slots = true;
      stagePhases().forEach((stage, index) => {
        if (board.blocks.some(block => block.stageSlot === index)) return;
        const block = { id: id(), kind: 'block', title: stage.title, body: '', color: stage.color,
          x: 0, y: 0, w: 192, h: 120, group: null, stageSlot: index };
        board.blocks.push(block);
        ensureSlotPoint(block);
      });
      addCore();
      arrangeSlots(board);
      selection.clear();
      selectedPoint = selectedLink = editingBlock = pending = undefined;
      mode = 'select';
    }

    function changeOrientation(next) {
      if (focusCamera) { board.camera = focusCamera; focusCamera = undefined; }
      if (next !== flipped(board.orientation)) return;
      for (const block of board.blocks) {
        const { x, y, w, h } = block;
        const other = otherLayout(block);
        Object.assign(block, other, { other: { x, y, w, h } });
      }
      for (const dot of board.points) [dot.along, dot.other] = [dot.other ?? dot.along, dot.along];
      for (const link of board.links) {
        link.from.port = transposedPort[link.from.port];
        link.to.port = transposedPort[link.to.port];
      }
      [board.camera, board.otherCamera] = [board.otherCamera, board.camera];
      board.orientation = next;
      arrangeSlots(board);
      pending = undefined;
      if (!board.camera) fit();
      else save();
      render();
    }

    function add(kind) {
      const axis = slotAxis(board);
      const { scale } = board.camera;
      const block = { id: id(), kind, title: kind === 'memo' ? '메모' : '사건', body: '',
        color: kind === 'memo' ? palette[0] : palette[1], x: 0, y: 0, w: 210, h: 140, group: null };
      edit(() => {
        moveIntoSlot([block], Number(slotPicker.value), Infinity, axis);
        ensureSlotPoint(block);
        selection = new Set([block.id]);
        editingBlock = block.id;
        selectedPoint = selectedLink = pending = undefined;
        mode = 'select';
      });
      const node = world.querySelector(`[data-block="${block.id}"]`);
      const viewRect = viewport.getBoundingClientRect();
      const rect = node.getBoundingClientRect();
      if (rect.left < viewRect.left || rect.top < viewRect.top || rect.right > viewRect.right || rect.bottom > viewRect.bottom) {
        board.camera.x = viewport.clientWidth / 2 - (block.x + block.w / 2) * scale;
        board.camera.y = viewport.clientHeight / 2 - (block.y + block.h / 2) * scale;
        paintCamera();
        save();
      }
    }

    function zoomAt(scale, x, y) {
      const camera = board.camera;
      scale = limit(scale, .08, 3);
      const ratio = scale / camera.scale;
      camera.x = x - (x - camera.x) * ratio;
      camera.y = y - (y - camera.y) * ratio;
      camera.scale = scale;
      paintCamera();
    }
    function zoomCenter(ratio) {
      zoomAt(board.camera.scale * ratio, viewport.clientWidth / 2, viewport.clientHeight / 2);
      save();
    }
    function fit() {
      focusCamera = undefined;
      const subjects = [...board.blocks, ...board.points.map(entry => anchor(board, entry))];
      if (!subjects.length) board.camera = empty().camera;
      else {
        const { left, top, width, height } = bounds(subjects);
        const scale = limit(Math.min((viewport.clientWidth - 64) / width, (viewport.clientHeight - 54) / height), .08, 1);
        board.camera = { scale, x: (viewport.clientWidth - width * scale) / 2 - left * scale,
          y: (viewport.clientHeight - height * scale) / 2 - top * scale };
      }
      paintCamera();
      save();
    }
    function paintCamera() {
      const { x, y, scale } = board.camera;
      world.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
      const transform = `translate(${x} ${y}) scale(${scale})`;
      links.setAttribute('transform', transform);
      preview.setAttribute('transform', transform);
      const line = axisLayer.querySelector('.narrative-board-story-line');
      if (line) {
        const horizontal = board.orientation === 'horizontal';
        line.style[horizontal ? 'left' : 'top'] = -(horizontal ? x : y) / scale + 'px';
        line.style[horizontal ? 'width' : 'height'] = (horizontal ? viewport.clientWidth : viewport.clientHeight) / scale + 'px';
      }
      const unit = gridSize * scale;
      const grid = unit * Math.max(1, Math.ceil(10 / unit));
      viewport.style.backgroundSize = `${grid}px ${grid}px`;
      viewport.style.backgroundPosition = `${x % grid}px ${y % grid}px`;
      zoom.textContent = Math.round(scale * 100) + '%';
    }

    function finishConnection(endpoint) {
      if (!pending) {
        pending = { endpoint };
        refreshSelection();
        return;
      }
      const source = pending;
      const link = board.links.find(entry => entry.id === source.rewire);
      const from = source.side === 'from' ? endpoint : link?.from ?? source.endpoint;
      const to = source.side === 'from' ? link.to : endpoint;
      if (from.id === to.id || board.links.some(entry => entry !== link &&
          entry.from.id === from.id && entry.from.port === from.port && entry.to.id === to.id && entry.to.port === to.port)) {
        pending = undefined;
        refreshSelection();
        return;
      }
      edit(() => {
        if (link) Object.assign(link, { from, to });
        else board.links.push({ id: id(), from, to, color: palette[0], style: 'solid', direction: 'one', label: '' });
        selectedLink = link?.id ?? board.links.at(-1).id;
        const sourceBlock = board.blocks.find(block => block.id === from.id || block.id === to.id);
        const endpoint = from.port === 'center' ? from : to.port === 'center' ? to : null;
        if (sourceBlock && endpoint && !sourceBlock.slotPoint && !board.blocks.some(block => block.slotPoint === endpoint.id)) {
          sourceBlock.slotPoint = endpoint.id;
        }
        selection.clear();
        editingBlock = pending = undefined;
      });
    }
    function selectLink(linkId) {
      if (mode === 'pan' || pending) return;
      selectedPoint = undefined;
      selectedLink = linkId;
      selection.clear();
      editingBlock = undefined;
      refreshSelection();
    }
    function paintLinks() {
      drawLinks(links, board, selectLink, selectedLink, editingBlock);
    }

    function textInput(value, label, apply, live) {
      const input = element('input');
      input.type = 'text';
      input.value = value;
      input.setAttribute('aria-label', label);
      bindText(input, apply, live);
      return input;
    }
    function bindText(input, apply, live) {
      let recorded = false;
      input.addEventListener('focus', () => { recorded = false; });
      input.addEventListener('input', () => {
        if (!recorded) remember();
        recorded = true;
        apply(input.value);
        live?.();
        save();
      });
    }
    function selectInput(label, value, choices, after) {
      const select = element('select');
      select.setAttribute('aria-label', label);
      for (const [key, name] of choices) {
        const option = element('option', name);
        option.value = key;
        select.append(option);
      }
      select.value = value;
      select.addEventListener('change', () => after(select.value));
      return select;
    }
    function colorInput(label, value, after) {
      const control = element('input');
      control.type = 'color';
      control.value = value;
      control.setAttribute('aria-label', label);
      control.addEventListener('change', () => after(control.value));
      return control;
    }
    function labelControl(label, control) {
      const field = element('label', label);
      field.append(control);
      return field;
    }
    function openContent(block) {
      plotStructure.editor(block, board, { element, button, labelControl,
        apply: (draft, body, need, fulfillment, linkedResult) => {
          remember();
          block.plot = draft;
          block.body = body;
          if (need && (need.plot?.fulfillment || '') !== fulfillment) {
            need.plot = { ...need.plot, fulfillment };
          }
          if (linkedResult) {
            const target = board.blocks.find(b=>b.id===linkedResult.id && b.plotRole===(block.plotRole==='need'?'reward':'cost'));
            if(target){
              target.body=linkedResult.body;
              const additionalCosts = target.plot?.additionalCosts;
              target.plot = {
                name:linkedResult.label, generatedBody:linkedResult.body,
                ...(linkedResult.outcome ? {outcome:linkedResult.outcome} : {}),
                ...(additionalCosts !== undefined ? {additionalCosts} : {})
              };
              const resultField=world.querySelector(`[data-block="${target.id}"] textarea`);
              if(resultField){resultField.value=target.body;resultField.placeholder=summary(target);}
            }
          }
          const field = world.querySelector(`[data-block="${block.id}"] textarea`);
          field.value = body;
          field.placeholder = summary(block) || '내용을 편집하려면 누르세요';
          save();
          refreshSelection();
        }
      });
    }

    function inspect() {
      const block = board.blocks.find(entry => entry.id === editingBlock);
      const link = board.links.find(entry => entry.id === selectedLink);
      const selected = board.blocks.filter(entry => selection.has(entry.id));
      const lastSettings = inspector.querySelector('details[data-settings-for]');
      const openSettings = lastSettings?.open ? lastSettings.dataset.settingsFor : undefined;
      inspector.replaceChildren();
      inspector.hidden = !block && !link && !selected.length && !selectedPoint;
      if (inspector.hidden) return;
      if (selectedPoint) inspector.append(element('span', '스토리 라인 접점'));
      if (block) {
        const settings = element('details');
        settings.dataset.settingsFor = block.id;
        settings.open = openSettings === block.id;
        settings.append(element('summary','블록 설정'));
        inspector.append(button('집중 보기', () => {
          focusCamera ??= {...board.camera};
          const scale = Math.min(1.3, (viewport.clientWidth - 24) / block.w, (viewport.clientHeight - 12) / block.h);
          board.camera = {scale:limit(scale,.08,3), x:viewport.clientWidth/2-(block.x+block.w/2)*scale,
            y:viewport.clientHeight/2-(block.y+block.h/2)*scale};
          paintCamera();
        }), settings);
        if (block.plotRole || isStage(block)) inspector.prepend(button('내용 편집', () => openContent(block)));
        const menu = selectInput('기본 명칭', '', [['', '기본 명칭']], value => {
          if (value === '직접 입력') {
            inspector.querySelector('[aria-label="블록 제목"]').focus();
          } else if (value) edit(() => { block.title = value; });
          menu.value = '';
        });
        Object.entries(NARRATIVE_BOARD_LABELS).forEach(([category, labels]) => {
          const section = element('optgroup');
          section.label = category;
          labels.forEach(name => {
            const option = element('option', name);
            option.value = name;
            section.append(option);
          });
          menu.append(section);
        });
        settings.append(menu, textInput(block.title, '블록 제목', value => { block.title = value; }, () => {
          world.querySelector(`[data-block="${block.id}"] .narrative-board-block-title`).textContent = block.title || '제목 없음';
        }), colorInput('블록 색상', block.color, value => edit(() => { block.color = value; })),
        button('복제', () => edit(() => {
          const { other, stageSlot, slotPoint, plotAnchor, ...rest } = block;
          const copy = { ...rest, id: id(), slot: block.slot ?? Math.min(5, stageSlot ?? 0) };
          board.blocks.splice(board.blocks.indexOf(block) + 1, 0, copy);
          ensureSlotPoint(copy);
          selection = new Set([copy.id]);
          editingBlock = copy.id;
        })));
      }
      if (link) {
        inspector.append(
          textInput(link.label, '연결 설명', value => { link.label = value; }, paintLinks),
          colorInput('연결선 색상', link.color, value => edit(() => { link.color = value; })),
          selectInput('연결선 종류', link.style, [['solid', '실선'], ['dash', '점선']], value => edit(() => { link.style = value; })),
          selectInput('연결 방향', link.direction, [['none', '방향 없음'], ['one', '단방향'], ['both', '양방향']],
            value => edit(() => { link.direction = value; })),
          ...[['from', '시작점 변경'], ['to', '도착점 변경']].map(([side, label]) => button(label, () => {
            pending = { rewire: link.id, side, endpoint: side === 'from' ? link.to : link.from };
            mode = 'link';
            refreshSelection();
          }))
        );
      }
      const groupId = selected[0]?.group;
      if (groupId && selected.every(entry => entry.group === groupId)) {
        const group = board.groups.find(entry => entry.id === groupId);
        inspector.append(
          labelControl('그룹', textInput(group.title, '그룹 이름', value => { group.title = value; }, paintGroups)),
          button('그룹 해제', () => edit(() => {
            board.blocks.filter(entry => entry.group === groupId).forEach(entry => { entry.group = null; });
            pruneGroups();
          }))
        );
      }
      inspector.append(button(block ? '블록 삭제' : '삭제', removeSelection), button('선택 해제', () => {
        selection.clear();
        selectedPoint = selectedLink = editingBlock = pending = undefined;
        refreshSelection();
      }));
    }

    const axisLayer = element('div', undefined, 'narrative-board-axis');
    const groupLayer = element('div', undefined, 'narrative-board-groups');
    world.append(groupLayer);
    function paintGroups() {
      groupLayer.replaceChildren();
      for (const group of board.groups) {
        const members = board.blocks.filter(block => block.group === group.id);
        if (!members.length) continue;
        const { left, top, width, height } = bounds(members);
        const frame = element('div', undefined, 'narrative-board-group');
        Object.assign(frame.style, { left: left - 12 + 'px', top: top - 34 + 'px',
          width: width + 24 + 'px', height: height + 46 + 'px' });
        const title = button(group.title || '이름 없는 그룹', () => {
          selection = new Set(members.map(block => block.id));
          selectedLink = editingBlock = undefined;
          refreshSelection();
        });
        title.dataset.group = group.id;
        frame.append(title);
        groupLayer.append(frame);
      }
    }
    function position(node, block) {
      Object.assign(node.style, { left: block.x + 'px', top: block.y + 'px', width: block.w + 'px', height: block.h + 'px' });
    }
    function paintAxis() {
      axisLayer.replaceChildren();
      if (!board.line) return;
      const horizontal = board.orientation === 'horizontal';
      const line = element('div', undefined, 'narrative-board-story-line');
      line.classList.toggle('is-horizontal', horizontal);
      line.style[horizontal ? 'top' : 'left'] = board.line[board.orientation] + 'px';
      axisLayer.append(line);
      for (const [index, entry] of board.points.entries()) {
        const center = anchor(board, entry);
        const dot = button('', () => {
          if (mode === 'link') finishConnection({ id: entry.id, port: 'center' });
          else if (mode === 'select') {
            selectedPoint = entry.id;
            selectedLink = editingBlock = undefined;
            selection.clear();
            refreshSelection();
          }
        });
        dot.className = 'narrative-board-anchor';
        dot.dataset.anchor = entry.id;
        dot.dataset.port = 'center';
        dot.setAttribute('aria-label', '스토리 라인 접점 ' + (index + 1));
        dot.style.left = center.x + 'px';
        dot.style.top = center.y + 'px';
        axisLayer.append(dot);
      }
    }

    function render() {
      world.replaceChildren(axisLayer, groupLayer);
      paintAxis();
      for (const block of board.blocks) {
        const node = element('article', undefined, 'narrative-board-block');
        node.dataset.block = block.id;
        node.dataset.kind = block.kind;
        node.style.setProperty('--block-color', titleColor(block));
        node.style.setProperty('--block-paper', paper(block));
        position(node, block);
        const title = button(block.title || '제목 없음', event => {
          if (mode !== 'select') return;
          const additive = multiple || event.shiftKey;
          choose(block.id, additive);
          if ((block.plotRole || isStage(block)) && !additive) openContent(block);
        });
        title.className = 'narrative-board-block-title';
        const body = element('textarea');
        body.value = plotStructure.displayBody(block);
        body.placeholder = summary(block) || '자유롭게 작성하세요';
        body.setAttribute('aria-label', block.title + ' 본문');
        if (block.plotRole || isStage(block)) {
          body.readOnly = true;
          body.addEventListener('click', event => {
            if (mode !== 'select' || multiple || event.shiftKey) return;
            choose(block.id);
            openContent(block);
          });
        } else bindText(body, value => { block.body = value; });
        const resize = element('span', '⌟', 'narrative-board-resize');
        resize.title = '크기 조절';
        node.append(title, body, resize);
        for (const [port, direction] of Object.entries({ n: '위', e: '오른쪽', s: '아래', w: '왼쪽' })) {
          const control = button('', () => finishConnection({ id: block.id, port }));
          control.className = 'narrative-board-port';
          control.dataset.port = port;
          control.setAttribute('aria-label', block.title + ' ' + direction + ' 접점');
          node.append(control);
        }
        world.append(node);
      }
      paintGroups();
      paintCamera();
      refreshSelection();
    }
    function refreshSelection() {
      for (const node of world.querySelectorAll('[data-block]')) {
        const selected = board.blocks.find(b => b.id === editingBlock);
        const other = board.blocks.find(b => b.id === node.dataset.block);
        node.classList.toggle('plot-related', Boolean(selected && plotStructure.evidence(selected,other).length));
        node.classList.toggle('is-selected', selection.has(node.dataset.block));
        node.classList.toggle('is-link-source', pending?.endpoint.id === node.dataset.block);
      }
      for (const dot of axisLayer.querySelectorAll('[data-anchor]')) {
        dot.classList.toggle('is-selected', dot.dataset.anchor === (pending?.endpoint.id ?? selectedPoint));
      }
      preview.removeAttribute('d');
      paintLinks();
      inspect();
      syncTools();
    }

    const pointers = new Map();
    let drag, pinch, ignoreClick = 0;
    const local = event => {
      const rect = viewport.getBoundingClientRect();
      return rotated() ? { x: event.clientY - rect.top, y: rect.right - event.clientX }
        : { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    function pinchPoints() {
      const [a, b] = pointers.values();
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
    }
    function capture(event) {
      if (!viewport.hasPointerCapture(event.pointerId)) viewport.setPointerCapture(event.pointerId);
    }
    viewport.addEventListener('pointerdown', event => {
      if (event.button !== 0 && event.button !== 1) return;
      if (!pointers.size) ignoreClick = 0;
      const editing = mode !== 'pan' && event.target.closest('textarea, .narrative-board-link-hit');
      if (editing && event.pointerType !== 'touch') return;
      const start = local(event);
      pointers.set(event.pointerId, start);
      if (pointers.size === 2) {
        if (drag?.previous) {
          Object.assign(board, drag.previous);
          render();
        }
        const origin = pinchPoints();
        pinch = { ...origin, camera: { ...board.camera } };
        drag = undefined;
        capture(event);
        return;
      }
      if (pointers.size > 1 || pinch) return;
      const dot = board.points.find(entry => entry.id === event.target.closest('[data-anchor]')?.dataset.anchor);
      const node = event.target.closest('[data-block]');
      const block = board.blocks.find(entry => entry.id === node?.dataset.block);
      const groupId = event.target.closest('[data-group]')?.dataset.group;
      const port = event.target.closest('[data-port]')?.dataset.port;
      const kind = editing || mode === 'point' ? 'wait' : mode === 'pan' || event.button === 1 ? 'pan'
        : dot && mode === 'select' ? (board.blocks.some(entry => entry.slotPoint === dot.id) ? 'wait' : 'point') : port ? 'port'
        : mode === 'link' && block ? 'wait' : event.target.closest('.narrative-board-resize') ? 'resize'
          : block && isStage(block) ? 'wait' : block || groupId ? 'block' : 'pan';
      drag = { id: event.pointerId, start, kind, block, groupId, port, dot, along: dot?.along, camera: { ...board.camera } };
    });
    viewport.addEventListener('pointermove', event => {
      if (!pointers.has(event.pointerId)) return;
      const current = local(event);
      pointers.set(event.pointerId, current);
      if (pinch && pointers.size >= 2) {
        const now = pinchPoints();
        board.camera = { ...pinch.camera };
        zoomAt(pinch.camera.scale * now.distance / pinch.distance, pinch.x, pinch.y);
        board.camera.x += now.x - pinch.x;
        board.camera.y += now.y - pinch.y;
        paintCamera();
        return;
      }
      if (drag?.id !== event.pointerId || drag.kind === 'wait') return;
      const dx = current.x - drag.start.x, dy = current.y - drag.start.y;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < 5) return;
        drag.moved = true;
        capture(event);
        if (drag.kind === 'point') {
          drag.previous = snapshot();
          selection.clear();
          selectedPoint = drag.dot.id;
          selectedLink = editingBlock = undefined;
          refreshSelection();
        }
        if (['block', 'resize'].includes(drag.kind)) {
          drag.previous = snapshot();
          if (drag.groupId) selection = new Set(board.blocks.filter(block => block.group === drag.groupId).map(block => block.id));
          else if (!selection.has(drag.block.id)) selection = new Set([drag.block.id]);
          editingBlock = selection.size === 1 ? [...selection][0] : undefined;
          selectedPoint = selectedLink = undefined;
          drag.origins = new Map(board.blocks.filter(block => selection.has(block.id) && (drag.kind === 'resize' || !isStage(block))).map(block => [block.id, { ...block }]));
          refreshSelection();
        }
      }
      if (drag.kind === 'pan') {
        board.camera.x = drag.camera.x + dx;
        board.camera.y = drag.camera.y + dy;
        paintCamera();
      } else if (drag.kind === 'port') {
        const camera = board.camera;
        const end = { x: (current.x - camera.x) / camera.scale, y: (current.y - camera.y) / camera.scale, dx: 0, dy: 0 };
        const source = drag.dot ? anchor(board, drag.dot) : drag.block;
        preview.setAttribute('d', curve(point(source, drag.port), end).path);
      } else if (drag.kind === 'point') {
        const horizontal = board.orientation === 'horizontal';
        drag.dot.along = drag.along + (horizontal ? dx : dy) / board.camera.scale;
        axisLayer.querySelector(`[data-anchor="${drag.dot.id}"]`).style[horizontal ? 'left' : 'top'] = drag.dot.along + 'px';
        paintLinks();
      } else {
        for (const block of board.blocks) {
          const origin = drag.origins.get(block.id);
          if (!origin || (drag.kind === 'resize' && block !== drag.block)) continue;
          if (drag.kind === 'resize') {
            block.w = Math.max(145, origin.w + dx / board.camera.scale);
            block.h = Math.max(95, origin.h + dy / board.camera.scale);
          } else {
            const axis = slotAxis(board);
            block[axis] = origin[axis] + (axis === 'x' ? dx : dy) / board.camera.scale;
            const dot = board.points.find(entry => entry.id === block.slotPoint);
            if (dot) {
              dot.along = block[axis] + block[slotExtent(axis)] / 2;
              axisLayer.querySelector(`[data-anchor="${dot.id}"]`).style[axis === 'x' ? 'left' : 'top'] = dot.along + 'px';
            }
          }
          position(world.querySelector(`[data-block="${block.id}"]`), block);
        }
        paintLinks();
        paintGroups();
      }
    });
    function finish(event) {
      if (!pointers.delete(event.pointerId)) return;
      if (pinch) {
        if (!pointers.size) { pinch = undefined; ignoreClick = performance.now() + 250; save(); }
        return;
      }
      if (drag?.id !== event.pointerId) return;
      const finished = drag;
      drag = undefined;
      if (!finished.moved) return;
      ignoreClick = performance.now() + 250;
      if (event.type === 'pointercancel') {
        if (finished.previous) Object.assign(board, finished.previous);
        if (finished.kind === 'pan') board.camera = finished.camera;
        render();
        return;
      }
      if (finished.kind === 'port') {
        preview.removeAttribute('d');
        const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-port]');
        const to = target?.dataset.anchor ?? target?.closest('[data-block]')?.dataset.block;
        const from = finished.dot?.id ?? finished.block.id;
        if (to && to !== from) {
          pending = { endpoint: { id: from, port: finished.port } };
          finishConnection({ id: to, port: target.dataset.port });
        }
      } else {
        if (finished.kind === 'block' && finished.origins.size) {
          const axis = slotAxis(board);
          const moving = board.blocks.filter(block => finished.origins.has(block.id));
          const leader = finished.block ?? moving[0];
          const position = leader[axis] + leader[slotExtent(axis)] / 2;
          moveIntoSlot(moving, limit(slotAt(position), Math.max(0, leader.slot - 1), Math.min(5, leader.slot + 1)), position, axis);
          slotPicker.value = String(leader.slot);
          arrangeSlots(board);
          render();
        }
        if (finished.kind === 'resize') {
          arrangeSlots(board);
          render();
        }
        if (finished.kind === 'point' && board.snap) {
          finished.dot.along = snap(finished.dot.along);
          paintAxis();
          refreshSelection();
        }
        if (finished.previous) remember(finished.previous);
        save();
      }
    }
    viewport.addEventListener('pointerup', finish);
    viewport.addEventListener('pointercancel', finish);
    viewport.addEventListener('pointerleave', event => {
      if (!viewport.hasPointerCapture(event.pointerId)) finish(event);
    });
    viewport.addEventListener('click', event => {
      if (event.detail && performance.now() < ignoreClick) {
        event.preventDefault();
        event.stopImmediatePropagation();
      } else if (mode === 'point') {
        event.preventDefault();
        event.stopImmediatePropagation();
        const at = local(event);
        const horizontal = board.orientation === 'horizontal';
        const along = horizontal ? (at.x - board.camera.x) / board.camera.scale : (at.y - board.camera.y) / board.camera.scale;
        const newLine = !board.line;
        edit(() => {
          ensureLine();
          const dot = { id: id(), along: board.snap ? snap(along) : along };
          board.points.push(dot);
          selection.clear();
          selectedPoint = dot.id;
          selectedLink = editingBlock = pending = undefined;
          mode = 'select';
        });
        if (newLine) fit();
      }
    }, true);
    viewport.addEventListener('wheel', event => {
      if (event.target.closest('textarea') && !event.ctrlKey) return;
      event.preventDefault();
      const at = local(event);
      zoomAt(board.camera.scale * Math.exp(-event.deltaY * .0017), at.x, at.y);
      save();
    }, { passive: false });
    dialog.addEventListener('keydown', event => {
      if (event.target.closest('input, textarea, select')) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) restore(redo, undo);
        else restore(undo, redo);
      } else if (event.key === 'Delete') removeSelection();
    });
    // Keep the canvas and its controls inside the visual viewport while typing.
    const visual = window.visualViewport;
    const viewportSize = new ResizeObserver(paintCamera);
    viewportSize.observe(viewport);
    function fitKeyboard() {
      if (!visual) return;
      const input = dialog.contains(document.activeElement) &&
        document.activeElement.matches('textarea, input[type="text"]');
      const keyboard = input && window.innerHeight - visual.height > 100 && visual.scale < 1.1;
      dialog.classList.toggle('has-board-keyboard', keyboard);
      dialog.style.setProperty('--board-rotated-width', (keyboard ? visual.height : window.innerHeight) + 'px');
      if (keyboard) {
        dialog.style.setProperty('--board-keyboard-top', visual.offsetTop + 'px');
        dialog.style.setProperty('--board-keyboard-height', visual.height + 'px');
      }
    }
    visual?.addEventListener('resize', fitKeyboard);
    visual?.addEventListener('scroll', fitKeyboard);
    dialog.addEventListener('focusin', fitKeyboard);
    dialog.addEventListener('focusout', () => requestAnimationFrame(fitKeyboard));
    dialog.addEventListener('close', () => {
      viewportSize.disconnect();
      visual?.removeEventListener('resize', fitKeyboard);
      visual?.removeEventListener('scroll', fitKeyboard);
      dialog.remove();
      opener?.focus({ preventScroll: true });
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    if (existing) {
      const migrated = migrateSlots();
      if (!board.plotVersion) { addCore(); arrangeSlots(board); save(); }
      if (migrated) fit();
    }
    if (!existing) {
      addTemplate();
      fit();
    }
    render();
    close.focus({ preventScroll: true });
  }

  return { isValid, open, renderMini };
})();
