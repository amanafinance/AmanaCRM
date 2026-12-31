// «Свой период»: форма хранит черновик отдельно от применённого периода.
// Обновление данных не применяет недописанную дату или одну из двух границ.
const periodDrafts=new Map();
function reportDates(period){
  return fmtD(period.from)+' — '+fmtD(new Date(period.to.getTime()-1));
}
function perHtml(key,cb){
  const current=S[key],draft=periodDrafts.get(key);
  const selected=draft?'custom':current.v;
  const option=([v,t])=>`<option value="${v}"${selected===v?' selected':''}>${t}</option>`;
  const targets={perFin:'обзора',perChart:'графика',perDash:'показателей'};
  const select=`<select class="inp sel per-sel" id="${key}Select" aria-label="Период ${targets[key]}" onchange="perSet('${key}',this.value,'${cb}')">
    ${PER_PRESETS.map(option).join('')}<optgroup label="Год">${dataYears().map(y=>option(['Y'+y,y])).join('')}</optgroup></select>`;
  if(selected!=='custom')return '<div class="per">'+select+'</div>';
  const dates=draft||current;
  const input=(k,name)=>`<label>${name}<input name="${k}" type="date" class="inp" min="2000-01-01" max="2100-12-31" required
    value="${esc(dates[k]||'')}" aria-describedby="${key}Issue"></label>`;
  return `<div class="per custom">${select}
    <form class="per-d ux-panel ux-stack" data-k="${key}" data-cb="${cb}" novalidate
      oninput="perCheck(this)" onchange="perCheck(this)" onsubmit="event.preventDefault();perApply(this)">
      <b>Даты ${targets[key]}</b>
      <div class="ux-grid">${input('from','Начало')}${input('to','Конец')}</div>
      <div id="${key}Issue" role="alert" class="cr" hidden></div>
      <button type="button" class="btn bgh per-swap" hidden onclick="perSwap(this.form)">Поменять даты местами</button>
      <div class="ux-grid"><button type="button" class="btn bgh" onclick="perCancel(this.form)">Отмена</button>
        <button type="submit" class="btn bg">Применить</button></div>
      <div class="ux-hint per-current" hidden>Пока показан период ${reportDates(perRange(current))}</div>
    </form></div>`;
}
function perSet(key,v,cb){
  const p=S[key];
  if(v==='custom'){
    const period=perRange(p);
    periodDrafts.set(key,{from:dayKey(period.from),to:dayKey(new Date(period.to.getTime()-1))});
  }else{
    periodDrafts.delete(key);
    S[key]={v};
  }
  window[cb]();
  (v==='custom'?document.querySelector('.per-d[data-k="'+key+'"] input'):field(key+'Select'))?.focus({preventScroll:true});
}
function perCancel(w){
  const {k,cb}=w.dataset;
  periodDrafts.delete(k);
  window[cb]();
  field(k+'Select')?.focus({preventScroll:true});
}
function perCheck(w,record=true){
  const key=w.dataset.k,[a,b]=w.querySelectorAll('input');
  if(record)periodDrafts.set(key,{from:a.value,to:b.value});
  const bad=[a,b].find(i=>!i.validity.valid||!i.value);
  const reversed=!bad&&a.value>b.value;
  const msg=bad?'Укажите обе даты с 2000 по 2100 год.':reversed?'Конец периода раньше начала. Измените дату или поменяйте их местами.':'';
  [a,b].forEach(i=>i.setAttribute('aria-invalid',String(i===bad||i===b&&reversed)));
  const warn=field(key+'Issue');
  if(warn.textContent!==msg)warn.textContent=msg;
  warn.hidden=!msg;
  w.querySelector('.per-swap').hidden=!reversed;
  w.querySelector('button[type=submit]').disabled=!!msg;
  w.querySelector('.per-current').hidden=!periodDrafts.has(key);
  return !msg;
}
function perSwap(w){
  const [a,b]=w.querySelectorAll('input');
  [a.value,b.value]=[b.value,a.value];
  perCheck(w);
  w.querySelector('button[type=submit]').focus({preventScroll:true});
}
function perApply(w){
  if(!perCheck(w))return;
  const {k,cb}=w.dataset;
  S[k]={v:'custom',...periodDrafts.get(k)};
  periodDrafts.delete(k);
  window[cb]();
  field(k+'Select')?.focus({preventScroll:true});
}
function reportFocus(root){
  const focused=document.activeElement,form=focused?.closest('.per-d');
  if(!root.contains(focused))return null;
  if(form)return '.per-d[data-k="'+form.dataset.k+'"] [name="'+focused.name+'"]';
  if(focused.id)return '#'+CSS.escape(focused.id);
  return null;
}
function reportReady(root,focus){
  root.querySelectorAll('.per-d').forEach(w=>perCheck(w,false));
  if(focus)root.querySelector(focus)?.focus({preventScroll:true});
}

