'use strict';

const FUN_DESIGN = (() => {
  const methodNotes = [
    ['layers', '서로 다른 소재의 기능이나 관습을 한 상황에서 맞물리게 한다.',
      '두 소재가 함께 있을 때 행동과 해결책이 달라진다.',
      '익숙한 상황에 다른 분야의 규칙 하나를 옮기고, 인물이 그 규칙을 써야 하는 장면을 만든다.',
      '소재의 이름이나 외형만 붙이면 차이가 장면에 드러나지 않는다.'],
    ['cycle', '맡는 역할이나 서로를 대하는 관계를 뒤집거나 바꾼다.',
      '누가 임무를 맡는지, 두 존재가 어떤 관계를 맺는지에 따라 선택이 달라진다.',
      '뜻밖의 인물에게 익숙한 역할을 주거나, 적대하던 두 존재가 협력해야 하는 장면을 만든다.',
      '역할의 불일치와 관계의 변화는 각각 살핀다. 반전된 명칭만 제시하고 행동은 그대로 두지 않는다.'],
    ['eye', '다른 존재의 시선이나 다른 평가 기준으로 익숙한 사건을 본다.',
      '관점에 따라 눈에 들어오는 사실과 그 의미가 달라진다.',
      '같은 사건을 주인공, 주변 인물, 당사자가 아닌 존재의 입장에서 다시 보고 장면에 남길 정보를 고른다.',
      '시점만 바꾸고 새로운 발견이나 의미가 생기지 않는지 점검한다.'],
    ['sliders', '당연한 조건을 추가하거나 제거하거나 바꾼다.',
      '조건의 변화가 가능한 행동과 그 결과를 바꾼다.',
      '규칙 하나를 바꾼 뒤 그 규칙으로 가능한 시도, 불가능해진 행동, 대가가 드러나는 장면을 만든다.',
      '규칙 설명만 늘리지 않는다. 제약의 효과는 맥락에 따라 달라진다.[10]'],
    ['scales', '동시에 충족하기 어려운 중요한 가치를 한 선택에 건다.',
      '무엇을 택하든 놓치는 가치가 있을 때 선택의 의미가 드러난다.',
      '각 가치가 구체적으로 누구의 삶에 중요한지 보여 주고, 둘 다 지키기 어려운 장면을 만든다.',
      '한쪽을 쉽게 악으로 몰면 선택이 얕아질 수 있다. 모든 작품에 갈등을 강제하지 않는다.'],
    ['gem', '보이지 않는 감정이나 관계를 이미지·사물·현상으로 바꾼다.',
      '감정을 설명하는 대신 구체적인 대상의 변화로 체험하게 한다.',
      '표현할 감정을 정하고 그 감정 때문에 변하거나 사라지는 사물을 인물의 행동에 연결한다.',
      '상징을 설명하는 데 그치지 말고 이미지나 행동만으로 의미를 느낄 수 있는지 살핀다.'],
    ['sunrise', '지나치기 쉬운 일상에서 새로운 감각이나 의미를 발견한다.',
      '세밀한 관찰과 반복 속 작은 차이가 경험을 만든다.',
      '반복되는 일과에서 빛·음악·몸짓·교류 중 한 가지를 관찰하고 같은 구도 안의 변화를 보여 준다.',
      '큰 갈등이나 반전을 억지로 덧붙이지 않는다. 장면 자체가 주는 감각과 변화에 집중한다.']
  ];

  // Definitions and checks are working paraphrases of V1.0. The original conditions,
  // scene techniques, observations and research limits are read from the source.
  const experienceNotes = [
    ['알고 싶은 빈 정보를 알아내고 싶은 감각.', '영정화가', '정보를 숨기기만 하면 무엇을 왜 알고 싶어 하는지 흐려진다.'],
    ['앞으로 보고 싶은 장면이나 경험을 기다리는 즐거움.', '드래곤 길들이기(2010)', '기다리는 장면에서도 발견이나 교류를 제공한다.'],
    ['중요한 결과가 어떻게 될지 불안과 관심을 느끼는 경험.', '데스노트', '무엇이 중요한지 이해되지 않은 상태에서 위험의 크기만 키우지 않는다.'],
    ['자연스럽게 예상한 것과 다른 결과를 만나는 경험.', '분류의 천재 (4컷, 일상 코미디)', '뜻밖의 결과에도 앞선 장면과 이해 가능한 연결이 필요하다.'],
    ['이미 본 정보나 행동이 새 의미를 얻는 즐거움.', '던전밥', '설명으로 정답만 밝히기보다 단서가 실제로 작동하게 한다.'],
    ['시도나 응용이 의미 있는 과제를 해결할 때 느끼는 즐거움.', '나루토', '어려움과 시도가 결과에 기여하는 과정이 보여야 한다.'],
    ['인물을 통해 바라는 힘·자유·관계 등을 대신 누리는 경험.', '알라딘(2019)', '능력이나 지위를 설명하는 데 그치지 말고 그 경험을 장면에 담는다.'],
    ['느껴지던 압박이나 제약이 풀리는 감각.', '빛을 빌리러 간 밤 (4P, 판타지·감동)', '압박의 원인에 대응하는 변화와 이후 상태를 보여 준다.'],
    ['예상과 실제의 어긋남을 즐겁게 받아들이는 경험.', '쿵푸 팬더', '농담을 설명하기보다 예상과 실제의 차이가 장면에서 읽히게 한다.'],
    ['이해의 범위를 넘는 신비나 아름다움을 마주하는 경험.', '충사', '규모나 설정의 양보다 비교 기준과 구체적인 발견이 중요하다.'],
    ['관계나 행동에서 소중한 의미를 느끼는 경험.', '룩 백', '무엇이 귀중한지 먼저 체험시키고 마지막의 설명에만 의존하지 않는다.'],
    ['친숙한 리듬의 안정감 또는 빛·음식·공간 등의 감각을 즐기는 경험.', '퍼펙트 데이즈(2023)', '큰 사건을 강제할 필요는 없지만 반복 속에서 관찰할 구체적인 차이를 마련한다.']
  ];

  const principleNotes = [
    ['독자가 감상 중 얻을 핵심 경험을 설계의 출발점으로 잡는다.', '독자는 무엇을 보고 어떤 재미·감정·가치를 얻는가?'],
    ['익숙한 출발점과 다른 선택이 실제 감상 경험에 차이를 만든다.', '달라진 점이 인물의 행동·관계·장면·표현 가운데 무엇을 바꾸는가?'],
    ['인물·관계·세계·사건·표현의 매력을 눈앞의 장면으로 옮긴다.', '어떤 행동·상황·이미지가 그 매력을 직접 보여 주는가?'],
    ['정보, 반복과 변화, 축적으로 경험의 질이나 의미를 발전시킨다.', '기다리는 동안에도 발견이나 감각이 있으며, 다음 장면에서 무엇이 달라지는가?'],
    ['과정과 결말에서 약속한 재미나 의미를 직접 체감시킨다.', '독자가 기대에 대한 응답을 실제로 얻는 장면은 어디인가?']
  ];

  const source = 'docs/fun-design-v1.md';
  let loading;
  function load() {
    loading ??= fetch(source).then(async response => {
      if (!response.ok) throw new Error('Research source unavailable');
      const raw = await response.text();
      const sections = raw.split(/^## /m).slice(1).map(section => section.trim().split('\n').slice(1).join('\n').trim());
      const tables = index => sections[index].match(/^\|.+(?:\n\|.+)+/gm).map(table =>
        table.split('\n').slice(2).map(line => line.trim().slice(1, -1).split('|').map(cell => cell.trim())));
      const [classic, recent] = tables(8);
      const [original] = tables(9);
      const works = [
        ...classic.map(([title, analysis]) => {
          const [method, ...result] = analysis.split(' → ');
          return { title, method, experience: result.join(' → ') };
        }),
        ...recent.map(([title, premise, method, experience]) => ({ title, premise, method, experience })),
        ...original.map(([title, experience, analysis]) => ({ title, experience, analysis, original: true }))
      ];
      const methods = tables(2)[0].map(([title, question, example], index) => {
        const [icon, definition, principle, practice, caution] = methodNotes[index];
        return { title, question, example, icon, definition, principle, practice, caution };
      });
      const experiences = tables(3)[0].map(([title, condition, practice], index) => {
        const [definition, example, caution] = experienceNotes[index];
        return { title: title === '성취의 쾌감' ? '성취감' : title, condition, practice, definition, example, caution };
      });
      const principles = tables(1)[0].map(([title, practice, caution], index) => {
        const [definition, question] = principleNotes[index];
        return { title: title.slice(2), practice, caution, definition, question };
      });
      return { sections, works, methods, experiences, principles, developments: tables(5)[0] };
    }).catch(error => { loading = undefined; throw error; });
    return loading;
  }
  return { source, load };
})();
