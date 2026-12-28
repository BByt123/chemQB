import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chemistryBank} from '../questions.mjs';
import {filterQuestions,sampleQuestions,scoreQuiz,restoreState,recordMistakes,writeStored,escapeHtml} from '../lib.mjs';
import {tutorMessages,askDeepSeek} from '../deepseek.mjs';

const root=resolve(import.meta.dirname,'..');
const readJSON=async name=>JSON.parse(await readFile(join(root,name+'.json'),'utf8'));
const [catalog,legacy,index]=await Promise.all(['question-bank','quiz-questions','page-index'].map(readJSON));
const bank=chemistryBank(catalog,legacy,index);
assert.equal(bank.questions.length,bank.questionMap.size);
assert.equal(bank.sources.length,bank.sourceMap.size);
for(const source of bank.sources){
  await access(join(root,source.path));
  assert.ok(source.pages>0);
}
for(const q of bank.questions){
  assert.ok(q.text.trim() && q.segments.length && q.answerSegments.length,q.id);
  assert.ok(q.type==='SQ' ? !q.answer && q.answerText : /^[ABCD]$/.test(q.answer),q.id);
  const source=bank.sourceMap.get(q.sourceId),key=q.answerSegments[0];
  for(const part of [...q.segments,...q.answerSegments]){
    assert.ok(part.page>0 && part.page<=source.pages && part.height>0 && part.y>=0 && part.y+part.height<=842,q.id);
  }
  for(const part of q.segments)assert.ok(part.page<key.page || (part.page===key.page && part.y+part.height<=key.y+0.01),q.id);
}
for(const old of legacy)assert.equal(bank.questionMap.get(old.id)?.answer,old.answer,old.id);
const [first,second]=bank.questions, written=bank.questions.find(q=>q.type==='SQ');
assert.equal(filterQuestions(bank.questions,{search:first.code,topic:first.topic,type:'MC',collectionIds:[first.id]}).length,1);
assert.equal(filterQuestions(bank.questions,{topic:first.topic,collectionIds:[]}).length,0);
assert.equal(new Set(sampleQuestions(bank.questions,51)).size,51);
assert.throws(()=>sampleQuestions(bank.questions,bank.questions.length+1),RangeError);
assert.equal(escapeHtml('<b>'),'&lt;b&gt;');
const oldState=restoreState({version:1,format:'chemqb-backup',saved:[first.sourceId],quizSession:{questionIds:[first.id,second.id],currentIndex:1,mode:'exam',answers:{[first.id]:first.answer}}},bank,true);
assert.equal(oldState.quiz.current,1);assert.equal(oldState.quiz.responses[first.id],first.answer);
assert.equal(oldState.saved[0],first.sourceId);assert.equal(oldState.quiz.mode,'exam');
assert.throws(()=>restoreState({version:1},bank,true));
const all=sampleQuestions(bank.questions,bank.questions.length);
const ids=all.map(q=>q.id),responses=Object.fromEntries(all.map(q=>[q.id,q.answer||'Written answer']));
const serialized=JSON.stringify({quiz:{ids,responses,current:50,mode:'exercise'}});
assert.ok(serialized.length*2<5*1024*1024);
const restored=restoreState(JSON.parse(serialized),bank);
assert.equal(restored.quiz.current,50);assert.deepEqual(restored.quiz.ids,ids);
assert.deepEqual(restored.quiz.responses,responses);
const score=scoreQuiz(all,restored.quiz.responses);
assert.equal(score.correct,score.total);assert.equal(score.answered,ids.length);
responses[written.id]='  ';assert.equal(scoreQuiz(all,responses).answered,ids.length-1);
responses[first.id]=first.answer==='A'?'B':'A';recordMistakes(all,responses,restored);recordMistakes(all,responses,restored);
assert.deepEqual(restored.collections[0].ids,[first.id]);assert.deepEqual(restored.bookmarks,[first.id]);
globalThis.localStorage={setItem(){throw new Error('Quota exceeded');}};
assert.equal(writeStored('test',serialized),false);
const hint=tutorMessages(first,'A',false,[],'Help');
assert.ok(!JSON.stringify(hint).includes('Source key:'));
assert.ok(JSON.stringify(tutorMessages(first,'A',true,[],'Help')).includes(first.answerText));
const reply=await askDeepSeek('test',hint,async(url,options)=>{
  assert.equal(url,'https://api.deepseek.com/chat/completions');
  assert.equal(options.headers.Authorization,'Bearer test');
  assert.deepEqual(JSON.parse(options.body).messages,hint);
  return {ok:true,json:async()=>({choices:[{message:{content:'Test reply'}}]})};
});
assert.equal(reply,'Test reply');
console.log(`Validated ${score.count} questions, ${score.total} keyed, ${score.count-score.total} written, ${bank.sources.length} PDFs. Full quiz uses ${serialized.length*2} bytes in this test.`);
