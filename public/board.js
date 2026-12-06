"use strict";
// The graphic part of a tournament: brackets, the table of meetings and the standings.
// Tiles are buttons only when editable; viewers and the screens get the same tiles as text.
const Board=(()=>{
  const knockFormat=s=>E.knockFormat(s.format);
  const isLive=m=>!!m.live&&!m.score;
  // Bracket lines: a tile or a bye is a node, and each participant row names the node it came from.
  const data=(name,value)=>value?raw(' data-'+name+'="'+esc(value)+'"'):'';

  // The champion's crown, on the screen of a finished tournament.
  const crowned=(name,on)=>on?html`<span class="crowned">${icon('crown')}<span>${name}</span></span>`:html`<span>${name}</span>`;
  // The organizer sees the seed number next to a seeded participant (s.showSeeds, set by the page).
  const who=(s,id)=>s.showSeeds&&id<(s.seeds??0)?html`${s.players[id]}<span class="seedNo" title="Номер посева"><span class="vh">, посев </span>${id+1}</span>`:s.players[id];
  const roman=place=>['I','II','III'][place-1]??String(place);
  // The time since a running match started (newer documents only); core.js keeps it ticking.
  const clock=m=>isLive(m)&&m.started?html`<span class="matchClock" data-since="${m.started}" title="Время с начала матча">${elapsed(m.started)}</span>`:'';
  const running=m=>m.started?html`Идёт ${clock(m)}`:'Идёт';

  /** link: {node, from:[node,node], caption, crown}. crown: the winner of this match is the champion. */
  function matchTile(s,m,link,editable){
    const live=isLive(m),shown=m.score??(live?m.live:null);
    const parts=[link.caption,live&&running(m),m.court&&'Площадка '+m.court].filter(Boolean);
    const info=parts.length?html`${parts.map((part,i)=>html`${i?' · ':''}${part}`)}`:'';
    const inner=html`${m.draws?.length?html`<small class="replayLabel">Переигровка после ${m.draws.at(-1).join(' : ')}</small>`:''}${info?html`<small class="fixtureInfo">${info}</small>`:''}${
      [m.a,m.b].map((id,i)=>html`<span class="fixtureTeam${m.winner===id?' won':''}"${data('from',link.from?.[i])}>${crowned(who(s,id),link.crown&&m.winner===id)}<b>${shown?shown[i]:'—'}</b></span>`)}`;
    const cls='fixture'+(live?' live':'');
    if(!editable)return html`<div class="${cls}"${data('node',link.node)}>${inner}</div>`;
    const state=m.score?'счёт '+m.score.join(' : ')+', изменить результат':live?'идёт, счёт '+m.live.join(' : ')+', обновить':'ввести счёт';
    return html`<button class="${cls}"${data('node',link.node)} data-act="match" data-key="${m.key}" aria-label="${s.players[m.a]+' — '+s.players[m.b]+', '+state}">${inner}</button>`;
  }
  const futureTile=(a,b,link={})=>html`<div class="fixture future"${data('node',link.node)}>${link.caption?html`<small class="fixtureInfo">${link.caption}</small>`:''}${[a,b].map((name,i)=>html`<span class="fixtureTeam"${data('from',link.from?.[i])}><span>${name}</span></span>`)}</div>`;
  const byeTile=b=>html`<div class="fixture bye"${data('node',b.node)}><small class="fixtureInfo">Проход без игры</small><span class="fixtureTeam won"${data('from',b.from)}><span>${b.name}</span></span></div>`;
  const waitTile=w=>html`<div class="fixture waiting"${data('node',w.node)}><small class="fixtureInfo">Ждёт соперника</small><span class="fixtureTeam"${data('from',w.from)}><span>${w.name}</span></span></div>`;
  const column=(title,tiles)=>html`<div class="bracketRound"><h4>${title}</h4><div class="roundBody">${tiles}</div></div>`;
  const panel=(title,content)=>html`<section class="panel"><h3>${title}</h3>${content}</section>`;

  function elimination(s,editable,crown=false){
    const draw=s.format==='groups'?E.playoffDraw(s):s.seed;
    // Each slot carries the node it came from, so the next round's rows can be joined to it.
    let slots=draw.map((id,i)=>({name:s.format==='groups'&&!s.playoff?'Место в плей-офф '+(i+1):who(s,id),node:null}));
    const columns=[];
    for(let round=1;slots.length>1;round++){
      const n=slots.length,power=2**Math.floor(Math.log2(n)),playing=n===power?n:2*(n-power);
      const matches=s.matches.filter(m=>m.phase==='knock'&&m.round===round);
      const byes=slots.slice(playing).map((slot,i)=>({name:slot.name,node:'b'+round+'-'+i,from:slot.node}));
      const winners=[];
      for(let i=0;i<playing;i+=2){
        const m=matches[i/2],link={node:'k'+round+'-'+i/2,from:[slots[i].node,slots[i+1].node],crown:crown&&n===2};
        winners.push({name:m?.score?who(s,m.winner):'Победитель пары '+(i/2+1),node:link.node,
          tile:m?matchTile(s,m,link,editable):futureTile(slots[i].name,slots[i+1].name,link)});
      }
      // The column lists byes and matches in the order the next round is drawn (a bye, then a
      // match, and so on), so the lines run straight.
      const advancing=E.afterByes(byes,winners);
      columns.push(column(E.roundName(n,round),advancing.map(x=>x.tile??byeTile(x))));
      slots=advancing;
    }
    // Match for third place: shown under the bracket when the draw has two semi-finals.
    const third=s.matches.find(m=>m.phase==='third');
    const thirdPlace=third||draw.length>=4?html`<div class="bracket thirdPlace">${column('Матч за 3-е место',[third?matchTile(s,third,{},editable):futureTile('Проигравший полуфинала 1','Проигравший полуфинала 2')])}</div>`:'';
    return panel('Сетка плей-офф',html`<div class="bracket tree">${columns}</div>${thirdPlace}`);
  }
  // Double elimination on one board: the upper bracket above, the lower one below, and the final
  // in a column of its own on the right, centred between them, where both brackets end. Columns have no round titles: the lower
  // bracket's columns are not rounds that everyone plays at once. Each column is a subgrid of
  // four rows (bracket name, tiles; bracket name, tiles), so the rows line up across the columns.
  // With the extra final its tile stands under the first one, and the lines from both brackets
  // fork to the two.
  function doubleTree(s,editable,crown=false){
    const node=m=>m.group==='1'?'u'+m.round+'-'+s.upper[m.round-1].pairs.findIndex(p=>p.match===m):'l'+m.id;
    const lowerNode=m=>m?.group==='2'?node(m):null;
    // The upper bracket, built the way the engine built it (engine.js, upperTree).
    const upper=[];
    let slots=s.seed.map(id=>({name:who(s,id),node:null}));
    s.upper.forEach((round,r)=>{
      const playing=round.pairs.length*2;
      const byes=slots.slice(playing).map((slot,i)=>({name:slot.name,node:'ub'+(r+1)+'-'+i,from:slot.node}));
      const winners=round.pairs.map((p,k)=>{
        const link={node:'u'+(r+1)+'-'+k,from:[slots[2*k].node,slots[2*k+1].node]};
        return {name:p.winner!=null?who(s,p.winner):'Победитель пары '+(k+1),node:link.node,
          tile:p.match?matchTile(s,p.match,link,editable):futureTile(slots[2*k].name,slots[2*k+1].name,link)};
      });
      const advancing=E.afterByes(byes,winners);
      upper.push({tiles:advancing.map(x=>x.tile??byeTile(x))});
      slots=advancing;
    });
    // Height of every upper match in its column (0…1), so the lower bracket can follow it.
    const y=new Map();
    s.upper.forEach((round,r)=>{
      const order=E.afterByes(round.byes.map(()=>null),round.pairs),count=order.length;
      order.forEach((p,i)=>{if(p?.match)y.set(p.match,(i+.5)/count);});
    });
    // The lower bracket: its matches and the participants waiting for a pair, by column. In a
    // column they stand in the order of where they came from, so the lines cross as little as can be.
    const lowerColumns=[];
    const add=(round,item)=>{(lowerColumns[round-1]??=[]).push(item);};
    for(const m of s.matches)if(m.group==='2')add(m.round,{m,prev:m.prev});
    for(const w of s.waiting)add(w.ready,{w,prev:[w.prev]});
    const lower=[];
    for(let c=0;c<lowerColumns.length;c++){
      const items=lowerColumns[c]??[];
      const key=item=>{const known=item.prev.filter(p=>p&&y.has(p)).map(p=>y.get(p));return known.length?known.reduce((a,b)=>a+b)/known.length:.5;};
      items.forEach(item=>{item.key=key(item);});
      items.sort((a,b)=>a.key-b.key);
      items.forEach((item,i)=>{if(item.m)y.set(item.m,(i+.5)/items.length);});
      lower.push({tiles:items.map(item=>item.m
        ?matchTile(s,item.m,{node:node(item.m),from:item.prev.map(lowerNode)},editable)
        :waitTile({name:who(s,item.w.id),node:'w'+item.w.id,from:lowerNode(item.w.prev)}))});
    }
    if(!lower.length)lower.push({tiles:html`<p class="small laneEmpty">Здесь появятся участники после первого поражения.</p>`});
    // The final, and the extra one under it when the organizer chose it.
    const final=s.matches.find(m=>m.phase==='final'&&m.round===1),decider=s.matches.find(m=>m.phase==='final'&&m.round===2);
    const from=['u'+s.upper.length+'-0',lowerNode(final?.prev[1])];
    const names=['Победитель верхней сетки','Победитель нижней сетки'],reset=s.finalReset!==false,caption=reset?'Первый финал':'';
    const finals=[final?matchTile(s,final,{from,caption,crown:crown&&!decider},editable)
      :futureTile(s.upperChampion!=null?who(s,s.upperChampion):names[0],names[1],{from,caption})];
    if(reset)finals.push(decider?matchTile(s,decider,{from,caption:'Решающий финал',crown},editable)
      :futureTile(...(final?[who(s,final.a),who(s,final.b)]:names),{from,caption:final?.score?'Решающий финал не понадобился':'Решающий финал, если первый выиграет участник нижней сетки'}));
    const count=Math.max(upper.length,lower.length);
    const columns=Array.from({length:count},(_,i)=>html`<div class="bracketRound">
<h4 class="lane">${i===0?'Верхняя сетка':''}</h4><div class="roundBody">${upper[i]?.tiles??''}</div>
<h4 class="lane lower">${i===0?'Нижняя сетка':''}</h4><div class="roundBody">${lower[i]?.tiles??''}</div></div>`);
    const finalColumn=html`<div class="bracketRound finalColumn"><div class="finalBody"><h4>Финал</h4><div class="roundBody">${finals}</div></div></div>`;
    return panel('Сетка турнира',html`<div class="bracket tree doubleTree">${columns}${finalColumn}</div>`);
  }
  function meetings(s,g,editable,places=null){
    const ids=g===null?s.seed:s.groups[g],lookup=new Map();
    for(const m of s.matches)if(m.phase==='league'&&m.group===g){lookup.set(m.a+'/'+m.b,m);lookup.set(m.b+'/'+m.a,m);}
    const name=(id,crown=false)=>html`<span class="cellName">${crowned(who(s,id),crown)}</span>`;
    const cell=(id,opp)=>{
      if(opp===id)return html`<td class="diagonal" aria-label="Один участник">·</td>`;
      const m=lookup.get(id+'/'+opp);if(!m)return html`<td>—</td>`;
      const live=isLive(m),shown=m.score??(live?m.live:null);
      const value=shown?(m.a===id?shown:[shown[1],shown[0]]).join(' : '):editable?'+':'—';
      const cls='cellScore '+(m.score?(m.winner===id?'win':m.winner===null?'draw':'loss'):live?'live':'');
      if(!editable)return html`<td><span class="${cls}"${live?raw(' title="Матч идёт"'):''}>${value}</span></td>`;
      return html`<td><button class="${cls}" data-act="match" data-key="${m.key}" aria-label="${s.players[id]+' — '+s.players[opp]+', '+(m.score?value:live?'идёт, '+value:'ввести счёт')}">${value}</button></td>`;
    };
    // Final places, when given: a last column, I–III in Roman numerals, the champion's row marked.
    const placeCell=id=>{const p=places.get(id);return html`<td class="placeCell${p<=3?' medal':''}" aria-label="${p+' место'}">${roman(p)}</td>`;};
    return panel(g===null?'Встречи участников':'Группа '+g+': встречи участников',html`<div class="tablescroll"><table class="matrix${places?' placed':''}"><thead><tr><th scope="col">Участник</th>${ids.map(id=>html`<th scope="col">${name(id)}</th>`)}${places?html`<th scope="col" class="placeHead">Место</th>`:''}</tr></thead><tbody>${
      ids.map(id=>{const first=places?.get(id)===1;
        return html`<tr${first?raw(' class="champion"'):''}><th scope="row">${name(id,first)}</th>${ids.map(opp=>cell(id,opp))}${places?placeCell(id):''}</tr>`;})}</tbody></table></div>`);
  }
  /** Brackets, and for round-robin play the table of meetings. The bracket screen (screen) shows
   *  the groups until the play-off starts, then the play-off alone; once the tournament has its
   *  champion the screen crowns them and the tables of meetings get the final places. */
  function bracket(s,{editable=false,screen=false}={}){
    const done=screen&&s.champion!==null,places=done?E.places(s):null;
    if(s.format==='single')return elimination(s,editable,done);
    if(s.format==='double')return doubleTree(s,editable,done);
    if(s.format==='groups'){
      if(screen&&s.playoff&&!done)return elimination(s,editable);
      return html`${Object.keys(s.groups).map(g=>meetings(s,g,editable,places))}${screen&&!done?'':elimination(s,editable,done)}`;
    }
    const final=s.matches.find(m=>m.phase==='final');
    const finalPanel=s.format==='roundFinal'?panel('Финал',html`<div class="bracket">${column('За первое место',[final?matchTile(s,final,{crown:done},editable):futureTile('1-е место кругового этапа','2-е место кругового этапа')])}</div>`):'';
    return html`${meetings(s,null,editable,places)}${finalPanel}`;
  }

  // Standings as the page shows them; the screen pages through the same rows. In knock-out
  // formats the bracket gives the places (E.places, once there is a champion), and the table
  // adds the statistics of all the matches.
  function standings(s,g){
    const knock=knockFormat(s),stats=E.table(s,g,knock),ranks=new Map();
    if(knock&&s.champion!==null){
      for(const [id,place] of E.places(s))ranks.set(id,place);
      stats.sort((a,b)=>(ranks.get(a.id)??Infinity)-(ranks.get(b.id)??Infinity));
    }
    const title=g?'Группа '+g:knock?'Статистика участников':s.format==='roundFinal'?'Таблица кругового этапа':'Турнирная таблица';
    return {title,rows:stats.map((r,i)=>({place:knock?(ranks.get(r.id)??'—'):i+1,id:r.id,played:r.played,w:r.w,d:r.d,l:r.l,f:r.f,a:r.a,diff:r.f-r.a,pts:r.pts}))};
  }
  const columns=['Место','Участник','Игры','Победы','Ничьи','Поражения','Забито','Пропущено','Разница','Очки'];
  const cells=(s,r)=>[r.place,s.players[r.id],r.played,r.w,r.d,r.l,r.f,r.a,r.diff,r.pts];
  function table(s,g){
    const {title,rows}=standings(s,g);
    return panel(title,html`<div class="tablescroll"><table class="standings"><thead><tr>${columns.map(c=>html`<th>${c}</th>`)}</tr></thead><tbody>${
      rows.map(r=>html`<tr${r.place===1?raw(' class="lead"'):''}>${cells(s,r).map((v,i)=>html`<td>${i===1?who(s,r.id):v}</td>`)}</tr>`)}</tbody></table></div>`);
  }
  /** The markup of the «Турнирная таблица» tab; connect() then draws its bracket lines. */
  function tableTab(s,editable){
    const tables=s.format==='groups'?Object.keys(s.groups).map(g=>table(s,g)):[table(s,null)];
    return html`${editable?html`<p class="boardHint">Нажмите на встречу, чтобы назначить площадку и судью, начать матч или ввести счёт.</p>`:''}${bracket(s,{editable})}${tables}`;
  }

  // Draws the bracket lines. Each participant row of a match gets a short line from the right
  // edge at its middle; the two join, and one line runs on to the middle of the row it feeds in
  // the next round. A bye tile has one row and so one line. The winner's way is ball orange.
  // Lines that share a gap get their own vertical track wherever their spans overlap, and where a
  // horizontal line crosses another's vertical it jumps over it in a half circle. Coordinates are
  // divided by the tree's scale, so the lines also fit a scaled-down screen.
  // A tree patched in place (morph in core.js) keeps its lines and observer: it is drawn again,
  // from the room its columns need now.
  let watched=[];
  function connect(root,{onWiden=null}={}){
    watched=watched.filter(w=>{if(w.tree.isConnected)return true;w.observer.disconnect();return false;});
    for(const tree of $$('.tree',root)){
      const known=watched.find(w=>w.tree===tree);
      if(!known){watched.push(connectTree(tree,onWiden));continue;}
      known.onWiden=onWiden;
      for(const round of tree.querySelectorAll('.bracketRound')){round.style.marginRight='';known.observer.observe(round);}
      requestAnimationFrame(known.draw);
    }
  }
  function connectTree(tree,onWiden){
    const ns='http://www.w3.org/2000/svg';
    const overlay=document.createElementNS(ns,'svg');overlay.setAttribute('aria-hidden','true');overlay.dataset.morph='keep';overlay.classList.add('connectors');tree.prepend(overlay);
    const draw=()=>{
      if(!tree.isConnected||!tree.offsetWidth)return;
      const root=tree.getBoundingClientRect(),scale=root.width/tree.offsetWidth||1,plain=[],win=[];
      const x=v=>(v-root.left)/scale+tree.scrollLeft,y=v=>(v-root.top)/scale+tree.scrollTop;
      const middle=node=>{const r=node.getBoundingClientRect();return y(r.top+r.height/2);};
      // One source per tile; a source may feed several rows (a final replayed by the same pair).
      const sources=new Map();
      for(const row of tree.querySelectorAll('[data-from]')){
        const node=tree.querySelector('[data-node="'+row.dataset.from+'"]');if(!node)continue;
        if(!sources.has(node))sources.set(node,{node,x1:x(node.getBoundingClientRect().right),teams:[...node.querySelectorAll('.fixtureTeam')],targets:[]});
        sources.get(node).targets.push({x2:x(row.getBoundingClientRect().left)-1,y2:middle(row)});
      }
      // Gaps between columns: sources whose right edges line up.
      const gaps=new Map();
      for(const src of sources.values()){const key=Math.round(src.x1/4);(gaps.get(key)??gaps.set(key,[]).get(key)).push(src);}
      const segments=[];let widened=false;
      for(const list of gaps.values()){
        const x1=Math.min(...list.map(s=>s.x1)),x2=Math.min(...list.flatMap(s=>s.targets.map(t=>t.x2)));
        const gap=Math.max(12,x2-x1),xj=x1+Math.min(10,gap*.35);
        for(const src of list){
          const won=src.teams.findIndex(team=>team.classList.contains('won'));
          src.win=won>=0;
          if(src.teams.length===2){
            const [ya,yb]=src.teams.map(middle);src.ys=(ya+yb)/2;src.xs=xj;
            src.teams.forEach((_,i)=>(i===won?win:plain).push('M'+x1+' '+(i?yb:ya)+'H'+xj+'V'+src.ys));
          }else{src.ys=src.teams.length?middle(src.teams[0]):middle(src.node);src.xs=x1;}
          const ys=[src.ys,...src.targets.map(t=>t.y2)];src.top=Math.min(...ys);src.bottom=Math.max(...ys);
        }
        // Tracks: a source takes the first track whose last span ends above its own span.
        const tracks=[];
        for(const src of [...list].sort((a,b)=>a.top-b.top||a.bottom-b.bottom)){
          let k=tracks.findIndex(end=>end<src.top-3);
          if(k<0){k=tracks.length;tracks.push(0);}
          tracks[k]=src.bottom;src.track=k;
        }
        // Several tracks need room: the column before the gap moves its neighbour right, and the
        // lines are drawn again once the layout has settled.
        const need=tracks.length>1?Math.ceil(xj-x1+4+(tracks.length+1)*9+6-gap):0;
        const before=need>0&&list[0].node.closest('.bracketRound');
        if(before){before.style.marginRight=((parseFloat(before.style.marginRight)||0)+need)+'px';widened=true;continue;}
        // A single track sits where the lines always ran; several share the room past the joins.
        const left=xj+4,right=x2-6;
        for(const src of list){
          src.xt=tracks.length===1?x1+gap*.6:left+(right-left)*(src.track+1)/(tracks.length+1);
          const out=src.win?win:plain;
          segments.push({src,out,y:src.ys,xa:src.xs,xb:src.xt});
          if(src.top!==src.bottom)segments.push({src,out,vertical:true,x:src.xt,ya:src.top,yb:src.bottom});
          for(const t of src.targets)segments.push({src,out,y:t.y2,xa:src.xt,xb:t.x2});
        }
      }
      if(widened){requestAnimationFrame(()=>{entry.onWiden?.();draw();});return;}
      // Horizontal lines jump over the verticals of other sources that they cross.
      const verticals=segments.filter(s=>s.vertical),r=3.5;
      for(const seg of segments){
        if(seg.vertical){seg.out.push('M'+seg.x+' '+seg.ya+'V'+seg.yb);continue;}
        const hops=verticals.filter(v=>v.src!==seg.src&&v.x>seg.xa+r&&v.x<seg.xb-r&&seg.y>v.ya+.5&&seg.y<v.yb-.5).map(v=>v.x).sort((a,b)=>a-b);
        let d='M'+seg.xa+' '+seg.y,last=-Infinity;
        for(const hx of hops){if(hx-last<2*r+1)continue;d+='H'+(hx-r)+'A'+r+' '+r+' 0 0 1 '+(hx+r)+' '+seg.y;last=hx;}
        seg.out.push(d+'H'+seg.xb);
      }
      overlay.setAttribute('width',String(tree.scrollWidth));
      overlay.setAttribute('height',String(tree.scrollHeight));
      overlay.replaceChildren(...[[plain,''],[win,'win']].map(([d,cls])=>{const path=document.createElementNS(ns,'path');path.setAttribute('d',d.join(' '));if(cls)path.classList.add(cls);return path;}));
    };
    requestAnimationFrame(draw);document.fonts?.ready.then(draw);
    const observer=new ResizeObserver(draw);
    observer.observe(tree);tree.querySelectorAll('.bracketRound').forEach(round=>observer.observe(round));
    const entry={tree,observer,draw,onWiden};
    return entry;
  }
  return {who,bracket,standings,columns,cells,tableTab,connect,isLive,knockFormat,clock,running};
})();
