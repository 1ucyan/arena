"use strict";
// Shared by every page script: the mode, the routes, safe markup, delegated events, the dialog,
// the toast and the patching of a re-drawn page.
// The mode: the Worker marks the pages it serves with <meta name="arena-server">. Without it (a
// folder opened from disk, GitHub Pages or any other static hosting) there is no server, and
// tournaments live only in this browser.
const localMode=!document.querySelector('meta[name="arena-server"]');
// Where the scripts are, for those loaded later (admin.js), whatever the page's address.
const SCRIPT_BASE=document.currentScript?.src||location.href;
const loaded=new Map();
function loadScript(name){
  if(!loaded.has(name))loaded.set(name,new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src=new URL(name,SCRIPT_BASE).href;
    script.onload=resolve;script.onerror=()=>{loaded.delete(name);script.remove();reject(Error('Не удалось загрузить страницу. Проверьте подключение и обновите её.'));};
    document.head.append(script);
  }));
  return loaded.get(name);
}

// Routes: «home», «mine», «admin», «admin/enter/<id>», «t/<id>», «tv/<id>», «grid/<id>»,
// «protocol/<id>». With a server they are paths (/t/<id>): the Worker answers them with the page
// and puts the tournament's name into its title and link preview. Without one they follow «#»
// (#t/<id>), the only part of an address a static host ignores.
const Routes=(()=>{
  const VALID=/^(home|mine|admin|admin\/enter\/[\da-f-]{36}|(t|tv|grid|protocol)\/[\da-f-]{36})$/i;
  const valid=r=>VALID.test(r);
  const current=()=>(localMode?location.hash.slice(1):decodeURI(location.pathname).replace(/^\/+|\/+$/g,''))||'home';
  const href=r=>localMode?'#'+r:'/'+(r==='home'?'':r);
  const url=r=>localMode?location.href.split('#')[0]+'#'+r:location.origin+href(r);
  let onRoute=null;
  function go(r,{replace=false}={}){
    if(localMode){if(replace)location.replace('#'+r);else location.hash=r;return;}
    history[replace?'replaceState':'pushState'](null,'',href(r));onRoute?.();
  }
  function listen(fn){
    onRoute=fn;
    window.addEventListener(localMode?'hashchange':'popstate',fn);
    if(localMode)return;
    // Old links with «#» opened in this tab, and links of this site, which change the page
    // without loading it again.
    window.addEventListener('hashchange',fn);
    document.addEventListener('click',ev=>{
      const a=ev.target.closest('a[href]');
      if(!a||ev.defaultPrevented||ev.button!==0||ev.metaKey||ev.ctrlKey||ev.shiftKey||ev.altKey||(a.target&&a.target!=='_self')||a.hasAttribute('download'))return;
      const to=new URL(a.href);
      if(to.origin!==location.origin||to.hash)return;
      const r=decodeURI(to.pathname).replace(/^\/+|\/+$/g,'')||'home';
      if(!valid(r))return;
      ev.preventDefault();
      if(to.pathname!==location.pathname)history.pushState(null,'',to.pathname);
      fn();
    });
  }
  return {valid,current,href,url,go,listen};
})();
const E=ArenaEngine;
const $=(s,root=document)=>root.querySelector(s);
const $$=(s,root=document)=>[...root.querySelectorAll(s)];

