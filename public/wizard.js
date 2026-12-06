"use strict";
// Арена: the home page with the formats, the help, and the wizard of a new tournament (details →
// participants → places and the draw). The form pieces here serve the settings dialog too.
// Each format: the line on its card, the rules shown when the card is opened, and the number of
// matches for n participants.
const formats={
  single:{short:'Выбывание после первого поражения',rules:[
    'Пары первого раунда определяет жеребьёвка. Победитель встречи проходит в следующий раунд, проигравший выбывает.',
    'Если число участников не равно 4, 8, 16, 32…, часть участников по жребию проходит первый раунд без игры.',
    'Проигравшие в полуфиналах играют матч за 3-е место.',
    'Подходит, когда участников много, а времени мало.'],
    matches:n=>n-1+(n>=4?1:0)},
  double:{short:'Второй шанс после первого поражения',rules:[
    'Все начинают в верхней сетке. После первого поражения участник переходит в нижнюю сетку — «подвал» и продолжает борьбу.',
    'Второе поражение завершает турнир для участника.',
    'В финале встречаются победители верхней и нижней сеток.',
    'Если первый финал выиграет участник из нижней сетки, по выбору организатора играется дополнительный финал: у каждого финалиста тогда по одному поражению.'],
    matches:n=>2*n-1},
  round:{short:'Каждый играет с каждым',rules:[
    'Каждый участник встречается с каждым один раз.',
    'За победу, ничью и поражение начисляются очки — их количество настраивается при создании турнира.',
    'Места определяет итоговая таблица, а при равенстве очков — дополнительные критерии в выбранном при настройке турнира порядке.',
    'Самый справедливый формат для небольшого числа участников.'],
    matches:n=>n*(n-1)/2},
  roundFinal:{short:'Каждый с каждым, затем финал между двумя лидерами',rules:[
    'Сначала круговой этап: каждый участник встречается с каждым.',
    'Два участника с наибольшим количеством очков играют финал за первое место.',
    'Остальные места определяются по таблице кругового этапа.'],
    matches:n=>n*(n-1)/2+1},
  groups:{short:'Групповой этап, затем матчи на выбывание',rules:[
    'Жеребьёвка распределяет участников по группам. В каждой группе играют каждый с каждым.',
    'Двое лучших из каждой группы выходят в плей-офф и играют на выбывание.',
    'Места в группе определяют турнирные очки, а при равенстве очков — критерии в выбранном при настройке турнира порядке.',
    'Подходит для больших турниров: игр больше, чем в олимпийской системе, но меньше, чем в круговой.'],
    matches:null},
};
const art=key=>raw(ArenaArt.svg(key));

// ─── Help and the home page ────────────────────────────────────────────────────────────────
actions.help=()=>Dialog.open({label:'Арена',title:'Справка организатора',body:html`<ol class="helpList">
<li>На главной странице выберите формат турнира, прочитайте его правила и нажмите «Создать турнир».</li>
<li>Заполните сведения о соревновании. Для турнира с «подвалом» решите, нужен ли дополнительный финал, если первый финал выиграет участник из нижней сетки.</li>
<li>Введите участников вручную или загрузите TXT со списком по строкам либо CSV с разделителем «;» или «,».</li>
<li>Если включён учёт посева, сеяные — первые участники списка, 1-й номер — сильнейший. Номер посева можно назначить другому участнику в списке справа от имени. Жеребьёвка разведёт сеяных, номера посева видит только организатор. Подробнее — по ссылке «Учёт посева» в настройках турнира.</li>
<li>Расставьте по порядку критерии, которые решают места при равенстве очков, и проведите жеребьёвку. Нажмите на встречу, чтобы назначить площадку и судью, начать матч и вести счёт, а после игры сохранить результат. Сетка и таблица обновляются автоматически.</li>
${localMode?html`<li>Турниры хранятся только в этом браузере. Открывайте сайт ${location.protocol==='file:'?'из той же папки':'по тому же адресу'} в том же браузере. Очистка данных браузера удаляет турниры, поэтому время от времени сохраняйте копию на странице «Мои турниры».</li>
<li>Кнопки «Табло текст» и «Табло сетка» показывают турнир во весь экран, например на втором мониторе или проекторе. Текстовое табло показывает текущие матчи, последние результаты и таблицу, табло-сетка — турнирную сетку. Табло в отдельном окне обновляется само. «Экспорт» открывает протокол для печати и выгрузку в Excel.</li>`
:html`<li>Регистрация не нужна. После жеребьёвки Арена покажет ссылку и код организатора. Только организатор может менять настройки, проводить жеребьёвку, назначать судей и площадки, вносить и исправлять результаты, завершать и архивировать турнир. Код всегда можно посмотреть снова: раскройте «Управление турниром» и нажмите «Доступ организатора». На другом устройстве нажмите «Вход организатора» вверху страницы и введите код или откройте ссылку организатора.</li>
<li>Для зрителей нажмите «Ссылки». По публичной ссылке видны таблица, сетка, расписание и результаты, но изменить ничего нельзя. «Табло текст» и «Табло сетка» открывают полноэкранный режим для телевизора или проектора, «Экспорт» — протокол для печати и выгрузку в Excel. Страница и табло показывают новый счёт сразу после сохранения.</li>`}</ol>`});

