"use strict";
// Арена: the protocol, the printable record of a tournament, and its Excel and CSV files.
// ─── Protocol: the printable record of the tournament, and its Excel and CSV files ──────────
const MATCH_COLUMNS=['№','Участник 1','Счёт','Участник 2','Результат','Площадка','Судья'];
function protocolData(s){
  const name=id=>s.players[id];
  const played=s.matches.reduce((n,m)=>n+Number(!!m.score)+(m.draws?.length??0),0);
  const status=active.archived?'В архиве':s.finished?'Завершён':s.champion!==null?'Победитель определён':'Идёт';
  const facts=[['Вид спорта',s.sport],['Формат',E.labels[s.format]],...(s.date?[[periodTitle(s.date,s.dateEnd),periodLabel(s.date,s.dateEnd)]]:[]),['Главный судья',s.referee||'—'],
    ['Участников',s.players.length],['Сыграно матчей',played],['Очки: победа / ничья / поражение',s.points.win+' / '+s.points.draw+' / '+s.points.loss],['Статус',status]];
  // Places of everyone once there is a champion (E.places); the podium otherwise.
  const map=E.places(s),places=[];
  if(map)[...map].sort((a,b)=>a[1]-b[1]).forEach(([id,place])=>places.push([place,name(id)]));
  else E.podium(s).forEach((ids,i)=>ids.forEach(id=>places.push([i+1,name(id)])));
  const tables=(s.format==='groups'?Object.keys(s.groups):[null]).map(g=>{const st=Board.standings(s,g);return {title:st.title,rows:st.rows.map(r=>Board.cells(s,r))};});
  const stages=new Map();
  for(const m of s.matches)(stages.get(m.label)??stages.set(m.label,[]).get(m.label)).push(m);
  const result=m=>m.score?(m.winner===null?'Ничья':'Победа: '+name(m.winner)+(m.score[0]===m.score[1]?' (тай-брейк)':'')):Board.isLive(m)?'Идёт':'Не сыгран';
  const matches=[...stages].map(([label,ms])=>({label,rows:ms.map((m,i)=>[i+1,name(m.a),m.score?m.score.join(' : '):Board.isLive(m)?m.live.join(' : '):'—',name(m.b),
    result(m)+(m.draws?.length?'; переигровка после '+m.draws.map(d=>d.join(' : ')).join(', '):''),m.court||'',m.referee||''])}));
  return {facts,places,tables,matches};
}
// num: the columns of numbers and scores, centred.
const protocolTable=(head,rows,num=[0])=>{
  const cls=i=>num.includes(i)?raw(' class="num"'):'';
  return html`<table class="protocolTable"><thead><tr>${head.map((h,i)=>html`<th${cls(i)}>${h}</th>`)}</tr></thead><tbody>${rows.map(r=>html`<tr>${r.map((v,i)=>html`<td${cls(i)}>${v}</td>`)}</tr>`)}</tbody></table>`;
};
function protocolPage(){
  const s=active.state,d=protocolData(s),blank='\u00a0'.repeat(28);
  $('#secondary').innerHTML=html`<div class="protocolTools"><a class="tool" href="${Routes.href('t/'+active.id)}">← К турниру</a><span class="toolRow"><button class="primary" data-act="protocolPrint">${icon('print')}Печать</button><button class="tool" data-act="protocolXlsx">${icon('download')}Excel</button><button class="tool" data-act="protocolCsv">${icon('download')}CSV</button></span></div>
<article class="protocol"><p class="protocolKicker">Протокол соревнования</p><h1>${s.name}</h1>
<dl class="protocolFacts">${d.facts.map(([k,v])=>html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
<section><h2>Итоговые места</h2>${d.places.length?protocolTable(['Место','Участник'],d.places):html`<p class="small">Победитель ещё не определён.</p>`}</section>
${d.tables.map(tb=>html`<section><h2>${tb.title}</h2>${protocolTable(Board.columns,tb.rows,[0,2,3,4,5,6,7,8,9])}</section>`)}
<section><h2>Матчи</h2>${d.matches.length?d.matches.map(st=>html`<h3>${st.label}</h3>${protocolTable(MATCH_COLUMNS,st.rows,[0,2])}`):html`<p class="small">Матчей пока нет.</p>`}</section>
<footer class="signatures"><p><span>Главный судья</span><i></i><span>/ ${s.referee||blank} /</span></p><p><span>Главный секретарь</span><i></i><span>/ ${blank} /</span></p>
<p class="small">Протокол сформирован ${new Date().toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})}.</p></footer></article>`;
}
function protocolSheets(){
  const s=active.state,d=protocolData(s),table=rows=>rows.map(r=>({...r,border:true}));
  const summary={name:'Протокол',widths:[34,40],center:[0],rows:[{cells:[s.name],style:'title'},{cells:['Протокол соревнования']},{cells:[]},
    ...d.facts.map(([k,v])=>({cells:[k,v]})),{cells:[]},{cells:['Итоговые места'],style:'bold'},
    ...(d.places.length?table([{cells:['Место','Участник'],style:'head'},...d.places.map(r=>({cells:r}))]):[{cells:['Победитель ещё не определён']}])]};
  const tables=d.tables.map(tb=>({name:tb.title,widths:[8,34,8,9,8,11,9,11,9,8],center:[0,2,3,4,5,6,7,8,9],rows:table([{cells:Board.columns,style:'head'},...tb.rows.map(r=>({cells:r}))])}));
  const matches={name:'Матчи',widths:[26,5,30,9,30,36,11,24],center:[1,3],rows:table([{cells:['Этап',...MATCH_COLUMNS],style:'head'},...d.matches.flatMap(st=>st.rows.map(r=>({cells:[st.label,...r]})))])};
  return [summary,...tables,matches];
}
actions.protocolPrint=()=>window.print();
actions.protocolXlsx=()=>download(ArenaExport.xlsx(protocolSheets()),active.doc.name+' — протокол.xlsx');
actions.protocolCsv=()=>download(ArenaExport.csv(protocolSheets()),active.doc.name+' — протокол.csv');