// Markup is written as html`…`. Every value is escaped unless it is markup already (html or raw);
// arrays are joined, and null, undefined and false leave nothing.
class Markup{constructor(text){this.text=text;}toString(){return this.text;}}
const raw=text=>new Markup(String(text));
const ESCAPES={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const esc=v=>v instanceof Markup?v.text:Array.isArray(v)?v.map(esc).join(''):v==null||v===false?'':String(v).replace(/[&<>"']/g,c=>ESCAPES[c]);
const html=(parts,...values)=>raw(parts.reduce((out,part,i)=>out+esc(values[i-1])+part));
const icon=name=>html`<svg class="icon" aria-hidden="true"><use href="#${name}"/></svg>`;
const plural=(n,one,few,many)=>{const a=n%10,b=n%100;return n+' '+(a===1&&b!==11?one:a>=2&&a<=4&&(b<12||b>14)?few:many);};
const dateLabel=d=>d?new Date(d+'T12:00:00').toLocaleDateString('ru-RU'):'';
/** The days of a tournament: «12.03.2026» for one day, «с 12.03.2026 по 14.03.2026», or '' without dates. */
const periodLabel=(start,end)=>!start?'':!end||end===start?dateLabel(start):'с '+dateLabel(start)+' по '+dateLabel(end);
const periodTitle=(start,end)=>!end||end===start?'Дата проведения':'Период проведения';

// Buttons and forms name their handler: data-act="name" on a click, data-form="name" on a submit,
// data-change="name" on a change. Pages re-render freely without wiring their buttons again.
const actions={},forms={},changes={};
document.addEventListener('click',ev=>{
  const target=ev.target.closest('[data-act]');
  if(!target||target.disabled||!actions[target.dataset.act])return;
  ev.preventDefault();actions[target.dataset.act](target,ev);
});
document.addEventListener('submit',ev=>{
  const form=ev.target,fn=forms[form.dataset.form];
  if(!fn)return;
  ev.preventDefault();fn(form,ev.submitter??null);
});
document.addEventListener('change',ev=>{const fn=changes[ev.target.dataset.change];if(fn)fn(ev.target,ev);});

let noticeTimer=0;
/** Minutes and seconds since a moment (hours too after the first hour), never below zero. */
function elapsed(since,now=Date.now()){
  const total=Math.max(0,Math.floor((now-since)/1000)),h=Math.floor(total/3600),m=Math.floor(total/60)%60,sec=String(total%60).padStart(2,'0');
  return h?h+':'+String(m).padStart(2,'0')+':'+sec:m+':'+sec;
}
// Every running match clock on the page (data-since) moves on each second.
setInterval(()=>{const now=Date.now();for(const el of document.querySelectorAll('[data-since]'))el.textContent=elapsed(Number(el.dataset.since),now);},1000);
function notify(text){
  const out=$('#notice');clearTimeout(noticeTimer);
  out.textContent=text;out.hidden=false;noticeTimer=setTimeout(()=>{out.hidden=true;},4000);
}
// Runs an action of a button: the button waits, and a failure is shown in the open dialog or as a toast.
async function run(button,fn,done=''){
  if(button)button.disabled=true;
  try{await fn();if(done)notify(done);}
  catch(e){Dialog.error(e.message)||notify(e.message);}
  finally{if(button)button.disabled=false;}
}

// The one dialog of the page. A form is closed only by its buttons, the cross or Escape, so a
// stray click beside it does not throw away what was typed.
const Dialog=(()=>{
  const box=$('#modal'),label=$('#dialogLabel'),title=$('#dialogTitle'),body=$('#dialogBody');
  let closed=null;
  function open({label:text='',step=null,title:heading,body:content,variant='',onClose=null}){
    const bar=step?html`<span class="steps" aria-hidden="true">${Array.from({length:step[1]},(_,i)=>html`<i class="${i<step[0]?'on':''}"></i>`)}</span>`:'';
    label.innerHTML=html`${bar}${step?`Шаг ${step[0]} из ${step[1]}`:text}`;
    title.textContent=heading;body.innerHTML=content;
    box.className=variant;closed=onClose;
    if(!box.open)box.showModal();
    box.scrollTop=0;
    return body;
  }
  function close(){if(box.open)box.close();}
  // An organizer key leaves the page as soon as its dialog closes.
  box.addEventListener('close',()=>{const fn=closed;closed=null;if(box.classList.contains('secret'))body.replaceChildren();fn?.();});
  box.addEventListener('click',ev=>{
    if(ev.target!==box||body.querySelector('form'))return;
    const r=box.getBoundingClientRect();
    if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)close();
  });
  $('#close').addEventListener('click',close);
  /** Shows a message in the dialog's error line; false when no dialog shows one. */
  function error(message){const out=box.open&&$('.err',body);if(out)out.textContent=message;return !!out;}
  return {open,close,error,body,get isOpen(){return box.open;}};
})();
// Help over the page or over the open dialog (a form there keeps what was typed).
const Help=(()=>{
  const box=$('#helpModal');
  const close=()=>{if(box.open)box.close();};
  $('#helpClose').addEventListener('click',close);$('#helpDone').addEventListener('click',close);
  box.addEventListener('click',ev=>{
    if(ev.target!==box)return;
    const r=box.getBoundingClientRect();
    if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)close();
  });
  function open(heading,content){$('#helpTitle').textContent=heading;$('#helpBody').innerHTML=content;if(!box.open)box.showModal();box.scrollTop=0;}
  return {open,close};
})();
const errBox=html`<div class="err" role="alert"></div>`;

// Fields of the forms.
function field(text,name,type,value,{attrs='',required=true}={}){
  return html`<label class="field">${text}<input name="${name}" type="${type}" value="${value??''}"${required?raw(' required'):''} ${raw(attrs)}></label>`;
}
// share: the buttons stand under the field, with «Поделиться» to the right of «Копировать».
function copyField(text,value,id,{share=false}={}){
  return html`<div class="copyField${share?' stacked':''}"><label for="${id}">${text}</label><div class="copyRow"><input id="${id}" readonly value="${value}" spellcheck="false"><button type="button" class="secondary" data-act="copy" data-target="${id}">${icon('copy')}Копировать</button>${
    share?html`<button type="button" class="secondary" data-act="shareLink" data-target="${id}" data-title="${text}">${icon('share')}Поделиться</button>`:''}</div></div>`;
}
// The system share sheet (phones, most browsers); where there is none, the link is copied.
actions.shareLink=async button=>{
  const input=document.getElementById(button.dataset.target),title=document.title,data={title,text:button.dataset.title,url:input.value};
  if(navigator.share&&(!navigator.canShare||navigator.canShare(data))){
    try{await navigator.share(data);}catch(e){if(e.name!=='AbortError')notify('Не удалось поделиться. Скопируйте ссылку.');}
    return;
  }
  try{await navigator.clipboard.writeText(input.value);notify('Этот браузер не умеет делиться ссылками. Ссылка скопирована — отправьте её.');}
  catch{input.select();notify('Нажмите Ctrl+C, чтобы скопировать ссылку');}
};
actions.copy=async button=>{
  const input=document.getElementById(button.dataset.target);
  try{await navigator.clipboard.writeText(input.value);notify('Скопировано');}
  catch{input.select();notify('Нажмите Ctrl+C, чтобы скопировать');}
};
/** Offers a file to save. */
function download(blob,name){
  // A long name is shortened before its extension, so the file still opens in the right program.
  const clean=name.replace(/[\\/:*?"<>|]/g,''),ext=/\.[a-z0-9]{1,5}$/i.exec(clean)?.[0]??'';
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=clean.slice(0,clean.length-ext.length).slice(0,80).trim()+ext;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}

// Names wrap by words; a word wider than its box is broken by syllables with a hyphen. CSS
// hyphens:auto would also split words that fit whole on the next line, so soft hyphens are put
// only into the words that do not fit, measured in the element's own font. Elements: .hy.
const Hyphen=(()=>{
  const SHY='­',L='[а-яёa-z]',V='[аеёиоуыэюяaeiouy]',C='[бвгджзклмнпрстфхцчшщbcdfghjklmnpqrstvwxz]',X='[йьъ]';
  // Russian syllable rules (П. Христов); Latin words are split by the same pattern of letters.
  const RULES=[[X,L+L],[V,V+L],[V+C,C+V],[C+V,C+V],[V+C,C+C+V],[V+C+C,C+C+V]].map(([a,b])=>new RegExp('('+a+')(?='+b+')','gi'));
  function syllables(word){
    let out=word;
    for(const rule of RULES)for(let prev='';prev!==out;){prev=out;out=out.replace(rule,'$1'+SHY);}
    // No piece of one letter at either end.
    return out.replace(new RegExp('^('+L+')'+SHY,'i'),'$1').replace(new RegExp(SHY+'('+L+')$','i'),'$1');
  }
  const ctx=document.createElement('canvas').getContext('2d');
  // Only the element's own text is split: a seed number inside it stays as it is.
  function fit(el){
    const nodes=[...el.childNodes].filter(n=>n.nodeType===3),width=el.clientWidth;
    let cs=null,pad=0;
    if(width){cs=getComputedStyle(el);ctx.font=cs.font;pad=parseFloat(cs.paddingLeft)+parseFloat(cs.paddingRight);}
    for(const node of nodes){
      const text=node.data.replace(/­/g,'');
      node.data=width?text.split(/(\s+)/).map(w=>/\S/.test(w)&&ctx.measureText(w).width>width-pad?syllables(w):w).join(''):text;
    }
  }
  function run(root=document){for(const el of root.querySelectorAll('.hy'))fit(el);}
  let timer=0;
  window.addEventListener('resize',()=>{clearTimeout(timer);timer=setTimeout(()=>run(),120);});
  document.fonts?.ready.then(()=>run());
  return {run,syllables};
})();

// Draws markup into an element by changing only what differs from what is shown, so a new score
// keeps the keyboard focus, a selected text, scroll positions and whatever is typed in a field.
// Nodes are matched in order by tag, id and data-key; elements marked data-morph="keep" (drawn by
// scripts, like the bracket lines) are left alone. An inline style set by a script stays while
// the new markup sets none.
const morph=(()=>{
  const keep=n=>n.nodeType===1&&n.dataset.morph==='keep';
  const same=(a,b)=>a.nodeType===b.nodeType&&a.nodeName===b.nodeName&&
    (a.nodeType!==1||(a.id===b.id&&a.getAttribute('data-key')===b.getAttribute('data-key')));
  const editing=el=>el===document.activeElement&&/^(INPUT|TEXTAREA|SELECT)$/.test(el.nodeName);
  function children(old,next){
    let o=old.firstChild;
    for(const n of [...next.childNodes]){
      while(o&&keep(o))o=o.nextSibling;
      if(o&&same(o,n)){node(o,n);o=o.nextSibling;}else old.insertBefore(n,o);
    }
    while(o){const after=o.nextSibling;if(!keep(o))o.remove();o=after;}
  }
  function node(o,n){
    if(o.nodeType!==1){if(o.nodeValue!==n.nodeValue)o.nodeValue=n.nodeValue;return;}
    for(const {name} of [...o.attributes])if(!n.hasAttribute(name)&&name!=='style')o.removeAttribute(name);
    for(const {name,value} of [...n.attributes])if(o.getAttribute(name)!==value)o.setAttribute(name,value);
    if(o.nodeName==='TEXTAREA'){if(!editing(o))o.value=n.value;return;}
    children(o,n);
    if(editing(o))return;
    if(o.nodeName==='INPUT'){if(o.value!==n.value)o.value=n.value;o.checked=n.checked;}
    else if(o.nodeName==='SELECT')o.selectedIndex=n.selectedIndex;
  }
  return (target,markup)=>{
    const t=document.createElement('template');t.innerHTML=String(markup);
    children(target,t.content);
  };
})();