// ─── Home: the formats ─────────────────────────────────────────────────────────────────────
$('#cards').innerHTML=html`${Object.keys(formats).map(k=>html`<button class="format" data-act="formatInfo" data-format="${k}">${art(k)}<span class="copy"><strong>${E.labels[k]}</strong><small>${formats[k].short}</small></span><span class="arrow" aria-hidden="true">→</span></button>`)}`;
$('#loginNav').hidden=localMode;
const matchCount=(k,n)=>{const f=formats[k].matches;return f?plural(f(n),'матч','матча','матчей'):'';};
actions.formatInfo=button=>{
  const k=button.dataset.format,examples=formats[k].matches?[8,16].map(n=>html`<li><b>${n}</b> участников — ${k==='double'?'до '+matchCount(k,n):matchCount(k,n)}</li>`):'';
  Dialog.open({label:'Формат турнира',title:E.labels[k],variant:'formatDialog',body:html`<div class="formatArt">${art(k)}</div><p class="formatShort">${formats[k].short}</p>
<ul class="rules">${formats[k].rules.map(r=>html`<li>${r}</li>`)}</ul>${examples?html`<p class="small">Сколько матчей:</p><ul class="examples">${examples}</ul>`:''}
<div class="actions"><button class="primary" data-act="create" data-format="${k}">${icon('plus')}Создать турнир</button></div>`});
};

// ─── The wizard: details → participants → places and the draw ─────────────────────────────
// The format is chosen on the home page. A wizard closed half-way keeps what was typed;
// «Создать турнир» goes on from the first step, in the format just chosen.
actions.create=button=>{
  const format=button.dataset.format;
  if(!format){Dialog.close();Routes.go('home');return;}
  if(!draft)draft={meta:{},players:[]};
  draft.format=format;
  stepDetails();
};
let collect=null;   // keeps the open step's fields in the draft before «Назад»
actions.back=button=>{collect?.();[,stepDetails,stepPlayers][button.dataset.to]();};
const backButton=to=>html`<button type="button" class="secondary" data-act="back" data-to="${to}">Назад</button>`;
const sports=html`<datalist id="sports">${['Футбол','Бильярд','Баскетбол','Волейбол','Теннис','Настольный теннис','Бадминтон','Хоккей','Единоборства'].map(s=>html`<option>${s}</option>`)}</datalist>`;

