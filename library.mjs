import {escapeHtml as e, filterQuestions, TYPES} from './lib.mjs';
import {emptyFilters, libraryScreen, questionResults, updatePaperShortcut, studyTools, bookList, paperLink} from './workspace.mjs';
import {$,icon,icons,iconButton,bookmark,openModal,modalHeader,toast,confirmAction} from './ui.mjs';
import {downloadLink, questionModal, showDocument} from './viewer.mjs';

export function home(bank,state) {
  const books = bank.sources.filter(s=>s.type==='mcq').slice(0,4).map(s=>({
    id:s.id,code:`Ch${s.chapter}`,title:s.chapterTitle,edition:'Multiple choice · PDF'
  }));
  $('#main').innerHTML=studyTools('Chemistry',bank,state.quiz,state)
    + bookList({books,publisher:'Aristo',heading:'Aristo question banks',browseLabel:'Browse files',browseAction:'data-action="navigate" data-view="sources"'})
    + paperLink('data-action="navigate" data-view="library"');
}

const options = (choices,value) => choices.map(([id,name])=>`<option value="${e(id)}" ${id===value?'selected':''}>${e(name)}</option>`).join('');
const fileKinds = [['','All document types'],['mcq','Multiple choice'],['arq','Assertion-reason'],['sq','Structured questions'],['paper','Sample papers'],['extra','Supplementary set'],['recent','Recently opened'],['saved','Saved files']];
const scriptLoads = new Map();
function loadScript(path) {
  if (!scriptLoads.has(path)) scriptLoads.set(path,new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=path;
    script.onload=resolve;
    script.onerror=()=>{scriptLoads.delete(path);reject(new Error('Export library unavailable.'));};
    document.head.append(script);
  }));
  return scriptLoads.get(path);
}

