// Итог по капиталу, остатки в кассе и начисленная прибыль — разные суммы.
function investorOverview(M,payable){
  const free=invR(M.poolCap-M.inDeals);
  const next=M.months.find(mk=>invMonthStatus(M,mk).canClose);
  const month=next||M.curMk;
  const percent=M.poolCap>0?Math.max(0,Math.min(1,M.inDeals/M.poolCap)):0;
  const status=M.lastClosed?'Последний закрытый месяц · '+mkLabel(M.lastClosed):'Закрытых месяцев пока нет';
  return `<div class="ux-feature">
    <div class="ss">Капитал участников</div>
    <div class="sv">${invMoney(M.poolCap)}</div>
    <progress class="ux-progress" aria-label="Доля капитала в сделках" max="1" value="${percent}"></progress>
    <div class="ux-grid">
      <div><div class="ss">В сделках</div><b>${invMoney(M.inDeals)}</b></div>
      <div><div class="ss">Свободный капитал</div><b class="${free<0?'cr':''}">${invMoney(free)}</b></div>
    </div>
    ${can('v_kassa')?uxRow('На счетах в кассе',invMoney(M.kassaTotal)):''}
    ${uxRow('Прибыль к выплате',invMoney(payable),'cg')}
  </div>
  ${M.months.length?`<div class="ux-panel inv-next">
    <div class="report-caption"><span>${mkLabel(month)}</span><b class="${next?'cy':''}">${next?'Пора закрыть':'Месяц идёт'}</b></div>
    <strong>${status}</strong>
    <div class="ux-hint">${next?'Начиная с '+fmtD(mkStart(month))+' суммы предварительные.':'Итог текущего месяца предварительный.'}</div>
    <button class="btn bgh cg" onclick="openInvMonth('${month}')">${next?'Проверить расчёт':'Посмотреть расчёт'} ${uiIcon('right')}</button>
  </div>`:''}`;
}
function investorPoolTotals(st){
  const closed=st.months.filter(m=>m.closed);
  const sub=closed.length?mkLabel(closed[0].mk)+(closed.length>1?' — '+mkLabel(closed.at(-1).mk):''):'Прибыль появится после закрытия месяца';
  return `<div class="ux-feature pool-earned">
      <div class="report-caption"><span>Прибыль пула</span>
        <b>${closed.length} ${invPlural(closed.length,'закрытый месяц','закрытых месяца','закрытых месяцев')}</b>
      </div>
      <div class="sv ${st.net<0?'cr':''}">${closed.length?invMoney(st.net):'—'}</div>
      <div class="ux-hint">${sub}</div>
      ${uxRow('В среднем за месяц',invRentFmt(st.avg),'cg')}
      ${st.best?uxRow('Лучший месяц · '+mkLabel(st.best.mk),invRentFmt(st.best.rent)):''}
    </div>
    <div class="ux-panel">
      <div class="report-caption">Движение денег</div>
      ${uxRow('Начислено участникам',invMoney(st.earned),st.earned<0?'cr':'cg')}
      ${uxRow('Выплачено',invMoney(st.paid))}
      ${uxRow('Вложено из прибыли',invMoney(st.reinvested))}
      ${uxRow('Пополнения',invMoney(st.deposited))}
      ${uxRow('Выведено капитала',invMoney(st.withdrawn))}
    </div>`;
}
function investorBalanceCard(M,i,b,share,st){
  const count=Object.values(M.tranches).filter(t=>t.invId===i.id).length;
  const hasCash=activeWallets().some(w=>w.balance>0);
  const hasProfit=b.payable>0.004;
  const actions=!i.archived&&can('inv_ops');
  const action=(key,title,enabled=true,accent=false)=>`<button class="btn ${accent?'bg':'bgh'}" type="button" data-inv="${esc(i.id)}"
    onclick="openInvOp('${key}',this.dataset.inv)" ${enabled?'':'disabled'}>${title}</button>`;
  const cap=actions?`<div class="ux-grid">
    ${action('deposit','Пополнить')}${action('withdraw','Вывести капитал',b.capital>0.004&&hasCash)}
    </div>`:'';
  const earnings=actions?`<div class="ux-grid">
    ${action('payout','Выплатить',hasProfit&&hasCash,true)}${action('reinvest','Вложить прибыль',hasProfit)}
    </div>`:'';
  const hints=[];
  if(actions){
    if(!hasProfit)hints.push(st.closedCount?'Вся начисленная прибыль уже учтена. К выплате и повторному вложению 0 ₽.':'Прибыль доступна после закрытия месяца.');
    if(!hasCash)hints.push('Для вывода или выплаты нужен открытый счёт с деньгами.');
    else if(b.capital<=0.004)hints.push('Во вкладах нет капитала для вывода.');
  }
  return `<div class="ux-feature investor-balance">
    <div class="report-caption"><span>Капитал · ${invPctFmt(share)} пула</span><b>${count} ${invPlural(count,'вклад','вклада','вкладов')}</b></div>
    <div class="sv">${invMoney(b.capital)}</div>
    ${cap}
    ${uxRow('Заработано всего',invMoney(b.earned))}
    ${uxRow('К выплате',invMoney(b.payable),'cg')}
    ${earnings}
    ${hints.length?'<div class="ux-hint">'+hints.join(' ')+'</div>':''}
  </div>`;
}
function setReturnView(pool,live){
  if(pool){S.poolEstimate=live;renderInvestors();}
  else{S.investorEstimate=live;renderInvDetail();}
  field(pool?'poolReturn':'personReturn')?.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
}
function invChartHtml(M,st,pool=false,opt={}){
  const months=st.months.filter(m=>m.base>0||m.total||m.closed);
  const allYears=!!opt.all;
  const years=[...new Set(months.map(m=>m.mk.slice(0,4)))].sort();
  let year=pool?S.invPoolYear:S.invYear;
  if(!years.includes(year))year=years.at(-1);
  const range=allYears?months:months.filter(m=>m.mk.startsWith(year));
  const closed=range.filter(m=>m.closed),live=range.filter(m=>!m.closed);
  const chosen=pool?S.poolEstimate:S.investorEstimate;
  const estimate=chosen===undefined?!closed.length&&live.length>0:chosen;
  const shown=estimate?live:closed;
  const mode=(flag,text)=>`<button class="btn" aria-pressed="${estimate===flag}" onclick="setReturnView(${pool},${flag})">${text}</button>`;
  const tabs=!allYears&&years.length>1?`<div class="ftabs">${years.slice().reverse().map(y=>
    `<button class="ft${year===y?' on':''}" onclick="setInvYear('${y}')">${y}</button>`).join('')}</div>`:'';
  const multiple=allYears&&years.length>1;
  const bars=shown.map(m=>({
    label:MN3[+m.mk.slice(5,7)-1]+(multiple?' '+m.mk.slice(2,4):''),cur:m.mk===M.curMk,onclick:"openInvMonth('"+m.mk+"')",
    tip:[mkLabel(m.mk)+(m.closed?' · закрыт':' · предварительно'),'Рентабельность: '+invRentFmt(m.rent),'Итог: '+invMoney(m.total,true),'Капитал'+(pool?' пула':'')+': '+invMoney(m.base)],
    bars:[{v:m.rent||0,cls:'b-fact'+(m.closed?'':' b-est'),lbl:invRentFmt(m.rent)}]
  }));
  const withBase=shown.filter(m=>m.rent!=null);
  const avg=withBase.length?withBase.reduce((a,m)=>a+m.rent,0)/withBase.length:null;
  const total=invR(shown.reduce((a,m)=>a+m.total,0));
  const chart=bars.length?`${chBars(bars,{tick:v=>dPct(v),labels:true,cls:'chx-inv',title:'Доходность по месяцам'})}
      <div class="ux-hint">Нажмите на столбец, чтобы открыть расчёт за месяц.</div>
      ${uxRow(estimate?'Предварительная прибыль':'Прибыль за закрытые месяцы',invMoney(total),total<0?'cr':'cg')}
      ${uxRow('В среднем за месяц',invRentFmt(avg))}`:
    '<div class="ux-hint">'+(estimate?'Нет предварительных данных за этот период.':'Нет закрытых месяцев за этот период.')+'</div>';
  const all=pool?'':`<div class="investor-actual">
    ${uxRow('Средняя доходность за закрытые месяцы',invRentFmt(st.closedCount?st.avg:null))}
    ${uxRow('За всё время по закрытым месяцам',invRentFmt(st.closedCount?st.all:null))}
    <div class="ss">${st.closedCount?'Итог равен прибыли закрытых месяцев, делённой на работающий капитал последнего из них.':'Показатели появятся после закрытия месяца.'}</div></div>`;
  return `<div class="card inv-return" id="${pool?'poolReturn':'personReturn'}">
    <div class="report-caption">${pool?'Рентабельность пула по месяцам':'Доходность участника'}</div>
    ${all}${tabs}
    <div class="report-switch" role="group" aria-label="Статус месяцев">
      ${mode(false,'Закрытые · '+closed.length)}${mode(true,'Предварительные · '+live.length)}
    </div>
    ${estimate?'<div class="ux-hint">Предварительные суммы могут измениться. В начисления закрытых месяцев они не входят.</div>':''}
    ${chart}
  </div>`;
}