function dueSummary(rows){
  const amount=items=>R2(items.reduce((s,r)=>s+r.left,0));
  const scheduled=rows.filter(r=>r.origOver),late=rows.filter(r=>r.over);
  const held=scheduled.filter(r=>!r.over);
  const clients=new Set(late.map(paymentPersonKey)).size,contracts=new Set(late.map(r=>r.c.id)).size;
  return {scheduled:amount(scheduled),held:amount(held),late:amount(late),clients,contracts,payments:late.length};
}
function dueCounts(x){
  return x.payments+' '+invPlural(x.payments,'платёж','платежа','платежей')+' · '+
    x.contracts+' '+invPlural(x.contracts,'договор','договора','договоров')+' · '+
    x.clients+' '+invPlural(x.clients,'клиент','клиента','клиентов');
}
function dueCard(x,brief=false){
  return `<div class="sc due-card">
    ${brief?'':uxRow('Просрочка по графику',rubText(x.scheduled),'cr')}
    ${uxRow(brief?'С действующей отсрочкой':'Из неё с отсрочкой',rubText(x.held),x.held?'cy':'')}
    <div class="ux-row due-now"><strong>К взысканию сейчас</strong><b class="${x.late?'cr':''}">${rubText(x.late)}</b></div>
    <div class="ss">${dueCounts(x)}</div>
    <button class="btn bgh cg" onclick="openDuePayments()">Перейти к просрочкам ${uiIcon('right')}</button>
  </div>`;
}
// Переход по сумме отчёта всегда открывает всю группу. Вернуть прошлые
// условия поиска можно одним нажатием, даже если список был отфильтрован.
let beforeDueSearch=null;
function openDuePayments(){
  const search=field('remFind');
  if(search.value||Object.keys(remFilters).length||_remTab!=='all'&&_remTab!=='overdue'){
    beforeDueSearch={tab:_remTab,text:search.value,filters:remFilters};
  }
  search.value='';remFilters={};_remTab='overdue';
  goBase('reminders');
  selectDueTab('overdue');
  field('returnRemFilters').hidden=!beforeDueSearch;
}
function selectDueTab(tab){
  const buttons=field('remTabs').querySelectorAll('button');
  const current=Array.from(buttons).find(b=>b.dataset.tab===tab);
  if(!current)return;
  setRemTab(tab,current);
  const wrap=field('remTabs');
  wrap.scrollLeft+=current.getBoundingClientRect().left-wrap.getBoundingClientRect().left;
}
function restorePaymentSearch(){
  if(!beforeDueSearch)return;
  const {filters,text,tab}=beforeDueSearch;
  beforeDueSearch=null;
  field('returnRemFilters').hidden=true;
  field('remFind').value=text;
  remFilters=filters;
  selectDueTab(tab);
  field('remTabs').querySelector('.on')?.focus({preventScroll:true});
}

function chartValueText(P,i){
  const u=P.us[i],x=u.d,v=x[P.key];
  let text=reportDates(u)+', '+dVal(v,P.typ);
  if(P.key==='pay'){
    text+=', по графику '+dMoney(x.plan)+', отклонение от плана '+dMoney(x.pay-x.plan);
  }else if(i>0&&v!=null&&P.us[i-1].d[P.key]!=null){
    const delta=v-P.us[i-1].d[P.key];
    text+=', изменение к предыдущему периоду '+(P.typ==='p'?String(R2(delta*100)).replace('.',',')+' п. п.':dVal(delta,P.typ));
  }
  return text;
}
function bindChartKeys(a,P){
  a.setAttribute('role','slider');a.tabIndex=0;
  a.setAttribute('aria-label','Динамика. '+dshMetrics().find(m=>m[0]===P.key)[1]+'. Выберите период стрелками.');
  a.setAttribute('aria-valuemin','1');
  a.setAttribute('aria-valuemax',String(P.us.length));
  a.onfocus=()=>{if(a.matches(':focus-visible')){a.classList.add('act');field('dshTip').hidden=false;}};
  a.onblur=()=>a.classList.remove('act');
  a.onkeydown=e=>{
    if(e.key==='Escape'){a.classList.remove('act');field('dshTip').hidden=true;return;}
    const i=+a.getAttribute('aria-valuenow')-1;
    const dest={Home:0,End:P.us.length-1,ArrowRight:i+1,ArrowUp:i+1,ArrowLeft:i-1,ArrowDown:i-1}[e.key];
    if(dest===undefined)return;
    e.preventDefault();a.classList.add('act');
    const index=Math.max(0,Math.min(P.us.length-1,dest));
    const viewport=a.closest('.period-scroll');
    const x=P.X(index)*a.clientWidth/100+a.offsetLeft;
    if(x<viewport.scrollLeft+12)viewport.scrollLeft=x-12;
    if(x>viewport.scrollLeft+viewport.clientWidth-12)viewport.scrollLeft=x-viewport.clientWidth+12;
    dshPoint(index);
  };
}

