"use strict";
// Арена: «Мои турниры», the tournament page (header, tabs, matches), the match card, the podium
// and the organizer's dialogs (settings, names, a new draw, finishing, the archive).
// ─── «Мои турниры» ─────────────────────────────────────────────────────────────────────────
function summary(r){
  if(!r.doc)return r;
  const {doc}=r;let done=!!doc.finished;
  if(!done)try{done=E.derive(doc).champion!==null;}catch{}
  return {...r,name:doc.name,sport:doc.sport,date:doc.date,dateEnd:doc.dateEnd,format:doc.format,done};
}
function mine(){
  // Last opened first.
  const rows=Object.values(Store.list()).sort((x,y)=>(y.seen??0)-(x.seen??0)).map(summary);
  const item=r=>html`<div class="item"><a href="${Routes.href('t/'+r.id)}"><strong>${r.name}</strong><span class="facts"><span>${r.sport}</span>${r.date?html`<span>${periodLabel(r.date,r.dateEnd)}</span>`:''}<span>${E.labels[r.format]}</span>${
      !localMode&&r.role==='organizer'?html`<span class="mineRole">${icon('key')}Вы организатор</span>`:''}</span></a><span class="badge${r.done||r.archived?'':' live'}">${r.archived?'В архиве':r.done?'Завершён':'Идёт турнир'}</span><button class="square" data-act="forget" data-id="${r.id}" aria-label="${(localMode?'Удалить турнир ':'Убрать из списка ')+r.name}" title="${localMode?'Удалить турнир':'Убрать из списка'}">${icon('x')}</button></div>`;
  const list=items=>html`<div class="list">${items.map(item)}</div>`;
  const current=rows.filter(r=>!r.archived),archived=rows.filter(r=>r.archived);
  const legacy=localMode?Store.legacy():null,legacyCount=legacy?Object.keys(legacy).length:0;
  const legacyNote=legacyCount?html`<div class="stateNote legacy">${icon('archive')}<div><strong>Турниры прежней версии Арены: ${legacyCount}</strong><span>Новая версия хранит турниры иначе и открыть их не может. Сохраните их файлом, если они нужны, или удалите.</span><div class="toolRow">${tool('legacySave','download','Сохранить файлом')}${tool('legacyDrop','x','Удалить')}</div></div></div>`:'';
  const backup=localMode?html`<section class="settingBlock backup"><h2 class="listHeading">${icon('download')}Резервная копия</h2><p class="small">Турниры хранятся только в этом браузере. Сохраните копию в файл, чтобы перенести турниры на другой компьютер или не потерять их при очистке браузера.</p><div class="toolRow"><button class="tool" data-act="exportAll"${rows.length?'':raw(' disabled')}>${icon('download')}Сохранить копию</button><label class="tool filepick">${icon('upload')}Загрузить копию<input type="file" accept=".json,application/json" data-change="importAll" aria-label="Загрузить копию турниров"></label></div></section>`:'';
  $('#secondary').innerHTML=html`<div class="topTools"><h1 class="pageTitle">Мои турниры</h1><a class="primary" href="${Routes.href('home')}">${icon('plus')}Создать турнир</a></div>${legacyNote}${
    rows.length?html`${current.length?list(current):html`<p class="small">Активных турниров нет.</p>`}${archived.length?html`<h2 class="listHeading">${icon('archive')}Архив</h2>${list(archived)}`:''}`
    :html`<div class="panel empty">${icon('cup')}<h2>Здесь появятся ваши турниры</h2><p>Выберите формат на главной странице и создайте первый турнир, чтобы провести жеребьёвку и записать результаты матчей.</p></div>`}${backup}`;
}
actions.forget=button=>{
  const r=Store.list()[button.dataset.id];if(!r)return;
  const {name}=summary(r);
  Dialog.open({label:'Мои турниры',title:localMode?'Удалить турнир?':'Убрать из списка?',body:html`<p>${localMode
    ?html`Турнир «${name}» будет удалён из этого браузера вместе со всеми результатами. Отменить удаление нельзя.`
    :html`Турнир «${name}» исчезнет только из списка на этом устройстве. Он останется на сервере и откроется снова по своей ссылке.${r.role==='organizer'?' Права организатора на этом устройстве сохранятся.':''}`}</p>
<div class="actions"><button class="secondary" data-act="closeDialog">Отмена</button><button class="primary danger" data-act="forgetGo" data-id="${r.id}">${localMode?'Удалить турнир':'Убрать из списка'}</button></div>`});
};
actions.forgetGo=button=>{Store.forget(button.dataset.id);Dialog.close();mine();notify(localMode?'Турнир удалён':'Турнир убран из списка');};
actions.closeDialog=()=>Dialog.close();
const saveJSON=(data,name)=>download(new Blob([JSON.stringify(data,null,1)],{type:'application/json'}),name+' '+new Date().toLocaleDateString('ru-RU')+'.json');
actions.exportAll=()=>saveJSON({arena:E.VERSION,saved:new Date().toISOString(),tournaments:Store.list()},'Арена — турниры');
actions.legacySave=()=>saveJSON({arena:1,saved:new Date().toISOString(),tournaments:Store.legacy()},'Арена — турниры прежней версии');
actions.legacyDrop=()=>Dialog.open({label:'Мои турниры',title:'Удалить турниры прежней версии?',body:html`<p>Они будут удалены из этого браузера. Если они могут понадобиться, сначала сохраните их файлом.</p><div class="actions"><button class="secondary" data-act="closeDialog">Отмена</button><button class="primary danger" data-act="legacyDropGo">Удалить</button></div>`});
actions.legacyDropGo=()=>{Store.dropLegacy();Dialog.close();mine();notify('Турниры прежней версии удалены');};
function looksLikeTournament(t){
  const d=t?.doc;
  if(!TOURNAMENT_ID.test(t?.id)||!Number.isSafeInteger(t.version)||d?.v!==E.VERSION||typeof d.name!=='string'||!Object.hasOwn(E.labels,d.format)||
    !Array.isArray(d.players)||!Array.isArray(d.seed)||!d.results||typeof d.results!=='object'||!Array.isArray(d.tiebreak)||!d.tiebreak.every(k=>Object.hasOwn(E.tiebreakLabels,k)))return false;
  try{E.derive(d);return true;}catch{return false;}
}
changes.importAll=async input=>{
  const file=input.files[0];input.value='';if(!file)return;
  try{
    const data=JSON.parse(await file.text());
    if(data?.arena===1)throw Error('Это копия прежней версии Арены, новая версия её не открывает.');
    const found=Object.values(data?.tournaments??{}).filter(looksLikeTournament);
    if(!found.length)throw Error('В файле нет турниров Арены.');
    const entries=Store.list();let added=0,kept=0;
    // A tournament already here is replaced only by a newer version of itself.
    for(const t of found){if(entries[t.id]&&entries[t.id].version>=t.version){kept++;continue;}entries[t.id]={id:t.id,version:t.version,archived:!!t.archived,doc:t.doc,seen:t.seen??Date.now()};added++;}
    try{Store.write(entries);}catch{throw Error('Браузер не смог сохранить турниры. Проверьте место для локального хранения.');}
    mine();notify('Загружено турниров: '+added+(kept?', уже были здесь: '+kept:''));
  }catch(e){notify(e instanceof SyntaxError?'Файл повреждён или это не копия Арены.':e.message);}
};