// Поиск и даты у журнала всего пула и у каждого участника независимы.
// Движения фильтруем до группировки, так что итог равен видимым строкам.
const invLogFilters=new Map();
const invLogTypes={all:'Все',deposit:'Пополнения',withdraw:'Выводы',profit:'Прибыль',reinvest:'Во вклад',payout:'Выплаты'};
const invLogId=invId=>invId?'personLog':'poolLog';
function invLogState(invId){
  const key=invId||'';
  if(!invLogFilters.has(key))invLogFilters.set(key,{q:'',from:'',to:'',dep:'',type:'all'});
  return invLogFilters.get(key);
}
function depositLabel(M,tr,person){
  const name=person?S.inv.find(i=>i.id===tr.invId)?.name||tr.op?.invName:'';
  return [name,fmtD(tr.date),invMoney(tr.amount),tr.pct+'%'].filter(Boolean).join(' · ');
}
function invOpsHtml(M,invId){
  const current=invLogState(invId),id=invLogId(invId);
  const deposits=Object.values(M.tranches).filter(t=>!invId||t.invId===invId).sort((a,b)=>b.date-a.date);
  if(current.dep&&!deposits.some(t=>t.id===current.dep))current.dep='';
  const depositOptions=deposits.map(t=>`<option value="${esc(t.id)}" ${t.id===current.dep?'selected':''}>${esc(depositLabel(M,t,!invId))}</option>`).join('');
  const monthOptions=[...new Set(M.ops.filter(o=>!invId||o.invId===invId).map(o=>monthKey(o._d)))].reverse().map(mk=>
    `<option value="${mk}" ${current.from===mk+'-01'&&current.to===dayKey(mkEnd(mk))?'selected':''}>${mkLabel(mk)}</option>`).join('');
  const type=invId?current.type:S.invOpsTab;
  const tabs=Object.entries(invLogTypes).map(([k,label])=>`<button type="button" class="ft${type===k?' on':''}" data-key-type="${k}"
    onclick="filterInvLog(this,'type')">${label}</button>`).join('');
  const name=invId?'Вклад или комментарий':'Участник или вклад';
  return `<section class="inv-log" id="${id}" data-person="${esc(invId||'')}">
    <div class="ux-tools">
      <input class="inp" type="search" aria-label="${name}" placeholder="${name}" id="${id}Query" value="${esc(current.q)}" oninput="filterInvLog(this,'q')">
      <button type="button" class="btn bgh" aria-expanded="${!!current.open}" aria-controls="${id}Period" onclick="filterInvLog(this,'open')">Период ${uiIcon('sortDown')}</button>
    </div>
    <div class="ux-panel ux-stack inv-period" id="${id}Period" ${current.open?'':'hidden'}>
      <label class="ux-label">Месяц<select class="inp sel" name="month" onchange="filterInvLog(this,'month')">
        <option value="">Все месяцы</option>${monthOptions}</select></label>
      <div class="ux-grid ux-dates">
        <label>С даты<input class="inp" type="date" name="from" value="${current.from}" onchange="filterInvLog(this,'range')"></label>
        <label>По дату<input class="inp" type="date" name="to" value="${current.to}" onchange="filterInvLog(this,'range')"></label>
      </div>
      <label class="ux-label">Вклад<select class="inp sel" name="dep" onchange="filterInvLog(this,'dep')">
        <option value="">Все вклады</option>${depositOptions}</select></label>
    </div>
    <div class="ftabs">${tabs}</div>
    <div class="inv-log-result">${invLogResult(M,invId,current)}</div>
  </section>`;
}
// Не заменяем активный поиск и поля дат при поступлении данных со второго устройства.
function renderWithInvLog(el,html){
  const log=el.querySelector('.inv-log');
  if(!log||!log.contains(document.activeElement)||document.activeElement.closest('.inv-log-result')){
    el.innerHTML=html;return;
  }
  const doc=document.createElement('template');doc.innerHTML=html;
  const updated=doc.content.querySelector('.inv-log');
  if(updated?.dataset.person!==log.dataset.person){el.innerHTML=html;return;}
  while(log.previousSibling)log.previousSibling.remove();
  while(log.nextSibling)log.nextSibling.remove();
  while(updated.previousSibling)log.before(doc.content.firstChild);
  while(updated.nextSibling)log.after(doc.content.lastChild);
  log.querySelector('.inv-log-result').replaceWith(updated.querySelector('.inv-log-result'));
  for(const name of ['month','dep']){
    const selector='[name="'+name+'"]',select=log.querySelector(selector);
    const future=updated.querySelector(selector);
    if(select!==document.activeElement&&!select.isEqualNode(future))select.replaceWith(future);
  }
}
function filterInvLog(input,kind){
  const root=input.closest('.inv-log'),invId=root.dataset.person||null,current=invLogState(invId);
  const get=k=>root.querySelector('[name="'+k+'"]');
  if(kind==='open'){
    current.open=!current.open;
    input.setAttribute('aria-expanded',String(current.open));
    root.querySelector('.inv-period').hidden=!current.open;return;
  }
  if(kind==='q')current.q=input.value;
  if(kind==='dep')current.dep=input.value;
  if(kind==='range'){
    get('month').value='';
    if(!verifyRanges(root.querySelector('.inv-period')))return;
    current.from=get('from').value;current.to=get('to').value;
  }
  if(kind==='month'){
    current.from=get('from').value=input.value?input.value+'-01':'';
    current.to=get('to').value=input.value?dayKey(mkEnd(input.value)):'';
    verifyRanges(root.querySelector('.inv-period'));
  }
  if(kind==='type'||kind==='clear'){
    if(kind==='clear'){
      current.q=current.dep=current.from=current.to='';
      const search=root.querySelector('input[type=search]');
      search.value='';
      ['month','from','to','dep'].forEach(k=>get(k).value='');
      verifyRanges(root.querySelector('.inv-period'));
      search.focus({preventScroll:true});
    }
    current.type=kind==='clear'?'all':input.dataset.keyType;
    if(!invId)S.invOpsTab=current.type;
    root.querySelectorAll('.ft').forEach(b=>b.classList.toggle('on',b.dataset.keyType===current.type));
  }
  root.querySelector('.inv-log-result').innerHTML=invLogResult(invModel(),invId,current);
}
function invLogResult(M,invId,filter){
  const tab=(invId?filter.type:S.invOpsTab)||'all',q=personKey(filter.q);
  const grouped=new Map();
  for(let idx=M.ops.length-1;idx>=0;idx--){
    const o=M.ops[idx];
    if(invId&&o.invId!==invId)continue;
    if(tab!=='all'&&o.type!==tab&&!(tab==='profit'&&o.type==='loss'))continue;
    const day=dayKey(o._d);
    if(filter.from&&day<filter.from||filter.to&&day>filter.to)continue;
    const depId=o.depId||o.id;
    if(filter.dep&&filter.dep!==depId)continue;
    if(q){
      const tr=M.tranches[depId],owner=S.inv.find(i=>i.id===o.invId)?.name;
      const text=[owner,o.invName,depId,o.desc,tr&&depositLabel(M,tr,false),tr&&tr.amount].filter(Boolean).join(' ');
      if(!personKey(text).includes(q))continue;
    }
    const mk=monthKey(o._d);
    if(!grouped.has(mk))grouped.set(mk,[]);
    grouped.get(mk).push(o);
  }
  const format=v=>v?fmtD(safeDateFromInput(v)):'';
  const dateText=[filter.from?'с '+format(filter.from):'',filter.to?'по '+format(filter.to):''].filter(Boolean).join(' ');
  const deposit=filter.dep?M.tranches[filter.dep]:null;
  const criteria=[dateText,deposit?depositLabel(M,deposit,!invId):''].filter(Boolean).join(' · ');
  const reset=q||filter.dep||criteria||tab!=='all'?`<div class="inv-log-reset">
    <span>${esc(criteria)}</span><button class="btn bgh bsm" onclick="filterInvLog(this,'clear')">Сбросить</button></div>`:'';
  if(!grouped.size)return reset+'<div role="status" class="ux-panel">Операций по этим условиям нет.</div>';
  S.invJOpen=S.invJOpen||{};
  const sums=[['deposit','Пополнения','cg',1],['withdraw','Выводы','cr',-1],['profit','Начислено','cg',1],['loss','Убыток','cr',-1],['reinvest','Во вклад','cb',1],['payout','Выплачено','cy',-1]];
  return reset+Array.from(grouped,([mk,ops])=>{
    const tot={};
    for(const o of ops)tot[o.type]=(tot[o.type]||0)+o._a;
    const chips=sums.filter(([k])=>tot[k]>0.004).map(([k,title,color,sign])=>
      `<span class="inv-jchip"><span>${title}</span> <b class="${color}">${invMoney(tot[k]*sign,true)}</b></span>`).join('');
    const key=(invId||'all')+':'+mk;
    const note=tot.profit||tot.loss?`<div class="ux-hint">Начисления меняют расчёт с участниками. Деньги из кассы уходят только при выплате или выводе капитала.</div>
      <button class="btn bgh bsm" onclick="openInvMonth('${mk}')">Распределение за месяц ${uiIcon('right')}</button>`:'';
    return `<details class="inv-jm" data-k="${esc(key)}" data-mk="${mk}" ${S.invJOpen[key]?'open':''}
      ontoggle="if(this.isConnected)S.invJOpen[this.dataset.k]=this.open">
      <summary>${uiIcon('right')}<span class="inv-jm-t">${mkLabel(mk)}</span><span class="inv-muted">${ops.length} ${invPlural(ops.length,'операция','операции','операций')}</span>
        <span class="inv-jm-c">${chips}</span></summary>
        ${note}${invOpsRows(M,invId,ops)}</details>`;
  }).join('');
}

