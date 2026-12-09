'use strict';

const narrativeCurve = (() => {
  const levels = ['강한 긍정', '긍정', '일반·중립', '부정', '강한 부정'];
  const neutral = { position: .5, level: 0, note: '' };
  const svgNS = 'http://www.w3.org/2000/svg';
  const chartWidth = 1000;

  function isValid(value, stageIds) {
    return value && Object.getPrototypeOf(value) === Object.prototype &&
      Object.entries(value).every(([id, point]) =>
        stageIds.has(id) && point && Number.isFinite(point.position) &&
        point.position > 0 && point.position < 1 && Number.isInteger(point.level) &&
        Math.abs(point.level) <= 2 && typeof point.note === 'string');
  }

  function bands(stages) {
    const total = stages.reduce((sum, stage) => sum + stage.count, 0);
    let cursor = 0;
    return stages.filter(stage => !total || stage.count > 0).map(stage => {
      const width = (total ? stage.count / total : 1 / stages.length) * chartWidth;
      const band = { ...stage, start: cursor, width };
      cursor += width;
      return band;
    });
  }

  function svgNode(tag, attrs) {
    const node = document.createElementNS(svgNS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  }

  function render(target, stages, values, { element, mini, save, updateMini }) {
    const layout = bands(stages);
    const height = mini ? 100 : 260;
    const top = mini ? 25 : 60;
    const bottom = mini ? 80 : 208;
    const yAt = level => top + (2 - level) * (bottom - top) / 4;
    const graph = element('div', undefined, mini ? 'narrative-curve-chart is-mini' : 'narrative-curve-chart');
    if (!mini && layout.length) {
      const minWidth = Math.min(...layout.map(band => band.width));
      graph.style.minWidth = Math.min(6400, Math.ceil(chartWidth * 74 / minWidth + 72)) + 'px';
    }
    const plot = element('div', undefined, 'narrative-curve-plot');
    const svg = svgNode('svg', { viewBox: `0 0 ${chartWidth} ${height}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    const line = svgNode('path', { class: 'narrative-curve-line', 'vector-effect': 'non-scaling-stroke' });
    const cells = layout.map((band, index) => {
      svg.append(svgNode('rect', { x: band.start, y: 0, width: band.width, height, class: index % 2 ? 'is-stripe' : 'is-band' }));
      svg.append(svgNode('line', { x1: band.start, x2: band.start, y1: 0, y2: height, class: 'narrative-curve-band' }));
      const stageLabel = element('span', band.title, 'narrative-curve-stage');
      stageLabel.title = band.title;
      stageLabel.style.left = band.start / 10 + '%';
      stageLabel.style.width = band.width / 10 + '%';
      plot.append(stageLabel);
      const saved = Object.hasOwn(values, band.id) ? values[band.id] : neutral;
      const point = { ...saved, x: band.start + band.width * saved.position };
      return { band, point };
    });
    for (let level = 2; level >= -2; level--) {
      const y = yAt(level);
      svg.append(svgNode('line', { x1: 0, x2: chartWidth, y1: y, y2: y, class: 'narrative-curve-guide' }));
      if (!mini) {
        const label = element('span', undefined, 'narrative-curve-level');
        label.append(element('span', (level > 0 ? '+' : '') + level), element('small', levels[2 - level]));
        label.style.top = y / height * 100 + '%';
        graph.append(label);
      }
    }
    svg.append(line);
    plot.prepend(svg);
    graph.append(plot);
    target.replaceChildren(graph);

    function drawLine() {
      let path = '';
      cells.forEach(({ point }, index) => {
        const y = yAt(point.level);
        const previous = cells[index - 1]?.point;
        if (!previous) path = `M ${point.x} ${y}`;
        else {
          const middle = (point.x + previous.x) / 2;
          path += ` C ${middle} ${yAt(previous.level)}, ${middle} ${y}, ${point.x} ${y}`;
        }
      });
      line.setAttribute('d', path);
    }

    for (const { band, point } of cells) {
      const mark = element('div', undefined, 'narrative-curve-mark');
      mark.style.left = point.x / 10 + '%';
      mark.style.setProperty('--curve-note-width', Math.min(band.width / 10, 24) + 'cqw');
      const dot = element(mini ? 'span' : 'button', undefined, 'narrative-curve-point');
      const note = element(mini ? 'span' : 'input', mini ? point.note : undefined, 'narrative-curve-note');
      note.title = point.note;
      mark.append(note, dot);
      plot.append(mark);
      const reposition = () => { mark.style.top = yAt(point.level) / height * 100 + '%'; };
      reposition();
      if (mini) continue;

      note.type = 'text';
      note.value = point.note;
      note.placeholder = '사건·메모';
      note.setAttribute('aria-label', band.title + ' 사건·메모');
      dot.type = 'button';
      dot.setAttribute('role', 'slider');
      dot.setAttribute('aria-label', band.title + ' 높낮이');
      dot.setAttribute('aria-orientation', 'vertical');
      dot.setAttribute('aria-valuemin', '-2');
      dot.setAttribute('aria-valuemax', '2');
      const announce = () => {
        dot.setAttribute('aria-valuenow', point.level);
        dot.setAttribute('aria-valuetext', levels[2 - point.level]);
      };
      announce();
      const persist = () => {
        save(band.id, { position: point.position, level: point.level, note: point.note });
        updateMini();
      };
      note.addEventListener('input', () => {
        point.note = note.value;
        note.title = note.value;
        persist();
      });
      let gesture;
      dot.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0) return;
        const rect = plot.getBoundingClientRect();
        gesture = { id: event.pointerId, y: event.clientY, level: point.level, scale: 4 * height / ((bottom - top) * rect.height) };
        dot.setPointerCapture(event.pointerId);
      });
      dot.addEventListener('pointermove', event => {
        if (gesture?.id !== event.pointerId) return;
        point.level = Math.max(-2, Math.min(2, gesture.level - (event.clientY - gesture.y) * gesture.scale));
        reposition();
        drawLine();
        updateMini({ ...values, [band.id]: point });
      });
      function finish(event, cancelled = false) {
        if (gesture?.id !== event.pointerId) return;
        const previous = gesture.level;
        point.level = cancelled ? previous : Math.round(point.level) || 0;
        gesture = null;
        announce();
        reposition();
        drawLine();
        if (previous !== point.level) persist();
        else updateMini();

      }
      dot.addEventListener('pointerup', finish);
      dot.addEventListener('pointercancel', event => finish(event, true));
      dot.addEventListener('lostpointercapture', event => finish(event, true));
      dot.addEventListener('keydown', event => {
        const next = { ArrowUp: point.level + 1, ArrowDown: point.level - 1, Home: -2, End: 2 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        point.level = Math.max(-2, Math.min(2, next));
        announce();
        reposition();
        drawLine();
        persist();
      });
    }
    drawLine();
  }

  return { isValid, render };
})();
