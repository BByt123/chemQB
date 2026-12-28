import {escapeHtml as e, scoreQuiz, recordMistakes, TYPES} from './lib.mjs';
import {configureQuiz,quizProgress,quizNavigation,revealQuizNumber,recordQuizAnswer} from './practice.mjs';
import {quizIntro} from './workspace.mjs';
import {mountTutor} from './deepseek.mjs';
import {questionImage,pdfLink} from './viewer.mjs';
import {$,icon,icons,bookmark,confirmAction,modalHeader,openModal} from './ui.mjs';

export function createPractice(bank,state,{save,render,navigate,library}) {
  let refreshTutor;
  const questions=()=>state.quiz.ids.map(id=>bank.questionMap.get(id));
  const question=()=>bank.questionMap.get(state.quiz.ids[state.quiz.current]);
  const reviewed=(session,q)=>session.finished || (session.mode==='exercise' && !!session.responses[q.id]?.trim());
  function setup() {
    configureQuiz({bank,personal:state,selected:library.selected,filters:library.filters,
      view:location.hash.slice(1).split(/[/?]/)[0],collectionId:location.hash.split('/')[1]?.split('?')[0],
      openModal,modalHeader,start(next){state.quiz=next;save();$('#dialog').close();navigate('quiz');}});
  }
  function feedback() {
    const session=state.quiz, q=question(), response=session.responses[q.id];
    const reveal=reviewed(session,q), target=$('#quiz-feedback');
    const source=bank.sourceMap.get(q.sourceId);
    target.hidden=!reveal;
    const current=$('.quiz-numbers .current');
    current.classList.toggle('answered',!!response?.trim());
    current.classList.toggle('correct',!!(q.answer && reveal && response===q.answer));
    current.classList.toggle('incorrect',!!(q.answer && reveal && response && response!==q.answer));
    for(const input of document.querySelectorAll('[name="quiz-answer"]')) {
      const label=input.parentElement;
      label.classList.toggle('chosen',input.checked);
      label.classList.toggle('correct-option',reveal && q.answer===input.value);
      label.classList.toggle('incorrect-option',reveal && input.checked && q.answer!==input.value);
      label.querySelector('svg')?.remove();
      if(reveal && input.value===q.answer)label.insertAdjacentHTML('beforeend',icon('check'));
    }
    if(!reveal){target.replaceChildren();return;}
    if(!q.answer && target.firstElementChild)return;
    const result=!response?'Not answered':response===q.answer?'Correct':'Incorrect';
    target.innerHTML=q.answer?`<h3><span>${result}</span> · <span>Correct answer: ${q.answer}</span></h3>`:
      '<h3>Marking scheme</h3><p class="quiet">Written answers are self-assessed against the marking scheme.</p>';
    target.insertAdjacentHTML('beforeend',`<div class="quiz-pdf-paper"></div><div class="heading-actions">${pdfLink(source,q.sourcePage)}
      <button class="button secondary" data-action="add-paper" data-id="${e(q.id)}" ${library.selected.has(q.id)?'disabled':''}>${icon('file-plus-2')}${library.selected.has(q.id)?'Added to paper':'Add to paper'}</button></div>`);
    questionImage(target.querySelector('.quiz-pdf-paper'),q,source,true);
  }
  function screen() {
    const session=state.quiz;
    if(!session){$('#main').innerHTML=quizIntro('Chemistry',state.history);icons();return;}
    const items=questions(),q=question(),score=scoreQuiz(items,session.responses);
    const done=session.finished, final=session.current===items.length-1;
    const topics=new Set(items.map(item=>item.topic)).size;
    const mode=session.mode==='exercise'?'Exercise':'Exam';
    const hasMistakes=done && items.some(item=>item.answer && session.responses[item.id] && item.answer!==session.responses[item.id]);
    $('#main').innerHTML=`<section class="page-heading"><div><h1>${done?'Your quiz results':'Chemistry practice'}</h1>
      <p>${items.length} ${items.length===1?'question':'questions'} · ${topics} ${topics===1?'topic':'topics'} · ${mode} mode</p></div>
      <div class="heading-actions">${done?`<button class="button primary" data-action="new-quiz">${icon('plus')}New quiz</button><button class="button secondary" data-action="quiz-close">Back to quizzes</button>`:
        `<button class="button primary" data-action="finish-quiz">${icon('flag')}Finish quiz</button><button class="button secondary" data-action="save-exit">${icon('log-out')}Save & exit</button>`}</div></section>
      ${done?`<section class="quiz-score"><div><strong>${score.answered} / ${score.count}</strong><span>Answered</span></div>
        ${score.total?`<div><strong>${score.correct} / ${score.total} · ${score.percent}%</strong><span>Correct answers</span></div>`:''}
        ${score.total<score.count?`<div><strong>${score.count-score.total}</strong><span>Written questions</span> · <span>Self-assessed</span></div>`:''}
        ${hasMistakes && state.collections.some(c=>c.id==='mistakes')?`<button class="button secondary" data-action="open-collection" data-id="mistakes">${icon('book-open')}Open mistake notebook</button>`:''}</section>`:quizProgress(score)}
      <div class="quiz-workspace">${quizNavigation(session,items)}<section class="quiz-question">
        <div class="quiz-question-heading"><span class="type-badge ${q.type.toLowerCase()}">${TYPES[q.type]}</span><span>Question ${session.current+1} of ${score.count}</span><span class="quiet">${e(q.code)}</span>${bookmark(q.id,state.bookmarks.includes(q.id))}</div>
        <div class="quiz-pdf-paper" id="quiz-source"></div>
        ${q.answer?`<fieldset class="answer-options"><legend>Your answer</legend>${[...'ABCD'].map(letter=>`<label class="answer-option"><input type="radio" name="quiz-answer" value="${letter}" ${session.responses[q.id]===letter?'checked':''} ${done?'disabled':''}><span>${letter}</span></label>`).join('')}</fieldset>`:
          `<label class="written-answer">Your answer<textarea rows="5" id="written-answer" placeholder="Write your response..." ${done?'readonly':''}>${e(session.responses[q.id])}</textarea></label>`}
        <div id="tutor"></div><div id="quiz-feedback" class="quiz-review" hidden></div>
        <div class="quiz-question-footer"><button class="button secondary" data-action="quiz-prev" ${session.current===0?'disabled':''}>${icon('chevron-left')}Previous</button>
          <button class="button ${final?'primary':'secondary'}" data-action="${final&&done?'quiz-close':'quiz-next'}">${final?(done?'Back to quizzes':icon('check')+'Submit quiz'):'Next'+icon('chevron-right')}</button></div>
      </section></div>`;
    questionImage($('#quiz-source'),q,bank.sourceMap.get(q.sourceId));
    refreshTutor=mountTutor($('#tutor'),session,q,()=>reviewed(session,q));
    feedback();icons();revealQuizNumber();
  }
  function jump(index) {
    if(!Number.isInteger(index)||index<0||index>=state.quiz.ids.length)return;
    state.quiz.current=index;save();screen();window.scrollTo(0,0);
  }
  function finish() {
    const session=state.quiz;
    if(!session || session.finished)return;
    const items=questions(),score=scoreQuiz(items,session.responses);
    function submit() {
      session.finished=true;session.finishedAt=Date.now();
      recordMistakes(items,session.responses,state);
      state.history.unshift({id:crypto.randomUUID(),date:session.finishedAt,...score});
      state.history=state.history.slice(0,50);
      save();render();window.scrollTo(0,0);
    }
    if(score.answered===score.count)submit();
    else confirmAction('Finish quiz','Your answers will be submitted for review.',submit,'Submit now',false);
  }
  function action(button) {
    const {action,id,index}=button.dataset;
    const session=state.quiz;
    if(action==='quiz-config'){
      if(session&&!session.finished)openModal(`${modalHeader('Continue your quiz')}<div class="dialog-body"><p>New quiz replaces this session.</p>
        <div class="form-actions"><button class="button secondary" data-action="new-quiz">Start a new quiz</button><button class="button primary" data-action="resume-quiz">Resume quiz</button></div></div>`);
      else setup();
    } else if(action==='new-quiz')setup();
    else if(action==='resume-quiz'){$('#dialog').close();navigate('quiz');}
    else if(action==='quiz-jump')jump(Number(index));
    else if(action==='quiz-prev')jump(session.current-1);
    else if(action==='quiz-next')session.current===session.ids.length-1?finish():jump(session.current+1);
    else if(action==='finish-quiz')finish();
    else if(action==='save-exit'){save();navigate('home');}
    else if(action==='quiz-close'){state.quiz=null;save();screen();window.scrollTo(0,0);}
    else if(action==='discard-quiz')confirmAction('Discard this session','Your answers in this session will be removed.',()=>{state.quiz=null;save();screen();},'Discard session');
    else if(action==='clear-history'||action==='delete-history')confirmAction('Delete quiz history',id?'Remove this session result?':'Remove all session results?',()=>{
      state.history=id?state.history.filter(h=>h.id!==id):[];save();screen();
    },'Delete');
  }
  function answer(input) {
    if(!state.quiz || state.quiz.finished)return;
    const prev=reviewed(state.quiz,question());
    recordQuizAnswer(state.quiz,input,{saveQuiz:save,showQuizFeedback:feedback,refreshExercise:feedback});
    if(prev!==reviewed(state.quiz,question()))refreshTutor();
  }
  return {screen,action,answer,jump};
}