// Остатки для проверки до записи. Берём ровно тот вклад и счёт,
// которые выбраны в форме. Саму запись по-прежнему проверяет сервер.
function transferNotice(plan){
  if(!plan)return '';
  const message=plan.type==='withdraw'?'Автоматический реинвест отключится. После вывода новая прибыль не начисляется. Прибыль за время до вывода выплатите отдельно после расчёта месяца.':'После выплаты вклад будет завершён.';
  return (plan.extra?uxRow('Доплата компании',invMoney(plan.extra))+uxRow('Выдать',invMoney(plan.total),'cg'):'')+
    '<div class="ux-hint">'+message+'</div>';
}
function investmentEffect(type,amount,limits){
  const {b,w,wb,depCap,depPay}=limits;
  const capital=type==='withdraw'?-amount:type==='deposit'||type==='reinvest'?amount:0;
  const plan=AmanaModel.finalTransfer(limits.M,limits.depId,type,amount);
  const cash=type==='deposit'?amount:type==='reinvest'?0:-(plan?.total??amount);
  const profit=type==='payout'||type==='reinvest'?-amount:0;
  return {plan,capital:invR(b.capital+capital),depCap:invR(depCap+capital),payable:invR(b.payable+profit),
    depPay:invR(depPay+profit),wallet:w&&type!=='reinvest'?invR(wb+cash):null};
}
function investmentPreview(type,amount,limits){
  const {M,b,w,wb,tr,depCap,depPay,max}=limits;
  if(!b)return '<div class="cr">Участник недоступен. Обновите список.</div>';
  if(type==='deposit')return 'Капитал сейчас <b>'+invMoney(b.capital)+'</b> · '+invPctFmt(M.poolCap>0?b.capital/M.poolCap:0)+' пула. Вклад начнёт работать с указанной даты.';
  const current=type==='withdraw'?depCap:depPay;
  const early=type==='withdraw'&&tr?.termEnd&&tr.termEnd>M.now;
  const warning=early?'<div class="cy">Вклад действует до '+fmtD(tr.termEnd)+'. Вывод будет досрочным.</div>':'';
  const lowBalance=type!=='reinvest'&&wb<current;
  const reason=lowBalance?'Лимит по счёту «'+esc(w?.name||'')+'»':type==='withdraw'?'Лимит по вкладу':'Прибыль по выбранному вкладу';
  const hint=type==='reinvest'?'Деньги останутся в кассе. Прибыль добавится в капитал этого вклада с выбранной даты.':
    type==='withdraw'?'Прибыль выплачивается отдельно.':'Выплата уменьшит прибыль к выдаче и остаток на выбранном счёте.';
  const heading=type==='withdraw'?'После вывода':type==='reinvest'?'После вложения':'После выплаты';
  const valid=amount>0&&amount<=max;
  const result=investmentEffect(type,valid?amount:0,limits);
  const issue=amount>max?'<div class="cr">Сумма превышает доступный максимум.</div>':'';
  return `<div class="report-caption"><span>${reason}</span><b>${invMoney(max)}</b></div>
    ${warning}${issue}
    <strong>${valid?heading:'Сейчас'}</strong>
    ${uxRow('Капитал участника',invMoney(result.capital))}
    ${uxRow('В этом вкладе',invMoney(result.depCap))}
    ${result.wallet===null?'':uxRow('На счёте «'+(w?.name||'')+'»',invMoney(result.wallet))}
    ${uxRow('Прибыль к выплате',invMoney(result.payable))}
    ${type!=='withdraw'?uxRow('Из неё по этому вкладу',invMoney(result.depPay)):''}
    ${result.plan?transferNotice(result.plan):'<div class="ss">'+hint+'</div>'}`;
}
function refreshInvestmentPreview(){
  if(!field('mInvOp')?.classList.contains('on'))return;
  const meta=IO_META[_io.type];
  if(meta.wallet){
    const select=field('ioWallet'),selected=select.value;
    for(const option of select.options){
      const wallet=S.wallets.find(w=>w.id===option.value);
      option.disabled=!wallet||!!wallet.archived;
      if(wallet)option.textContent=wallet.name+' ('+invMoney(wallet.balance)+')';
    }
    select.value=selected;
  }
  if(meta.dep){
    const M=invModel(),isFounder=S.inv.find(i=>i.id===_io.invId)?.role==='founder';
    const select=field('ioDep'),selected=select.value;
    for(const option of select.options){
      const tr=M.tranches[option.value];
      option.disabled=!tr||tr.invId!==_io.invId;
      option.textContent=option.disabled?'Вклад недоступен':invDepLabel(M,tr,isFounder,meta.dep);
    }
    select.value=selected;
  }
  invOpHint();
}
function investmentReview(type,amount,limits,date,description,participant){
  const {w,tr,depId,b,wb,depCap,depPay}=limits;
  const early=type==='withdraw'&&tr?.termEnd&&tr.termEnd>date;
  const version=JSON.stringify([type,amount,participant.id,participant.name,depId,tr?.pct,tr?.termEnd,
    type==='reinvest'?null:[w?.id,w?.name,wb],depCap,depPay,b.payable,b.capital,dayKey(date),description,AmanaModel.finalTransfer(limits.M,depId,type,amount)]);
  const after=investmentEffect(type,amount,limits);
  const msg=uxRow('Участник',participant.name)+uxRow('Вклад от',fmtD(tr.date))+uxRow('Сумма',invMoney(amount))+transferNotice(after.plan)+
    uxRow('Дата операции',fmtD(date))+(w&&type!=='reinvest'?uxRow('Остаток на счёте «'+w.name+'»',invMoney(after.wallet)):'<div class="ux-hint">Остатки в кассе не изменятся.</div>')+
    uxRow('Капитал после операции',invMoney(after.capital))+uxRow('Прибыль к выплате',invMoney(after.payable))+
    (early?'<div class="ux-warning">Досрочный вывод. Срок вклада заканчивается '+fmtD(tr.termEnd)+'.</div>':'');
  return {version,msg,early};
}