// ─── The tournament page ───────────────────────────────────────────────────────────────────
const tool=(act,ic,text)=>html`<button class="tool" data-act="${act}">${icon(ic)}${text}</button>`;
// The organizer's tools, folded into one line until opened; viewers see none of it.
let manageOpen=false;
document.addEventListener('toggle',ev=>{if(ev.target.id==='manage')manageOpen=ev.target.open;},true);
function roleBar(s){
  if(!isOrganizer())return '';
  const tools=active.archived?tool('unarchive','archive','Вернуть из архива')
    :s.finished?html`${tool('reopen','flag','Возобновить турнир')}${tool('archive','archive','Перенести в архив')}`
    :html`${tool('settings','sliders','Настройки')}${tool('finish','flag','Завершить турнир')}`;
  return html`<details class="roleBar organizer" id="manage"${manageOpen?raw(' open'):''}><summary><span class="roleTag">${icon('key')}Управление турниром</span><span class="chevron">${icon('down')}</span></summary><div class="toolRow">${tools}${localMode?'':tool('access','key','Доступ организатора')}</div></details>`;
}
const stateNote=(ic,title,text)=>html`<div class="stateNote">${icon(ic)}<div><strong>${title}</strong><span>${text}</span></div></div>`;
const TABS={table:'Турнирная таблица',matches:'Расписание',roster:'Участники'};
// The page keeps its usual width and grows, up to the window, when the bracket or a table of
// meetings is wider, so that it shows whole without scrolling sideways.
function fitPage(){
  const root=$('#secondary');
  root.style.removeProperty('--fit');
  if(!document.body.classList.contains('tournament'))return;
  const need=Math.max(0,...$$('.bracket,.tablescroll',root).map(el=>el.scrollWidth-el.clientWidth));
  if(need>0)root.style.setProperty('--fit',Math.ceil(root.offsetWidth+need+4)+'px');
}
let fitFrame=0;
window.addEventListener('resize',()=>{cancelAnimationFrame(fitFrame);fitFrame=requestAnimationFrame(fitPage);});
// The tabs follow the ARIA tabs pattern: one tab stop, the arrows, Home and End move between them.
const tabList=()=>html`<div class="tabs" role="tablist" aria-label="Разделы турнира">${Object.entries(TABS).map(([k,text])=>html`<button role="tab" id="tab-${k}" aria-selected="${tab===k}" aria-controls="tabBody" tabindex="${tab===k?0:-1}" data-act="tab" data-tab="${k}">${text}</button>`)}</div>`;
document.addEventListener('keydown',ev=>{
  const current=ev.target.closest?.('[role="tab"]');if(!current)return;
  const all=$$('[role="tab"]',current.parentElement),i=all.indexOf(current);
  const to={ArrowRight:i+1,ArrowLeft:i-1,Home:0,End:all.length-1}[ev.key];
  if(to===undefined)return;
  ev.preventDefault();const next=all[(to+all.length)%all.length];
  next.focus();next.click();
});
function tabMarkup(s,editable){
  if(tab==='table')return Board.tableTab(s,editable);
  if(tab==='roster')return html`${editable?html`<div class="tabTools">${tool('rename','edit','Изменить имена')}</div>`:''}<div class="panel"><ol class="rosterList">${s.players.map((_,id)=>html`<li>${Board.who(s,id)}</li>`)}</ol></div>`;
  const byLabel=new Map();
  for(const m of s.matches)(byLabel.get(m.label)??byLabel.set(m.label,[]).get(m.label)).push(m);
  return html`${[...byLabel].map(([label,ms])=>html`<section class="panel"><h3>${label}</h3>${ms.map(m=>matchRow(s,m,editable))}</section>`)}`;
}
// A new score changes only what differs on the page (morph in core.js): the focus, a selected
// text and the scroll of a wide bracket or table stay where the reader left them.
function dashboard(){
  // A copy for the page, so only this page (and only the organizer) shows the seed numbers.
  const s={...active.state,showSeeds:isOrganizer()},editable=canEdit();
  const played=s.matches.reduce((n,m)=>n+Number(!!m.score)+(m.draws?.length??0),0);
  const root=$('#secondary');
  document.body.classList.add('tournament');
  const status=active.archived?stateNote('archive','Турнир в архиве','Результаты закрыты для изменений.'+(isOrganizer()?' Верните турнир из архива, чтобы продолжить.':''))
    :s.finished?stateNote('flag','Турнир завершён','Организатор закрыл результаты для изменений.'):'';
  const champion=s.champion===null?'':html`<button class="resultBanner" data-act="podium"><span class="resultText"><span>Победитель турнира</span><strong class="hy">${s.players[s.champion]}</strong></span><span class="resultSide">${icon('cup')}<b>Пьедестал</b></span></button>`;
  morph(root,html`<section class="scoreHeader"><div class="scoreTop"><span class="eventType"><span>${s.sport}</span><span>${E.labels[s.format]}</span></span></div>
<h1>${s.name}</h1><dl class="eventFacts">${s.date?html`<div><dt>${periodTitle(s.date,s.dateEnd)}</dt><dd>${periodLabel(s.date,s.dateEnd)}</dd></div>`:''}${s.referee?html`<div><dt>Главный судья</dt><dd>${s.referee}</dd></div>`:''}<div><dt>Участники</dt><dd>${s.players.length}</dd></div><div><dt>Сыграно матчей</dt><dd>${played}</dd></div></dl>
<div class="headTools"><a class="shareBtn" href="${Routes.href('tv/'+active.id)}">${icon('tv')}Табло текст</a><a class="shareBtn" href="${Routes.href('grid/'+active.id)}">${icon('grid')}Табло сетка</a>${localMode?'':html`<button class="shareBtn" data-act="share">${icon('qr')}Ссылки</button>`}<a class="shareBtn" href="${Routes.href('protocol/'+active.id)}">${icon('download')}Экспорт</a></div></section>
${roleBar(s)}${status}${champion}
${tabList()}<div id="tabBody" role="tabpanel" aria-labelledby="tab-${tab}">${tabMarkup(s,editable)}</div>`);
  if(tab==='table'){Board.connect($('#tabBody'),{onWiden:fitPage});fitPage();}else fitPage();
  Hyphen.run(root);
}
// Another tab starts from an empty panel, so nothing of the previous one is reused.
actions.tab=button=>{if(tab===button.dataset.tab)return;tab=button.dataset.tab;$('#tabBody')?.replaceChildren();dashboard();};