function detailFields(m,withCount,format){
  const points=m.points??E.defaultPoints;
  return html`${field('Вид спорта','sport','text',m.sport,{attrs:'list="sports" placeholder="Например, волейбол" maxlength="100"'})}${sports}
${field('Название турнира','name','text',m.name,{attrs:'placeholder="Название соревнования" maxlength="150"'})}
<fieldset class="period"><legend>Период проведения (необязательно)</legend><div class="periodRow"><input name="date" type="date" value="${m.date??''}" aria-label="Дата начала" data-change="dateStart"><span aria-hidden="true">—</span><input name="dateEnd" type="date" value="${m.dateEnd||m.date||''}" aria-label="Дата окончания"${m.date?html` min="${m.date}"`:''}></div></fieldset>
${withCount?html`<div class="columns likePeriod">${stepField('Количество участников','count',m.count,`min="2" max="${E.maxPlayers[format]}" placeholder="От 2"`)}<span class="periodDash" aria-hidden="true">—</span>${seedSelect(m.seeds,Infinity,'',format)}</div>`:''}
${field('Главный судья (необязательно)','referee','text',m.referee,{attrs:'placeholder="Имя и фамилия" maxlength="150"',required:false})}
<fieldset class="group"><legend>Начисление очков</legend><div class="columns three">${[['Победа','win'],['Ничья','draw'],['Поражение','loss']].map(([text,key])=>stepField(text,key,points[key],'min="0" max="10"'))}</div></fieldset>`;
}
// A whole-number field with arrows on the right (the keyboard arrows do the same in the field).
const stepField=(text,name,value,attrs)=>html`<label class="field">${text}<span class="stepper"><input name="${name}" type="number" value="${value??''}" required step="1" ${raw(attrs)}><span class="stepBtns"><button type="button" tabindex="-1" data-act="step" data-dir="1" aria-label="Увеличить">${icon('up')}</button><button type="button" tabindex="-1" data-act="step" data-dir="-1" aria-label="Уменьшить">${icon('down')}</button></span></span></label>`;
actions.step=button=>{
  const input=button.closest('.stepper').querySelector('input');
  if(Number(button.dataset.dir)>0)input.stepUp();else input.stepDown();
  input.dispatchEvent(new Event('input',{bubbles:true}));
};
// Seeding: none, or 2, 4 or 8 participants (at most half of them). The title opens the help on
// seeding for the format of the tournament.
const seedSelect=(value=0,n=Infinity,attrs='',format)=>html`<div class="field"><span class="fieldTitle"><button type="button" class="linkBtn" data-act="seedHelp" data-format="${format}" aria-haspopup="dialog">Учёт посева${icon('help')}</button></span><select name="seeds" aria-label="Учёт посева"${raw(attrs)}><option value="0">Без посева</option>${
  E.SEEDS.filter(k=>2*k<=n).map(k=>html`<option value="${k}"${k===value?raw(' selected'):''}>${plural(k,'сеяный','сеяных','сеяных')}</option>`)}</select></div>`;
