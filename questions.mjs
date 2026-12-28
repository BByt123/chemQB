export const libraryLink = (q, open) => `#library?${new URLSearchParams(open ? {q, open} : {q})}`;

async function readJSON(path) {
  const response = await fetch(new URL(path, document.baseURI));
  if (!response.ok) throw new Error(`Could not load ${path}.`);
  return response.json();
}

export async function loadChemistry() {
  const data = await Promise.all(['question-bank.json', 'quiz-questions.json', 'page-index.json'].map(readJSON));
  return chemistryBank(...data);
}

const segments = parts => parts.map(([page,y,height]) => ({page, x:77, y, width:442, height}));
export const normalize = text => text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
export function chemistryBank(files, keyed, {pages, records}) {
  const sources = files.map(file => {
    const topic = file.chapter ? `Chapter ${file.chapter} · ${file.chapterTitle}` : file.title;
    const publisher = 'Aristo';
    const searchText = normalize([topic,file.title,file.name,file.typeLabel,file.part,publisher].join(' '));
    return {...file, topic, publisher, searchText, pages:pages[file.id]};
  });
  const sourceMap = new Map(sources.map(source => [source.id, source]));
  const keys = new Map(keyed.map(q => [q.id, q]));
  const questions = Object.entries(records).map(([id,raw]) => {
    const item = keys.get(id) || raw;
    const source = sourceMap.get(item.sourceId);
    const {topic, publisher} = source;
    const options = item.options?.filter(o => o.text).map(o => `${o.id}. ${o.text}`) || [];
    const text = [item.prompt, ...options].join('\n');
    const type = !item.answer ? 'SQ' : item.kind==='arq' || /1st statement\s+2nd statement/i.test(text) ? 'AR' : 'MC';
    const code = (source.chapter ? '' : `${source.id.toUpperCase()} · `) + (raw.code || item.code);
    const answerText = (raw.explanation || item.explanation || '').replace(/\nSections? \d[^\n]*$/,'');
    return {id, code, topic, type, publisher, prompt:item.prompt, text, answer:item.answer, answerText,
      sourceId:source.id, sourcePage:raw.stem[0][0], order:source.order,
      segments:segments(raw.stem), answerSegments:segments(raw.key),
      searchText:normalize(`${source.searchText} ${id} ${code} ${text}`)};
  });
  questions.sort((a,b) => a.order-b.order || a.code.localeCompare(b.code,'en',{numeric:true}));
  return {sources, sourceMap, questions, questionMap:new Map(questions.map(q=>[q.id,q])),
    topics:[...new Set(sources.map(source=>source.topic))],
    chapters:new Set(sources.filter(source=>source.chapter).map(source=>source.chapter)).size};
}