// Общие итоги для всех представлений. Источник сумм — действующий расчёт
// finPeriod. Навигация меняет только видимый отрезок, не итог за период.
function reportProjection(P,ctx){
  const now=new Date(),current=monthKey(now);
  const lastThree=[1,2,3].map(i=>finFact(mkShift(current,-i),ctx));
  const avg={sal:lastThree.reduce((s,o)=>s+o.salary,0)/3,opex:lastThree.reduce((s,o)=>s+o.opex,0)/3};
  const multiY=P.from.getFullYear()!==new Date(P.to.getTime()-1).getFullYear();
  const g=perGran(P.from,P.to)==='y'?'y':'m';
  const zero=finFactF('',ctx,new Date(0),new Date(0));
  const column=(u,unit=g)=>{
    const {kind,f,est}=finPeriod(u.from,u.to,ctx,avg);
    const estimate=kind==='fut'?finDerive({...zero,plan:f.plan,planGross:f.planGross,...est}):null;
    return {u,kind,f,est,d:finDerive(f),estimate,label:unitLabel(u,unit,multiY)};
  };
  const cols=perUnits(P.from,P.to,g).map(u=>column(u));
  const fact=finDerive(finSum([zero,...cols.filter(c=>c.kind!=='fut').map(c=>c.f)]));
  let end=P.to;
  if(P.v==='all'){
    const last=ctx.rem.reduce((a,r)=>r.eff>a?r.eff:a,new Date(0));
    if(last>=end)end=mStart(last.getFullYear(),last.getMonth()+1);
  }
  const extra=perUnits(P.to,end,'m').map(u=>finPeriod(u.from,u.to,ctx,avg));
  const fc=finDerive(finSum([zero,...cols.map(c=>c.f),...cols.map(c=>c.est),...extra.map(e=>e.f),...extra.map(e=>e.est)]));
  const hasFut=cols.some(c=>c.kind!=='past'),future=cols.every(c=>c.kind==='fut');
  const label=extra.length?'Прогноз до конца всех договоров · до ':'Прогноз до ';
  const forecastLabel=label+fmtD(new Date(end.getTime()-1));
  return {P,ctx,cols,g,hasFut,future,fc,fact,column,forecastLabel};
}
function basisRows(d){
  const single=(label,amount,plan,pct)=>`<div class="ux-row"><span>${label}<small>${rubText(amount)} из ${rubText(plan)}</small></span><b>${dPct(pct)}</b></div>`;
  return `<div class="plan-bases">
    ${single('По наступившим срокам',d.planPaid,d.planDue,d.rate)}
    ${single('От плана за весь период',d.pay,d.plan,d.planPct)}
    <div class="ss">В первом расчёте учитываются оплаты по исходным срокам договора. Во втором — платежи, полученные за период, и план с учётом отсрочек. Первые взносы исключены из обоих расчётов.</div></div>`;
}
function reportOverview(r){
  const {P,ctx,cols,g,hasFut,future,fc,fact,forecastLabel}=r;
  const factLabel=future?'Будущий период':hasFut?'Факт на '+fmtD(today()):'Завершённый период';
  const expected=R2(fc.received-fact.received);
  const progress=fc.received>0&&hasFut&&!future?`<progress aria-label="Получено от прогноза" class="ux-progress" value="${Math.max(0,fact.received)}" max="${fc.received}"></progress>`:'';
  const received=`<div class="sc report-received">
    <div class="report-caption"><span>${future?'Ожидается от клиентов':'Получено от клиентов'}</span><b>${factLabel}</b></div>
    <div class="sv">${rubText(future?fc.received:fact.received)}</div>
    ${progress}
    ${!future&&hasFut?uxRow('Ещё ожидается',rubText(expected),'cb'):''}
    ${hasFut?uxRow(forecastLabel,rubText(fc.received)):''}
    <details class="report-fold"><summary>Платежи и первые взносы ${uiIcon('sortDown')}</summary>
      ${uxRow('Платежи без взносов',rubText(fact.pay))}
      ${uxRow('Первые взносы',rubText(fact.prepay))}
      ${basisRows(fact)}</details>
  </div>`;
  const withInvestors=S.inv.length>0;
  const complete=P.from.getDate()===1&&P.to.getDate()===1;
  const share=withInvestors&&!future?uxRow('Доля инвесторов',rubText(fact.invShare))+uxRow('Прибыль компании',rubText(fact.company))+
    (!complete?'<div class="ux-hint">Доля инвесторов учитывается только за целые месяцы. В неполном месяце прибыль показана до распределения.</div>':''):'';
  const profit=`<div class="sc report-profit">
    <div class="report-caption">Чистая прибыль</div>
    <div class="ux-grid">
      ${!future?`<div><div class="ss">${hasFut?'На сегодня':'За период'}</div><div class="sv ${fact.net<0?'cr':'cg'}">${rubText(fact.net)}</div></div>`:''}
      ${hasFut?`<div><div class="ss">Прогноз за период</div><div class="sv ${fc.net<0?'cr':'cb'}">${rubText(fc.net)}</div></div>`:''}
    </div>
    ${share}
    <details class="report-fold"><summary>${hasFut?'Как считаем прогноз':'Как считаем прибыль'} ${uiIcon('sortDown')}</summary>
      ${!future?uxRow('Валовая прибыль',rubText(fact.grossNet))+uxRow('Расходы',rubText(fact.exp))+uxRow('Рентабельность от поступлений',dPct(fact.netPct)):''}
      ${hasFut?uxRow('Валовая прибыль по прогнозу',rubText(fc.grossNet))+uxRow('Ожидаемая наценка',rubText(fc.grossNet-fact.grossNet))+
        '<div class="ux-hint">Прогноз уже включает факт. Добавляем платежи по графику без просрочки. Для будущих месяцев вычитаем средние зарплаты и операционные расходы за три предыдущих полных месяца.</div>':
        '<div class="ux-hint">Чистая прибыль равна полученной наценке за вычетом скидок ниже себестоимости и расходов.</div>'}
    </details>
  </div>`;
  const sales=`<details class="sc report-fold"><summary>Продажи и наценка ${uiIcon('sortDown')}</summary>
    ${uxRow('Новых договоров',String(fact.deals))}${uxRow('Продажи',rubText(fact.sales))}
    ${uxRow('Наценка',rubText(fact.margin))}${uxRow('Зарплата',rubText(fact.salary))}
    ${uxRow('Другие расходы',rubText(fact.opex+fact.otherExp))}
  </details>`;
  return `<div class="report-top">${received}${profit}${dueCard(dueSummary(ctx.rem),true)}${sales}</div>${reportChart(cols,P,g)}`;
}
function reportChart(cols,P,g){
  const regular=!!S.finRegularOnly;
  const metric=regular?'Платежи без первых взносов':'Поступило с первыми взносами';
  const bars=cols.map(c=>{
    const fut=c.kind==='fut',v=fut?c.estimate:c.d,amount=fut||regular?v.pay:v.received;
    const suffix=fut?' · прогноз':c.kind==='cur'?' · идёт':'';
    return {label:c.label,cur:c.kind==='cur',tip:[c.label+suffix,'План по графику без первых взносов: '+dMoney(c.f.plan),
      (fut?'Ожидается по графику':metric)+': '+dMoney(amount),'Чистая прибыль'+(fut?' (прогноз)':'')+': '+dMoney(v.net)],
      bars:[{v:c.f.plan,cls:'b-plan'},{v:amount,cls:fut?'b-fc b-est':'b-fact'},{v:v.net,cls:fut?'b-net b-est':'b-net'}]};
  });
  const legend=[['b-plan','План без первых взносов'],['b-fact',metric],['b-net','Чистая прибыль']];
  if(cols.some(c=>c.kind==='fut'))legend.push(['b-fc','Прогноз по графику']);
  return `<div class="card dsh-ch"><div class="dsh-ch-h"><div class="dsh-ch-t">План и факт поступлений</div>
    <label class="chart-basis"><input type="checkbox" id="regularOnly" ${regular?'checked':''} onchange="S.finRegularOnly=this.checked;renderFinance()">Без первых взносов в поступлениях</label></div>
    <div class="dsh-sub">${esc(P.label)} · ${g==='y'?'по годам':'по месяцам'}. На чистую прибыль и итоги переключатель не влияет.</div>
    ${chBars(bars,{legend})}</div>`;
}