const knockSeeding=html`<li>1-й и 2-й номера попадают в разные половины сетки и могут встретиться только в финале.</li>
<li>3-й и 4-й номера попадают в две другие четверти сетки: с 1-м и 2-м номерами они встретятся не раньше полуфинала.</li>
<li>5–8-й номера попадают в разные восьмые части сетки и встретятся с сильнейшими не раньше четвертьфинала.</li>
<li>Если участников не степень двойки (6, 12, 20…), часть участников проходит первый круг без игры. Проход без игры первыми получают сеяные, начиная с 1-го номера.</li>`;
const roundSeeding='Каждый играет с каждым, поэтому посев не меняет соперников. Он определяет порядок встреч: 1-й и 2-й номера встречаются в последнем туре. Если у участников равны очки и все критерии, выше сеяный с меньшим номером.';
const seedHelpByFormat={
  single:['Олимпийская система',html`<ul class="helpList dots">${knockSeeding}</ul>`,'в сетке'],
  double:['Система с «подвалом»',html`<ul class="helpList dots">${knockSeeding}<li>Посев действует на верхнюю сетку. В нижнюю сетку («подвал») участники попадают по ходу турнира после поражения, и пары там составляются в порядке окончания матчей, без учёта посева.</li></ul>`,'в верхней сетке'],
  groups:['Групповая + плей-офф',html`<p>Сеяные распределяются по группам «змейкой»: 1-й номер — в группу A, 2-й — в B и так далее до последней группы, затем обратно. Например, при четырёх группах и восьми сеяных: A — 1 и 8, B — 2 и 7, C — 3 и 6, D — 4 и 5. Так сильнейшие оказываются в разных группах, а силы групп выравниваются.</p>
<p>В плей-офф участники выходят по местам в группах: посев на сетку плей-офф не влияет.</p>`,'в группах'],
  round:['Круговая система',html`<p>${roundSeeding}</p>`,'в расписании'],
  roundFinal:['Круговая с финалом',html`<p>${roundSeeding}</p><p>В финале встречаются два лучших участника кругового турнира, посев на эту пару не влияет.</p>`,'в расписании'],
};
actions.seedHelp=button=>{
  const format=button.dataset.format in seedHelpByFormat?button.dataset.format:'single',[title,body,where]=seedHelpByFormat[format];
  Help.open('Учёт посева',html`<p>Посев разводит сильнейших участников, чтобы они не встретились друг с другом в начале турнира. Сеяными можно назначить 2, 4 или 8 участников, но не больше половины всех участников.</p>
<h3 class="dialogSub">Кто сеяный</h3>
<p>Сеяных выбирает организатор при вводе участников. Сначала сеяные — первые участники списка по порядку: 1-й номер посева — сильнейший, 2-й — следующий по силе и так далее. Чтобы назначить посев другому участнику, выберите номер в списке справа от его имени. Участник, у которого был этот номер, получит прежний номер выбранного, а если выбранный не был сеяным, останется без посева. Номера посева видит только организатор.</p>
<h3 class="dialogSub">${title}</h3>
${body}
<h3 class="dialogSub">Остальные участники</h3>
<p>Места ${where}, оставшиеся после сеяных, распределяются жеребьёвкой случайным образом. Число сеяных можно изменить при новой жеребьёвке, пока не сыгран первый матч.</p>`);
};
changes.dateStart=input=>{
  const end=input.form.elements.dateEnd;end.min=input.value;
  if(input.value&&(!end.value||end.value<input.value))end.value=input.value;
};
const drawSwitch=(on,locked)=>html`<label class="switch"><input type="checkbox" name="allowDraw" role="switch"${on?raw(' checked'):''}${locked?raw(' disabled'):''}><span class="switchTrack" aria-hidden="true"></span><span>Возможность ничьей</span></label>`;
function readDetails(form){
  const d=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,String(v).trim()]));
  if(!d.sport||!d.name)throw Error('Заполните все поля.');
  const points={win:Number(d.win),draw:Number(d.draw),loss:Number(d.loss)};
  if(!Object.values(points).every(v=>Number.isSafeInteger(v)&&Math.abs(v)<=10))throw Error('Введите целое число очков от 0 до 10 за каждый результат.');
  // Without draws the points for a draw are never given, so only a win and a loss must differ.
  const allowDraw=form.elements.allowDraw.checked;
  if(allowDraw&&new Set(Object.values(points)).size<3)throw Error('Очки за победу, ничью и поражение должны различаться.');
  if(!allowDraw&&points.win===points.loss)throw Error('Очки за победу и поражение должны различаться.');
  if(!d.date!==!d.dateEnd)throw Error('Укажите обе даты — начала и окончания турнира — или оставьте обе пустыми.');
  if(d.dateEnd<d.date)throw Error('Дата окончания не может быть раньше даты начала.');
  return {sport:d.sport,name:d.name,date:d.date,dateEnd:d.dateEnd,referee:d.referee,points,allowDraw};
}
/** Names must be filled in and differ, or the tables could not tell the participants apart. */
function checkNames(names){
  if(names.some(n=>!n))throw Error('Заполните имя каждого участника.');
  const seen=new Set();
  for(const n of names){
    const key=n.toLocaleLowerCase('ru').replace(/\s+/g,' ');
    if(seen.has(key))throw Error('Имя «'+n+'» встречается дважды. Добавьте уточнение, например город или номер.');
    seen.add(key);
  }
}

