'use strict';

const narrativeCurve = (() => {
  const levels = ['긍정 / 희망', '긍정', '중립 / 평온', '부정', '부정 / 절망'];
  const standard = ['도입', '계기', '전개', '전환', '위기', '클라이맥스', '결말'];
  const storageKey = 'narrative_curve_library_v1';
  const sessions = new WeakMap();
  const svgNS = 'http://www.w3.org/2000/svg';
  const size = 1000;
  const id = () => crypto.randomUUID?.() ?? Date.now() + '-' + Math.random().toString(36).slice(2);

  const validLevel = point => point && Number.isInteger(point.level) && Math.abs(point.level) <= 2 &&
    typeof point.note === 'string';
  function isValid(value, stageIds) {
    if (Array.isArray(value)) {
      const ids = new Set();
      return value.every(point => {
        if (!validLevel(point) || typeof point.id !== 'string' || !/^[a-z0-9_-]{1,128}$/i.test(point.id) ||
          ids.has(point.id) || typeof point.title !== 'string') return false;
        ids.add(point.id);
        return true;
      });
    }
    return value && Object.getPrototypeOf(value) === Object.prototype &&
      Object.entries(value).every(([key, point]) => stageIds.has(key) && validLevel(point) &&
        Number.isFinite(point.position) && point.position > 0 && point.position < 1);
  }

  function pointsFor(value, stages) {
    if (Array.isArray(value)) return structuredClone(value);
    return stages.map(stage => {
      const previous = value && Object.hasOwn(value, stage.id) ? value[stage.id] : null;
      return { id: stage.id, title: stage.title, level: previous?.level ?? 0, note: previous?.note ?? '' };
    });
  }

  function svgNode(tag, attrs) {
    const node = document.createElementNS(svgNS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  }

  function render(target, points, { element, mini, select, edit, remember, place, selected }) {
    const height = mini ? 100 : 260;
    const top = mini ? 25 : 58;
    const bottom = mini ? 85 : 233;
    const interval = (bottom - top) / 4;
    const yAt = level => top + (2 - level) * interval;
    const width = size / Math.max(points.length, 1);
    const graph = element('div', undefined, mini ? 'narrative-curve-chart is-mini' : 'narrative-curve-chart');
    if (!mini) graph.style.minWidth = (points.length * 85 + 72) + 'px';
    const plot = element('div', undefined, 'narrative-curve-plot');
    const svg = svgNode('svg', { viewBox: `0 0 ${size} ${height}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    const line = svgNode('path', { class: 'narrative-curve-line', 'vector-effect': 'non-scaling-stroke' });
    const labels = element('div', undefined, 'narrative-curve-labels');
    labels.style.gridTemplateColumns = `repeat(${Math.max(1, points.length)}, minmax(0, 1fr))`;
    for (let index = 0; index < Math.max(points.length, 1); index++) {
      const cell = { x: index * width, width };
      const stripe = index % 2 ? ' is-alternate' : '';
      svg.append(
        svgNode('rect', { ...cell, y: 0, height: yAt(0), class: 'is-positive' + stripe }),
        svgNode('rect', { ...cell, y: yAt(0), height: height - yAt(0), class: 'is-negative' + stripe })
      );
    }
    for (let level = 2; level >= -2; level--) {
      const y = yAt(level);
      svg.append(svgNode('line', { x1: 0, x2: size, y1: y, y2: y, class: 'narrative-curve-guide' }));
      if (!mini && level % 2 === 0) {
        const label = element('span', levels[2 - level], 'narrative-curve-level');
        label.style.top = y / height * 100 + '%';
        plot.append(label);
      }
    }
    plot.prepend(svg);
    graph.append(plot, labels);
    target.replaceChildren(graph);
    if (!mini) {
      plot.addEventListener('click', event => {
        if (!target.classList.contains('is-placing')) return;
        event.stopImmediatePropagation();
        const rect = plot.getBoundingClientRect();
        place(Math.max(0, Math.min(points.length, Math.round((event.clientX - rect.left) / rect.width * points.length))));
      }, true);
    }

    function drawLine() {
      let path = '';
      points.forEach((point, index) => {
        const x = (index + .5) * width;
        const y = yAt(point.level);
        if (!index) path = `M ${x} ${y}`;
        else {
          const middle = x - width / 2;
          path += ` C ${middle} ${yAt(points[index - 1].level)}, ${middle} ${y}, ${x} ${y}`;
        }
      });
      line.setAttribute('d', path);
    }

    points.forEach((point, index) => {
      if (index) svg.append(svgNode('line', { x1: index * width, x2: index * width, y1: 0, y2: height, class: 'narrative-curve-band' }));
      const mark = element('div', undefined, 'narrative-curve-mark');
      mark.dataset.point = point.id;
      mark.style.left = (index + .5) * width / 10 + '%';
      mark.style.setProperty('--curve-note-width', Math.min(width / 10, 30) + 'cqw');
      const dot = element(mini ? 'span' : 'button', undefined, 'narrative-curve-point');
      const note = element(mini ? 'span' : 'input', mini ? point.note : undefined, 'narrative-curve-note');
      const stageLabel = element(mini ? 'span' : 'input', mini ? point.title : undefined, 'narrative-curve-stage');
      note.title = point.note;
      stageLabel.title = point.title;
      mark.append(note, dot);
      plot.append(mark);
      labels.append(stageLabel);
      const reposition = () => { mark.style.top = yAt(point.level) / height * 100 + '%'; };
      reposition();
      if (mini) return;

      dot.type = 'button';
      dot.setAttribute('role', 'slider');
      dot.setAttribute('aria-orientation', 'vertical');
      dot.setAttribute('aria-valuemin', '-2');
      dot.setAttribute('aria-valuemax', '2');
      const pointLabel = () => point.title || (index + 1) + '번째 점';
      const targets = [];
      const announce = () => {
        for (const { control, level } of targets) {
          control.setAttribute('aria-label', pointLabel() + ' · ' + levels[2 - level] + ' 안착');
          control.hidden = point.level === level;
        }
        dot.setAttribute('aria-label', pointLabel() + ' 높낮이');
        dot.setAttribute('aria-valuenow', point.level);
        dot.setAttribute('aria-valuetext', levels[2 - point.level]);
      };
      function field(input, key, label) {
        input.type = 'text';
        input.value = point[key];
        input.setAttribute('aria-label', label);
        let recorded = false;
        input.addEventListener('focus', () => select(point.id));
        input.addEventListener('blur', () => { recorded = false; });
        input.addEventListener('input', () => {
          if (input.value === point[key]) return;
          if (!recorded) { remember(); recorded = true; }
          point[key] = input.value;
          input.title = input.value;
          note.setAttribute('aria-label', pointLabel() + ' 사건·메모');
          announce();
          edit();
        });
      }
      field(note, 'note', pointLabel() + ' 사건·메모');
      field(stageLabel, 'title', (index + 1) + '번째 단계 명칭');
      note.placeholder = '입력';
      mark.classList.toggle('is-selected', selected === point.id);
      for (let level = 2; level >= -2; level--) {
        const control = element('button', undefined, 'narrative-curve-anchor');
        control.type = 'button';
        control.style.left = mark.style.left;
        control.style.top = yAt(level) / height * 100 + '%';
        control.addEventListener('click', () => {
          if (target.classList.contains('is-placing')) return;
          select(point.id);
          if (level === point.level) return;
          remember();
          updateLevel(level);
          edit();
          dot.focus({ preventScroll: true });
        });
        targets.push({ control, level });
        plot.append(control);
      }
      announce();
      dot.addEventListener('focus', () => select(point.id));
      let gesture;
      const clientToGraph = clientY => {
        const rect = plot.getBoundingClientRect();
        return (clientY - rect.top) * height / rect.height;
      };
      dot.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0 || target.classList.contains('is-placing')) return;
        select(point.id);
        gesture = { id: event.pointerId, offset: clientToGraph(event.clientY) - yAt(point.level), level: point.level };
        dot.setPointerCapture(event.pointerId);
      });
      function updateLevel(level) {
        point.level = level;
        announce();
        reposition();
        drawLine();
        edit(false);
      }
      dot.addEventListener('pointermove', event => {
        if (gesture?.id !== event.pointerId) return;
        const raw = 2 - (clientToGraph(event.clientY) - gesture.offset - top) / interval;
        const level = Math.max(-2, Math.min(2, Math.round(raw)));
        if (level !== point.level && (Math.abs(raw - level) <= .37 || Math.abs(raw) > 2)) updateLevel(level);
      });
      function finish(event, cancelled = false) {
        if (gesture?.id !== event.pointerId) return;
        const previous = gesture.level;
        gesture = null;
        if (cancelled) updateLevel(previous);
        else if (previous !== point.level) {
          remember(point.id, previous);
          edit();
        }
      }
      dot.addEventListener('pointerup', finish);
      dot.addEventListener('pointercancel', event => finish(event, true));
      dot.addEventListener('lostpointercapture', event => finish(event, true));
      dot.addEventListener('keydown', event => {
        const next = { ArrowUp: point.level + 1, ArrowDown: point.level - 1, Home: -2, End: 2 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        const level = Math.max(-2, Math.min(2, next));
        if (level === point.level) return;
        remember();
        updateLevel(level);
        edit();
      });
    });
    svg.append(line);
    drawLine();
  }

  function readLibrary() {
    const raw = localStorage.getItem(storageKey);
    const records = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(records) || !records.every(record => record && typeof record.id === 'string' &&
      typeof record.name === 'string' && Array.isArray(record.points) && isValid(record.points))) {
      throw new Error('저장된 곡선을 읽을 수 없습니다.');
    }
    return records;
  }

  function open(target, owner, stages, ui) {
    const { element, button, icon, row, dialog, confirm, persist, updateMini } = ui;
    let points = pointsFor(owner.curve, stages);
    let selected = null;
    let placing = false;
    let state = sessions.get(owner);
    if (!state) {
      const serialized = JSON.stringify(points);
      let saved;
      try { saved = readLibrary().find(record => JSON.stringify(record.points) === serialized); } catch { /* Editing remains available. */ }
      state = { undo: [], baseline: saved ? serialized : JSON.stringify(pointsFor(null, stages)), savedId: saved?.id ?? null };
      sessions.set(owner, state);
    }
    const message = element('p', '', 'curve-feedback');
    message.setAttribute('role', 'status');
    const graph = element('div', undefined, 'narrative-curve-scroll');
    graph.dataset.popupSwipeIgnore = '';

    function action(label, glyph, callback) {
      const control = button('', callback);
      control.append(icon(glyph), element('span', label));
      return control;
    }

    function select(pointId) {
      selected = pointId;
      for (const mark of graph.querySelectorAll('[data-point]')) mark.classList.toggle('is-selected', mark.dataset.point === selected);
      remove.disabled = selected === null;
    }

    function edit(save = true) {
      if (save) {
        owner.curve = structuredClone(points);
        persist();
      }
      updateMini(points);
    }

    function remember(pointId, level, origin) {
      const snapshot = structuredClone(points);
      if (pointId) snapshot.find(point => point.id === pointId).level = level;
      state.undo.push({ points: snapshot, origin });
      undo.disabled = false;
    }

    function place(index) {
      if (!placing) return;
      remember();
      const point = { id: id(), title: '', level: 0, note: '' };
      points.splice(index, 0, point);
      selected = point.id;
      setPlacing(false);
      redraw();
      edit();
    }

    function redraw() {
      const scroll = graph.scrollLeft;
      render(graph, points, { element, select, edit, remember, place, selected });
      graph.scrollLeft = scroll;
      remove.disabled = !points.some(point => point.id === selected);
      undo.disabled = !state.undo.length;
    }

    function setPlacing(value) {
      placing = value;
      graph.classList.toggle('is-placing', value);
      add.setAttribute('aria-pressed', value);
      message.textContent = value ? '그래프에서 새 점을 넣을 위치를 선택하세요.' : '';
    }

    async function reset(defaults) {
      if (!await confirm(defaults ? '곡선을 기본 7단계로 되돌릴까요?' : '점의 높낮이와 사건·메모를 초기화할까요?')) return;
      remember();
      points = defaults
        ? standard.map(title => ({ id: id(), title, level: 0, note: '' }))
        : points.map(point => ({ ...point, level: 0, note: '' }));
      selected = null;
      setPlacing(false);
      redraw();
      edit();
    }

    function libraryModal(title, children) {
      const heading = element('h2', title);
      heading.id = 'blueprint-dialog-title';
      dialog.replaceChildren(heading, ...children);
      if (!dialog.open) dialog.showModal();
    }

    function saveRecords(records) {
      localStorage.setItem(storageKey, JSON.stringify(records));
    }

    function nameField(value) {
      const input = element('input');
      input.type = 'text';
      input.setAttribute('aria-label', '그래프 이름');
      input.value = value;
      return input;
    }

    function saveDialog() {
      setPlacing(false);
      let records;
      try { records = readLibrary(); } catch {
        message.textContent = '저장된 곡선을 읽을 수 없습니다.';
        return;
      }
      const original = records.find(record => record.id === state.savedId);
      const name = nameField(original?.name ?? owner.title?.trim() ?? '');
      const feedback = element('p', '');
      feedback.setAttribute('role', 'status');
      function store(overwrite) {
        const title = name.value.trim();
        if (!title) { feedback.textContent = '그래프 이름을 입력하세요.'; return; }
        try {
          const current = readLibrary();
          const existing = overwrite && current.find(record => record.id === original.id);
          if (overwrite && !existing) { feedback.textContent = '덮어쓸 저장본을 찾을 수 없습니다.'; return; }
          const now = new Date().toISOString();
          const next = { id: existing?.id ?? id(), name: title, points: structuredClone(points),
            createdAt: existing?.createdAt ?? now, updatedAt: now };
          saveRecords(existing ? current.map(record => record.id === existing.id ? next : record) : [...current, next]);
          state.savedId = next.id;
          state.baseline = JSON.stringify(points);
          dialog.close();
          message.textContent = '서사 곡선을 저장했습니다.';
        } catch { feedback.textContent = '서사 곡선을 저장하지 못했습니다.'; }
      }
      libraryModal('서사 곡선 저장', [name, row(button('새 그래프로 저장', () => store(false)),
        ...(original ? [button('덮어쓰기 저장', () => store(true))] : []), button('취소', () => dialog.close())), feedback]);
      name.focus();
    }

    function library() {
      setPlacing(false);
      let records;
      try { records = readLibrary(); } catch {
        message.textContent = '저장된 곡선을 읽을 수 없습니다.';
        return;
      }
      const list = element('div', undefined, 'curve-library-list');
      const feedback = element('p', '');
      feedback.setAttribute('role', 'status');
      function changeRecord(record, change) {
        try {
          const current = readLibrary();
          if (!current.some(entry => entry.id === record.id)) { library(); return; }
          saveRecords(change(current));
          library();
        } catch { feedback.textContent = '저장본을 변경하지 못했습니다.'; }
      }
      for (const record of records) {
        const item = element('section', undefined, 'curve-library-entry');
        const preview = element('div', undefined, 'curve-library-preview');
        render(preview, record.points, { element, mini: true });
        const load = () => {
          remember(undefined, undefined, { savedId: state.savedId, baseline: state.baseline });
          points = structuredClone(record.points);
          selected = null;
          state.savedId = record.id;
          state.baseline = JSON.stringify(points);
          dialog.close();
          redraw();
          edit();
          message.textContent = '서사 곡선을 불러왔습니다.';
        };
        item.append(element('strong', record.name), preview, row(
          button('불러오기', () => {
            if (JSON.stringify(points) === state.baseline) { load(); return; }
            libraryModal('저장하지 않은 곡선 변경사항이 있습니다.', [
              row(button('취소', library), button('불러오기 계속', load))
            ]);
          }),
          button('이름 변경', () => {
            const name = nameField(record.name);
            const rename = button('이름 저장', () => {
              if (!name.value.trim()) { feedback.textContent = '그래프 이름을 입력하세요.'; return; }
              changeRecord(record, current => current.map(entry => entry.id === record.id
                ? { ...entry, name: name.value.trim(), updatedAt: new Date().toISOString() } : entry));
            });
            name.required = true;
            libraryModal('그래프 이름 변경', [name, row(rename, button('취소', library)), feedback]);
            name.focus();
          }),
          button('복제', () => changeRecord(record, current => {
            const now = new Date().toISOString();
            return [...current, { ...structuredClone(current.find(entry => entry.id === record.id)),
              id: id(), name: record.name + ' (복제)', createdAt: now, updatedAt: now }];
          })),
          button('삭제', async () => {
            if (!await confirm('이 서사 곡선 저장본을 삭제할까요?', '삭제')) return;
            changeRecord(record, current => current.filter(entry => entry.id !== record.id));
          })
        ));
        list.append(item);
      }
      if (!records.length) list.append(element('p', '저장된 서사 곡선이 없습니다.'));
      libraryModal('서사 곡선 불러오기', [list, feedback, button('닫기', () => dialog.close())]);
    }

    const remove = action('점 삭제', 'trash', async () => {
      const point = points.find(item => item.id === selected);
      if (!point) return;
      if ((point.title.trim() || point.note.trim() || point.level !== 0) && !await confirm('이 점과 연결된 입력 내용을 삭제할까요?', '삭제')) return;
      remember();
      points = points.filter(item => item.id !== point.id);
      selected = null;
      setPlacing(false);
      redraw();
      edit();
    });
    const add = action('점 추가', 'curvePlus', event => {
      if (event.detail === 0) {
        setPlacing(true);
        place(points.findIndex(point => point.id === selected) + 1 || points.length);
      } else setPlacing(!placing);
    });
    add.setAttribute('aria-pressed', 'false');
    const undo = action('실행 취소', 'curveUndo', () => {
      if (!state.undo.length) return;
      const previous = state.undo.pop();
      points = previous.points;
      if (previous.origin) Object.assign(state, previous.origin);
      selected = null;
      setPlacing(false);
      redraw();
      edit();
    });
    const top = row(action('초기화', 'reset', () => reset(false)),
      action('저장', 'save', saveDialog), action('불러오기', 'archive', library),
      action('기본값', 'layout', () => reset(true)));
    const bottom = row(add, remove, undo);
    top.classList.add('curve-toolbar');
    bottom.classList.add('curve-toolbar', 'curve-toolbar-bottom');
    target.replaceChildren(top, graph, bottom, message);
    redraw();
  }

  return { isValid, pointsFor, render, open };
})();