function reportView(r){
  const key=[r.P.from.getTime(),r.P.to.getTime()].join(':');
  const mobile=matchMedia('(max-width: 768px)').matches;
  const months=perUnits(r.P.from,r.P.to,'m');
  const now=new Date();
  const current=months.findIndex(u=>u.from<=now&&now<u.to);
  const start=current>=0?current:(months[0].from>now?0:months.length-1);
  if(S.finView?.key!==key)S.finView={key,month:start,left:null,mode:'pages'};
  const state=S.finView,width=mobile?1:4;
  const first=Math.max(0,Math.min(months.length-width,state.month));
  const full=state.mode==='all';
  const unitTitle=u=>MN_FULL[u.from.getMonth()]+' '+u.from.getFullYear();
  const span=full?r.cols:months.slice(first,first+width).map(u=>r.column(u,'m'));
  const modes=[['pages',mobile?'По месяцам':'По 4 месяца'],['all','Вся таблица']];
  const switcher=`<div class="report-switch" role="group" aria-label="Вид отчёта">
    ${modes.map(([k,t])=>`<button id="finMode-${k}" class="btn" aria-pressed="${state.mode===k}" onclick="setReportView('${k}')">${t}</button>`).join('')}</div>`;
  const label=width===1?unitTitle(months[first]):span[0].label+' — '+span.at(-1).label;
  const nav=full?'':`<div class="month-nav">
    <button class="btn bgh" id="finPrev" aria-label="Предыдущий период" onclick="moveReport(${Math.max(0,first-width)})" ${first===0?'disabled':''}>${uiIcon('left')}</button>
    <div><label for="finChoose" aria-live="polite">${label}</label>
    <select id="finChoose" aria-label="Перейти к месяцу" onchange="moveReport(+this.value)">
      ${months.map((u,i)=>`<option value="${i}" ${i===first?'selected':''}>${unitTitle(u)}</option>`).join('')}
    </select></div>
    <button class="btn bgh" id="finNext" aria-label="Следующий период" onclick="moveReport(${first+width})" ${first+width>=months.length?'disabled':''}>${uiIcon('right')}</button>
    </div>`;
  return {state,span,compact:mobile&&!full,full,controls:`<div class="report-controls">${switcher}${nav}</div>`};
}
function moveReport(idx){
  S.finView.month=idx;
  renderFinance();
  if(document.activeElement===document.body)field('finChoose')?.focus({preventScroll:true});
}
function setReportView(mode){
  S.finView.mode=mode;
  renderFinance();
}
function reportMonth(c){
  const future=c.kind==='fut',d=future?c.estimate:c.d;
  const amount=v=>rubText(v);
  return `<div class="ux-panel report-single">
    <div class="report-caption"><span>${future?'Ожидаемые платежи':'Поступления'}</span><b>${future?'Прогноз':c.kind==='cur'?'По '+fmtD(today()):'Факт'}</b></div>
    <div class="ss">${reportDates(c.u)}</div>
    ${uxRow('По графику без первых взносов',amount(c.f.plan))}
    ${uxRow(future?'Ожидается без взносов':'Оплачено без взносов',amount(d.pay),'cg')}
    ${!future?uxRow('Первые взносы',amount(d.prepay))+uxRow('Всего поступило',amount(d.received)):''}
    ${!future&&d.plan>0?`<progress class="ux-progress" aria-label="Выполнение плана" max="1" value="${Math.min(1,Math.max(0,d.planPct))}"></progress>`:''}
    ${!future?basisRows(d):'<div class="ux-hint">Плановые платежи без просрочки. По будущим срокам факта ещё нет.</div>'}
  </div>
  <div class="ux-panel report-single">
    <div class="report-caption"><span>${future?'Прогноз прибыли':'Чистая прибыль'}</span><strong class="${d.net<0?'cr':'cg'}">${amount(d.net)}</strong></div>
    ${uxRow('Наценка без первых взносов',amount(d.grossPay))}
    ${uxRow('Наценка с первыми взносами',amount(d.gross))}
    ${uxRow('Скидки ниже себестоимости',amount(-d.disc))}
    ${uxRow('Расходы',amount(-d.exp))}
    ${!future&&S.inv.length?uxRow('Доля инвесторов',amount(d.invShare))+uxRow('Прибыль компании',amount(d.company)):''}
    ${!future?'<details class="report-fold"><summary>Продажи и движение денег '+uiIcon('sortDown')+'</summary>'+
        uxRow('Новые договоры',String(d.deals))+uxRow('Продажи',amount(d.sales))+uxRow('Себестоимость',amount(d.cost))+
        uxRow('Первые взносы по новым договорам',amount(d.dealAdvances))+uxRow('Сумма финансирования',amount(d.financed),'cg')+fundingNote(d)+
        uxRow('Пришло в кассу',amount(d.kIn))+uxRow('Ушло из кассы',amount(d.kOut))+uxRow('Денежный поток',amount(d.flow))+'</details>':''}
  </div>`;
}
function fundingNote(d){
  return '<div class="dsh-note">По каждому новому договору из себестоимости вычитаем первый взнос. Если он покрыл всю себестоимость, финансирование равно нулю.'+
    (d.missingCosts?' <span class="cy">В расчёт не вошли договоры без себестоимости ('+d.missingCosts+').</span>':'')+'</div>';
}
function reportOpiu(r){
  const {controls,span,compact,full}=reportView(r);
  if(compact)return controls+reportMonth(span[0]);
  const {P,fact,fc,hasFut,future,g}=r;
  const label=full&&g==='y'?'по годам':'по месяцам';
  const R=[
    {h:'Продажи'},
    {l:'Новых договоров',k:'deals',int:1},
    {l:'Сумма договоров',k:'sales'},
    {l:'Себестоимость товаров',k:'cost',neg:1},
    {l:'Первые взносы по новым договорам',k:'dealAdvances'},
    {l:'Сумма финансирования',k:'financed',b:1},
    {l:'Наценка по новым договорам',k:'margin',b:1},
    {h:'Поступления от клиентов'},
    {l:'План без первых взносов',k:'plan',plan:1,all:1},
    {l:'Отсроченные платежи (ожидаются)',k:'deferLeft',plan:1,all:1,noFact:1},
    {l:'Платежи клиентов',k:'pay'},
    {l:'Выполнение плана за период',k:'planPct',pct:1},
    {l:'Срок уже наступил',k:'planDue'},
    {l:'Оплачено по этим срокам',k:'planPaid'},
    {l:'Собираемость по наступившим срокам',k:'rate',pct:1},
    {l:'Предоплаты',k:'prepay'},
    {l:'Итого поступило',k:'received',b:1},
    {h:'Прибыли и убытки'},
    {l:'Плановая наценка в платежах по графику',k:'planGross',plan:1,all:1},
    {l:'Наценка в полученных деньгах (без предоплат)',k:'grossPay'},
    {l:'Наценка в полученных деньгах (с предоплатами)',k:'gross'},
    {l:'Скидки ниже себестоимости',k:'disc',neg:1},
    {l:'Валовая прибыль',k:'grossNet',b:1},
    {l:'Зарплата',k:'salary',neg:1},
    {l:'Операционные расходы',k:'opex',neg:1},
    {l:'Прочие расходы (учредителей)',k:'otherExp',neg:1},
    {l:'Чистая прибыль',k:'net',b:2},
    {l:'Рентабельность (от поступлений)',k:'netPct',pct:1},
    ...(S.inv.length?[{l:'Доля инвесторов',k:'invShare',neg:1},{l:'Прибыль компании',k:'company',b:2}]:[]),
    {h:'Движение денег (касса)'},
    {l:'Закупка товара',k:'purchase',neg:1},
    ...(S.inv.length?[{l:'Вклады инвесторов',k:'invIn'},{l:'Возврат капитала',k:'invOut',neg:1},{l:'Выплаты прибыли инвесторам',k:'invPay',neg:1}]:[]),
    {l:'Итого пришло в кассу',k:'kIn'},
    {l:'Итого ушло из кассы',k:'kOut',neg:1},
    {l:'Чистый денежный поток',k:'flow',b:1}
  ];
  const EST_KEYS=['pay','grossPay','gross','grossNet','salary','opex','exp','net','received'];
  // Расходные строки (neg) хранятся положительными и показываются со знаком «−»; прочие отрицательные — красным
  const cell=(v,r,cls)=>{
    cls=cls||'';
    if(v===null||v===undefined||!isFinite(v))return'<td class="n'+cls+'">—</td>';
    if(r.pct)return'<td class="n'+cls+(v<0?' cr':'')+'">'+dPct(v)+'</td>';
    if(r.int)return'<td class="n'+cls+'">'+v+'</td>';
    const a=R2(v);
    if(r.neg)return'<td class="n'+cls+'">'+(a>0.004?'−':'')+fmt(Math.abs(a))+'</td>';
    return'<td class="n'+cls+(a<-0.004?' cr':'')+'">'+(a<-0.004?'−':'')+fmt(Math.abs(a))+'</td>';
  };
  const noEstimate=new Set(['deals','sales','cost','dealAdvances','financed','margin','prepay','disc','invShare','company','purchase','invIn','invOut','invPay','kIn','kOut','flow','planPct','rate','planDue','planPaid']);
  const headings=span.map(c=>`<th scope="col" class="n ${c.kind==='cur'?'fin-cur':c.kind==='fut'?'fin-fut':''}">
    ${c.label}${c.kind==='past'?'':'<div class="fin-tag">'+(c.kind==='cur'?'сейчас':'прогноз')+'</div>'}</th>`).join('');
  const totals=(!future?`<th scope="col" class="n fin-tot">${hasFut?'Факт на сегодня':'Итого за период'}</th>`:'')+
    (hasFut?'<th scope="col" class="n fin-tot fin-projection">Прогноз периода</th>':'');
  function monthly(c,row){
    const cc=c.kind==='cur'?' fin-cur':c.kind==='fut'?' fin-fut':'';
    if(c.kind!=='fut'||row.all)return cell(c.d[row.k],row,cc);
    if(EST_KEYS.includes(row.k)||row.k==='netPct')return cell(c.estimate[row.k],row,cc+' fin-est');
    return cell(null,row,cc);
  }
  const body=R.map(row=>{
    if(row.h)return `<tr class="fin-h"><td colspan="${span.length+(hasFut&&!future?3:2)}"><span class="fin-hs">${row.h}</span></td></tr>`;
    const cls=(row.b===2?'fin-b2':row.b?'fin-b':'')+(row.plan?' fin-plan':'');
    return `<tr class="${cls}"><th scope="row" class="fin-l">${row.l}</th>
      ${span.map(c=>monthly(c,row)).join('')}
      ${future?'':cell(row.noFact?null:fact[row.k],row,' fin-tot')}
      ${hasFut?cell(noEstimate.has(row.k)?null:fc[row.k],row,' fin-tot fin-est fin-projection'):''}</tr>`;
  }).join('');
  const title='Доходы и расходы '+label+' · '+esc(P.label);
  return `${controls}<div class="card fin-card">
    <div class="ct">${title}</div>
    <div id="finScrollHint" class="ux-hint scroll-help" hidden>Таблицу можно прокручивать по горизонтали пальцем или стрелками клавиатуры.</div>
    <div id="finTable" class="fin-tw${full?'':' fin-block'}" tabindex="0" role="region" aria-label="${title}" aria-describedby="finScrollHint">
      <table class="fin-t" aria-label="Отчёт о прибылях и убытках, рубли">
        <thead><tr><th scope="col" class="fin-l">Показатель, ₽</th>${headings}${totals}</tr></thead><tbody>${body}</tbody>
      </table>
    </div>
    ${future?'':fundingNote(fact)}
    <div class="dsh-note">В правых столбцах показаны итоги всего выбранного периода. Прогноз уже включает факт. Прибыль учитывается по мере оплаты, в том числе с первых взносов. Скидка уменьшает наценку следующих платежей. Отдельно показана только скидка ниже себестоимости. В прогноз входят ожидаемые платежи без просрочки и средние расходы за три предыдущих полных месяца.</div>
  </div>
  <details class="ux-panel report-fold"><summary>Выполнение плана и собираемость ${uiIcon('sortDown')}</summary>${basisRows(fact)}</details>`;
}

