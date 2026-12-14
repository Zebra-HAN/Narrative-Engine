"""Compile reviewed 18-stage formulas. Run from the repository root."""
import json
import re
from pathlib import Path

SOURCE = Path('docs/narrative-research/18-stage-formula-revision.md')
OUTPUT = Path('data/narrative-formula-revision.js')
WORK_TITLES = {'갸루와 안경소녀': '안경소녀의 운명'}
GENRES = {
    '드래곤 길들이기': '모험·판타지',
    '샌드랜드': '모험·판타지',
    '원피스 초기 단편': '모험·판타지',
    '캐스트 어웨이': '생존·드라마',
    '쇼생크 탈출': '드라마',
    '몬스터 주식회사': '판타지·코미디',
    '갸루와 안경소녀': '일상·관계',
    '스케일 아웃': '단편만화·관계',
}

# These changes address clear grammar/slot problems in the candidate text.
# Apply them to both the hints and any examples after checking source alignment.
CORRECTIONS = {
    'S01-01': ({}, {'무기 손질': '무기를 손질'}),
    'S01-F03': ({'___한다.': '___ 한다.'}, {}),
    'S01-F04': ({'___라고 생각하지만': '___ 생각하지만'}, {'안정적인 삶이 중요하다': '안정적인 삶이 중요하다고', '직장 생활을': '직장 생활'}),
    'S01-F05': ({'시도하다가 ___라는 결과를 얻는다.': '시도한다. 결국 ___.'}, {}),
    'S02-F01': ({'그 결과 ___라는 문제가 발생한다.': '그 결과 ___.'}, {}),
    'S02-N01': ({'___라고 받아들인다': '___ 받아들인다'},
                {'무모한 행동': '무모한 행동으로', '마을을 위험에 빠뜨린 행동': '마을을 위험에 빠뜨린 행동으로'}),
    'S03-01': ({}, {'미술부 활동을': '미술부에서 활동'}),
    'S03-N03': ({}, {'잠자는 몸짓을 통해 서로의 의사를 이해하는': '잠자는 몸짓으로 서로의 의사를 이해하는'}),
    'S04-F04': ({'상대에 대해 ': ''}, {'자신을 해칠 존재라고': '상대가 자신을 해칠 것이라고'}),
    'S04-F09': ({'___하기로 한다': '___기로 한다'}, {'구조에 나서기 위해 행동': '구조에 나서'}),
    'S05-N01': ({'그래서 ___한다.': '그래서 ___ 한다.'}, {'가벼운 부탁을': '부탁'}),
    'S06-N02': ({'상대는 ___ 예상과 다른 반응을 보인다.': '상대는 ___.'},
                {'오히려 사과하는': '오히려 사과한다'}),
    'S07-F01': ({'___ 하지만 실패한다': '___하지만 실패한다'}, {}),
    'S07-F03': ({'실패 원인을 ___ 깨닫고': '___ 실패 원인임을 깨닫고'},
                {'마찰 부족으로': '마찰 부족이'}),
    'S11-02': ({'이전의 ___': '___'}, {}),
    'S12-F01': ({}, {'기존 무늬의 균형이라는': '무늬의 균형이라는'}),
    'S13-01': ({'불리했던 ': ''}, {}),
    'S13-02': ({'___ 상황이나 평가가 ___ 바뀐다': '___ ___ 바뀐다'},
                {'주인공의': '주인공의 상황이나 평가가', '완성된 네일에 대한': '완성된 네일에 대한 평가가',
                 '전문가 수준이라는 평가로': '전문가 수준이라는 호평으로'}),
    'S14-01': ({'___ 잃거나 감수한다.': '___.'},
                {'부상의 위험을': '부상의 위험을 감수한다'}),
}
HOLD = {'S13-N01', 'S14-N01'}


def fill(sentence, values, highlight=False):
    placeholders = iter(values)
    def replacement(_):
        value = next(placeholders)
        return f'**{value}**' if highlight else value
    return re.sub('___', replacement, sentence)


def fields(block):
    return re.findall(r'^- ([^:\n]+):[ \t]*([^\n]+)', block, re.M)


