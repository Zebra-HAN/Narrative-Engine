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

  function options(item, type) {
    if (type === 'narrative-v3') {
      const { base, stages, formulas } = NARRATIVE_UPGRADE_FORMULAS;
      return [
        { ...formulas[base[item.id]], id: 'base', name: '기본 공식' },
        ...stages[item.stageNumber].map(id => ({ ...formulas[id], id }))
      ];
    }
    const group = groups.find(group => group.number === item.stageNumber);
    return [
      { id: 'base', name: '기본 공식', sentence: item.formula },
      ...group.formulas.map((formula, index) => ({ ...formula, id: 'v2-' + index })),
      ...(research?.formulas ?? []).flatMap((formula, index) => formula.stages.includes(group.number) && /_{3,}/.test(formula.sentence)
        ? [{ ...formula, id: 'db-' + index }] : [])
    ];
  }

  function pickerOptions(choices) {
    const unique = new Map();
    const normalize = text => text.normalize('NFC').trim().replace(/\s+/g, ' ').replace(/_{3,}/g, '___');
    for (const formula of choices.slice(1)) {
      const key = JSON.stringify([normalize(formula.name), normalize(formula.sentence)]);
      if (!unique.has(key)) unique.set(key, []);
      unique.get(key).push(formula);
    }
    return [[choices[0]], ...unique.values()];
  }

  function current(entry, item, choices = options(item, entry.type)) {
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

  function valid(value, type) {
    const record = value => value && Object.getPrototypeOf(value) === Object.prototype;
    const key = id => typeof id === 'string' && (type === 'narrative-v3'
      ? /^(base|S\d{2}-[FN]\d{2}[AB]?)$/.test(id)
      : /^(base|(?:v2|db)-\d+)$/.test(id));
    return record(value) && Object.entries(value).every(([id, slot]) => {
      const item = items.get(id);
      if (!item || !record(slot) || !key(slot.active) || !record(slot.answers)) return false;
      const choices = options(item, type);
      const known = id => choices.find(choice => choice.id === id);
      const available = id => known(id) || (type !== 'narrative-v3' && !research && id.startsWith('db-'));
      return available(slot.active) && Object.entries(slot.answers).every(([id, parts]) => {
        const choice = key(id) && available(id);
        return choice && Array.isArray(parts) && parts.every(part => typeof part === 'string') &&
          (!choice.sentence || parts.length === choice.sentence.match(/_{3,}/g).length);
      });
    });
  }

  function renderFormula(work, item, { element, button, icon, save }) {
    const upgraded = work().type === 'narrative-v3';
    const choices = options(item, work().type);
    const panel = element('div', undefined, 'blueprint-v2-formula');
    const picker = element('select', undefined, 'blueprint-v2-picker');
    picker.setAttribute('aria-label', item.title + ' 공식 선택');
    const visibleChoices = pickerOptions(choices);
    const group = element('optgroup');
    group.label = '창작 설계 공식';
    visibleChoices.forEach(([formula], index) => {
      const option = element('option', formula.name);
      option.value = formula.id;
      option.title = formula.sentence;
      (index === 0 ? picker : group).append(option);
    });
    if (group.hasChildNodes()) picker.append(group);

    const savedPicker = element('select', undefined, 'blueprint-v2-picker');
    savedPicker.setAttribute('aria-label', item.title + ' 기존 입력본 선택');
    savedPicker.hidden = true;
    const sentence = element('div', undefined, 'narrative-inline-formula');
    const controls = element('div', undefined, 'blueprint-v2-formula-controls');
    const arrows = element('div', undefined, 'blueprint-v2-formula-arrows');
    function arrow(direction, label, offset) {
      const control = button('', () => {
        const target = visibleChoices[picker.selectedIndex + offset];
        if (target) chooseGroup(target);
      });
      control.setAttribute('aria-label', item.title + ' ' + label);
      control.append(icon(direction));
      return control;
    }
    const previous = arrow('left', '이전 공식', -1);
    const next = arrow('right', '다음 공식', 1);
    arrows.append(previous, next);
    controls.append(picker, arrows);
    panel.append(controls, savedPicker, sentence);

    function slot() {
      const entry = work();
      entry.formulaEntries ??= {};
      return entry.formulaEntries[item.id] ??= { active: 'base', answers: {} };
    }

    function draw() {
      const entry = work();
      const formula = current(entry, item, choices);
      const index = visibleChoices.findIndex(group => group.includes(formula));
      picker.selectedIndex = index;
      previous.disabled = index === 0;
      next.disabled = index === visibleChoices.length - 1;
      drawSavedPicker(visibleChoices[index], formula.id);
      const parts = formula.sentence.split(/_{3,}/);
      sentence.replaceChildren(parts[0]);
      parts.slice(1).forEach((text, index) => {
        const blank = element('input', undefined, 'narrative-formula-blank');
        blank.type = 'text';
        blank.value = entry.formulaEntries?.[item.id]?.answers[formula.id]?.[index] ?? '';
        if (upgraded) {
          blank.classList.add('narrative-formula-hint');
          blank.placeholder = formula.hints[index];
        }
        blank.setAttribute('aria-label', item.title + ' 공식 빈칸 ' + (index + 1));
        function size() {
          const chars = Array.from(blank.value || blank.placeholder).reduce((length, char) => length + (char.charCodeAt(0) > 127 ? 1.7 : 1), 0);
          blank.style.setProperty('--blank-size', Math.min(48, Math.max(8, Math.ceil(chars + 3))) + 'ch');
        }
        blank.addEventListener('input', () => {
          const values = slot().answers[formula.id] ??= Array(parts.length - 1).fill('');
          values[index] = blank.value;
          size();
          drawSavedPicker(visibleChoices[index], formula.id);
          save();
        });
        size();
        sentence.append(blank, text);
      });
    }

    function savedVariants(group) {
      const answers = work().formulaEntries?.[item.id]?.answers;
      return group.filter(({ id }) => answers?.[id]?.some(value => value.trim()));
    }

    // Legacy duplicates can each have answers. Keep the original IDs and let
    // users recover either input set without duplicating the formula option.
    function drawSavedPicker(group, active) {
      const saved = savedVariants(group);
      savedPicker.hidden = !saved.some(({ id }) => id !== active);
      if (savedPicker.hidden) return;
      savedPicker.replaceChildren(...group
        .filter(formula => formula.id === active || saved.includes(formula))
        .map(formula => {
          const option = element('option', '기존 입력본 ' + (group.indexOf(formula) + 1));
          const { id } = formula;
          option.value = id;
          return option;
        }));
      savedPicker.value = active;
    }

    function chooseGroup(group) {
      const active = work().formulaEntries?.[item.id]?.active;
      const selected = group.find(({ id }) => id === active) ?? savedVariants(group)[0] ?? group[0];
      choose(selected.id);
    }

    function choose(id) {
      slot().active = id;
      draw();
      save();
    }
    picker.addEventListener('change', () => chooseGroup(visibleChoices[picker.selectedIndex]));
    savedPicker.addEventListener('change', () => choose(savedPicker.value));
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

  function renderUpgradeReferences(target, item, { element, button }) {
    const usage = enableBlueprintReferenceCard(element('details', undefined, 'blueprint-principle'));
    const content = element('div', undefined, 'blueprint-principle-content blueprint-formula-usage');
    const genres = element('div', undefined, 'blueprint-row');
    genres.setAttribute('role', 'group');
    genres.setAttribute('aria-label', '작품 장르');
    const examples = element('div', undefined, 'blueprint-formula-cases');
    content.append(genres, examples);
    usage.append(element('summary', '공식 활용 사례'), content);

    const formulas = options(item, 'narrative-v3').filter(formula => formula.cases.length);
    const all = '';
    const choices = [all, ...new Set(formulas.flatMap(formula => formula.cases.map(example => example.genre)))];
    let activeGenre = null;
    const controls = choices.map(genre => button(genre || '전체', () => {
      select(activeGenre === genre ? null : genre);
    }));
    genres.append(...controls);

    function select(genre) {
      activeGenre = genre;
      controls.forEach((control, index) => control.setAttribute('aria-pressed', choices[index] === genre));
      examples.hidden = genre === null;
      if (genre === null) return;
      const groups = [];
      for (const formula of formulas) {
        const cases = formula.cases.filter(example => genre === all || example.genre === genre);
        if (!cases.length) continue;
        const group = element('section', undefined, 'blueprint-formula-case-group');
        group.append(element('h5', formula.name));
        const pieces = formula.sentence.split(/_{3,}/);
        for (const example of cases) {
          const card = element('div', undefined, 'blueprint-formula-case');
          const sentence = element('p', pieces[0]);
          example.values.forEach((value, index) => {
            sentence.append(element('strong', value), pieces[index + 1]);
          });
          card.append(sentence, element('p', '— ' + example.work, 'blueprint-formula-case-work'));
          group.append(card);
        }
        groups.push(group);
      }
      examples.replaceChildren(...(groups.length ? groups : [element('p', '공개된 활용 사례가 없습니다.')]));
    }

    const more = enableBlueprintReferenceCard(element('details', undefined, 'blueprint-principle'));
    const references = element('div', undefined, 'blueprint-principle-content');
    renderReferences(references, item, element);
    more.append(element('summary', '예시 더보기'), references);
    target.append(usage, more);

    return () => {
      usage.open = true;
      select(all);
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
  return { load, valid, hasAnswer, writtenText, renderFormula, renderReferences, renderUpgradeReferences };
})();
