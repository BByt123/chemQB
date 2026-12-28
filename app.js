import {loadChemistry} from './questions.mjs';
import {STORAGE,LEGACY,readStored,writeStored,restoreState,escapeHtml as e} from './lib.mjs';
import {language,theme,setLanguage,applyTheme,localize} from './preferences.mjs';
import {readRoute,renderWorkspace} from './workspace.mjs';
import {home,createLibrary} from './library.mjs';
import {createPractice} from './quiz.mjs';
import {keyControl} from './deepseek.mjs';
import {$,bookmark,icons,icon,toast,download,confirmAction} from './ui.mjs';

let bank,state,library,practice,route;
const mobile=matchMedia('(max-width:760px)');
function save() {
  const success=writeStored(STORAGE,JSON.stringify(state));
  if(!success)toast('Browser storage is full or unavailable. Export a backup to keep your changes.');
  $('.library-status')?.classList.toggle('storage-error',!success);
  return success;
}
function init(raw) {
  state=restoreState(raw,bank);
  library=createLibrary(bank,state,{save,render,navigate});
  practice=createPractice(bank,state,{save,render,navigate,library});
}
function drawer(open=false) {
  if(!$('.sidebar'))return;
  document.body.classList.toggle('nav-open',open);
  $('.sidebar').inert=mobile.matches&&!open;
  $('.workspace').inert=mobile.matches&&open;
  $('[data-action="toggle-nav"]').setAttribute('aria-expanded',String(open));
  if(open)$('.sidebar .nav-item')?.focus();
}
function render() {
  renderWorkspace('Chemistry',{bank,personal:state,...route});
  if(route.view==='home') home(bank,state);
  else if(route.view==='quiz')practice.screen();
  else if(route.view==='settings')settings();
  else library.screen();
  drawer();icons();localize();
}
function navigate(view) {
  if(location.hash==='#'+view)changeRoute();else location.hash=view;
}
function changeRoute() {
  if(!bank)return;
  $('#dialog').close();
  const hash=location.hash.slice(1);
  let target=hash;
  if(hash==='samples')target='sources?kind=paper';
  if(hash==='recent')target='sources?kind=recent';
  if(hash.startsWith('chapter-')){
    const file=bank.sources.find(s=>s.chapter===Number(hash.slice(8)));
    if(file)target='library?'+new URLSearchParams({mode:'files',topic:file.topic});
  }
  if(hash.startsWith('doc-'))target='sources?open='+encodeURIComponent(hash.slice(4));
  if(target!==hash)history.replaceState(null,'','#'+target);
  route=readRoute(state);
  library.enter(route);
  render();window.scrollTo(0,0);
  if(route.open){
    const id=route.open;
    if(bank.questionMap.has(id))library.action({dataset:{action:'view-question',id}});
    if(bank.sourceMap.has(id))library.action({dataset:{action:'view-source',id}});
  }
}
function settings() {
  $('#main').innerHTML=`<section class="page-heading"><h1>Settings & backup</h1></section>
    <section class="settings-section ai-settings-section"><div class="ai-settings-copy"><h2>DeepSeek tutor</h2><p>DeepSeek receives the question text, your response and this chat.</p></div><div id="settings-key"></div></section>
    <section class="settings-section"><div><h2>Personal library</h2><p>Bookmarks, files, collections and quiz history.</p></div>
      <div class="settings-actions"><button class="button primary" data-action="backup">${icon('download')}Export backup</button>
      <label class="button secondary file-button">${icon('upload')}Import backup<input id="import-backup" type="file" accept=".json,application/json"></label></div></section>
    <section class="settings-section"><div><h2>Library details</h2><p>Aristo · <span>${bank.questions.length.toLocaleString()} questions</span> · <span>${bank.chapters} chapters</span> · <span>${bank.sources.length} documents</span></p></div></section>
    <section class="settings-section"><div><h2>Display preferences</h2><p>Question text stays in its original language.</p></div><div class="settings-preferences"></div></section>
    <section class="settings-section"><div><h2>Device data</h2><p>${state.bookmarks.length} saved questions · ${state.collections.length} collections · ${state.history.length} completed sessions</p></div>
      <button class="button danger" data-action="reset-data">${icon('trash-2')}Reset personal data</button></section>`;
  for(const pref of ['language','theme']) {
    const control=$(`#${pref}-select`).cloneNode(true);
    control.id='settings-'+pref;
    const label=document.createElement('label');label.textContent=control.getAttribute('aria-label');label.append(control);
    $('.settings-preferences').append(label);
  }
  keyControl($('#settings-key'),settings);
}
async function restore(file) {
  if(!file)return;
  try {
    const backup=JSON.parse(await file.text());
    const restored=restoreState(backup,bank,true);
    confirmAction('Restore backup','Replace local progress and settings with this backup?',()=>{
      init(restored);applyTheme(backup.theme);setLanguage(backup.language);changeRoute();if(save())toast('Backup imported.');
    });
  }catch{toast('Invalid Chemistry backup.');}
}
function toggleSaved(button,id,file) {
  const field=file?'saved':'bookmarks', list=state[field];
  const adding=!list.includes(id);
  state[field]=adding?[id,...list]:list.filter(k=>k!==id);
  save();
  button.outerHTML=bookmark(id,adding,file);
  $('#saved-metric').textContent=state.bookmarks.length.toLocaleString();
  library.results();icons();
}
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-action]');
  if(!button||button.disabled||!bank)return;
  const {action,view,id}=button.dataset;
  if(action==='navigate')navigate(view);
  else if(action==='browse-library')navigate('library');
  else if(action==='open-collection')navigate(`collection/${id}`);
  else if(action==='toggle-nav')drawer(true);
  else if(action==='close-nav')drawer();
  else if(action==='close-dialog')$('#dialog').close();
  else if(action==='bookmark'||action==='save-file')toggleSaved(button,id,action==='save-file');
  else if(action==='backup'){
    const backup={format:'chemqb-backup',version:2,...state,theme,language,exportedAt:new Date().toISOString()};
    download(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}),'chemistry-question-bank-backup.json');
  } else if(action==='reset-data')confirmAction('Reset personal data','Your saved progress will be removed.',()=>{
    init(null);changeRoute();if(save()){try{localStorage.removeItem(LEGACY);}catch{}toast('Personal data reset.');}
  },'Reset data');
  else if(action.includes('quiz')||['save-exit','clear-history','delete-history'].includes(action))practice.action(button);
  else library.action(button);
});
document.addEventListener('input',({target})=>{
  if(['search','source-search','paper-title'].includes(target.id)) library.change(target);
  else if(target.id==='written-answer')practice.answer(target);
});
document.addEventListener('change',({target})=>{
  if(['language-select','settings-language'].includes(target.id)){setLanguage(target.value);render();}
  else if(['theme-select','settings-theme'].includes(target.id)){applyTheme(target.value);render();}
  else if(target.id==='quiz-range')practice.jump(Number(target.value));
  else if(target.name==='quiz-answer')practice.answer(target);
  else if(target.id==='import-backup'){restore(target.files[0]);target.value='';}
  else if(target.dataset.select || ['topic-filter','file-type','sort','select-page','include-answers'].includes(target.id))library.change(target);
});
document.addEventListener('keydown',event=>{
  if($('#dialog').open)return;
  if(event.key==='Escape'&&document.body.classList.contains('nav-open')){drawer();$('[data-action="toggle-nav"]').focus();}
  if(event.key==='/'&&!event.metaKey&&!event.ctrlKey&&!event.target.matches('input,textarea,select')){
    const search=$('main [type="search"]');if(search){event.preventDefault();search.focus();}
  }
});
$('.skip-link').onclick=event=>{event.preventDefault();$('#main')?.focus();};
window.addEventListener('hashchange',changeRoute);
mobile.addEventListener('change',()=>drawer());
$('#dialog').addEventListener('close',()=>{if(!$('#dialog').open)$('#dialog').replaceChildren();});
async function start() {
  try {
    bank=await loadChemistry();
    let raw;
    try {raw=JSON.parse(readStored(STORAGE) || readStored(LEGACY));}catch{}
    init(raw);changeRoute();
  }catch(error){
    console.error(error);
    $('#app').innerHTML=`<main class="startup"><h1>The library could not be loaded</h1><p>${e(error.message)}</p><a class="button secondary" href="./">Reload library</a></main>`;
  }
}
start();