function matchStatus(s,m){
  if(m.score)return m.winner===null?'Ничья':m.score[0]===m.score[1]?'Тай-брейк: '+s.players[m.winner]:'Завершён';
  return Board.isLive(m)?html`<span class="liveTag">${Board.running(m)}</span>`:m.draws?.length?'Переигровка':'Ожидается';
}
function matchRow(s,m,editable){
  const live=Board.isLive(m),shown=m.score??(live?m.live:null),status=matchStatus(s,m);
  const meta=[editable&&status,m.court&&'Площадка '+m.court,m.referee&&'Судья: '+m.referee].filter(Boolean);
  const side=editable?html`<button data-act="match" data-key="${m.key}">${m.score?'Исправить':live?'Обновить счёт':'Ввести счёт'}</button>`:html`<small class="small">${status}</small>`;
  return html`<div class="match${live?' isLive':''}"><span class="hy">${Board.who(s,m.a)}</span><span class="score">${shown?shown.join(' : '):'—'}</span><span class="hy">${Board.who(s,m.b)}</span>${side}${meta.length?html`<small class="matchMeta">${meta.map((part,i)=>html`${i?' · ':''}${part}`)}</small>`:''}</div>`;
}

// ─── Podium ────────────────────────────────────────────────────────────────────────────────
function showPodium(s){
  const places=E.podium(s);if(!places.length)return;
  Dialog.open({label:'Турнир завершён',title:'Пьедестал почёта',variant:'awards',body:html`<p class="awardsEvent">${s.name}</p><ol class="medalList">${
    places.map((ids,i)=>html`<li class="medalRow medal${i+1}"><span class="medalNumber" aria-hidden="true">${i+1}</span><div><small class="vh">${i+1} место: </small><strong>${ids.map((id,k)=>html`${k?raw('<br>'):''}${s.players[id]}`)}</strong></div></li>`)}</ol><button class="primary awardsDone" data-act="podiumDone">К турнирной таблице</button>`});
}
actions.podium=()=>showPodium(active.state);
actions.podiumDone=()=>{Dialog.close();tab='table';dashboard();};