const STEPS=3;
const formatChip=k=>html`<p class="formatChip"><span>Формат</span><b>${E.labels[k]}</b></p>`;
function stepDetails(){
  collect=null;
  const double=draft.format==='double';
  Dialog.open({step:[1,STEPS],title:'Новый турнир',body:html`${formatChip(draft.format)}<form data-form="details">${detailFields(draft.meta,true,draft.format)}${drawSwitch(draft.meta.allowDraw,false)}${double?finalResetChoice(draft.meta.finalReset===true):''}${errBox}<div class="actions"><button class="primary">Перейти к вводу участников</button></div></form>`});
  const form=$('[data-form="details"]');
  collect=()=>{if(double)draft.meta.finalReset=readFinalReset(form);};
}
forms.details=form=>{
  try{
    const d=readDetails(form),count=Number(form.elements.count.value),seeds=Number(form.elements.seeds.value);
    const max=E.maxPlayers[draft.format];
    if(!Number.isSafeInteger(count)||count<2||count>max)throw Error(count>max&&max<512?'В формате «'+E.labels[draft.format]+'» может быть до '+max+' участников.':'Укажите целое число участников от 2 до '+max+'.');
    if(2*seeds>count)throw Error('Сеяных может быть не больше половины участников: для '+plural(seeds,'сеяного','сеяных','сеяных')+' нужно от '+2*seeds+' участников.');
    draft.meta={...draft.meta,...d,count,seeds};collect?.();stepPlayers();
  }catch(e){Dialog.error(e.message);}
};

// For double elimination: the question about the extra final.
// on: true only when the extra final is chosen; a new tournament starts with «Нет».
const finalResetChoice=on=>html`<fieldset class="group finalReset"><legend>Дополнительный финал</legend>
<p class="fieldQuestion">Проводить дополнительный финал, если первый финал выиграл участник из нижней сетки?</p><div class="choices">${
  [[false,'Нет, первый финал решающий'],[true,'Да, провести дополнительный финал']]
  .map(([value,title])=>html`<label><input type="radio" name="finalReset" value="${value}"${(on===true)===value?raw(' checked'):''}><span><b>${title}</b></span></label>`)}</div></fieldset>`;
const readFinalReset=form=>new FormData(form).get('finalReset')==='true';

// seedAt: the rows of seeds 1, 2… With seeds each row gets a list to give or change its seed number.
const rosterInputs=(names,count,seedAt=[])=>html`<div class="roster">${Array.from({length:count},(_,i)=>{const seed=seedAt.indexOf(i)+1;
  return html`<div class="rosterRow${seed?' seeded':''}"><label><span>${String(i+1).padStart(2,'0')}</span><input required maxlength="150" aria-label="Участник ${i+1}" placeholder="Участник ${i+1}" value="${names[i]??''}"></label>${
    seedAt.length?html`<select class="seedPick" data-change="seedPick" data-row="${i}" aria-label="Посев участника ${i+1}"><option value="0">—</option>${seedAt.map((_,j)=>html`<option value="${j+1}"${j+1===seed?raw(' selected'):''}>Посев ${j+1}</option>`)}</select>`:''}</div>`;})}</div>`;
