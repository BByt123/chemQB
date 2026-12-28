import {escapeHtml as e} from './lib.mjs';

export const $ = selector => document.querySelector(selector);
export const icon = name => `<i data-lucide="${name}" aria-hidden="true"></i>`;
export const icons = () => window.lucide?.createIcons();
export const iconButton = (action,name,label,id='',extra='') =>
  `<button type="button" class="icon-button" data-action="${action}" title="${e(label)}" aria-label="${e(label)}" data-id="${e(id)}" ${extra}>${icon(name)}</button>`;

let toastTimer;
export function toast(text) {
  $('#toast').textContent = text;
  $('#toast').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>$('#toast').classList.remove('visible'),4000);
}

export function bookmark(id,saved,file=false) {
  const label = file ? (saved?'Remove saved file':'Save file') : (saved?'Remove bookmark':'Save question');
  return `<button class="icon-button bookmark ${saved?'is-saved':''}" data-id="${e(id)}" data-action="${file?'save-file':'bookmark'}" aria-pressed="${saved}" title="${label}" aria-label="${label}">${icon('bookmark')}</button>`;
}

export function modalHeader(title,subtitle='') {
  return `<div class="dialog-header"><div><h2 id="dialog-title">${e(title)}</h2>${subtitle?`<p>${e(subtitle)}</p>`:''}</div>${iconButton('close-dialog','x','Close')}</div>`;
}
export function openModal(html, className='') {
  const dialog = $('#dialog');
  dialog.className = className;
  dialog.innerHTML = html;
  dialog.showModal();
  dialog.scrollTop = 0;
  icons();
}
export function confirmAction(title,text,action,button=title,danger=true) {
  openModal(`${modalHeader(title)}<div class="dialog-body"><p>${e(text)}</p>
    <div class="form-actions"><button class="button secondary" data-action="close-dialog">Cancel</button>
    <button id="confirm" class="button ${danger?'danger':'primary'}">${e(button)}</button></div></div>`);
  $('#confirm').onclick=()=>{ $('#dialog').close(); action(); };
}
export function download(blob, name) {
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;
  link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
