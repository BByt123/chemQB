"""Index question and answer rectangles without changing the original Aristo PDFs."""
import json
import re
from pathlib import Path

import pypdfium2 as pdf

ROOT = Path(__file__).resolve().parents[1]
MARKERS = re.compile(r'(?m)^(?:(Chem(?:MCQ|ARQ|SQ)\d{5}|Q\d{1,3})\s*$|(Answers?\s*:)|(\([ab]\))|Sections? \d)')
KEY = re.compile(r'^Answer:\s*([A-D])\b', re.I)


def read_pages(doc):
    markers, parts, text = [], [], []
    for number, page in enumerate(doc, 1):
        tp = page.get_textpage()
        block = tp.get_text_range(0, tp.count_chars())
        for match in MARKERS.finditer(block):
            x, _, _, top = tp.get_charbox(match.start())
            y = round(page.get_height() - top, 1)
            if 67 < y < 778 and 85 < x < 100:
                if match[3]:
                    parts.append((number, y, match[3], match[3]))
                    continue
                kind = 'code' if match[1] else 'answer' if match[2] else 'section'
                markers.append((number, y, kind, match[0].strip()))
        text.append(tp)
    markers.append((len(doc), 778, 'end', ''))
    return text, markers, parts


def crop(start, stop, pages):
    # Leave out recurring headers, footers and the code printed above the question.
    parts, lines = [], []
    for n in range(start[0], stop[0] + 1):
        top = start[1] + (12 if start[2] == 'code' else -4) if n == start[0] else 69
        bottom = stop[1] - 4 if n == stop[0] else 774
        if bottom - top < 10:
            continue
        tp = pages[n - 1]
        height = tp.page.get_height()
        value = tp.get_text_bounded(77, height - bottom, 519, height - top).strip()
        if not value and bottom-top < 24:
            continue
        lines.append(value)
        parts.append([n, top, round(bottom-top, 1)])
    text = '\n'.join(lines).replace('\r', '').translate(str.maketrans({'\uf063':'', '\uf02d':'−', '\uf0ae':'→', '\uf044':'Δ'}))
    return parts, re.sub(r'[ \t]+\n', '\n', text).strip()


def build():
    sources = json.loads((ROOT / 'question-bank.json').read_text())
    known = {q['id']: q for q in json.loads((ROOT / 'quiz-questions.json').read_text())}
    records, counts, issues = {}, {}, []
    for source in sources:
        with pdf.PdfDocument(ROOT / source['path']) as doc:
            counts[source['id']] = len(doc)
            pages, markers, parts = read_pages(doc)
            for i, start in enumerate(markers):
                if start[2] != 'code':
                    continue
                code = start[3]
                qid = f"{source['id']}-{code.lower()}"
                answer = markers[i+1]
                if answer[2] != 'answer' or qid in records:
                    issues.append((qid, start, answer))
                    continue
                end = markers[i+2]
                stem, prompt = crop(start, answer, pages)
                # Paired multiple-choice items share a diagram but have separate keys.
                paired = end[2] == 'answer' and source['type'] in ('mcq','extra') and answer[3]=='Answer:'
                if not paired:
                    end = next(m for m in markers[i+2:] if m[2] != 'answer')
                if paired:
                    a = next(p for p in parts if start < p < answer and p[2] == '(a)')
                    b = next(p for p in parts if answer < p < end and p[2] == '(b)')
                    shared, direction = crop(start, a, pages)
                    sub, second = crop(b, end, pages)
                    solution, rationale = crop(end, markers[i+3], pages)
                    if not KEY.match(rationale):
                        raise ValueError((qid,repr(rationale[:50]),end))
                    records[qid+'-b'] = dict(stem=shared+sub, key=solution, code=code+' (b)',
                        sourceId=source['id'], prompt=direction+'\n'+second,
                        answer=KEY.match(rationale)[1], explanation=rationale)
                    end = b
                key, marking = crop(answer, end, pages)
                match = KEY.match(marking)
                if not stem or not key or (qid in known and (not match or known[qid]['answer'] != match[1])):
                    issues.append((qid, answer, marking[:30]))
                    continue
                record = {'stem': stem, 'key': key}
                if paired:
                    record.update(code=code+' (a)', explanation=marking)
                if qid not in known:
                    record.update(sourceId=source['id'], code=code+' (a)' if paired else code, prompt=prompt, explanation=marking,
                                  answer=match[1] if match and source['type']!='sq' else '')
                records[qid] = record
    missing = known.keys() - records.keys()
    print(f'{len(records)} records, {len(issues)} issues, {len(missing)} missing keyed questions.')
    for issue in issues[:15]:
        print(issue)
    if missing:
        print(sorted(missing)[:25])
    if issues or missing:
        raise ValueError('Check the question and answer markers before replacing the page index.')
    data = {'pages': counts, 'records': records}
    (ROOT / 'page-index.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    build()