const rosterValues=form=>$$('.roster input',form).map(input=>input.value.trim());
// The rows of the seeds in the draft: the first rows of the list until the organizer picks others.
function seedRows(){
  const k=draft.meta.seeds||0,at=draft.seedAt;
  if(!at||at.length!==k||at.some(r=>r!==null&&r>=draft.meta.count))draft.seedAt=Array.from({length:k},(_,i)=>i);
  return draft.seedAt;
}
// A seed number given to a row leaves the row that had it; that row takes the number the first one had.
changes.seedPick=select=>{
  const at=draft.seedAt,row=Number(select.dataset.row),seed=Number(select.value),had=at.indexOf(row);
  if(had>=0)at[had]=null;
  if(seed){const other=at[seed-1];at[seed-1]=row;if(had>=0&&other!==null&&other!==row)at[had]=other;}
  for(const pick of $$('.seedPick',select.form)){
    const n=at.indexOf(Number(pick.dataset.row))+1;pick.value=n;pick.closest('.rosterRow').classList.toggle('seeded',n>0);
  }
};
// The engine takes the seeds as the first participants, in the order of their numbers.
function seededPlayers(){
  const at=draft.seedAt??[],seeded=new Set(at);
  return [...at.map(r=>draft.players[r]),...draft.players.filter((_,i)=>!seeded.has(i))];
}
function stepPlayers(status=''){
  Dialog.open({step:[2,STEPS],title:'Участники турнира',body:html`<p class="small">Введите имена спортсменов или названия команд.</p>
<label class="secondary filepick">${icon('upload')}Загрузить список участников<input type="file" data-change="importPlayers" aria-label="Загрузить список участников" accept=".txt,.csv,text/plain,text/csv"></label>
<p class="small">TXT — одно имя в строке. CSV — через «;» или «,»</p><div role="status" class="importStatus">${status}</div>
${draft.meta.seeds?html`<p class="small note">Учёт посева: ${plural(draft.meta.seeds,'сеяный','сеяных','сеяных')}, 1-й номер — сильнейший. Сначала это первые участники списка. Чтобы назначить посев другому участнику, выберите номер справа от его имени. Номера посева видите только вы.</p>`:''}
<form data-form="players">${rosterInputs(draft.players,draft.meta.count,seedRows())}${errBox}<div class="actions">${backButton(1)}<button class="primary">Завершить ввод</button></div></form>`});
  const form=$('[data-form="players"]');
  collect=()=>{draft.players=rosterValues(form);};
}
changes.importPlayers=async input=>{
  const file=input.files[0];if(!file)return;
  try{
    if(!/\.(csv|txt)$/i.test(file.name))throw Error('Выберите файл TXT или CSV.');
    const names=ArenaImport.parse(ArenaImport.decode(await file.arrayBuffer()),/\.csv$/i.test(file.name));
    if(!input.isConnected)return;
    if(!names.length)throw Error('Список участников пуст.');
    if(names.some(n=>n.length>150))throw Error('Имя участника должно содержать до 150 символов.');
    const max=E.maxPlayers[draft.format];
    if(names.length>max)throw Error('В списке '+names.length+' имён, а в формате «'+E.labels[draft.format]+'» может быть до '+max+' участников.');
    const n=draft.meta.count;collect();
    names.forEach((v,i)=>{draft.players[i]=v;});
    draft.meta.count=Math.max(n,names.length);
    stepPlayers('Загружено имён: '+names.length+' из файла '+file.name+(names.length<n?'. Проверьте оставшиеся строки.':''));
  }catch(e){Dialog.error(e.message);input.value='';}
};
forms.players=form=>{
  collect();
  try{
    draft.players=draft.players.slice(0,draft.meta.count);checkNames(draft.players);
    const free=seedRows().indexOf(null);
    if(free>=0)throw Error('Назначьте посев '+(free+1)+': выберите этот номер справа от имени участника.');
    stepPriority();
  }catch(e){Dialog.error(e.message);}
};

