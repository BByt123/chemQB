import {normalize} from './questions.mjs';

export const TYPES = {MC:'Multiple choice', AR:'Assertion-reason', SQ:'Structured questions'};
export const STORAGE = 'chemqb-state-v2';
export const LEGACY = 'chemqb-state-v1';
export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const safeFilename = value => value.replace(/[<>:"/\\|?*\x00-\x1f]/g,'').trim().slice(0,100) || 'Chemistry';
export function readStored(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function writeStored(key, value) {
  try { localStorage.setItem(key,value); return true; } catch { return false; }
}

export function filterQuestions(items, {search='',topic='',type='',collectionIds=null}={}) {
  const terms = normalize(search).trim().split(/\s+/).filter(Boolean);
  const ids = collectionIds && new Set(collectionIds);
  return items.filter(item => (!topic || topic===item.topic) && (!type || type===item.type)
    && (!ids || ids.has(item.id)) && terms.every(term => item.searchText.includes(term)));
}

export function sampleQuestions(items, count, random=Math.random) {
  if (!Number.isInteger(count) || count<1 || count>items.length) throw new RangeError('Invalid quiz size.');
  const pool = [...items];
  for (let i=0; i<count; i++) {
    const j = i + Math.floor(random()*(pool.length-i));
    [pool[i],pool[j]] = [pool[j],pool[i]];
  }
  return pool.slice(0,count);
}

export function scoreQuiz(questions, responses) {
  const graded = questions.filter(q=>q.answer);
  const correct = graded.filter(q=>q.answer===responses[q.id]).length;
  const answered = questions.filter(q=>responses[q.id]?.trim()).length;
  return {count:questions.length, answered, correct, total:graded.length,
    percent:graded.length ? Math.round(correct/graded.length*100) : null};
}

export function recordMistakes(questions,responses,state) {
  const wrong = questions.filter(q=>q.answer && responses[q.id] && responses[q.id]!==q.answer).map(q=>q.id);
  if (!wrong.length) return;
  let notebook = state.collections.find(c=>c.id==='mistakes');
  if (!notebook) {
    notebook = {id:'mistakes', name:'Mistake notebook', ids:[]};
    state.collections.push(notebook);
  }
  notebook.ids = [...new Set([...notebook.ids, ...wrong])];
  state.bookmarks = [...new Set([...state.bookmarks, ...wrong])];
}

const list = input => Array.isArray(input) ? input : [];
const valid = (input, map) => [...new Set(list(input).filter(id=>map.has(id)))];
function restoreQuiz(input, map) {
  if (!input) return null;
  const ids = valid(input.ids ?? input.questionIds, map);
  if (!ids.length) return null;
  const responses = {}, index = input.current ?? input.currentIndex;
  for (const id of ids) {
    const value = (input.responses ?? input.answers)?.[id];
    if (typeof value==='string' && (!map.get(id).answer || /^[ABCD]$/.test(value))) responses[id]=value;
  }
  return {ids, responses, current:Number.isInteger(index) ? Math.min(Math.max(0,index),ids.length-1) : 0,
    mode:input.mode==='exam' ? 'exam' : 'exercise', finished:input.finished===true || Boolean(input.completedAt),
    started:input.started ?? input.startedAt, finishedAt:input.finishedAt ?? input.completedAt};
}

export function restoreState(raw, bank, importing=false) {
  if (importing && (raw?.format!=='chemqb-backup' || ![1,2].includes(raw.version) || !Array.isArray(raw.saved)
      || (raw.version===2 && !['bookmarks','recent','selected','history','collections'].every(field=>Array.isArray(raw[field]))))) {
    throw new Error('Invalid Chemistry backup.');
  }
  const seen = new Set(['all','saved','selected']);
  const collections = [];
  for (const item of list(raw?.collections)) {
    if (typeof item?.name!=='string' || !item.name.trim() || !/^[\w-]{1,100}$/.test(item.id) || typeof item.id!=='string' || seen.has(item.id)) continue;
    collections.push({id:item.id, name:item.name.trim().slice(0,80), ids:valid(item.ids,bank.questionMap)});
    seen.add(item.id);
  }
  const history = list(raw?.history).filter(h=>typeof h?.id==='string' && Number.isFinite(h.date) &&
    [h.count,h.answered,h.correct,h.total].every(n=>Number.isInteger(n) && n>=0) && h.correct<=h.total && h.answered<=h.count)
    .slice(0,50).map(({id,date,count,answered,correct,total})=>({id,date,count,answered,correct,total}));
  return {saved:valid(raw?.saved,bank.sourceMap), recent:valid(raw?.recent,bank.sourceMap).slice(0,20),
    bookmarks:valid(raw?.bookmarks,bank.questionMap), selected:valid(raw?.selected,bank.questionMap),
    collections, history, quiz:restoreQuiz(raw?.quiz ?? raw?.quizSession,bank.questionMap)};
}
