'use strict';

const narrativeBoard = (() => {
  const svgNS = 'http://www.w3.org/2000/svg';
  const ports = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
  const palette = ['#e7bd6c', '#7dcbd9', '#a8d7a0', '#c8acf0', '#f2a4aa', '#d1dfef'];
  const limit = (value, min, max) => Math.min(max, Math.max(min, value));
  const empty = () => ({ version: 1, blocks: [], links: [], groups: [], camera: { x: 0, y: 0, scale: 1 } });
  const id = () => crypto.randomUUID();
  const finite = value => Number.isFinite(value);
  const text = value => typeof value === 'string';
  const color = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  const key = value => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);

  function isValid(board) {
    if (!board || board.version !== 1 || !Array.isArray(board.blocks) || !Array.isArray(board.links) ||
        !Array.isArray(board.groups) || !board.camera || !finite(board.camera.x) || !finite(board.camera.y) ||
        !finite(board.camera.scale) || board.camera.scale < .08 || board.camera.scale > 3) return false;
    const blockIds = new Set(board.blocks.map(block => block?.id));
    const groupIds = new Set(board.groups.map(group => group?.id));
    const linkIds = new Set(board.links.map(link => link?.id));
    const endpoint = value => value && blockIds.has(value.id) && Object.hasOwn(ports, value.port);
    return blockIds.size === board.blocks.length && groupIds.size === board.groups.length && linkIds.size === board.links.length &&
      board.groups.every(group => group && key(group.id) && text(group.title)) &&
      board.blocks.every(block => block && key(block.id) && text(block.title) && text(block.body) && color(block.color) &&
        ['block', 'memo'].includes(block.kind) && finite(block.x) && finite(block.y) && finite(block.w) && finite(block.h) &&
        block.w >= 145 && block.h >= 95 && (block.group === null || groupIds.has(block.group))) &&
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

  function drawLinks(target, board, onPick, active) {
    const byId = new Map(board.blocks.map(block => [block.id, block]));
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

  function renderMini(target, board) {
    target.replaceChildren();
    if (!board?.blocks.length) {
      target.append(element('span', '빈 보드 열기', 'narrative-board-mini-empty'));
      return;
    }
    const { left, top, width, height } = bounds(board.blocks);
    const pad = Math.max(16, Math.max(width, height) * .04);
    const art = svg('svg', { viewBox: `${left - pad} ${top - pad} ${width + pad * 2} ${height + pad * 2}`,
      'aria-hidden': 'true' });
    const lines = svg('g');
    drawLinks(lines, board);
    art.append(lines);
    for (const block of board.blocks) {
      art.append(svg('rect', { x: block.x, y: block.y, width: block.w, height: block.h,
        rx: 12, fill: block.color, 'fill-opacity': .8, stroke: '#142940', 'stroke-width': 3 }));
      const title = svg('text', { x: block.x + 10, y: block.y + 23, 'font-size': 16, fill: '#101d32' });
      title.textContent = block.title.slice(0, 12);
      art.append(title);
    }
    target.append(art);
  }

  function open(owner, { persist, updateMini, opener }) {
    let board = owner.board ? structuredClone(owner.board) : empty();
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
    fullscreen.setAttribute('aria-pressed', false);
    const actions = element('div');
    actions.append(fullscreen, close);
    header.append(title, actions);
    dialog.append(header, toolbar, viewport, inspector, hint);

    function button(label, run) {
      const control = element('button', label);
      control.type = 'button';
      control.addEventListener('click', run);
      return control;
    }

    function snapshot() {
      const { blocks, links, groups } = board;
      return structuredClone({ blocks, links, groups });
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
      selectedLink = editingBlock = pending = undefined;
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
    const zoom = element('span', '', 'narrative-board-zoom');
    zoom.setAttribute('aria-label', '배율');
    const tools = element('details', undefined, 'narrative-board-more');
    tools.append(element('summary', '편집 도구'), multi, group, undoButton, redoButton);
    toolbar.append(button('+ 블록', () => add('block')), button('+ 메모', () => add('memo')),
      ...modes.map(([, control]) => control), tools,
      button('−', () => zoomCenter(.8)), zoom, button('+', () => zoomCenter(1.25)), button('전체 보기', fit));
    toolbar.querySelectorAll('button').forEach(control => {
      if (control.textContent === '−') control.setAttribute('aria-label', '축소');
      if (control.textContent === '+') control.setAttribute('aria-label', '확대');
    });

    function syncTools() {
      undoButton.disabled = !undo.length;
      redoButton.disabled = !redo.length;
      group.disabled = selection.size < 2;
      multi.setAttribute('aria-pressed', multiple);
      modes.forEach(([value, control]) => control.setAttribute('aria-pressed', mode === value));
      viewport.dataset.mode = mode;
      hint.textContent = pending?.rewire ? '새로 연결할 접점을 선택하세요.'
        : pending ? '도착 블록의 접점을 선택하세요.'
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
      selectedLink = undefined;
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
      if (selectedLink) {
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
      if (!board.blocks.length) board.camera = empty().camera;
      else {
        const { left, top, width, height } = bounds(board.blocks);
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
      const grid = limit(24 * scale, 12, 64);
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
      inspector.hidden = !block && !link && !selected.length;
      if (inspector.hidden) return;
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
          const copy = { ...block, id: id(), x: block.x + 32, y: block.y + 32 };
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
        selectedLink = editingBlock = pending = undefined;
        refreshSelection();
      }));
    }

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
    function render() {
      world.replaceChildren(groupLayer);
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
      const node = event.target.closest('[data-block]');
      const block = board.blocks.find(entry => entry.id === node?.dataset.block);
      const groupId = event.target.closest('[data-group]')?.dataset.group;
      const port = event.target.closest('[data-port]')?.dataset.port;
      const kind = editing ? 'wait' : mode === 'pan' || event.button === 1 ? 'pan' : port ? 'port'
        : mode === 'link' && block ? 'wait' : event.target.closest('.narrative-board-resize') ? 'resize'
          : block || groupId ? 'block' : 'pan';
      drag = { id: event.pointerId, start, kind, block, groupId, port, camera: { ...board.camera } };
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
        if (['block', 'resize'].includes(drag.kind)) {
          drag.previous = snapshot();
          if (drag.groupId) selection = new Set(board.blocks.filter(block => block.group === drag.groupId).map(block => block.id));
          else if (!selection.has(drag.block.id)) selection = new Set([drag.block.id]);
          editingBlock = selection.size === 1 ? [...selection][0] : undefined;
          selectedLink = undefined;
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
        preview.setAttribute('d', curve(point(drag.block, drag.port), end).path);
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
        const block = target?.closest('[data-block]');
        if (block && block.dataset.block !== finished.block.id) {
          pending = { endpoint: { id: finished.block.id, port: finished.port } };
          finishConnection({ id: block.dataset.block, port: target.dataset.port });
        }
      } else {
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
      visual?.removeEventListener('resize', fitKeyboard);
      visual?.removeEventListener('scroll', fitKeyboard);
      dialog.remove();
      opener?.focus({ preventScroll: true });
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    render();
    close.focus({ preventScroll: true });
  }

  return { isValid, open, renderMini };
})();