export function createLibrary(bank,state,{save,render,navigate}) {
  let selected=new Set(state.selected), filters=emptyFilters(), view, collection, page=1, items=[];
  let title='Chemistry practice paper', includeAnswers=false, exporting=false;
  const topics=()=>options([['','All topics'],...bank.topics.map(t=>[t,t])],filters.topic);
  const fileTypes=()=>`<select id="file-type" aria-label="Question type">${options(fileKinds,filters.fileType)}</select>`;
  const isFiles=()=>view==='sources'||filters.files;
  function enter(route) {
    view=route.view;
    collection=state.collections.find(c=>c.id===route.collectionId);
    const params=route.params;
    filters=emptyFilters();
    filters.files=view!=='collection' && params.get('mode')==='files';
    filters[isFiles()?'fileSearch':'search']=route.search || '';
    filters.topic=bank.topics.find(t=>t===params.get('topic')) || '';
    filters.type=Object.hasOwn(TYPES,params.get('type')) ? params.get('type') : '';
    filters.fileType=fileKinds.find(([id])=>id===params.get('kind'))?.[0] || '';
    filters.sort=['type','code'].includes(params.get('sort'))?params.get('sort'):'topic';
    page=Math.max(1,parseInt(params.get('page'),10)||1);
  }
  function updateRoute() {
    const params=new URLSearchParams();
    const search=isFiles()?filters.fileSearch:filters.search;
    if(search) params.set('q',search);
    if(filters.files) params.set('mode','files');
    if(filters.topic) params.set('topic',filters.topic);
    if(isFiles() && filters.fileType) params.set('kind',filters.fileType);
    if(!isFiles() && filters.type) params.set('type',filters.type);
    if(!isFiles() && filters.sort!=='topic') params.set('sort',filters.sort);
    if(page>1) params.set('page',page);
    history.replaceState(null,'',`#${view}${collection?'/'+collection.id:''}${params.size?'?'+params:''}`);
  }
  function screen() {
    if(view==='sources') {
      $('#main').innerHTML=`<section class="page-heading"><h1>Source documents</h1><span class="source-total">${bank.sources.length} documents</span></section>
      <div class="source-filters filter-row"><label class="search-field">${icon('search')}<input id="source-search" aria-label="Search source documents" type="search" placeholder="Search files" value="${e(filters.fileSearch)}"></label>
      <label class="topic-select"><select aria-label="Topics" id="topic-filter">${topics()}</select></label>${fileTypes()}</div><div id="results"></div>`;
    } else {
      const edit=collection ? iconButton('edit-collection','pencil','Rename collection') + iconButton('delete-collection','trash-2','Delete collection') : '';
      libraryScreen({view,collection,filters,topics:topics(),fileTypes:fileTypes(),edit});
      paper();
    }
    results();
  }
  function questionCard(q,number) {
    const checked=selected.has(q.id);
    return `<article class="question-card ${checked?'selected':''}">
      <div class="question-card-top"><label class="question-check"><input type="checkbox" data-select="${e(q.id)}" ${checked?'checked':''} aria-label="Select question ${e(q.code)}"><span class="question-number">${String(number).padStart(2,'0')}</span></label>
      <span class="type-badge ${q.type.toLowerCase()}">${TYPES[q.type]}</span><span class="source-label">Aristo</span><span class="card-spacer"></span>
      ${collection?iconButton('remove-collection-item','folder-minus','Remove from collection',q.id):''}${bookmark(q.id,state.bookmarks.includes(q.id))}</div>
      <button class="question-preview" data-action="view-question" data-id="${e(q.id)}">${e(q.prompt.slice(0,440))}</button>
      <div class="question-card-bottom"><span class="question-topic">${icon('folder-open')}${e(q.topic)}</span><span class="question-code">${e(q.code)}</span>
      <button class="open-question" data-action="view-question" data-id="${e(q.id)}" aria-label="Open ${e(q.code)}" title="Open question">${icon('arrow-up-right')}</button></div></article>`;
  }
  function fileCard(s) {
    return `<article class="file-item"><span class="file-item-icon mint">${icon('file-text')}</span>
      <div class="file-item-main"><span class="file-publisher">Aristo · PDF · <span>${s.pages} pages</span></span>
      <button class="file-item-title source-title" data-action="view-source" data-id="${s.id}">${e(s.topic)}</button><span class="quiet">${e(s.typeLabel)}</span></div>
      <div class="file-item-actions">${bookmark(s.id,state.saved.includes(s.id),true)}<button class="button secondary" data-action="view-source" data-id="${s.id}" aria-label="Preview" title="Preview">${icon('book-open')}<span>Preview</span></button>${downloadLink(s)}</div></article>`;
  }
  function results() {
    if(!$('#results')) return;
    if(isFiles()) {
      const kind=filters.fileType;
      const docs=kind==='recent'?state.recent.map(id=>bank.sourceMap.get(id)):bank.sources;
      const files=filterQuestions(docs,{topic:filters.topic,search:filters.fileSearch,
        type:['recent','saved'].includes(kind)?'':kind, collectionIds:view==='saved'||kind==='saved'?state.saved:null});
      const pages=Math.max(1,Math.ceil(files.length/12));
      page=Math.min(page,pages);
      const clear=filters.fileSearch||kind||filters.topic?'<button class="text-button" data-action="clear-filters">Clear filters</button>':'';
      $('#results').innerHTML=`<div class="results-toolbar"><span role="status">${files.length} ${files.length===1?'document':'documents'}</span>${clear}</div>`
        + (files.length?`<div class="file-list">${files.slice((page-1)*12,page*12).map(fileCard).join('')}</div>
          <div class="pagination"><button class="button secondary" data-action="previous-page" ${page===1?'disabled':''}>${icon('chevron-left')}Previous</button>
          <span>Page <strong>${page}</strong> of ${pages}</span><button class="button secondary" data-action="next-page" ${page===pages?'disabled':''}>Next${icon('chevron-right')}</button></div>`
         :`<div class="empty-state"><h3>${view==='saved'&&!clear?'No files saved yet':'No matching files'}</h3><button class="button secondary" data-action="navigate" data-view="sources">Browse files</button></div>`);
    } else {
      items=filterQuestions(bank.questions,{...filters,collectionIds:collection?.ids ?? (view==='saved'?state.bookmarks:null)});
      if(filters.sort==='type') items.sort((a,b)=>a.type.localeCompare(b.type));
      if(filters.sort==='code') items.sort((a,b)=>a.code.localeCompare(b.code,'en',{numeric:true}));
      page=questionResults({items,filters,page,selected,view,questionCard});
    }
    updateRoute();
    icons();
  }
  function paper() {
    if(!$('#paper-content'))return;
    const list=[...selected].map(id=>bank.questionMap.get(id));
    const limit=list.length>100;
    updatePaperShortcut(list.length);
    $('#paper-content').innerHTML=`<div class="paper-heading"><span class="paper-icon">${icon('file-stack')}</span><span class="count-badge">${list.length}</span></div><h2>Your question paper</h2>
      ${list.length?`<ol class="paper-list">${list.map(q=>`<li><span><b>${q.type}</b>${e(q.code)}</span>${iconButton('remove-paper','x',`Remove ${q.code}`,q.id)}</li>`).join('')}</ol>
        <div class="paper-commands"><button class="text-button" data-action="add-collection">${icon('folder-plus')}Add to collection</button>
        <label>Paper name<input id="paper-title" maxlength="120" value="${e(title)}"></label><label class="checkbox-label"><input id="include-answers" type="checkbox" ${includeAnswers?'checked':''}>Include answer key</label>
        ${limit?'<p class="quiet">Export limit of 100 questions per paper.</p>':''}
        <div class="paper-export">${['PDF','Word'].map((format,i)=>`<button class="button ${i?'secondary':'primary'}" data-action="export-${format.toLowerCase()}" ${limit||exporting?'disabled':''}>${icon(i?'file-type-2':'file-down')}${format}</button>`).join('')}</div>
        <span id="export-progress" role="status"></span><button class="text-button" data-action="clear-paper">${icon('x')}Clear selection</button></div>`
        :`<p class="quiet">No questions selected</p><div class="paper-empty-art"><img alt="" src="assets/question-preview.png"></div>`}`;
    icons();
  }
  function select(ids,checked) {
    for(const id of ids) checked?selected.add(id):selected.delete(id);
    state.selected=[...selected];save();paper();results();
  }
  async function exportItems(format) {
    if(exporting||!selected.size||selected.size>100)return;
    const questions=[...selected].map(id=>bank.questionMap.get(id));
    exporting=true;paper();
    try {
      const [{exportPaper}]=await Promise.all([import('./exports.mjs'),loadScript(format==='pdf'?'vendor/pdf-lib.js':'vendor/docx.js')]);
      await exportPaper({questions,sources:bank.sources,format,includeAnswers,title:title.trim()||'Chemistry practice paper',
        onProgress:(i,total)=>{const text=$('#export-progress');if(text)text.textContent=`Preparing ${i} of ${total} questions...`;}});
      toast(format==='pdf'?'PDF paper saved.':'Word paper saved.');
    } catch(error) {toast(`Export failed: ${error.message}`);}
    finally {exporting=false;paper();}
  }
  function editCollection(mode) {
    const editing=mode==='edit-collection', adding=mode==='add-collection';
    const choices=[...state.collections.map(c=>[c.id,c.name]),['','New collection']];
    openModal(`${modalHeader(editing?'Rename collection':adding?'Add to collection':'New collection')}
      <form class="dialog-body" id="collection-form">${adding?`<label>Collection<select name="collection">${options(choices,choices[0][0])}</select></label>`:''}
      <label id="name-field">Collection name<input name="name" maxlength="80" required value="${editing?e(collection.name):''}"></label>
      <button class="button primary" type="submit">${icon('folder-plus')}${editing?'Save name':adding?'Add questions':'Create collection'}</button></form>`);
    const form=$('#collection-form'), picker=form.elements.collection, name=form.elements.name;
    const toggle=()=>{ $('#name-field').hidden=name.disabled=!!picker?.value; };
    if(picker) picker.onchange=toggle;
    toggle();
    form.onsubmit=event=>{
      event.preventDefault();
      let current=editing?collection:state.collections.find(c=>c.id===picker?.value);
      if(!name.disabled && !name.value.trim()){name.focus();return;}
      if(!current){current={id:crypto.randomUUID(),name:name.value.trim(),ids:[]};state.collections.push(current);}
      if(editing)current.name=name.value.trim();
      if(adding)current.ids=[...new Set([...current.ids,...selected])];
      save();$('#dialog').close();render();toast(editing?'Collection renamed.':adding?'Questions added to collection.':'Collection created.');
    };
  }
  function action(button) {
    const {action,id}=button.dataset;
    if(action==='view-source') {
      state.recent=[id,...state.recent.filter(key=>key!==id)].slice(0,20);save();
      showDocument(bank.sourceMap.get(id),state.saved.includes(id));
    } else if(action==='view-question') {
      const q=bank.questionMap.get(id);
      questionModal(q,bank.sourceMap.get(q.sourceId),state.bookmarks.includes(id),selected.has(id));
    } else if(action==='library-mode'){filters.files=button.dataset.mode==='files';page=1;screen();}
    else if(action==='type-filter'){filters.type=button.dataset.type;page=1;screen();}
    else if(action==='clear-filters'){filters={...emptyFilters(),files:filters.files};page=1;screen();}
    else if(action==='previous-page'||action==='next-page') {
      page+=action==='next-page'?1:-1;results();$('.question-library, .source-filters')?.scrollIntoView();
    } else if(action==='remove-paper')select([id],false);
    else if(action==='add-paper'){select([id],true);button.disabled=true;button.innerHTML=icon('check')+'Added to paper';icons();}
    else if(action==='clear-paper')confirmAction('Clear selection',`${selected.size} selected questions`,()=>select([...selected],false),'Clear');
    else if(action==='export-pdf'||action==='export-word') exportItems(action.slice(7));
    else if(['new-collection','edit-collection','add-collection'].includes(action))editCollection(action);
    else if(action==='remove-collection-item'){collection.ids=collection.ids.filter(key=>key!==id);save();render();}
    else if(action==='delete-collection')confirmAction('Delete collection','Remove this collection?',()=>{
      state.collections=state.collections.filter(c=>c!==collection);save();navigate('library');
    },'Delete');
  }
  function change(input) {
    if(input.dataset.select)select([input.dataset.select],input.checked);
    else if(input.id==='select-page')select(items.slice((page-1)*12,page*12).map(q=>q.id),input.checked);
    else if(input.id==='include-answers')includeAnswers=input.checked;
    else if(input.id==='paper-title')title=input.value;
    else {
      const field=({'topic-filter':'topic','file-type':'fileType','search':'search','source-search':'fileSearch','sort':'sort'})[input.id];
      if(field){filters[field]=input.value;page=1;results();}
    }
  }
  return {action,change,select,results,screen,enter,selected,get filters(){return filters;}};
}