function reportMoney(ctx){
  let h='';
  const futRows=ctx.rem.filter(r=>!r.over),overRows=ctx.rem.filter(r=>r.over);
  const fcD=[[7,'7 дней'],[30,'30 дней'],[60,'60 дней'],[90,'90 дней']].map(([n,l])=>{const list=futRows.filter(r=>-r.days<=n);return{l,sum:list.reduce((a,r)=>a+r.left,0),prof:list.reduce((a,r)=>a+r.left*((ctx.byId[r.c.id]||{}).rp||0),0),cnt:list.length};});
  const totals=dueSummary(ctx.rem);
  const ag=[[1,30,'1–30 дней'],[31,60,'31–60 дней'],[61,90,'61–90 дней'],[91,1e9,'91 день и более']].map(([a,b,l])=>{const list=overRows.filter(r=>r.days>=a&&r.days<=b);return{l,sum:list.reduce((s,r)=>s+r.left,0),cl:new Set(list.map(r=>r.c.id)).size};});
  const agMax=Math.max(1,...ag.map(x=>x.sum));
  const {active}=ctx,debt=active.reduce((a,x)=>a+x.s.balance,0);
  h+='<div class="dsh-h"><div class="dsh-ht">Ожидаемые деньги и просрочка</div></div><div class="dsh-2">';
  h+='<div class="card"><div class="ct">Ожидается по графику</div>'+fcD.map(f=>dKv('Ближайшие '+f.l,dMoney(f.sum)+' <span class="inv-muted">· прибыль '+dMoney(f.prof)+'</span>')).join('')+
    dKv('Весь остаток долга',dMoney(debt))+dKv('из него наценка (прибыль)','<span class="cb">'+dMoney(ctx.M.profLeft||0)+'</span>')+dKv('из него тело (себестоимость)',dMoney(ctx.M.inDeals||0))+'<div class="dsh-note">Без просрочки. Отсроченные платежи — по новой дате.</div></div>';
  h+='<div class="card"><div class="ct">Просрочка по срокам</div>'+ag.map(x=>'<div class="dsh-age"><span>'+x.l+'</span>'+dBar(x.sum/agMax,'bad')+'<b>'+dMoney(x.sum)+' <span class="inv-muted">· '+x.cl+' дог.</span></b></div>').join('')+
    '<div class="ux-hint">Всего к взысканию '+rubText(totals.late)+' · '+dueCounts(totals)+'. В итоге каждый клиент учтён один раз.</div>'+
    overdueBreakdown(ctx.rem,debt)+'</div>';
  h+='</div>';

  const cash=S.wallets.reduce((a,w)=>a+(parseFloat(w.balance)||0),0),payable=Object.values(ctx.M.bal||{}).reduce((a,b)=>a+Math.max(0,b.payable||0),0);
  const moneyCard='<div class="card"><div class="ct">Деньги сейчас</div>'+activeWallets().sort((a,b)=>(parseFloat(b.balance)||0)-(parseFloat(a.balance)||0)).map(w=>dKv(esc(w.name),'<span class="'+((parseFloat(w.balance)||0)<0?'cr':'')+'">'+dMoney(parseFloat(w.balance)||0)+'</span>')).join('')+dKv('<b style="color:var(--text)">Итого в кассах</b>',dMoney(cash))+
    (S.inv.length?dKv('Капитал инвесторов',dMoney(ctx.M.poolCap||0))+dKv('К выплате инвесторам','<span class="cy">'+dMoney(payable)+'</span>')+dKv('Свободно','<span class="'+(cash-payable<0?'cr':'cg')+'">'+dMoney(cash-payable)+'</span>'):'')+'</div>';

  return h+moneyCard;
}