// Order of the criteria that place participants level on points. Rows are dragged with a mouse,
// or by the handle with a finger so that the list still scrolls; the arrows do the same from the keyboard.
const priorityIntro=html`<p class="small">Места в таблице определяют набранные очки. При равенстве очков критерии применяются по порядку сверху вниз. Перетащите строку, чтобы изменить порядок.</p>`;
const priorityOutro=html`<p class="small">Если равны все критерии, выше тот, кто раньше в жеребьёвке.</p>`;
function priorityList(order){
  return html`<ol class="priority" id="priority">${order.map(key=>{const [name,hint]=E.tiebreakLabels[key];
    return html`<li data-key="${key}"><span class="grip" aria-hidden="true">${icon('grip')}</span><span class="prioNo"></span><span class="prioText"><b>${name}</b><small>${hint}</small></span><span class="prioMove"><button type="button" data-move="-1" aria-label="Поднять выше: ${name}">${icon('up')}</button><button type="button" data-move="1" aria-label="Опустить ниже: ${name}">${icon('down')}</button></span></li>`;})}</ol>`;
}
const priorityOrder=()=>$$('#priority li').map(li=>li.dataset.key);
function prioritySort(list){
  const rows=()=>[...list.children];
  const renumber=()=>rows().forEach((li,i,all)=>{li.querySelector('.prioNo').textContent=i+1;li.querySelector('[data-move="-1"]').disabled=i===0;li.querySelector('[data-move="1"]').disabled=i===all.length-1;});
  renumber();
  list.addEventListener('click',ev=>{
    const button=ev.target.closest('[data-move]');if(!button)return;
    const li=button.closest('li');
    if(button.dataset.move==='-1')li.previousElementSibling?.before(li);else li.nextElementSibling?.after(li);
    renumber();(button.disabled?li.querySelector('[data-move]:not(:disabled)'):button).focus();
  });
  list.addEventListener('pointerdown',ev=>{
    const li=ev.target.closest('li');
    if(!li||ev.target.closest('button')||ev.button>0||(ev.pointerType!=='mouse'&&!ev.target.closest('.grip')))return;
    ev.preventDefault();li.setPointerCapture(ev.pointerId);
    let start=ev.clientY,shift=0;
    const top=()=>li.getBoundingClientRect().top-shift;
    li.classList.add('dragging');
    const move=e=>{
      shift=e.clientY-start;li.style.transform='translateY('+shift+'px)';
      const next=rows().filter(x=>x!==li).find(x=>{const r=x.getBoundingClientRect();return e.clientY<r.top+r.height/2;})??null;
      if(next===li.nextElementSibling||(!next&&li===list.lastElementChild))return;
      // The row moves in the list; the offset is corrected so it stays under the pointer.
      const before=top();list.insertBefore(li,next);start+=top()-before;
      shift=e.clientY-start;li.style.transform='translateY('+shift+'px)';renumber();
    };
    const end=()=>{li.removeEventListener('pointermove',move);li.removeEventListener('pointerup',end);li.removeEventListener('pointercancel',end);
      li.classList.remove('dragging');li.style.transform='';renumber();};
    li.addEventListener('pointermove',move);li.addEventListener('pointerup',end);li.addEventListener('pointercancel',end);
  });
}
function drawNote(format,seeds){
  if(!seeds)return 'После нажатия «Провести жеребьёвку» участники будут распределены случайным образом.';
  return E.knockFormat(format)?'Жеребьёвка разведёт сеяных по сетке: 1-й и 2-й номера могут встретиться только в финале, проход без игры первыми получают сеяные. Остальные участники распределяются случайным образом.'
    :format==='groups'?'Жеребьёвка распределит сеяных по разным группам «змейкой», остальных — случайным образом.'
    :'Сеяные 1-й и 2-й номера встретятся в последнем туре, а при равенстве всех критериев выше сеяный с меньшим номером. Остальные участники распределяются случайным образом.';
}
function stepPriority(){
  Dialog.open({step:[3,STEPS],title:'Определение мест',body:html`<form data-form="tiebreak">${priorityIntro}${E.knockFormat(draft.format)?html`<p class="small note">В этом формате места определяет сетка. Критерии влияют только на порядок строк в таблице статистики участников.</p>`:''}
${priorityList(draft.meta.tiebreak??E.defaultTiebreak)}${priorityOutro}<p class="small">Порядок можно изменить позже в настройках турнира. ${drawNote(draft.format,draft.meta.seeds)}</p>${errBox}
<div class="actions">${backButton(2)}<button class="primary">Провести жеребьёвку</button></div></form>`});
  prioritySort($('#priority'));
  collect=()=>{draft.meta.tiebreak=priorityOrder();};
}
forms.tiebreak=(form,button)=>{collect();run(button,async()=>{
  const doc=E.create(draft.meta,seededPlayers(),draft.format);
  Store.checkSize(doc);
  const {key,...info}=await Store.create(doc);
  if(key)freshKey={id:info.id,key};
  active=withState({...info,doc});Store.remember(active);draft=null;
  Dialog.close();tab='table';Routes.go('t/'+info.id);
});};