// Закрытие фиксирует начисления, но само по себе не является выплатой.
function autoExpired(t){
  const day=d=>new Date(d.getTime()+10800000).toISOString().slice(0,10);
  return t.termEnd&&day(t.termEnd)<=day(new Date());
}
function autoControls(founder,t,inactive,M){
  const sum=t?M.ops.reduce((n,o)=>n+(o.type==='reinvest'&&o.depId===t.id?o._a:0),0):0;
  const row=(label,key,id)=>{
    const attrs=t?'data-dep="'+esc(t.id)+'" data-key="'+key+'" onchange="setAutoReinvest(this)"':'id="'+id+'"';
    return '<label class="ar-toggle">'+label+'<input type="checkbox" role="switch" '+attrs+
      (t?.op[key]?' checked':'')+(inactive||!can('inv_ops')?' disabled':'')+'></label>';
  };
  return '<div class="ar-block">'+(sum?uxRow('Реинвестировано',invMoney(sum),'cg'):'')+
    (inactive?'<div class="ux-hint">Автоматический реинвест остановлен</div>':
    (founder?'<b>Автоматический реинвест</b>':'')+
    row(founder?'Со своего капитала':'Автоматический реинвест','autoOwn','ioAutoOwn')+
    (founder?row('От прибыли компании','autoCompany','ioAutoCompany'):'')+
    (!t?'<div class="ux-hint">При закрытии месяца вся выбранная прибыль добавится к этому вкладу.</div>':''))+'</div>';
}
async function setAutoReinvest(input){
  const {dep,key}=input.dataset,on=input.checked,t=invModel().tranches[dep];
  if(!t||!can('inv_ops')||_saving||autoExpired(t)){input.checked=!on;return;}
  input.disabled=true;_saving=true;
  try{
    const {db,doc,updateDoc}=window.DB;
    await updateDoc(doc(db,'invOps',dep),{[key]:on});
    toast(on?'Автоматический реинвест включён':'Автоматический реинвест выключен','tok');
    await logA('Инвесторы: автоматический реинвест',t.op.invName+' · '+fmtD(t.date)+' · '+
      (key==='autoCompany'?'от компании':'со своего капитала')+' · '+(on?'включён':'выключен'));
  }catch(e){input.checked=!on;toast(e.message,'ter');}
  finally{input.disabled=false;_saving=false;}
}
function autoPreview(M,d){
  const plan=AmanaModel.reinvestPlan(M,d);
  if(!plan.length)return '';
  const sum=key=>invMoney(plan.reduce((n,x)=>n+x[key],0));
  return '<div class="audit-choice">'+uxRow('В реинвест',sum('amount'),'cg')+uxRow('К выплате',sum('payable'))+
    plan.map(x=>{
      const t=M.tranches[x.depId];
      return '<div class="ux-panel"><b>'+esc(S.inv.find(i=>i.id===t.invId).name)+' · '+fmtD(t.date)+' · '+invMoney(t.amount)+'</b>'+
        uxRow('В реинвест',invMoney(x.amount),'cg')+uxRow('К выплате',invMoney(x.payable))+'</div>';
    }).join('')+'<div class="ux-hint">Реинвест увеличит капитал в момент закрытия месяца. Ранее распределённая прибыль не изменится.</div></div>';
}
function monthSignature(d){
  return JSON.stringify([d.gross,d.exp,d.net,d.unalloc,d.poolCap,d.rows,AmanaModel.reinvestPlan(invModel(),d)]);
}
function monthBlockers(M,mk){
  const closed=M.closed[mk];if(!closed)return [];
  const at=invD(closed.closedAt)||new Date(0);
  return M.ops.filter(o=>['payout','reinvest'].includes(o.type)&&!(o.auto&&o.month===mk)&&(invD(o.createdAt)||o._d)>at)
    .sort((a,b)=>(invD(a.createdAt)||a._d)-(invD(b.createdAt)||b._d));
}
function monthBarrier(M,mk){
  if(mk!==M.lastClosed)return '<div class="ux-hint">Открыть повторно можно только последний закрытый месяц · '+mkLabel(M.lastClosed)+'.</div>';
  const items=monthBlockers(M,mk);
  if(!items.length)return '';
  return `<div class="ux-warning">
    Закрытие отменить нельзя. После него были выплаты или повторные вложения.
    ${items.map(o=>`<button class="btn bgh" data-op="${esc(o.id)}" onclick="openBlockingOperation(this.dataset.op)">
      <span>${fmtD(o._d)} · ${esc(o.invName||M.bal[o.invId]?.name||'Участник')}<br>${INV_OP[o.type].name} · ${invMoney(o._a)}</span>${uiIcon('right')}</button>`).join('')}
  </div>`;
}
function openBlockingOperation(id){
  const op=invModel().ops.find(o=>o.id===id);if(!op){toast('Операция недоступна. Обновите журнал.','ter');return;}
  const mk=monthKey(op._d);
  const filters=invLogState(null);
  Object.assign(filters,{q:'',dep:'',from:mk+'-01',to:dayKey(mkEnd(mk)),open:false});
  S.invJOpen=S.invJOpen||{};S.invJOpen['all:'+mk]=true;S.invOpsTab='all';
  closeM('mInvMonth');goTo('investors');setInvTab('ops',field('invTabs').querySelectorAll('button')[2]);
  requestAnimationFrame(()=>{
    const el=Array.from(field('invContent').querySelectorAll('[data-inv-op]')).find(e=>e.dataset.invOp===id&&e.getClientRects().length);
    if(!el)return;
    el.classList.add('related');el.tabIndex=-1;el.focus({preventScroll:true});el.scrollIntoView({block:'center'});
  });
}
function monthReview(d,status){
  const total=invR(d.rows.reduce((sum,r)=>sum+r.total,0));
  const title=status.st==='closed'?'Начислено':status.canClose?'К начислению':'Предварительно';
  return `<div class="ux-feature">
    ${uxRow('Прибыль по оплатам',invMoney(d.gross))}
    ${uxRow('Расходы',invMoney(-d.exp))}
    ${uxRow('Чистая прибыль',invMoney(d.net),d.net<0?'cr':'')}
    ${uxRow(title,invMoney(total),total<0?'cr':'cg')}
  </div>`;
}
function monthDepositRows(r){
  const deps=(r.deps||[]).filter(x=>x.gross||x.exp||x.total||x.capEnd);
  if(deps.length<2)return '';
  return `<details class="report-fold"><summary>По вкладам · ${deps.length} ${uiIcon('sortDown')}</summary>
    ${deps.map(x=>uxRow('Вклад от '+x.date+' · '+x.pct+'%',invMoney(x.total),x.total<0?'cr':'cg')).join('')}</details>`;
}
function confirmInvClose(mk){
  const M=invModel(),s=invMonthStatus(M,mk);
  if(_saving||!s.canClose||_imMk!==mk)return;
  const d=invComputeMonth(M,mk),version=monthSignature(d);
  const total=invR(d.rows.reduce((a,r)=>a+r.total,0));
  const summary=uxRow('К начислению',invMoney(total))+
    (d.unalloc?uxRow('Не распределено',invMoney(d.unalloc),'cy'):'')+
    autoPreview(M,d)+'<div class="ux-hint">Убытки уменьшат капитал. Остатки в кассе не изменятся.</div>';
  showConfirm('Закрыть '+mkLabel(mk).toLowerCase()+'?',summary,()=>invCloseMonth(mk,version),{label:'Закрыть месяц'});
}

