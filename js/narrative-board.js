'use strict';

const narrativeBoard = (() => {
  const svgNS = 'http://www.w3.org/2000/svg';
  const ports = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0], center: [0, 0] };
  const transposedPort = { n: 'w', w: 'n', s: 'e', e: 's', center: 'center' };
  const gridSize = 24;
  const snap = value => Math.round(value / gridSize) * gridSize;
  const flipped = orientation => orientation === 'horizontal' ? 'vertical' : 'horizontal';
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
        ['block', 'memo'].includes(block.kind) && sizeValid(block) &&
        (block.other === undefined || sizeValid(block.other)) && (block.group === null || groupIds.has(block.group))) &&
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

  function drawLinks(target, board, onPick, active) {
    const byId = new Map([...board.blocks, ...(board.points ?? []).map(entry => anchor(board, entry))].map(block => [block.id, block]));
    target.replaceChildren();
    for (const link of board.links) {
      const from = byId.get(link.from.id), to = byId.get(link.to.id);
      if (!from || !to) continue;
      const start = point(from, link.from.port), end = point(to, link.to.port);
      const { path, midX, midY } = curve(start, end);
      const group = svg('g', { class: 'narrative-board-link' });
      const attrs = { d: path, fill: 'none', stroke: link.color, 'stroke-width': link.id === active ? 4 : 2.5 };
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

  function renderMini(target, board) {
    target.replaceChildren();
    if (!board || (!board.blocks.length && !board.line)) {
      target.append(element('span', '서사 보드 열기', 'narrative-board-mini-empty'));
      return;
    }

    // Use the preview's own pixel dimensions to avoid scaling text a second time.
    const size = target.getBoundingClientRect();
    const width = size.width > 20 ? size.width - 14 : 360;
    const height = size.height > 20 ? size.height - 10 : 120;
    const horizontal = board.orientation === 'horizontal' || !board.line;
    const fixed = board.line?.[board.orientation];
    const hasLine = Number.isFinite(fixed);
    const stages = new Set(SHORT_STORY_BLUEPRINT.phases.filter(phase => phase.color).map(phase => phase.title));
    const blocks = board.blocks.map(block => {
      const along = horizontal ? block.x + block.w / 2 : block.y + block.h / 2;
      const cross = horizontal ? block.y + block.h / 2 : block.x + block.w / 2;
      const stage = stages.has(block.title);
      return { ...block, along, cross, stage };
    });
    const points = new Map((board.points ?? []).map(dot => [dot.id, dot]));
    const degree = new Map();
    for (const link of board.links) {
      for (const { id } of [link.from, link.to]) degree.set(id, (degree.get(id) ?? 0) + 1);
    }
    const byPosition = (a, b) => a.along - b.along || a.cross - b.cross;
    const byPriority = (a, b) => Number(b.stage) - Number(a.stage) ||
      (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || byPosition(a, b);

    // Pack labeled rows by story order and reserve space for the overflow count.
    const capacity = limit(Math.floor((width + 4) / 45), 1, 14);
    const compactRows = height < 65;
    const split = hasLine ? fixed : blocks.reduce((sum, block) => sum + block.cross, 0) / (blocks.length || 1);
    const upper = [], lower = [];
    for (const block of blocks) (block.stage || block.cross < split ? upper : lower).push(block);
    const primary = compactRows ? blocks.toSorted(byPriority) : upper.toSorted(byPriority);
    const secondary = compactRows ? [] : lower.toSorted(byPriority);
    const topCount = Math.min(capacity, primary.length);
    const bottomCount = Math.min(capacity, secondary.length);
    let hidden = blocks.length - topCount - bottomCount;
    const overflowRow = secondary.length || !compactRows ? secondary : primary;
    const topVisible = primary.slice(0, topCount - (hidden && overflowRow === primary && topCount === capacity ? 1 : 0));
    const bottomVisible = secondary.slice(0, bottomCount - (hidden && overflowRow === secondary && bottomCount === capacity ? 1 : 0));
    hidden = blocks.length - topVisible.length - bottomVisible.length;
    const top = topVisible.sort(byPosition);
    const bottom = bottomVisible.sort(byPosition);
    if (hidden) (compactRows ? top : bottom).push({ title: '+' + hidden, overflow: true });

    const art = svg('svg', { viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
    const tiles = new Map();
    const rowHeight = compactRows ? 22 : limit(height * .27, 23, 34);
    const axisY = compactRows ? height - 8 : height / 2;
    function row(entries, y) {
      if (!entries.length) return;
      const gap = 4;
      const count = entries.length;
      const desired = entries.map(entry => limit(previewWidth(entry.title || '제목 없음') + 12, 33, 97));
      const available = width - (count - 1) * gap - 4;
      const total = desired.reduce((sum, value) => sum + value, 0);
      const slack = available - total;
      const unit = Math.max(0, (available - count * 27) / (total - count * 27));
      const widths = desired.map(value => Math.min(132, slack >= 0
        ? value + slack / count : 27 + (value - 27) * unit));
      const packedWidth = widths.reduce((sum, w) => sum + w, 0) + (count - 1) * gap;
      let x = (width - packedWidth) / 2;
      entries.forEach((entry, index) => {
        const tile = { ...entry, x, y, w: widths[index], h: rowHeight };
        tiles.set(entry.id ?? 'overflow', tile);
        x += tile.w + gap;
      });
    }
    row(top, compactRows ? Math.max(1, (axisY - rowHeight) / 2) : (axisY - rowHeight) / 2);
    row(bottom, axisY + (height - axisY - rowHeight) / 2);

    const visible = board.links.filter(link => {
      const { from, to } = link;
      return (tiles.has(from.id) || points.has(from.id)) && (tiles.has(to.id) || points.has(to.id)) &&
        (tiles.has(from.id) || tiles.has(to.id));
    });
    const anchorTiles = new Map();
    if (hasLine) {
      art.append(svg('path', { d: `M2 ${axisY} H${width - 2}`, stroke: '#d8b975', 'stroke-width': 2 }));
      const incident = new Map();
      for (const link of visible) {
        const dot = points.has(link.from.id) ? link.from.id : points.has(link.to.id) ? link.to.id : null;
        const tile = tiles.get(link.from.id) ?? tiles.get(link.to.id);
        if (!dot) continue;
        if (!incident.has(dot)) incident.set(dot, []);
        incident.get(dot).push(tile.x + tile.w / 2);
      }
      const displayed = [...points.values()].filter(dot => incident.has(dot.id))
        .sort((a, b) => incident.get(b.id).length - incident.get(a.id).length)
        .slice(0, Math.max(7, capacity * 2)).sort((a, b) => a.along - b.along);
      displayed.forEach((dot, index) => {
        const centers = incident.get(dot.id);
        const preferred = centers.reduce((total, x) => total + x, 0) / centers.length;
        const left = index ? anchorTiles.get(displayed[index - 1].id).x + 5 : 5;
        const x = limit(preferred, left, width - 5 - (displayed.length - index - 1) * 5);
        anchorTiles.set(dot.id, { x, y: axisY });
      });
      // Keep the axis legible even when all points are unlinked.
      if (!displayed.length) {
        const count = Math.min(7, points.size);
        for (let index = 0; index < count; index++) {
          art.append(svg('circle', { cx: (index + 1) * width / (count + 1), cy: axisY, r: 3, fill: '#e9c780' }));
        }
      }
    }
    const center = (endpoint, opposite) => {
      const dot = anchorTiles.get(endpoint.id);
      if (dot) return dot;
      const tile = tiles.get(endpoint.id);
      const other = tiles.get(opposite.id);
      const otherY = other ? other.y + other.h / 2 : axisY;
      return { x: tile.x + tile.w / 2, y: otherY < tile.y + tile.h / 2 ? tile.y : tile.y + tile.h };
    };
    for (const link of visible) {
      if ([link.from.id, link.to.id].some(id => !tiles.has(id) && !anchorTiles.has(id))) continue;
      const from = center(link.from, link.to), to = center(link.to, link.from);
      const mid = (from.y + to.y) / 2;
      const attrs = { d: `M${from.x} ${from.y} C${from.x} ${mid} ${to.x} ${mid} ${to.x} ${to.y}`,
        fill: 'none', stroke: link.color, 'stroke-width': 1.5 };
      if (link.style === 'dash') attrs['stroke-dasharray'] = '3 2';
      art.append(svg('path', attrs));
    }
    for (const { x, y } of anchorTiles.values()) art.append(svg('circle', { cx: x, cy: y, r: 3, fill: '#e9c780' }));
    for (const tile of tiles.values()) {
      const { x, y, w, h } = tile;
      art.append(svg('rect', { x, y, width: w, height: h, rx: 5, fill: tile.color ?? '#284663' }));
      const label = svg('text', { x: x + w / 2, y: y + h / 2, 'dominant-baseline': 'central',
        'text-anchor': 'middle', 'font-size': 11, fill: tile.overflow ? '#e9f1fb' : '#101d32' });
      label.textContent = previewLabel(tile.title, w - 8);
      art.append(label);
    }
    target.append(art);
  }

  function open(owner, { persist, updateMini, opener }) {
    const existing = !!owner.board;
    const mobile = matchMedia('(pointer: coarse), (max-width: 600px)').matches;
    const board = owner.board ? structuredClone(owner.board) : empty();
    board.orientation ??= mobile ? 'horizontal' : 'vertical';
    board.snap ??= true;
    board.points ??= [];
    board.line ??= null;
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
    const actions = element('div');
    actions.append(fullscreen, close);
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

    function snapshot() {
      const { blocks, links, groups, line, points, orientation, camera, otherCamera, snap } = board;
      return structuredClone({ blocks, links, groups, line, points, orientation, camera, otherCamera, snap });
    }
    function remember(previous = snapshot()) {
      undo.push(previous);
      if (undo.length > 60) undo.shift();
      redo.length = 0;
      syncTools();
    }
    function save() {
      owner.board = structuredClone(board);
      persist();
      updateMini(owner.board);
    }
    function edit(change) {
      remember();
      change();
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
    toolbar.append(button('+ 블록', () => add('block')), button('+ 메모', () => add('memo')),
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
          board.blocks = board.blocks.filter(block => !selection.has(block.id));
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

    function addTemplate() {
      ensureLine();
      const horizontal = board.orientation === 'horizontal';
      const templateGap = 240;
      function startAfter(axis, span, blocks, points) {
        if (!blocks.length && !points.length) return templateGap / 2;
        const tail = Math.max(0, ...blocks.map(block => block[axis] + block[span]), ...points);
        return (Math.ceil(tail / templateGap) + 1) * templateGap;
      }
      const offset = startAfter(horizontal ? 'x' : 'y', horizontal ? 'w' : 'h',
        board.blocks, board.points.map(dot => dot.along));
      const otherOffset = startAfter(horizontal ? 'y' : 'x', horizontal ? 'h' : 'w',
        board.blocks.map(otherLayout), board.points.map(dot => dot.other ?? dot.along));
      const stages = SHORT_STORY_BLUEPRINT.phases.filter(phase => phase.color);
      stages.forEach((stage, index) => {
        const at = offset + index * templateGap;
        const otherAt = otherOffset + index * templateGap;
        const h = { x: (horizontal ? at : otherAt) - 96, y: board.line.horizontal - 180, w: 192, h: 120 };
        const v = { x: board.line.vertical - 264, y: (horizontal ? otherAt : at) - 60, w: 192, h: 120 };
        const block = { id: id(), kind: 'block', title: stage.title, body: '', color: stage.color,
          ...(horizontal ? h : v), other: horizontal ? v : h, group: null };
        const dot = { id: id(), along: at, other: otherAt };
        board.blocks.push(block);
        board.points.push(dot);
        board.links.push({ id: id(), from: { id: block.id, port: horizontal ? 's' : 'e' },
          to: { id: dot.id, port: 'center' }, color: stage.color, style: 'solid', direction: 'none', label: '' });
      });
      selection.clear();
      selectedPoint = selectedLink = editingBlock = pending = undefined;
      mode = 'select';
    }

    function changeOrientation(next) {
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
      pending = undefined;
      if (!board.camera) fit();
      else save();
      render();
    }

    function add(kind) {
      const { x, y, scale } = board.camera;
      const cx = (viewport.clientWidth / 2 - x) / scale;
      const cy = (viewport.clientHeight / 2 - y) / scale;
      const block = { id: id(), kind, title: kind === 'memo' ? '메모' : '사건', body: '',
        color: kind === 'memo' ? palette[0] : palette[1], x: cx - 105, y: cy - 70,
        w: 210, h: 140, group: null };
      // Give each new block a clear starting position and space for the ports.
      const axis = viewport.clientWidth > 640 ? 'x' : 'y';
      const span = axis === 'x' ? 'w' : 'h';
      for (const neighbor of board.blocks.toSorted((a, b) => a[axis] - b[axis])) {
        const overlaps = block.x < neighbor.x + neighbor.w + 32 && block.x + block.w + 32 > neighbor.x &&
          block.y < neighbor.y + neighbor.h + 32 && block.y + block.h + 32 > neighbor.y;
        if (overlaps) block[axis] = neighbor[axis] + neighbor[span] + 32;
      }
      edit(() => {
        board.blocks.push(block);
        selection = new Set([block.id]);
        editingBlock = block.id;
        selectedLink = pending = undefined;
        mode = 'select';
      });
      const node = world.querySelector(`[data-block="${block.id}"]`);
      const viewRect = viewport.getBoundingClientRect();
      const blockRect = node.getBoundingClientRect();
      if (blockRect.right > viewRect.right - 18 || blockRect.bottom > viewRect.bottom - 18) fit();
      if (matchMedia('(pointer: fine)').matches) node.querySelector('textarea').focus({ preventScroll: true });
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
      drawLinks(links, board, selectLink, selectedLink);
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
    function inspect() {
      const block = board.blocks.find(entry => entry.id === editingBlock);
      const link = board.links.find(entry => entry.id === selectedLink);
      const selected = board.blocks.filter(entry => selection.has(entry.id));
      inspector.replaceChildren();
      inspector.hidden = !block && !link && !selected.length && !selectedPoint;
      if (inspector.hidden) return;
      if (selectedPoint) inspector.append(element('span', '스토리 라인 접점'));
      if (block) {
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
        inspector.append(menu, textInput(block.title, '블록 제목', value => { block.title = value; }, () => {
          world.querySelector(`[data-block="${block.id}"] .narrative-board-block-title`).textContent = block.title || '제목 없음';
        }), colorInput('블록 색상', block.color, value => edit(() => { block.color = value; })),
        button('복제', () => edit(() => {
          const { other, ...rest } = block;
          const copy = { ...rest, id: id(), x: block.x + 32, y: block.y + 32 };
          board.blocks.push(copy);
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
      inspector.append(button('삭제', removeSelection), button('선택 해제', () => {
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
        node.style.setProperty('--block-color', block.color);
        position(node, block);
        const title = button(block.title || '제목 없음', event => {
          if (mode === 'select') choose(block.id, multiple || event.shiftKey);
        });
        title.className = 'narrative-board-block-title';
        const body = element('textarea');
        body.value = block.body;
        body.placeholder = '자유롭게 작성하세요';
        body.setAttribute('aria-label', block.title + ' 본문');
        bindText(body, value => { block.body = value; });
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
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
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
        : dot && mode === 'select' ? 'point' : port ? 'port'
        : mode === 'link' && block ? 'wait' : event.target.closest('.narrative-board-resize') ? 'resize'
          : block || groupId ? 'block' : 'pan';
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
          drag.origins = new Map(board.blocks.filter(block => selection.has(block.id)).map(block => [block.id, { ...block }]));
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
            block.x = origin.x + dx / board.camera.scale;
            block.y = origin.y + dy / board.camera.scale;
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
        if (finished.kind === 'block' && board.snap) {
          const origin = finished.block ?? board.blocks.find(block => finished.origins.has(block.id));
          const dx = snap(origin.x) - origin.x, dy = snap(origin.y) - origin.y;
          for (const block of board.blocks) {
            if (!finished.origins.has(block.id)) continue;
            block.x += dx;
            block.y += dy;
          }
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
    if (!existing) {
      addTemplate();
      const first = board.blocks[0];
      const scale = mobile ? .72 : .85;
      board.camera = { scale, x: 24 - first.x * scale, y: 32 - first.y * scale };
      save();
    }
    render();
    close.focus({ preventScroll: true });
  }

  return { isValid, open, renderMini };
})();
