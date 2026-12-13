'use strict';

const loadNarrativeResearch = (() => {
  let pending;
  async function read(filename) {
    const response = await fetch('docs/narrative-research/' + filename);
    if (!response.ok) throw new Error('연구 자료를 불러올 수 없습니다.');
    return (await response.text()).replaceAll('갸루와 안경소녀', '안경소녀의 운명');
  }
  return () => pending ??= Promise.all([read('01-creative-data.md'), read('18-stage-blueprint-v1.md')])
    .then(([research, blueprint]) => ({
      ...parseNarrativeResearch(research), ...parseNarrativeBlueprint(blueprint)
    }))
    .catch(error => { pending = undefined; throw error; });
})();

function parseNarrativeResearch(source) {
  function sections(text, heading) {
    return text.split(heading).slice(1).reduce((entries, part, index, parts) => {
      if (index % 2 === 0) entries.push({ title: part, text: parts[index + 1].trim() });
      return entries;
    }, []);
  }

  const [stageSource, formulaSource, additions, compassSource] = sections(source,
    /^# (18단계 서사 구조 — 창작용 데이터 정예화 DB|창작 설계 공식 — 독립 발상 DB|추가 공식 후보 — 작품별 발상 카드|빠른 발상 지원)\s*$/gm);
  const stages = sections(stageSource.text.split(/^# 수록 원문:/m)[0], /^## (\d{2}\. .+)$/gm)
    .map(({ title, text }) => ({
      number: title.slice(0, 2),
      name: title.slice(4),
      core: text.split(/^### /m)[0].trim(),
      sections: sections(text, /^### (.+)$/gm)
    }));

  const groups = sections(formulaSource.text, /^## (.+)$/gm);
  function readFormulas(text, metadata) {
    return [...text.matchAll(/^- (.+)$/gm)].map(([, line]) => {
      const separator = line.indexOf(':');
      const name = line.slice(0, separator).replaceAll('**', '');
      const fullText = line.slice(separator + 1).replace(/^\*\*/, '').trim();
      // Extra examples append research notes after the final fill-in sentence.
      const lastBlank = fullText.lastIndexOf('_');
      const end = lastBlank < 0 ? -1 : fullText.slice(lastBlank).search(/[.?!](?=\s|$)/);
      const boundary = metadata.group === 'additional' && end >= 0 ? lastBlank + end + 1 : fullText.length;
      return { ...metadata, name, sentence: fullText.slice(0, boundary), note: fullText.slice(boundary).trim() };
    });
  }

  const existing = groups.flatMap(({ title, text }, index) =>
    sections(text, /^### (\d{2}\. .+)$/gm).flatMap(stage =>
      readFormulas(stage.text, {
        group: index === 0 ? 'representative' : 'early',
        source: title,
        stages: [stage.title.slice(0, 2)]
      })));
  const additional = sections(additions.text, /^## (.+)$/gm).flatMap(({ title, text }) =>
    readFormulas(text, { group: 'additional', source: title }).map(formula => {
      const context = formula.name + ' ' + formula.note;
      const links = [...context.matchAll(/\b[RC](\d{2})-\d{2}\b/g)].map(match => match[1]);
      const related = existing.filter(entry => context.includes(entry.name)).flatMap(entry => entry.stages);
      return { ...formula, stages: [...new Set([...links, ...related])] };
    }));

  const compass = sections(compassSource.text, /^## (.+)$/gm);
  const [starts, engines] = compass[0].text.split(/\n\n(?=전개 동력 후보:)/);
  return {
    stages, formulas: [...existing, ...additional],
    compass: [
      { title: '창작 출발점', text: starts },
      { title: '전개 동력', text: engines },
      { title: '창작 절차', text: compass[3].text },
      { title: '장르별 창작 구조', text: compass[2].text },
      { title: '사건·정보·감정의 설계 관점', text: compass[1].text }
    ]
  };
}

function parseNarrativeBlueprint(source) {
  const list = text => [...(text ?? '').matchAll(/^- (.+)$/gm)].map(match => match[1].trim());
  const parts = source.split(/^## (\d{2})\. .+$/gm).slice(1);
  const writing = {};
  for (let index = 0; index < parts.length; index += 2) {
    const [number, content] = parts.slice(index, index + 2);
    const [spec, questions, formulas] = content.split(/^### [DE]\. .+$/gm);
    const items = [...spec.matchAll(/^\| (S\d{2}-\d{2}) \| (.*?) \| (.*?) \| (.*?) \|$/gm)]
      .map(([, id, title, question, output]) => ({ id, title, question, output }));
    writing[number] = {
      items,
      questions: list(questions),
      formulas: list(formulas?.split(/^## /m)[0]).map(line => {
        const separator = line.indexOf(':');
        return { name: line.slice(0, separator).replaceAll('**', ''),
          parts: line.slice(separator + 1).replace(/^\*\*/, '').trim().split(/_{3,}/) };
      }),
      prior: spec.match(/^\*\*참조할 앞선 답변:\*\* (.*)$/m)?.[1] ?? ''
    };
  }
  return { writing, review: list(source.split(/^## 최종 검토$/m)[1]?.split(/^## /m)[0]) };
}