// ─── The match card: court and referee, start the match and keep its score, then the result ─
function readScore(value){
  if(typeof value!=='string'||!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value)))throw Error('Введите целое число от 0.');
  return Number(value);
}
const scoreField=(player,name,value)=>html`<div class="scoreField"><label for="score-${name}">${player}</label><div class="scoreCounter"><button type="button" data-act="scoreStep" data-step="-1" aria-label="Уменьшить счёт: ${player}">−</button><input required id="score-${name}" name="${name}" type="text" value="${value??0}" inputmode="numeric" pattern="[0-9]+" placeholder="0" title="Целое число от 0" autocomplete="off"><button type="button" data-act="scoreStep" data-step="1" aria-label="Увеличить счёт: ${player}">+</button></div></div>`;
actions.match=button=>{
  if(!canEdit())return;
  const s=active.state,m=s.matches.find(x=>x.key===button.dataset.key);if(!m)return;
  const live=Board.isLive(m),shown=m.score??m.live;
  const referees=[...new Set([s.referee,...s.matches.map(x=>x.referee)].filter(Boolean))];
  // A participant plays one match at a time: while one of them is playing elsewhere, this match cannot start.
  const busy=!m.score&&!live?E.busy(s,m):null;
  // The result button comes first in the form, so Enter saves the result.
  const main=m.score?html`<button class="primary" name="action" value="final">Исправить результат</button>`
    :html`<button class="primary" name="action" value="final">${live?'Завершить матч':'Сохранить результат'}</button>${busy?'':html`<button class="secondary" name="action" value="live">${live?'Обновить счёт':'Начать матч'}</button>`}`;
  Dialog.open({label:m.label,title:'Матч',body:html`<p class="matchState">Статус: <b>${m.score?'Завершён':live?html`<span class="liveTag">${Board.running(m)}</span>`:'Не начат'}</b></p>${
    busy?html`<p class="small note">Начать матч нельзя: «${s.players[busy.player]}» сейчас играет другой матч (${busy.match.label}${busy.match.court?', площадка '+busy.match.court:''}).</p>`:''}${
    m.draws?.length?html`<p class="small">Предыдущие ничьи: ${m.draws.map(d=>d.join(' : ')).join(', ')}. Введите счёт переигровки.</p>`:''}
<form data-form="score" data-key="${m.key}"><div class="columns">${field('Площадка','court','text',m.court,{attrs:'maxlength="30" placeholder="Например, 1" autocomplete="off"',required:false})}${field('Судья матча','referee','text',m.referee,{attrs:'maxlength="150" list="referees" placeholder="Имя и фамилия" autocomplete="off"',required:false})}</div>
<datalist id="referees">${referees.map(r=>html`<option value="${r}">`)}</datalist>
<div class="columns">${scoreField(s.players[m.a],'a',shown?.[0])}${scoreField(s.players[m.b],'b',shown?.[1])}</div>
<label class="field" id="tie" hidden>Исход при равном счёте<select name="tie"><option value="">Ничья и переигровка</option><option value="${m.a}">Победа в тай-брейке: ${s.players[m.a]}</option><option value="${m.b}">Победа в тай-брейке: ${s.players[m.b]}</option></select></label>${errBox}
<div class="actions matchActions">${main}</div>${m.score?'':html`<div class="minorActions"><button class="textBtn" name="action" value="plan" formnovalidate>Сохранить только площадку и судью</button>${live?html`<button class="textBtn" name="action" value="stop" formnovalidate>Матч не начался</button>`:''}</div>`}</form>`});
  const form=$('[data-form="score"]'),{a,b,tie}=form.elements;
  // With draws allowed, a level score in a match that needs a winner is a replay or a tie-break.
  const sync=()=>{$('#tie').hidden=!(s.allowDraw&&m.phase!=='league'&&a.value!==''&&b.value!==''&&Number(a.value)===Number(b.value));};
  for(const input of [a,b])input.addEventListener('input',()=>{
    const message=input.value&&(!/^\d+$/.test(input.value)||!Number.isSafeInteger(Number(input.value)))?'Введите целое число от 0.':'';
    input.setCustomValidity(message);Dialog.error(message);sync();
  });
  sync();if(m.winner!==null&&m.score?.[0]===m.score?.[1])tie.value=String(m.winner);
};
actions.scoreStep=button=>{
  const input=button.parentElement.querySelector('input'),value=Number(input.value);
  input.value=String(Math.min(Number.MAX_SAFE_INTEGER,Math.max(0,(Number.isSafeInteger(value)&&value>=0?value:0)+Number(button.dataset.step))));
  input.dispatchEvent(new Event('input',{bubbles:true}));
};
forms.score=(form,submitter)=>run(submitter??$('.primary',form),async()=>{
  const key=form.dataset.key,action=submitter?.value||'final',d=new FormData(form),text=name=>String(d.get(name)??'').trim();
  const before=active.state,wasLive=Board.isLive(before.matches.find(x=>x.key===key));
  const live=action==='live'?[readScore(d.get('a')),readScore(d.get('b'))]:action==='stop'?null:undefined;
  let next=E.setMatch(active.doc,key,{court:text('court'),referee:text('referee'),live});
  // What the match had just before its result (with the court and referee of this form): an
  // undo puts it back.
  const previous=next.results[key]?structuredClone(next.results[key]):null;
  if(action==='final')next=E.setResult(next,key,readScore(d.get('a')),readScore(d.get('b')),d.get('tie')?Number(d.get('tie')):null);
  await save(next);Dialog.close();render();
  if(action!=='final'){notify(action==='live'?(wasLive?'Счёт обновлён':'Матч начался'):action==='stop'?'Матч возвращён в ожидание':'Площадка и судья сохранены');return;}
  const after=active.state,m=after.matches.find(x=>x.key===key);
  offerUndo(key,previous,m?.score?'Результат сохранён: '+after.players[m.a]+' '+m.score.join(' : ')+' '+after.players[m.b]:'Ничья сохранена. Откройте эту пару для переигровки.');
  if(after.champion!==null&&JSON.stringify(E.podium(before))!==JSON.stringify(E.podium(after)))showPodium(after);
});

