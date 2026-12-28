import {escapeHtml as e, TYPES} from './lib.mjs';
import {$, icon, icons, iconButton, bookmark, openModal, modalHeader} from './ui.mjs';

export const pdfLink = (source,page=1) => `<a class="button secondary" href="${e(source.path)}#page=${page}" target="_blank" rel="noopener">${icon('external-link')}Original source</a>`;
export const downloadLink = source => `<a class="button secondary source-pdf" href="${e(source.path)}" download="${e(source.name)}" aria-label="Download PDF" title="Download PDF">${icon('file-down')}<span>Download PDF</span></a>`;

export async function showDocument(source, saved) {
  openModal(`${modalHeader(source.topic, source.typeLabel)}
    <div class="document-actions">${bookmark(source.id,saved,true)}<span>Aristo · PDF</span>${pdfLink(source)}${downloadLink(source)}</div>
    <div class="document-toolbar">${iconButton('document-prev','chevron-left','Previous page')}
      <label><span>Page</span><input id="document-page" aria-label="Document page" type="number" min="1" max="${source.pages}" value="1"><span>/ ${source.pages}</span></label>
      ${iconButton('document-next','chevron-right','Next page')}<span class="toolbar-divider"></span>
      ${iconButton('document-zoom-out','minus','Zoom out')}<output id="document-zoom">100%</output>${iconButton('document-zoom-in','plus','Zoom in')}${iconButton('document-fit','maximize','Fit width')}
    </div><div id="document-content" class="document-content" aria-live="polite"></div>`,'document-dialog');
  const content=$('#document-content'), input=$('#document-page');
  const control = name => $(`[data-action="document-${name}"]`);
  let page=1, zoom=100, revision=0;
  async function draw() {
    const current=++revision;
    page=Math.max(1,Math.min(page,source.pages));
    input.value=page;
    control('prev').disabled=page===1;
    control('next').disabled=page===source.pages;
    control('zoom-out').disabled=zoom===60;
    control('zoom-in').disabled=zoom===200;
    $('#document-zoom').textContent=`${zoom}%`;
    content.innerHTML='<div class="loading"><span class="spinner"></span>Loading document...</div>';
    try {
      const {sourcePage} = await import('./rendering.mjs');
      const canvas = await sourcePage(source,page,Math.min(3,Math.max(1.6,devicePixelRatio)*zoom/80));
      if(current!==revision || !content.isConnected) return;
      canvas.className='document-page-image';
      canvas.style.width=`${zoom}%`;
      canvas.setAttribute('aria-label',`${source.title} · ${page}`);
      content.replaceChildren(canvas);
      content.scrollTop=0;
    } catch {
      if(current===revision) content.textContent='Document could not be loaded.';
    }
  }
  input.onchange=()=>{ page=Math.trunc(input.valueAsNumber)||page; draw(); };
  control('prev').onclick=()=>{ page--; draw(); };
  control('next').onclick=()=>{ page++; draw(); };
  control('zoom-in').onclick=()=>{ zoom+=20; draw(); };
  control('zoom-out').onclick=()=>{ zoom-=20; draw(); };
  control('fit').onclick=()=>{ zoom=100; draw(); };
  await draw();
}

export async function questionImage(target,q,source,answer=false) {
  target.innerHTML=`<div class="quiz-pdf-toolbar"><span data-content>${e(q.topic)}</span>
    ${iconButton('zoom','zoom-in','Zoom in','','aria-pressed="false"')}</div>
    <div class="question-render quiz-pdf-scroll" role="region" aria-label="${answer?'Marking scheme':'Question from the original PDF'}">
      <div class="loading" role="status"><span class="spinner"></span>Loading question...</div>
    </div>`;
  const button=target.querySelector('button'), viewer=target.querySelector('.question-render');
  button.onclick=()=>{
    const enlarged=target.classList.toggle('is-enlarged');
    button.title=enlarged?'Fit width':'Zoom in';
    button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-pressed',String(enlarged));
    button.innerHTML=icon(enlarged?'zoom-out':'zoom-in');
    viewer.tabIndex=enlarged?0:-1;
    viewer.scrollLeft=0;
    icons();
  };
  icons();
  try {
    const {renderQuestion} = await import('./rendering.mjs');
    await renderQuestion(viewer,q,source,answer,{scale:2.7});
  } catch {
    viewer.innerHTML=`<p class="error-inline">Text preview. Diagrams and formatting may be missing.</p><p class="answer-text">${e(answer?q.answerText || q.answer:q.text)}</p>`;
  }
}

export function questionModal(q,source,saved,selected) {
  openModal(`${modalHeader(q.code,q.topic)}
    <div class="question-dialog-meta"><span>${e(TYPES[q.type])}</span><span>Aristo</span>${bookmark(q.id,saved)}
      <button class="text-button" data-action="add-paper" data-id="${e(q.id)}" ${selected?'disabled':''}>${icon(selected?'check':'plus')}${selected?'Added to paper':'Add to paper'}</button></div>
    <div class="dialog-body"><div class="quiz-pdf-paper" id="question-view"></div>
      <details class="answer-reveal"><summary>${q.answer?'Show answer':'Show marking scheme'}</summary><div class="quiz-pdf-paper" id="answer-view"></div></details>
    </div><div class="dialog-footer">${pdfLink(source,q.sourcePage)}<button class="button secondary" data-action="close-dialog">Close</button></div>`,'question-dialog');
  questionImage($('#question-view'),q,source);
  $('.answer-reveal').addEventListener('toggle',()=>questionImage($('#answer-view'),q,source,true),{once:true});
}