def read_examples(pairs, sentence, previous_work):
    result = []
    pending = None
    for label, value in pairs:
        if label.strip() in ('사례', '사례 후보'):
            name = value.split('|')[0].strip().split(' (')[0]
            if name == '같은 작품':
                name = previous_work
            pending = name if name in GENRES else None
            if pending:
                previous_work = pending
        elif label.strip() == '사례 완성' and pending:
            values = re.findall(r'\*\*([^*]+)\*\*', value)
            if len(values) == sentence.count('___') and fill(sentence, values, True) == value.strip():
                result.append({'work': WORK_TITLES.get(pending, pending), 'genre': GENRES[pending], 'values': values})
            else:
                print('보류: 작품 사례 위치/개수 불일치', pending, value)
            pending = None
    return result, previous_work


def compile_revision():
    source = SOURCE.read_text()
    blocks = re.split(r'^## (.+)\n', source, flags=re.M)
    formulas, held, duplicates = {}, [], []
    groups = {f'{stage:02}': [] for stage in range(1, 19)}
    base = {}
    previous_work = None
    seen = {}
    count = 0
    for heading, block in zip(blocks[1::2], blocks[2::2]):
        active = re.split(r'^#{1,3} ', block, maxsplit=1, flags=re.M)[0]
        variants = re.split(r'(?=^- 원문 [AB]:)', active, flags=re.M)
        for variant in variants:
            pairs = fields(variant)
            data = {key.strip(): value.strip() for key, value in pairs}
            if '적용 후보' not in data:
                continue
            count += 1
            prefix, stage_id, kind, name = re.fullmatch(
                r'(?:(\d{2}) / )?(?:S(\d{2})-([FN]?\d{2}[AB]?) )?(.+)', heading
            ).groups()
            stage = prefix or stage_id
            record_id = f'S{stage}-{kind}' if kind else f'S{stage}-F{len(groups[stage])+1:02}'
            if '원문 A' in data or '원문 B' in data:
                record_id += 'A' if '원문 A' in data else 'B'
            name = re.split(r' — (?:기본 공식|신규 후보)', name)[0]
            if record_id[-1] in 'AB':
                name += f' ({record_id[-1]}형)'
            if record_id in HOLD:
                held.append(record_id)
                continue
            sentence = data['적용 후보'].replace('[__]', '___')
            hints = re.split(r'\s+/\s+', data['안내 값'])
            if len(hints) != sentence.count('___') or fill(sentence, hints, True) != data['안내 완성']:
                raise ValueError(f'Bad hint alignment: {heading}')
            examples, previous_work = read_examples(pairs, sentence, previous_work)
            sentence, hints, examples = polish(record_id, sentence, hints, examples)
            is_base = kind and kind.isdigit()
            identity = (stage, sentence, bool(is_base))
            if not is_base and identity in seen:
                kept = formulas[seen[identity]]
                kept['cases'].extend(example for example in examples if example not in kept['cases'])
                duplicates.append(record_id)
                continue
            if record_id in formulas:
                raise ValueError(f'Duplicate ID: {record_id}')
            seen[identity] = record_id
            formulas[record_id] = {'name': name, 'sentence': sentence, 'hints': hints, 'cases': examples}
            if is_base:
                base[record_id] = record_id
            else:
                groups[stage].append(record_id)
    assert count == 186 and len(base) == 37
    assert all(groups.values()) and set(formulas) == set(base) | {id for ids in groups.values() for id in ids}
    output = {'base': base, 'stages': groups, 'formulas': formulas}
    OUTPUT.write_text('const NARRATIVE_UPGRADE_FORMULAS = ' + json.dumps(output, ensure_ascii=False, indent=2) + ';\n')
    print(f'{count} source; {len(formulas)} applied; {sum(len(f["cases"]) for f in formulas.values())} cases; '
          f'{len(duplicates)} duplicate {duplicates}; {len(held)} held {held}')


def polish(record_id, sentence, hints, cases):
    edits, replacements = CORRECTIONS.get(record_id, ({}, {}))
    for before, after in edits.items():
        assert before in sentence, (record_id, before)
        sentence = sentence.replace(before, after)
    updated = lambda values: [replacements.get(value, value) for value in values]
    hints = updated(hints)
    cases = [{**case, 'values': updated(case['values'])} for case in cases]
    for case in cases:
        if case['work'] == '안경소녀의 운명':
            case['values'] = [value.replace('갸루', '날라리') for value in case['values']]
    assert len(hints) == sentence.count('___') and all(len(case['values']) == len(hints) for case in cases)
    return sentence, hints, cases


if __name__ == '__main__':
    compile_revision()