// ─── Undo of a result: for a minute after it is saved, on the device that saved it ──────────
// The match gets back what it had (a running match runs on with its score and clock), and the
// pairs the result formed come apart. Refused once one of those pairs has a result of its own,
// or when the result has been changed since (on this or another device).
const UNDO_TIME=60000;
let undo=null,undoTimer=0;
function offerUndo(key,previous,message){
  undo={id:active.id,key,previous,saved:structuredClone(active.doc.results[key]??null),until:Date.now()+UNDO_TIME};
  $('#undoText').textContent=message;
  clearInterval(undoTimer);undoTimer=setInterval(showUndo,1000);showUndo();
}
function dropUndo(){undo=null;clearInterval(undoTimer);undoTimer=0;$('#undoBar').hidden=true;}
function showUndo(){
  const left=undo?undo.until-Date.now():0;
  if(!undo||left<=0||view!=='board'||active?.id!==undo.id||!canEdit()){dropUndo();return;}
  $('#undoBtn').textContent='Отменить результат · '+elapsed(0,left);
  $('#undoBar').hidden=false;
}
actions.undoResult=button=>run(button,async()=>{
  if(!undo||Date.now()>undo.until||active?.id!==undo.id){dropUndo();throw Error('Отменить результат можно только в течение минуты после сохранения.');}
  const {key,previous,saved}=undo;
  if(JSON.stringify(active.doc.results[key]??null)!==JSON.stringify(saved)){dropUndo();throw Error('Результат этого матча уже изменён, отменить нельзя.');}
  const next=E.restore(active.doc,key,previous);
  await save(next);dropUndo();Dialog.close();render();
  notify(Board.isLive(active.state.matches.find(x=>x.key===key)??{})?'Результат отменён, матч снова идёт':'Результат отменён');
});

