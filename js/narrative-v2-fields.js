'use strict';

const narrativeV2Fields = (() => {
  const groups = NARRATIVE_V2_GROUPS.flat();
  const items = new Map(groups.flatMap(group => group.items.map(item => [item.id, item])));
  const refs = {
    A: '발상 후보', B: '극적 재미 공식', C: '대표 전개 패턴',
    D: '추가 창작 유도 질문', F: '작품 사례', G: '관련 창작 원리'
  };
  let research;
  const formulaTextMetrics = document.createElement('canvas').getContext('2d');

  async function load() {
    research ??= await loadNarrativeResearch();
  }

  function restoredCases(id) {
    const original = NARRATIVE_UPGRADE_FORMULAS.formulas[id].cases;
    if (typeof NARRATIVE_WORK_RESTORE === 'undefined') return original;
    const { formulaCases, existingPlacements } = NARRATIVE_WORK_RESTORE;
    const placements = existingPlacements[id];
    return [
      ...original.map(example => placements?.[example.work]
        ? { ...example, item: placements[example.work] } : example),
      ...(formulaCases[id] ?? [])
    ];
  }

  const review = NARRATIVE_SHORT_LONG_REVIEW;
  const reviewedWorks = new Map(Object.entries(review.items).map(([id, item]) => [
    id, new Map([item.base, ...item.additional].flatMap(formula =>
      formula.cases.map(example => [example.work, { formula, example }])))
  ]));
  const normalizeCase = text => text.normalize('NFC').replace(/\s+/g, ' ').trim();

  function replacedCase(formula, example, itemId) {
    const revision = reviewedWorks.get(itemId)?.get(example.work);
    if (!revision) return false;
    if (formula.id === 'base' || [revision.formula.name, revision.example.priorFormula].includes(formula.name)) return true;
    let index = 0;
    const previousText = normalizeCase(formula.sentence.replace(/_{3,}/g, () => example.values[index++]));
    return revision.example.previous?.some(text => normalizeCase(text) === previousText) ?? false;
  }

  function options(item, type) {
    if (type === 'narrative-v3') {
      if (Object.hasOwn(review.prelude, item.id)) return [review.prelude[item.id].base];
      const { base, stages, formulas } = NARRATIVE_UPGRADE_FORMULAS;
      const revised = review.items[item.id];
      const legacy = { ...formulas[base[item.id]], id: 'base', name: '기존 기본 공식' };
      legacy.cases = restoredCases(base[item.id]).filter(example => !replacedCase(legacy, example, item.id));
      const variants = stages[item.stageNumber].map(id => {
        const formula = { ...formulas[id], id };
        formula.cases = restoredCases(id).filter(example => !replacedCase(formula, example, example.item ?? item.id));
        return formula;
      });
      return [revised.base, legacy, ...variants, ...revised.additional];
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
    if (entry.type === 'narrative-v3' && slot?.active === 'base' && !hasAnswer(entry, item.id)) return choices[0];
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
      ? /^(base(?:-revised)?|review-[a-f0-9]{16}|S\d{2}-[FN]\d{2}[AB]?)$/.test(id)
      : /^(base|(?:v2|db)-\d+)$/.test(id));
    return record(value) && Object.entries(value).every(([id, slot]) => {
      const item = items.get(id) ?? (type === 'narrative-v3' && Object.hasOwn(review.prelude, id) ? { id } : undefined);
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
    const choices = options(item, work().type).filter(formula =>
      !upgraded || formula.id !== 'base' || work().formulaEntries?.[item.id]?.answers.base?.some(value => value.trim()));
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
      return entry.formulaEntries[item.id] ??= { active: choices[0].id, answers: {} };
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
      const revisedBase = formula.id === 'base-revised';
      sentence.classList.toggle('has-responsive-hints', revisedBase);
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
          if (!blank.isConnected) return;
          const style = getComputedStyle(blank);
          formulaTextMetrics.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const textWidth = formulaTextMetrics.measureText(blank.value || blank.placeholder || '가나다').width;
          const horizontalInsets = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
            + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
          blank.style.setProperty('--blank-size', Math.ceil(textWidth + horizontalInsets + 2) + 'px');
          if (revisedBase && !blank.value && textWidth) {
            blank.style.setProperty('--hint-scale', parseFloat(style.fontSize) / textWidth);
            blank.style.setProperty('--hint-insets', (horizontalInsets + 7) + 'px');
          }
        }
        blank.addEventListener('input', () => {
          const record = slot();
          record.active = formula.id;
          const values = record.answers[formula.id] ??= Array(parts.length - 1).fill('');
          values[index] = blank.value;
          size();
          drawSavedPicker(visibleChoices[index], formula.id);
          save();
        });
        sentence.append(blank, text);
        requestAnimationFrame(size);
        if (document.fonts.status === 'loading') document.fonts.ready.then(size);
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

  const romanceDawnKey = '원피스 초기 단편';
  const romanceDawnTitle = 'ROMANCE DAWN';
  const workTitle = key => key === romanceDawnKey ? romanceDawnTitle : key;
  const workKey = title => title === romanceDawnTitle ? romanceDawnKey : title;

  const caseCategories = [
    ['전체', 'all.svg'],
    ['모험·도전', 'adventure.webp', '드래곤 길들이기', romanceDawnKey, '샌드랜드', '나루토 1화'],
    ['대결·위기', 'conflict.webp', '캐스트 어웨이', '쇼생크 탈출', '다크 나이트'],
    ['관계·감정', 'relationship.webp', '스케일 아웃', '몬스터 주식회사', '엘리멘탈'],
    ['일상·소동', 'everyday.webp', '안경소녀의 운명', '나 홀로 집에', '스파이 패밀리 12화'],
    ['추리·미스터리', 'mystery.webp', '데스노트 a키라', '데스노트 연재 전 단편', '인비저블 게스트'],
    ['공포·긴장', 'horror.webp', '미노타우로스의 접시', '식스 센스', '정년퇴식', '이웃사람']
  ];
  const caseViewKey = 'narrative-blueprint-case-view';
  let lastCaseView = 'formula';
  try {
    if (localStorage.getItem(caseViewKey) === 'work') lastCaseView = 'work';
  } catch {}

  function renderUpgradeReferences(target, item, { element, button, openWork, renderPreludeReferences }) {
    const usage = enableBlueprintReferenceCard(element('details', undefined, 'blueprint-principle blueprint-formula-usage-panel'));
    const content = element('div', undefined, 'blueprint-principle-content blueprint-formula-usage');
    const viewSwitch = element('div', undefined, 'blueprint-case-view-switch');
    viewSwitch.setAttribute('role', 'group');
    viewSwitch.setAttribute('aria-label', '사례 나열 방식');
    const categories = element('div', undefined, 'blueprint-case-categories');
    categories.setAttribute('role', 'group');
    categories.setAttribute('aria-label', '작품 대표 분류');
    const examples = element('div', undefined, 'blueprint-formula-cases');
    content.append(examples, categories);
    usage.append(element('summary', '공식 활용 사례'), viewSwitch, content);

    const seen = new Set();
    const cases = options(item, 'narrative-v3').flatMap(formula => formula.cases.flatMap(example => {
      const key = JSON.stringify([formula.id, example.work, example.values]);
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ formula, example }];
    }));
    const buckets = caseCategories.map(([label, asset, ...works], index) => ({
      label, asset, cases: index === 0 ? cases : cases.filter(({ example }) => example.genre === label || works.includes(example.work))
    }));
    let activeCategory = 0;
    let mode = lastCaseView;
    const modes = [['formula', '공식별'], ['work', '작품별']];
    const viewControls = modes.map(([key, label]) => button(label, () => {
      mode = lastCaseView = key;
      try { localStorage.setItem(caseViewKey, key); } catch {}
      draw();
    }));
    viewSwitch.append(...viewControls);
    const categoryControls = buckets.map(({ label, asset, cases }, index) => {
      const control = button('', () => {
        activeCategory = activeCategory === index ? null : index;
        draw();
      });
      const icon = element('span', undefined, 'blueprint-case-category-icon');
      icon.setAttribute('aria-hidden', 'true');
      const image = new URL('images/core/blueprint/genres/' + asset, document.baseURI);
      icon.style.setProperty('--case-category-icon', 'url("' + image.href + '")');
      control.append(icon, element('span', label, 'blueprint-case-category-label'));
      control.disabled = index !== 0 && !cases.length;
      return control;
    });
    categories.append(...categoryControls);

    let press;
    examples.addEventListener('pointerdown', event => {
      press = { x: event.clientX, y: event.clientY, cancelled: false };
    });
    examples.addEventListener('pointermove', event => {
      if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) press.cancelled = true;
    });
    examples.addEventListener('pointercancel', () => { if (press) press.cancelled = true; });

    function draw() {
      viewControls.forEach((control, index) => control.setAttribute('aria-pressed', modes[index][0] === mode));
      categoryControls.forEach((control, index) => control.setAttribute('aria-pressed', index === activeCategory));
      examples.hidden = activeCategory === null;
      if (examples.hidden) return;

      const groups = new Map();
      for (const { formula, example } of buckets[activeCategory].cases) {
        const byWork = mode === 'work';
        const key = byWork ? example.work : formula.id;
        if (!groups.has(key)) {
          const group = element('section', undefined, 'blueprint-formula-case-group');
          group.append(element('h5', byWork ? workTitle(example.work) : formula.name, byWork ? 'blueprint-formula-case-work-heading' : undefined));
          groups.set(key, group);
        }
        const card = button('', event => {
          if (!event.detail || !press?.cancelled) openWork(example.work, example.item ?? item.id, card);
        }, 'blueprint-formula-case');
        card.setAttribute('aria-haspopup', 'dialog');
        card.append(exampleSentence(formula.sentence, example.values, element),
          element('span', '— ' + (byWork ? formula.name : workTitle(example.work)),
            byWork ? 'blueprint-formula-case-formula' : 'blueprint-formula-case-work'));
        if (example.note) card.append(element('span', '해석 안내 · ' + example.note, 'blueprint-case-interpretation'));
        groups.get(key).append(card);
      }
      examples.replaceChildren(...(groups.size ? groups.values() : [element('p', '공개된 활용 사례가 없습니다.')]));
    }

    const more = enableBlueprintReferenceCard(element('details', undefined, 'blueprint-principle'));
    const references = element('div', undefined, 'blueprint-principle-content');
    if (renderPreludeReferences) renderPreludeReferences(references);
    else renderReferences(references, item, element);
    more.append(element('summary', '예시 더보기'), references);
    target.append(usage, more);

    return () => {
      usage.open = true;
      mode = lastCaseView;
      activeCategory = 0;
      draw();
    };
  }

  function exampleSentence(template, values, element) {
    const parts = template.split(/_{3,}/);
    const sentence = element('span', parts[0], 'blueprint-formula-sentence');
    values.forEach((value, index) => sentence.append(element('strong', value), parts[index + 1]));
    return sentence;
  }

  function workExamples(work) {
    const byItem = new Map();
    const byStage = new Map();
    const reviewedItems = new Set();

    for (const group of groups) {
      const shared = new Map();
      for (const item of group.items) {
        const entries = [];
        byItem.set(item.id, entries);
        const revision = reviewedWorks.get(item.id).get(work);
        if (revision) reviewedItems.add(item.id);
        for (const formula of options(item, 'narrative-v3')) {
          for (const example of formula.cases) {
            if (example.work !== work || (example.item && example.item !== item.id)) continue;
            const entry = { ...example, name: formula.name, sentence: formula.sentence,
              additional: !['base', 'base-revised'].includes(formula.id) };
            // Older stage-wide examples have no confirmed item placement.
            if (!example.item && /^S/.test(formula.id)) {
              shared.set(JSON.stringify([formula.id, example.values]), entry);
            } else {
              entries.push(entry);
            }
          }
        }
      }
      byStage.set(group.number, [...shared.values()]);
    }
    const prelude = new Map();
    for (const [id, { base }] of Object.entries(review.prelude)) {
      const example = base.cases.find(entry => entry.work === work);
      if (example) prelude.set(id, { ...example, sentence: base.sentence });
    }
    return { items: byItem, stages: byStage, reviewedItems, prelude };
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
  return { review, workKey, workTitle, load, valid, hasAnswer, writtenText, renderFormula, renderReferences, renderUpgradeReferences, exampleSentence, workExamples };
})();