function reportEconomics({P,ctx}){
  const ecoAll=ctx.rows.filter(x=>(parseFloat(x.c.price)||0)>0);
  // Средняя сделка — по договорам, заключённым в выбранном периоде
  const eco=ecoAll.filter(x=>{const d=dealDate(x.c);return d&&d>=P.from&&d<P.to;});
  const sP=eco.reduce((a,x)=>a+(parseFloat(x.c.price)||0),0),sC=eco.reduce((a,x)=>a+(parseFloat(x.c.cost)||0),0),sPre=eco.reduce((a,x)=>a+(parseFloat(x.c.prepay)||0),0),sMo=eco.reduce((a,x)=>a+(parseInt(x.c.months)||0),0);
  const wc=eco.filter(x=>(parseFloat(x.c.cost)||0)>0),wP=wc.reduce((a,x)=>a+(parseFloat(x.c.price)||0),0),wC=wc.reduce((a,x)=>a+(parseFloat(x.c.cost)||0),0);
  const all=finDerive(finSum([...new Set(S.payments.map(p=>{const d=dTs(p.date);return d?monthKey(d):null;}).concat(S.kassaOps.map(o=>{const d=opDate(o);return d?monthKey(d):null;})).filter(Boolean))].map(mk=>finFact(mk,ctx))));
  const totals='<details class="ux-panel report-fold"><summary>Итоги за всё время '+uiIcon('sortDown')+'</summary>'+dKv('Договоров',String(ecoAll.length))+dKv('Продано на',dMoney(ecoAll.reduce((a,x)=>a+(parseFloat(x.c.price)||0),0)))+dKv('Поступило от клиентов',dMoney(all.received))+dKv('Валовая прибыль',dMoney(all.grossNet))+dKv('Расходы',dMoney(all.exp))+dKv('Чистая прибыль','<span class="'+(all.net<0?'cr':'cg')+'">'+dMoney(all.net)+'</span>')+'</details>';
  const suppliers=dshPartners(ctx);
  return `<div class="dsh-2">
    <div class="ux-panel">
      <div class="report-caption"><span>Средняя сделка</span><b>${eco.length} ${invPlural(eco.length,'договор','договора','договоров')}</b></div>
      <div class="ux-hint">Оформлены с ${fmtD(P.from)} по ${fmtD(new Date(P.to.getTime()-1))}</div>
      <div class="ux-grid">
        <div><span class="ss">Закупка</span><div class="sv">${eco.length?rubText(sC/eco.length):'—'}</div></div>
        <div><span class="ss">Продажа</span><div class="sv">${eco.length?rubText(sP/eco.length):'—'}</div></div>
      </div>
      ${uxRow('Срок рассрочки',eco.length?String(Math.round(sMo/eco.length*10)/10).replace('.',',')+' мес.':'—')}
      ${uxRow('Средняя предоплата',dPct(sP?sPre/sP:null))}
    </div>
    <div class="ux-panel">
      <div class="report-caption">Как считать проценты</div>
      <div class="ux-grid">
        <div><span class="ss">Наценка</span><div class="sv cg">${dPct(wC?(wP-wC)/wC:null)}</div><span class="ss">К цене закупки</span></div>
        <div><span class="ss">Маржа</span><div class="sv cb">${dPct(wP?(wP-wC)/wP:null)}</div><span class="ss">От цены продажи</span></div>
      </div>
      <div class="ux-feature">При закупке за 100 ₽ и продаже за 125 ₽ разница 25 ₽. Это 25% от закупки и 20% от продажи.</div>
      ${wc.length!==eco.length?'<div class="ss">Для расчёта процентов использованы договоры с указанной себестоимостью. Всего '+wc.length+'.</div>':''}
    </div>
  </div>
  ${totals}
  ${suppliers?'<details class="ux-panel report-fold"><summary>Портфель по поставщикам сейчас '+uiIcon('sortDown')+'</summary>'+suppliers+'</details>':''}
  <details class="ux-panel report-fold"><summary>Договоры за период ${uiIcon('sortDown')}</summary>
    ${eco.map(({c})=>`<button class="overdue-payment" type="button" data-contract="${esc(c.id)}" onclick="openC(this.dataset.contract)">
      <b>${esc(c.contractId)} · ${esc(c.name)}</b><span>${esc(c.date)} · ${rubText(c.price)}</span></button>`).join('')||'<div class="ss">Договоров за этот период нет.</div>'}
  </details>`;
}

