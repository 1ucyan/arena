"use strict";
// Арена: the rules of the formats.
//
// A tournament is stored as a document of what people decided: the settings, the participants,
// the draw (seed) and the results. derive() replays it into matches, tables and the winner, so a
// corrected score, new points or another tie-break order settle into every later stage by
// themselves. Results are keyed by the meeting (phase, group, round and the pair), not by the
// match number, and their scores are kept in the order of the participants' numbers.
//
// Document, version 2:
//   {v:2, name, sport, date, dateEnd, referee, format, points:{win,draw,loss}, allowDraw, tiebreak:[…],
//    finalReset (double only), players:[names], seed:[indexes], seeds, results:{key: result}, finished}
//   date, dateEnd: the first and the last day, both empty or both set (older documents have no
//            dateEnd: the tournament then took the one day). seeds: 2, 4 or 8, when the first
//            participants of the list were seeded in the draw (see seededDraw); absent otherwise.
//   result: {s:[lo,hi] score, w: winner of a level knock-out score, d:[n…] earlier level scores
//            that were replayed, at: when the result came in (in double elimination also the
//            order in which the lower bracket pairs), live:[lo,hi], t: when the running match
//            started (newer documents only), c: court, r: referee}
const ArenaEngine=(()=>{
  const S=globalThis.ArenaShared,VERSION=S.DOC_VERSION;
  const labels=S.FORMAT_LABELS;
  const defaultPoints={win:2,draw:1,loss:0};
  // The most participants of a format (shared.js; the server checks the same numbers).
  const maxPlayers=S.MAX_PLAYERS;
  // Places on equal points: the organizer's order of these criteria, then the draw order.
  const tiebreakLabels={diff:['Разница мячей','Забитые минус пропущенные'],h2h:['Личные встречи','Очки во встречах между равными участниками'],
    for:['Забитые мячи','Больше забитых — выше'],wins:['Количество побед','Больше побед — выше']};
  const defaultTiebreak=['diff','h2h','for','wins'];
  const PHASE_CODE={league:'L',knock:'K',double:'D',final:'F',third:'T'};
  const KEY=S.RESULT_KEY;
  const pairKey=(a,b)=>a<b?a+'/'+b:b+'/'+a;
  const clone=v=>structuredClone(v);
  const knockFormat=format=>format==='single'||format==='double';

  function shuffle(list){
    const out=[...list];
    for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}
    return out;
  }
  const roundName=(n,round)=>n===2?'Финал':n===4?'Полуфинал':n===8?'Четвертьфинал':n===16?'1/8 финала':'Раунд '+round;
  // Groups of at least three, as many as a power of two allows (2 → 4 → 8 in the play-off).
  const groupCount=n=>n<6?1:2**Math.floor(Math.log2(n/3));
  // Second-round order after a round with byes: bye, winner, bye, winner… so a participant who
  // skipped the first round meets someone who played it, while there are such players left.
  function afterByes(byes,winners){
    const out=[];
    for(let i=0;i<Math.max(byes.length,winners.length);i++){if(i<byes.length)out.push(byes[i]);if(i<winners.length)out.push(winners[i]);}
    return out;
  }
  // ─── Seeding ─────────────────────────────────────────────────────────────────────────────
  // The first k participants of the list are seeded, 1st the strongest. Only the draw (the seed
  // order) knows about it: derive() builds the matches from that order as for any other draw.
  const SEEDS=S.SEEDS;
  const seedCount=(k,n)=>SEEDS.includes(k)&&2*k<=n?k:0;
  function seededDraw(n,k,format){
    const out=new Array(n).fill(null),pick=list=>list[Math.floor(Math.random()*list.length)];
    if(knockFormat(format)){
      // The places of the first full round (after the byes), as bracket() and upperTree() build
      // them: a participant with a bye, or a first-round pair whose winner comes there.
      const power=2**Math.floor(Math.log2(n)),playing=power===n?0:2*(n-power),ids=[...Array(n).keys()];
      const places=power===n?ids.map(i=>[i]):afterByes(ids.slice(playing).map(i=>[i]),Array.from({length:n-power},(_,i)=>[2*i,2*i+1]));
      // 1st and 2nd in different halves, 3rd and 4th in the other two quarters, 5th–8th in the
      // other four eighths. A stronger seed takes a bye first, while the part of the bracket
      // allows one.
      const used=new Set();
      for(let r=0;r<k;r++){
        const size=power>>Math.ceil(Math.log2(r+1)),busy=new Set([...used].map(p=>Math.floor(p/size)));
        const free=[...places.keys()].filter(p=>!busy.has(Math.floor(p/size))),byes=free.filter(p=>places[p].length===1);
        const p=pick(byes.length?byes:free);used.add(p);out[pick(places[p])]=r;
      }
    }else if(format==='groups'){
      // Snake: 1 → A, 2 → B, …, then back from the last group. Group of place i: i % count.
      const count=groupCount(n),taken=new Array(count).fill(0);
      for(let r=0;r<k;r++){const row=Math.floor(r/count),col=r%count,g=row%2?count-1-col:col;out[g+count*taken[g]++]=r;}
    }else for(let r=0;r<k;r++)out[r]=r;   // round robin: the 1st and 2nd meet in the last round
    const rest=shuffle([...Array(n).keys()].slice(k));let j=0;
    return out.map(v=>v??rest[j++]);
  }
  // ─── Building the matches ────────────────────────────────────────────────────────────────
  function pair(s,a,b,label,phase,group,round){
    const key=PHASE_CODE[phase]+(group??'')+'.'+round+'.'+Math.min(a,b)+'-'+Math.max(a,b);
    const m={id:s.matches.length+1,key,a,b,label,phase,group,round,score:null,winner:null};
    s.matches.push(m);
    s.open++;
    return m;
  }
  function league(s,players,group=null){
    const ring=[...players];
    if(ring.length%2)ring.push(null);
    for(let r=1;r<ring.length;r++){
      for(let i=0;i<ring.length/2;i++){
        const a=ring[i],b=ring[ring.length-1-i];
        if(a!==null&&b!==null)pair(s,a,b,group===null?'Тур '+r:'Группа '+group+' · тур '+r,'league',group,r);
      }
      ring.splice(1,0,ring.pop());
    }
  }
  function bracket(s,list){
    if(list.length===1){s.champion=list[0];return;}
    s.level++;
    const power=2**Math.floor(Math.log2(list.length)),playing=power===list.length?power:(list.length-power)*2;
    s.byes=list.slice(playing);
    for(let i=0;i<playing;i+=2)pair(s,list[i],list[i+1],roundName(list.length,s.level),'knock',null,s.level);
  }
  // The play-off draw of a group tournament: group winners cross with the runners-up.
  function playoffDraw(s){
    const ranks=Object.keys(s.groups).map(g=>table(s,g).slice(0,2).map(r=>r.id));
    if(ranks.length===1)return ranks[0];
    const draw=[];
    for(let i=0;i<ranks.length;i+=2)draw.push(ranks[i][0],ranks[i+1][1],ranks[i+1][0],ranks[i][1]);
    return draw;
  }
  // ─── Double elimination ──────────────────────────────────────────────────────────────────
  // The upper bracket is a fixed tree, drawn like the single-elimination one (byes in the first
  // round); its match is drawn as soon as both of its places are known. Whoever loses there goes
  // straight to the lower bracket and waits there. Two waiting participants are paired at once,
  // in the order they arrived, without waiting for a round to end; a repeat meeting is put off
  // while someone else can still arrive. The last two of the brackets meet in the final.
  // Results are taken in the order they came in (at), so pairs drawn earlier stay as they were.
  //   s.upper: [{pairs:[{slots:[slot,slot],match,winner}],byes:[slot]}], slot {id} or {round,index}
  //   s.waiting: [{id,ready,prev}]: the lower bracket's participants without a pair yet.
  //   match.prev: the match each participant came from (lost in the upper or won in the lower).
  //   A lower-bracket match's round is its column: one after the latest of the two ways in.
  function upperTree(seed){
    const rounds=[];
    let slots=seed.map(id=>({id}));
    for(let round=1;slots.length>1;round++){
      const n=slots.length,power=2**Math.floor(Math.log2(n)),playing=n===power?n:2*(n-power);
      const pairs=[];
      for(let i=0;i<playing;i+=2)pairs.push({slots:[slots[i],slots[i+1]],match:null,winner:null});
      const byes=slots.slice(playing);
      rounds.push({pairs,byes});
      slots=afterByes(byes,pairs.map((_,index)=>({round,index})));
    }
    return rounds;
  }
  const slotPlayer=(s,slot)=>'id' in slot?slot.id:s.upper[slot.round-1].pairs[slot.index].winner;
  const slotMatch=(s,slot)=>'id' in slot?null:s.upper[slot.round-1].pairs[slot.index].match;
  function doubleDraw(s){
    s.upper.forEach((round,r)=>round.pairs.forEach(p=>{
      if(p.match)return;
      const [a,b]=p.slots.map(slot=>slotPlayer(s,slot));
      if(a==null||b==null)return;
      p.match=pair(s,a,b,'Верхняя сетка раунд '+(r+1),'double','1',r+1);
      p.match.prev=p.slots.map(slot=>slotMatch(s,slot));
    }));
    const lowerOpen=()=>s.matches.some(m=>m.group==='2'&&!m.score);
    const met=new Set(s.matches.map(m=>pairKey(m.a,m.b)));
    for(;;){
      const w=s.waiting;
      if(w.length<2)break;
      let pick=null;
      for(let i=0;i<w.length&&!pick;i++)for(let j=i+1;j<w.length;j++)if(!met.has(pairKey(w[i].id,w[j].id))){pick=[i,j];break;}
      if(!pick){if(s.upperChampion==null||lowerOpen())break;pick=[0,1];}
      const [x,y]=pick.map(i=>w[i]),round=Math.max(x.ready,y.ready);
      s.waiting=w.filter((_,i)=>!pick.includes(i));
      const m=pair(s,x.id,y.id,'Нижняя сетка раунд '+round,'double','2',round);
      m.prev=[x.prev,y.prev];met.add(pairKey(x.id,y.id));
    }
    if(s.upperChampion!=null&&s.waiting.length===1&&!lowerOpen()&&!s.matches.some(m=>m.phase==='final')){
      const last=s.waiting.pop();
      s.lowerChampion=last.id;
      const final=pair(s,s.upperChampion,last.id,'Финал','final',null,1);
      final.prev=[s.upper.at(-1).pairs[0].match,last.prev];
    }
  }
  function doubleResult(s,m){
    const loser=m.winner===m.a?m.b:m.a;
    if(m.group==='1'){
      const round=s.upper[m.round-1],p=round.pairs.find(x=>x.match===m);
      p.winner=m.winner;
      if(m.round===s.upper.length)s.upperChampion=m.winner;
      s.waiting.push({id:loser,ready:m.round,prev:m});
    }else if(m.group==='2')s.waiting.push({id:m.winner,ready:m.round+1,prev:m});
    else if(m.round===1&&m.winner!==s.upperChampion&&s.finalReset!==false){
      // The lower-bracket player won the first final: both have lost once, and they play again.
      const decider=pair(s,m.a,m.b,'Решающий финал','final',null,2);
      decider.prev=m.prev;
      return;
    }else{s.champion=m.winner;return;}
    doubleDraw(s);
  }
  function doubleElimination(s,doc){
    s.upper=upperTree(s.seed);s.waiting=[];s.upperChampion=null;s.lowerChampion=null;
    doubleDraw(s);
    const seen=new Set();
    for(;;){
      let next=null,first=Infinity;
      for(const m of s.matches){
        const r=doc.results[m.key];
        if(m.score||!r)continue;
        if(!seen.has(m)){seen.add(m);decorate(m,r);}
        const out=outcome(m,r);
        if(out&&(r.at??0)<first){next=[m,out];first=r.at??0;}
      }
      if(!next)break;
      const [m,out]=next;
      Object.assign(m,out);
      doubleResult(s,m);
    }
  }
  // Called when every match so far has a result: the next stage, or the winner.
  function advance(s,last){
    if(s.format==='round'){s.champion=table(s,null)[0].id;return;}
    if(s.format==='roundFinal'){
      if(last.phase==='final'){s.champion=last.winner;return;}
      const [first,second]=table(s,null);
      pair(s,first.id,second.id,'Финал','final',null,++s.level);
      return;
    }
    if(s.format==='groups'&&!s.playoff){s.playoff=true;bracket(s,playoffDraw(s));return;}
    const played=s.matches.filter(m=>m.phase==='knock'&&m.round===s.level),winners=played.map(m=>m.winner);
    // After two semi-finals the losers play for third place, before the final.
    if(played.length===2&&s.byes.length===0)pair(s,...played.map(m=>m.winner===m.a?m.b:m.a),'Матч за 3-е место','third',null,s.level+1);
    bracket(s,afterByes(s.byes,winners));
  }
  // Puts a stored result on its match. A level knock-out score without a valid winner, which only
  // a hand-made document can hold, leaves the match unplayed.
  const orient=(m,v)=>m.a<m.b?[v[0],v[1]]:[v[1],v[0]];
  function decorate(m,r){
    if(r.c)m.court=r.c;
    if(r.r)m.referee=r.r;
    if(r.d?.length)m.draws=r.d.map(x=>[x,x]);
    if(!r.s&&r.live){m.live=orient(m,r.live);if(r.t)m.started=r.t;}
  }
  function outcome(m,r){
    if(!r.s)return null;
    const [a,b]=orient(m,r.s);
    const winner=a>b?m.a:b>a?m.b:m.phase==='league'?null:r.w===m.a||r.w===m.b?r.w:undefined;
    if(winner===undefined)return null;
    return r.at?{score:[a,b],winner,at:r.at}:{score:[a,b],winner};
  }
  function apply(s,m,r){
    decorate(m,r);
    const out=outcome(m,r);if(!out)return;
    Object.assign(m,out);
    if(--s.open===0)advance(s,m);
  }

  /** The tournament as the pages show it: the document's fields plus matches, groups, champion. */
  function derive(doc){
    const s={...doc,matches:[],groups:{},level:0,byes:[],champion:null,playoff:false,open:0};
    const seed=doc.seed;
    if(doc.format==='double'){doubleElimination(s,doc);return withOrphans(s,doc);}
    if(doc.format==='single')bracket(s,seed);
    if(doc.format==='round'||doc.format==='roundFinal')league(s,seed);
    if(doc.format==='groups'){
      const count=groupCount(seed.length);
      seed.forEach((id,i)=>{(s.groups[String(i%count+1)]??=[]).push(id);});
      for(const [g,ids] of Object.entries(s.groups))league(s,ids,g);
    }
    // New matches are appended while results are applied, so the loop also reaches them.
    for(let i=0;i<s.matches.length;i++){const r=doc.results[s.matches[i].key];if(r)apply(s,s.matches[i],r);}
    return withOrphans(s,doc);
  }
  function withOrphans(s,doc){
    const reached=new Set(s.matches.map(m=>m.key));
    s.orphans=Object.keys(doc.results).filter(k=>!reached.has(k));
    return s;
  }

  // ─── Standings and places ────────────────────────────────────────────────────────────────
  /** Rows of a group (or of everyone), ordered by points and then by the organizer's criteria.
   *  all: count every phase, for the statistics of a knock-out tournament. */
  function table(s,group,all=false){
    const ids=group==null?s.seed:s.groups[group],order=new Map(ids.map((id,i)=>[id,i])),points=s.points;
    const stats=new Map(ids.map(id=>[id,{id,w:0,d:0,l:0,f:0,a:0,pts:0,played:0}]));
    const games=[];
    for(const m of s.matches){
      if(!all&&(m.phase!=='league'||m.group!==(group??null)))continue;
      if(!stats.has(m.a)||!stats.has(m.b))continue;
      games.push(m);
      for(const [x,y] of m.draws??[])for(const [id,f,a] of [[m.a,x,y],[m.b,y,x]]){
        const q=stats.get(id);q.played++;q.d++;q.f+=f;q.a+=a;q.pts+=points.draw;
      }
      if(!m.score)continue;
      for(const [id,f,a] of [[m.a,m.score[0],m.score[1]],[m.b,m.score[1],m.score[0]]]){
        const q=stats.get(id);q.played++;q.f+=f;q.a+=a;
        if(m.winner===id){q.w++;q.pts+=points.win;}else if(m.winner===null){q.d++;q.pts+=points.draw;}else{q.l++;q.pts+=points.loss;}
      }
    }
    // Head-to-head: points earned in the games among the participants who are still level.
    const mutual=list=>{
      const inside=new Set(list.map(q=>q.id)),pts=new Map(list.map(q=>[q.id,0]));
      const add=(id,v)=>pts.set(id,pts.get(id)+v);
      for(const m of games){
        if(!inside.has(m.a)||!inside.has(m.b))continue;
        for(const _ of m.draws??[]){add(m.a,points.draw);add(m.b,points.draw);}
        if(m.score)for(const id of [m.a,m.b])add(id,m.winner===id?points.win:m.winner===null?points.draw:points.loss);
      }
      return q=>pts.get(q.id);
    };
    const measure={pts:()=>q=>q.pts,diff:()=>q=>q.f-q.a,for:()=>q=>q.f,wins:()=>q=>q.w,h2h:mutual};
    // Each criterion orders only the participants level on all the ones before it.
    const rank=(list,keys)=>{
      if(list.length<2||!keys.length)return list.sort((x,y)=>order.get(x.id)-order.get(y.id));
      const [key,...rest]=keys,value=measure[key](list);
      list.sort((x,y)=>value(y)-value(x));
      const out=[];
      for(let i=0;i<list.length;){
        let j=i+1;while(j<list.length&&value(list[j])===value(list[i]))j++;
        out.push(...rank(list.slice(i,j),rest));i=j;
      }
      return out;
    };
    return rank([...stats.values()],['pts',...s.tiebreak]);
  }
  /** [[gold],[silver],[bronze…]] once there is a champion. */
  function podium(s){
    if(s.champion==null)return [];
    if(s.format==='round')return table(s,null).slice(0,3).map(r=>[r.id]);
    const loser=m=>m.winner===m.a?m.b:m.a;
    const final=s.matches.findLast(m=>m.phase!=='third'),silver=loser(final);
    if(s.format==='roundFinal')return [[s.champion],[silver],...table(s,null).slice(2,3).map(r=>[r.id])];
    let bronze=[];
    if(s.players.length>2){
      if(s.format==='double'){
        // Third: the one who lost the last match of the lower bracket.
        const last=s.matches.findLast(m=>m.group==='2');
        if(last?.score)bronze=[loser(last)];
      }else{
        const third=s.matches.find(m=>m.phase==='third');
        if(third?.score)bronze=[third.winner];
        else if(s.format==='groups'&&Object.keys(s.groups).length===1){const row=table(s,'1')[2];if(row)bronze=[row.id];}
        else bronze=s.matches.filter(m=>m.phase==='knock'&&m.round===final.round-1).map(loser);
      }
    }
    return [[s.champion],[silver],bronze].filter(place=>place.length);
  }
  /** Final places of everyone in the formats with tables, once there is a champion: Map id → place.
   *  Round robin: the table. With a final: the finalists, then the table. Groups: the final and
   *  the match for third place, then the play-off losers by the round they went out in, then the
   *  rest by their place in the group; level ones by their group results and then the draw. */
  function places(s){
    if(s.champion==null)return null;
    const loser=m=>m.winner===m.a?m.b:m.a;
    let order;
    if(knockFormat(s.format))order=knockPlaces(s,loser);
    else if(s.format==='round')order=table(s,null).map(r=>r.id);
    else if(s.format==='roundFinal'){
      const final=s.matches.find(m=>m.phase==='final'),top=[final.winner,loser(final)];
      order=[...top,...table(s,null).map(r=>r.id).filter(id=>!top.includes(id))];
    }else{
      const rows=new Map(),seedOrder=new Map(s.seed.map((id,i)=>[id,i]));
      for(const g of Object.keys(s.groups))table(s,g).forEach((r,i)=>rows.set(r.id,{...r,pos:i}));
      const keys=['pts',...s.tiebreak.filter(k=>k!=='h2h')];
      const value={pts:q=>q.pts,diff:q=>q.f-q.a,for:q=>q.f,wins:q=>q.w};
      const level=list=>list.sort((x,y)=>{for(const k of keys){const d=value[k](rows.get(y))-value[k](rows.get(x));if(d)return d;}return seedOrder.get(x)-seedOrder.get(y);});
      const knock=s.matches.filter(m=>m.phase==='knock'),final=knock.at(-1),third=s.matches.find(m=>m.phase==='third');
      order=[final.winner,loser(final)];
      if(third?.score)order.push(third.winner,loser(third));
      for(let round=final.round-(third?2:1);round>=1;round--)order.push(...level(knock.filter(m=>m.round===round&&m.score).map(loser)));
      const placed=new Set(order),rest=s.seed.filter(id=>!placed.has(id));
      const deepest=Math.max(0,...rest.map(id=>rows.get(id).pos));
      for(let pos=0;pos<=deepest;pos++)order.push(...level(rest.filter(id=>rows.get(id).pos===pos)));
    }
    return new Map(order.map((id,i)=>[id,i+1]));
  }

  /** Knock-out places: the podium, then everyone by how late they went out (the later, the
   *  higher); those who went out in the same round of a bracket by their results in all their
   *  matches (points, then the organizer's criteria without head-to-head), then the draw order.
   *  Single elimination: the round of the main bracket. Double elimination: the column of the
   *  lower bracket, where everyone goes out with the second loss. */
  function knockPlaces(s,loser){
    const order=podium(s).flat(),third=s.matches.find(m=>m.phase==='third');
    // Single elimination: the loser of the match for third place is fourth.
    if(third?.score)order.push(loser(third));
    const placed=new Set(order);
    const rows=new Map(table(s,null,true).map(r=>[r.id,r])),seedOrder=new Map(s.seed.map((id,i)=>[id,i]));
    const keys=['pts',...s.tiebreak.filter(k=>k!=='h2h')],value={pts:q=>q.pts,diff:q=>q.f-q.a,for:q=>q.f,wins:q=>q.w};
    const level=list=>list.sort((x,y)=>{for(const k of keys){const d=value[k](rows.get(y))-value[k](rows.get(x));if(d)return d;}return seedOrder.get(x)-seedOrder.get(y);});
    const out=s.matches.filter(m=>m.score&&(s.format==='double'?m.group==='2':m.phase==='knock'));
    const rounds=[...new Set(out.map(m=>m.round))].sort((a,b)=>b-a);
    for(const round of rounds)order.push(...level(out.filter(m=>m.round===round).map(loser).filter(id=>!placed.has(id))));
    const rest=s.seed.filter(id=>!order.includes(id));
    return [...order,...level(rest)];
  }

  /** The progress of a tournament: matches played and the matches its format will need (double
   *  elimination: without an extra final that has not come up), never fewer than are known; and
   *  the winner's name or null. The admin's list shows it; the page sends it with every save. */
  function progress(s){
    const n=s.players.length;let total;
    if(s.format==='single')total=n-1+(n>=4?1:0);
    else if(s.format==='double')total=2*n-2+(s.matches.some(m=>m.phase==='final'&&m.round===2)?1:0);
    else if(s.format==='round')total=n*(n-1)/2;
    else if(s.format==='roundFinal')total=n*(n-1)/2+1;
    else{const sizes=Object.values(s.groups).map(g=>g.length),p=2*sizes.length;total=sizes.reduce((sum,k)=>sum+k*(k-1)/2,0)+p-1+(p>=4?1:0);}
    const played=s.matches.filter(m=>m.score).length;
    return {played,total:Math.max(total,s.matches.length,played),winner:s.champion==null?null:s.players[s.champion]};
  }

  // ─── Changing a document. Every change returns a new document. ───────────────────────────
  /** A new tournament with a random draw; settings.seeds: the first participants are seeded. */
  function create(settings,players,format){
    const date=settings.date??'',seeds=seedCount(Number(settings.seeds)||0,players.length);
    return {v:VERSION,name:settings.name,sport:settings.sport,date,dateEnd:date?settings.dateEnd||date:'',referee:settings.referee??'',format,
      points:{...(settings.points??defaultPoints)},allowDraw:!!settings.allowDraw,tiebreak:[...(settings.tiebreak??defaultTiebreak)],
      ...(format==='double'?{finalReset:settings.finalReset!==false}:{}),
      players:[...players],seed:seeds?seededDraw(players.length,seeds,format):shuffle(players.map((_,i)=>i)),...(seeds?{seeds}:{}),results:{},finished:false};
  }
  const started=doc=>Object.values(doc.results).some(r=>r.s||r.d||r.live);
  /** A new draw, possibly in another format and with another number of seeds; only before the first match. */
  function redraw(doc,format,finalReset,seeds=doc.seeds){
    if(started(doc))throw Error('Матчи уже начались, жеребьёвку провести нельзя.');
    return create({...doc,finalReset,seeds},doc.players,format);
  }
  /** Refuses a document in which a recorded result no longer has its meeting, and drops the
   *  court, referee and running score of meetings that are gone. */
  function settle(doc,message){
    for(const key of derive(doc).orphans){
      const r=doc.results[key];
      if(r.s||r.d)throw Error(message);
      delete doc.results[key];
    }
    return doc;
  }
  /** {player, match}: a participant of m who is playing another match right now, or null. */
  function busy(s,m){
    for(const x of s.matches){
      if(x===m||!x.live||x.score)continue;
      const player=[m.a,m.b].find(id=>id===x.a||id===x.b);
      if(player!==undefined)return {player,match:x};
    }
    return null;
  }
  function matchOf(doc,key){
    const m=derive(doc).matches.find(x=>x.key===key);
    if(!m)throw Error('Матч не найден. Обновите страницу.');
    return m;
  }
  const lowFirst=(m,v)=>m.a<m.b?[v[0],v[1]]:[v[1],v[0]];
  const goals=v=>Number.isSafeInteger(v)&&v>=0;
  /** Court, referee and the running score of a match; a value left undefined stays as it was. */
  function setMatch(doc,key,{court,referee,live}={},now=Date.now()){
    const s=derive(doc),m=s.matches.find(x=>x.key===key);
    if(!m)throw Error('Матч не найден. Обновите страницу.');
    // A participant plays one match at a time.
    if(live&&!m.score&&!m.live){
      const other=busy(s,m);
      if(other)throw Error('«'+doc.players[other.player]+'» сейчас играет другой матч ('+other.match.label+'). Завершите его или отметьте, что он не начался.');
    }
    const next=clone(doc),r=next.results[key]??{};
    if(court!==undefined){if(court)r.c=court;else delete r.c;}
    if(referee!==undefined){if(referee)r.r=referee;else delete r.r;}
    if(live!==undefined){
      if(live===null||m.score){delete r.live;delete r.t;}
      else{
        if(!live.every(goals))throw Error('Введите целый неотрицательный счёт.');
        // The clock of the match starts when it starts; a new score keeps it.
        if(!m.live)r.t=now;
        r.live=lowFirst(m,live);
      }
    }
    if(Object.keys(r).length)next.results[key]=r;else delete next.results[key];
    return next;
  }
  /** Records or corrects a result; a, b in the order of the match. tie: the winner of a level
   *  knock-out score, or null to replay the match (when draws are allowed). */
  function setResult(doc,key,a,b,tie=null,at=Date.now()){
    const m=matchOf(doc,key);
    if(![a,b].every(goals))throw Error('Введите целый неотрицательный счёт.');
    if(a===b&&!doc.allowDraw)throw Error('Ничья отключена. Укажите счёт, при котором определён победитель.');
    const next=clone(doc),r=next.results[key]??{};
    delete r.live;delete r.t;
    if(a===b&&m.phase!=='league'&&tie===null){
      (r.d??=[]).push(a);delete r.s;delete r.w;delete r.at;
    }else{
      if(a===b&&m.phase!=='league'&&tie!==m.a&&tie!==m.b)throw Error('При равном счёте укажите победителя тай-брейка.');
      // The time of the first result stays when it is corrected, and a new result always comes
      // after every earlier one, even from a device whose clock is behind: the order of results
      // decides the pairs of the lower bracket.
      if(!(r.s&&r.at))r.at=Math.max(at,...Object.values(doc.results).map(x=>(x.at??0)+1));
      r.s=lowFirst(m,[a,b]);
      if(a===b&&m.phase!=='league')r.w=tie;else delete r.w;
    }
    next.results[key]=r;
    return settle(next,'Этот результат меняет состав уже сыгранной встречи следующего этапа. Прежний счёт сохранён.');
  }
  /** Puts back what a match had before its result was saved (previous: its stored result then,
   *  or null): the pairs that result formed come apart, with their courts, referees and running
   *  scores. Refused when one of those pairs already has a result. */
  function restore(doc,key,previous){
    const next=clone(doc);
    if(previous)next.results[key]=clone(previous);else delete next.results[key];
    return settle(next,'Отменить нельзя: в следующем этапе уже сыгран матч с участием этих игроков.');
  }
  /** New details, points, tie-break order or extra-final choice. Draws can be switched only
   *  before the first match. */
  function configure(doc,changes){
    const next={...clone(doc),...clone(changes)};
    if(started(doc))next.allowDraw=doc.allowDraw;
    if(doc.format!=='double')delete next.finalReset;
    const decider=doc.format==='double'&&next.finalReset===false&&derive(doc).matches.some(m=>m.label==='Решающий финал'&&m.score);
    return settle(next,decider?'Дополнительный финал уже сыгран, его нельзя отменить. Настройки не сохранены.':'С новыми настройками меняется состав уже сыгранных встреч следующего этапа. Настройки не сохранены.');
  }
  const rename=(doc,players)=>({...clone(doc),players:[...players]});
  /** Closes the results (running scores are dropped) or opens them again. */
  function finish(doc,flag=true){
    const next=clone(doc);next.finished=flag;
    if(flag)for(const [key,r] of Object.entries(next.results)){delete r.live;delete r.t;if(!Object.keys(r).length)delete next.results[key];}
    return next;
  }

  return {VERSION,KEY,SEEDS,seedCount,labels,defaultPoints,maxPlayers,tiebreakLabels,defaultTiebreak,roundName,afterByes,playoffDraw,knockFormat,
    create,derive,table,podium,places,progress,busy,started,redraw,setMatch,setResult,restore,configure,rename,finish};
})();
// The tests (tests/) and the Worker import this file; they find the engine here.
globalThis.ArenaEngine=ArenaEngine;