// ─── Organizer: settings, names, a new draw, finishing and the archive ─────────────────────
actions.settings=()=>{
  const s=active.state,locked=E.started(active.doc);
  Dialog.open({label:'Управление турниром',title:'Настройки',body:html`${formatChip(s.format)}<form data-form="settings">${detailFields(s,false)}${drawSwitch(s.allowDraw,locked)}${locked?html`<p class="small">Ничью можно включить или выключить только до первого матча.</p>`:''}
<fieldset class="group"><legend>Определение мест</legend>${priorityIntro}${priorityList(s.tiebreak)}${priorityOutro}</fieldset>${s.format==='double'?finalResetChoice(active.doc.finalReset!==false):''}${errBox}
<div class="actions"><button class="primary">Сохранить настройки</button></div></form>
<section class="settingBlock"><h3>Участники</h3><p class="small">Исправьте опечатки в именах. Пары и результаты не изменятся.</p><button class="secondary" data-act="rename">${icon('edit')}Изменить имена</button></section>
<section class="settingBlock"><h3>Жеребьёвка</h3><p class="small">${locked?'Провести жеребьёвку заново можно только до первого матча.':'Участники будут заново распределены, можно изменить учёт посева. Формат турнира останется прежним: другой формат выбирается на главной странице при создании турнира.'}</p><button class="secondary" data-act="redraw"${locked?raw(' disabled'):''}>${icon('shuffle')}Провести жеребьёвку заново</button></section>`});
  prioritySort($('#priority'));
};
// New points, places or the extra final can reorder a finished stage; the engine refuses a change
// that would take away a meeting already played.
forms.settings=(form,button)=>run(button,async()=>{
  const changes={...readDetails(form),tiebreak:priorityOrder()};
  if(active.doc.format==='double')changes.finalReset=readFinalReset(form);
  await commit(E.configure(active.doc,changes),'Настройки сохранены');
});
actions.rename=()=>{
  const s=active.state;
  Dialog.open({label:'Управление турниром',title:'Имена участников',body:html`<form data-form="names">${rosterInputs(s.players,s.players.length)}${errBox}<div class="actions"><button class="primary">Сохранить имена</button></div></form>`});
};
forms.names=(form,button)=>run(button,async()=>{
  const names=rosterValues(form);checkNames(names);
  await commit(E.rename(active.doc,names),'Имена сохранены');
});
actions.redraw=()=>Dialog.open({label:'Управление турниром',title:'Новая жеребьёвка',body:html`<p>Участники будут заново распределены в формате «${E.labels[active.doc.format]}». Назначенные площадки и судьи матчей сбросятся.</p>
${seedSelect(active.doc.seeds??0,active.doc.players.length,' id="redrawSeeds"',active.doc.format)}<p class="small">Сеяные — первые участники списка на вкладке «Участники», по порядку номеров.</p>${errBox}
<div class="actions"><button class="secondary" data-act="closeDialog">Отмена</button><button class="primary" data-act="redrawGo">${icon('shuffle')}Провести жеребьёвку</button></div>`});
actions.redrawGo=button=>run(button,async()=>{
  tab='table';await commit(E.redraw(active.doc,active.doc.format,active.doc.finalReset,Number($('#redrawSeeds').value)),'Жеребьёвка проведена заново');
});
actions.finish=()=>Dialog.open({label:'Управление турниром',title:'Завершить турнир',body:html`<p>${active.state.champion===null?'Победитель ещё не определён, несыгранные матчи останутся без результата.':'Все матчи сыграны.'} После завершения результаты нельзя изменить, пока вы не возобновите турнир. Завершённый турнир можно перенести в архив.</p>${errBox}
<div class="actions"><button class="secondary" data-act="closeDialog">Отмена</button><button class="primary" data-act="finishGo">${icon('flag')}Завершить турнир</button></div>`});
actions.finishGo=button=>run(button,()=>commit(E.finish(active.doc,true),'Турнир завершён'));
actions.reopen=button=>run(button,()=>commit(E.finish(active.doc,false),'Турнир возобновлён'));
async function setArchived(flag){
  let info;
  try{info=await Store.archive(active,flag);}catch(e){if(e.status===403||e.status===409)reload().catch(()=>{});throw e;}
  active={...active,version:info.version,archived:flag};Store.remember(active);render();
}
actions.archive=button=>run(button,()=>setArchived(true),'Турнир перенесён в архив');
actions.unarchive=button=>run(button,()=>setArchived(false),'Турнир возвращён из архива');