function renderFinance(){
  const el=field('finBody');if(!el)return;
  const focus=reportFocus(el);
  const old=el.querySelector('.fin-tw:not(.fin-block)');
  if(old&&S.finView&&old.dataset.period===S.finView.key)S.finView.left=old.scrollLeft;
  const tab=S.finTab||'sum',tabs=[['sum','Итоги'],['opiu','Доходы и расходы'],['money','Деньги и долги'],['deals','Сделки']];
  const P=perRange(S.perFin),ctx=finCtx();
  const part=tab==='money'?reportMoney(ctx):tab==='deals'?reportEconomics({P,ctx}):
    (tab==='opiu'?reportOpiu:reportOverview)(reportProjection(P,ctx));
  const tabLeft=el.querySelector('.fin-tabs')?.scrollLeft||0;
  const expanded=Array.from(el.querySelectorAll('details.report-fold'),d=>d.open);
  const remember=el.dataset.section===tab;
  el.dataset.section=tab;
  field('finRange').textContent=reportDates(P);
  el.innerHTML=`<div class="fin-per">${perHtml('perFin','renderFinance')}</div>
    <div class="dsh-tabs fin-tabs" role="navigation" aria-label="Разделы обзора">
    ${tabs.map(([k,l])=>`<button class="dsh-tab${k===tab?' on':''}" aria-current="${k===tab?'page':'false'}" onclick="setFinanceTab('${k}')">${l}</button>`).join('')}</div>${part}`;
  el.querySelector('.fin-tabs').scrollLeft=tabLeft;
  bindPeriodStrip(el);
  if(remember)el.querySelectorAll('details.report-fold').forEach((d,i)=>d.open=!!expanded[i]);
  const tw=el.querySelector('.fin-tw');
  if(tw){
    tw.dataset.period=S.finView.key;
    if(!tw.classList.contains('fin-block')){
      const current=tw.querySelector('th.fin-cur');
      tw.scrollLeft=S.finView.left??(current?Math.max(0,current.offsetLeft-230):0);
    }
    const last=tw.querySelector('thead .fin-projection');
    if(last)tw.style.setProperty('--last-col',last.getBoundingClientRect().width+'px');
    field('finScrollHint').hidden=tw.scrollWidth<=tw.clientWidth+1;
  }
  reportReady(el,focus);
}
matchMedia('(max-width: 768px)').addEventListener('change',()=>{
  if(pageOn('finance'))renderFinance();
  else if(pageOn('dashboard'))renderDash();
});