// Показатели пула считаются целыми месяцами. Операции и график используют одни границы.
function poolPeriod(M){
  const months=M.months,first=months[0],last=months.at(-1),mode=S.poolPeriod||'all';
  if(mode==='custom'&&months.includes(S.poolFrom)&&months.includes(S.poolTo))return {mode,from:S.poolFrom,to:S.poolTo};
  if(mode==='year')return {mode,from:last.slice(0,4)+'-01',to:last};
  if(['1','3','6','12','24'].includes(mode))return {mode,from:months.at(-Number(mode))||first,to:last};
  return {mode:'all',from:first,to:last};
}
function choosePoolPeriod(value){
  if(value==='custom'){
    field('poolRange').hidden=false;
    rememberPoolRange();
    return;
  }
  S.poolDraft=null;S.poolEstimate=undefined;
  if(value!=='years')S.invYears=[];
  S.poolPeriod=value==='years'?'all':value;
  renderInvestors();
}
// Обновления из кассы и вкладов перерисовывают вкладку, пока пользователь выбирает месяцы.
function rememberPoolRange(){
  S.poolDraft={from:field('poolStart').value,to:field('poolEnd').value};
  field('poolRangeError').hidden=true;
}
function applyPoolRange(event){
  event.preventDefault();
  const from=field('poolStart').value,to=field('poolEnd').value;
  if(from>to){
    field('poolRangeError').hidden=false;
    field('poolStart').focus();
    return;
  }
  S.poolDraft=null;S.poolEstimate=undefined;S.poolPeriod='custom';S.poolFrom=from;S.poolTo=to;S.invYears=[];
  renderInvestors();
}
function poolPeriodControls(M,range,years){
  const draft=S.poolDraft;
  const custom=draft||range.mode==='custom';
  const selected=custom?'custom':years.length?'years':range.mode;
  const presets=[['all','Всё время'],['1','Этот месяц'],['3','Последние 3 месяца'],['6','Последние 6 месяцев'],
    ['12','Последние 12 месяцев'],['24','Последние 24 месяца'],['year','Этот год'],['custom','Свой период']];
  if(years.length)presets.push(['years',years.join(', ')]);
  const options=presets.map(([value,label])=>'<option value="'+value+'"'+(value===selected?' selected':'')+'>'+label+'</option>').join('');
  const monthOptions=value=>M.months.slice().reverse().map(m=>'<option value="'+m+'"'+(m===value?' selected':'')+'>'+mkLabel(m)+'</option>').join('');
  return '<div class="pool-period"><label>Период<select class="inp sel" id="poolPeriod" onchange="choosePoolPeriod(this.value)">'+options+'</select></label>'+
    '<form id="poolRange" onchange="rememberPoolRange()" onsubmit="applyPoolRange(event)"'+(custom?'':' hidden')+'>'+
    '<label>С месяца<select class="inp sel" id="poolStart">'+monthOptions(draft?.from||range.from)+'</select></label>'+
    '<label>По месяц<select class="inp sel" id="poolEnd">'+monthOptions(draft?.to||range.to)+'</select></label>'+
    '<div class="cr" id="poolRangeError" role="alert" hidden>Начало периода не может быть позже окончания.</div>'+
    '<button class="btn bg" type="submit">Применить</button></form></div>';
}
