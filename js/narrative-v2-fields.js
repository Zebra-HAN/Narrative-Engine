'use strict';

const narrativeV2Fields = (() => {
  const groups = NARRATIVE_V2_GROUPS.flat();
  const items = new Map(groups.flatMap(group => group.items.map(item => [item.id, item])));
  const refs = {
    A: '발상 후보', B: '극적 재미 공식', C: '대표 전개 패턴',
    D: '추가 창작 유도 질문', F: '작품 사례', G: '관련 창작 원리'
  };
  let research;

  async function load() {
    research ??= await loadNarrativeResearch();
  }

  function options(item) {
    const group = groups.find(group => group.number === item.stageNumber);
    return [
      { id: 'base', name: '기본 공식', sentence: item.formula },
      ...group.formulas.map((formula, index) => ({ ...formula, id: 'v2-' + index, label: '단계 공통 공식' })),
      ...(research?.formulas ?? []).flatMap((formula, index) => formula.stages.includes(group.number) && /_{3,}/.test(formula.sentence)
        ? [{ ...formula, id: 'db-' + index, label: formula.group === 'additional' ? '추가 연구 후보' : '실전 데이터 DB' }] : [])
    ];
  }

  function current(entry, item, choices = options(item)) {
    const slot = entry.formulaEntries?.[item.id];
    return choices.find(option => option.id === slot?.active) ?? choices[0];
  }

  function hasAnswer(entry, id) {
    const slot = entry.formulaEntries?.[id];
    return !!slot?.answers?.[slot.active]?.some(value => value.trim());
  }

  function writtenText(entry, item, free) {
    if (!item.formula || !hasAnswer(entry, item.id)) return free;
    const formula = current(entry, item);
    const answers = entry.formulaEntries[item.id].answers[formula.id];
    if (!answers) return free;
    let index = 0;
    const sentence = formula.sentence.replace(/_{3,}/g, () => answers[index++]?.trim() || '___');
    return [sentence, free].filter(value => value.trim()).join('\n\n');
  }

  function valid(value) {
    const record = value => value && Object.getPrototypeOf(value) === Object.prototype;
    const key = id => typeof id === 'string' && /^(base|(?:v2|db)-\d+)$/.test(id);
    return record(value) && Object.entries(value).every(([id, slot]) => {
      const item = items.get(id);
      if (!item || !record(slot) || !key(slot.active) || !record(slot.answers)) return false;
      const choices = options(item);
      const known = id => choices.find(choice => choice.id === id);
      const available = id => known(id) || (!research && id.startsWith('db-'));
      return available(slot.active) && Object.entries(slot.answers).every(([id, parts]) => {
        const choice = key(id) && available(id);
        return choice && Array.isArray(parts) && parts.every(part => typeof part === 'string') &&
          (!choice.sentence || parts.length === choice.sentence.match(/_{3,}/g).length);
      });
    });
  }

  function renderFormula(work, item, { element, button, icon, save }) {
    const choices = options(item);
    const panel = element('div', undefined, 'blueprint-v2-formula');
    const picker = element('select', undefined, 'blueprint-v2-picker');
    picker.setAttribute('aria-label', item.title + ' 공식 선택');
    const groups = new Map();
    for (const formula of choices) {
      const option = element('option', formula.name);
      option.value = formula.id;
      option.title = formula.sentence;
      if (!formula.label) picker.append(option);
      else {
        if (!groups.has(formula.label)) {
          const group = element('optgroup');
          group.label = formula.label;
          groups.set(formula.label, group);
          picker.append(group);
        }
        groups.get(formula.label).append(option);
      }
    }
    const sentence = element('div', undefined, 'narrative-inline-formula');
    const controls = element('div', undefined, 'blueprint-v2-formula-controls');
    const arrows = element('div', undefined, 'blueprint-v2-formula-arrows');
    function arrow(direction, label, offset) {
      const control = button('', () => {
        const index = choices.findIndex(formula => formula.id === picker.value);
        const target = choices[index + offset];
        if (target) choose(target.id);
      });
      control.setAttribute('aria-label', item.title + ' ' + label);
      control.append(icon(direction));
      return control;
    }
    const previous = arrow('left', '이전 공식', -1);
    const next = arrow('right', '다음 공식', 1);
    arrows.append(previous, next);
    controls.append(picker, arrows);
    panel.append(controls, sentence);

    function slot() {
      const entry = work();
      entry.formulaEntries ??= {};
      return entry.formulaEntries[item.id] ??= { active: 'base', answers: {} };
    }

    function draw() {
      const entry = work();
      const formula = current(entry, item, choices);
      picker.value = formula.id;
      const index = choices.indexOf(formula);
      previous.disabled = index === 0;
      next.disabled = index === choices.length - 1;
      const parts = formula.sentence.split(/_{3,}/);
      sentence.replaceChildren(parts[0]);
      parts.slice(1).forEach((text, index) => {
        const blank = element('input', undefined, 'narrative-formula-blank');
        blank.type = 'text';
        blank.value = entry.formulaEntries?.[item.id]?.answers[formula.id]?.[index] ?? '';
        blank.setAttribute('aria-label', item.title + ' 공식 빈칸 ' + (index + 1));
        function size() {
          const chars = Array.from(blank.value).reduce((length, char) => length + (char.charCodeAt(0) > 127 ? 1.7 : 1), 0);
          blank.style.setProperty('--blank-size', Math.min(48, Math.max(8, Math.ceil(chars + 3))) + 'ch');
        }
        blank.addEventListener('input', () => {
          const values = slot().answers[formula.id] ??= Array(parts.length - 1).fill('');
          values[index] = blank.value;
          size();
          save();
        });
        size();
        sentence.append(blank, text);
      });
    }

    function choose(id) {
      slot().active = id;
      draw();
      save();
    }
    picker.addEventListener('change', () => choose(picker.value));
    draw();
    return {
      panel,
      reset() {
        const entry = work();
        if (entry.formulaEntries) delete entry.formulaEntries[item.id];
        draw();
      }
    };
  }

  function renderReferences(target, item, element) {
    const stage = research?.stages.find(stage => stage.number === item.stageNumber);
    if (!stage) return;
    for (const section of stage.sections) {
      const title = refs[section.title[0]];
      if (!title) continue;
      const details = element('details', undefined, 'blueprint-principle');
      const label = section.title[0] === 'G' ? title + ' · 핵심 연구 발견' : title;
      const content = element('div', undefined, 'blueprint-research-content');
      appendNarrativeMarkdown(content, section.text, element);
      details.append(element('summary', label), content);
      target.append(enableBlueprintReferenceCard(details));
    }
  }
  return { load, valid, hasAnswer, writtenText, renderFormula, renderReferences };
})();
