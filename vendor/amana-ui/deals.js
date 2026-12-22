// Один набор полей и одна транзакция для обоих вариантов оформления.
const dealEditor={step:0,activeStep:1};
let _schedT=null;
function openNew(clientKey){startDeal(null,typeof clientKey==='string'?clientKey:null);}
function openEdit(id){
  const c=S.clients.find(x=>x.id===id);
  if(c)startDeal(c);
}
function startDeal(c,clientKey){
  clearTimeout(_schedT);_schedT=null;
  _cid=c?.id||null;_costOk=false;
  dealEditor.step=matchMedia('(max-width:768px)').matches?1:0;
  dealEditor.activeStep=1;
  dealEditor.basis=null;
  field('mCTitle').textContent=c?'Изменить договор '+(c.contractId||''):'Новый договор';
  field('f_date').value=c?toInput(c.date):dayKey(new Date());
  for(const name of ['product','cost','price','prepay','payDay'])field('f_'+name).value=c?.[name]||'';
  field('f_months').value=c?.months||3;
  const receipt=c&&S.payments.find(p=>p.clientId===c.id&&p.type==='prepay');
  const operation=c&&S.kassaOps.find(o=>o.type==='prepay_in'&&o.refId===c.id);
  const dateInput=field('f_prepayDate');
  dealEditor.bookedDay=bookedPrepayDay(receipt,operation);
  dateInput.max=prepayBusinessDay();
  dateInput.defaultValue=dealEditor.bookedDay||dateInput.max;
  dateInput.value=dateInput.defaultValue;
  fillDealPeople(c,clientKey);
  const old=c&&walletByVal(c.prepayWallet||receipt?.wallet);
  updSels(old?.archived&&!R2(c?.prepay)?null:old?.id);
  if(c?.partner)field('f_partner').value=c.partner;
  const phone=field('f_partnerPhone');
  phone.readOnly=false;
  _ppManual=phone.value=c?.partner==='Сторонний'?(c.partnerPhone||''):'';
  partPhoneSync();
  field('dealPlan').open=false;
  field('schedBody').replaceChildren();
  calcSched(c);
  const restored=!c&&restoreNewDeal(clientKey);
  field('mClient').oninput=event=>{
    if(!event.target.closest('#schedBody'))dealSummary();
    _costOk=false;
  };
  field('mClient').onchange=dealSummary;
  showDealStep(dealEditor.step);
  openM('mClient');
  if(restored)markFormDirty(field('mClient'));
}
function showDealStep(step){
  dealEditor.step=step;
  if(step)dealEditor.activeStep=step;
  const form=field('mClient');
  form.classList.toggle('stepped',!!step);
  form.querySelectorAll('[data-step]').forEach(section=>{section.hidden=!!step&&+section.dataset.step!==step;});
  field('dealSteps').hidden=!step;
  [...field('dealSteps').children].forEach((button,k)=>button.setAttribute('aria-pressed',String(step===k+1)));
  field('dealStepHint').hidden=!!_cid||!step;
  field('dealMode').textContent=step?'Заполнить всё на одной странице':'Заполнить по шагам';
  field('dealReview').hidden=!!step&&step!==3;
  field('dealBack').textContent=step>1?'Назад':'Отмена';
  field('mCBtn').textContent=step===1?'К условиям':step===2?'К графику':'Сохранить';
  if(step===3)field('dealPlan').open=true;
  dealSummary();
  const modal=form.querySelector('.modal');
  modal.scrollTop=0;
  if(form.classList.contains('on'))modal.focus({preventScroll:true});
}
function switchDealMode(){showDealStep(dealEditor.step?0:dealEditor.activeStep);}
function dealBack(){
  if(dealEditor.step>1)showDealStep(dealEditor.step-1);
  else requestDialogClose('mClient');
}
function dealNext(){
  if(dealEditor.step===1||dealEditor.step===2)return dealGo(dealEditor.step+1);
  return saveClient();
}
function revealDealField(input){
  const section=input.closest('[data-step]');
  if(section && dealEditor.step && +section.dataset.step!==dealEditor.step)showDealStep(+section.dataset.step);
  const details=input.closest('details');
  if(details)details.open=true;
  if(input.id==='f_name')field('f_name_w').classList.add('pick-has');
}
async function dealGo(step){
  if(step<=dealEditor.step)return showDealStep(step);
  if(!field('f_date').value)return markFieldError('f_date','Укажите дату оформления.');
  const result=await dealPeopleData();
  if(result.err)return markFieldError(result.field||'f_name',result.err);
  if(step===3){
    const val=id=>parseNum(field(id).value);
    if(!field('f_product').value.trim())return markFieldError('f_product','Укажите товар.');
    if(!(val('f_cost')>0))return markFieldError('f_cost','Укажите себестоимость.');
    if(!(val('f_price')>val('f_cost')))return markFieldError('f_price','Цена продажи должна быть больше себестоимости.');
    if(val('f_prepay')>=val('f_cost'))return markFieldError('f_prepay','Первый взнос должен быть меньше себестоимости.');
    if(!validatePrepayDate(dealPrepayment()))return;
    if(val('f_prepay')>0&&!field('f_prepayPt').value)return markFieldError('f_prepayPt','Выберите счёт первого взноса.');
    if(!syncDealSchedule())return;
  }
  showDealStep(step);
}
// Замена ручной строки всегда требует подтверждения. Суммы и даты независимы.
function scheduleInputs(){
  const price=parseNum(field('f_price').value),prepay=parseNum(field('f_prepay').value);
  const count=parseInt(field('f_months').value)||3;
  return {price,prepay,count,date:field('f_date').value,payDay:parseInt(field('f_payDay').value)||0};
}
function scheduleLine(position){
  const row=document.createElement('tr');
  row.innerHTML='<td>'+position+'</td><td><input aria-label="Сумма платежа '+position+'" class="si sz num-fmt" type="text" inputmode="decimal"/></td>'+
    '<td><input aria-label="Дата платежа '+position+'" class="si dt" type="date"/></td>';
  row.querySelector('.sz').oninput=e=>schedMarkManual(e.target);
  row.querySelector('.dt').oninput=e=>schedMarkManual(e.target);
  return row;
}
function schedMarkManual(input){
  markFormDirty(field('mClient'));
  (input||document.activeElement)?.setAttribute('data-manual','');
  schedWarn();
}
function schedAuto(){
  clearTimeout(_schedT);
  _schedT=setTimeout(()=>{_schedT=null;syncDealSchedule(false);},260);
}
function onDateChange(){if(field('f_date').value)schedAuto();}
function monthsInput(done){
  const i=field('f_months');
  let v=parseInt(i.value);
  if(!(v>=1)){if(!done)return;i.value=3;}
  else if(v>120)i.value=120;
  if(done)syncDealSchedule();
  else schedAuto();
}
function manualSummary(rows){
  return '<div class="ux-panel sched-changes">'+rows.map(row=>{
    const v=[];
    if(row.querySelector('.sz[data-manual]'))v.push(rubText(parseNum(row.querySelector('.sz').value)));
    if(row.querySelector('.dt[data-manual]'))v.push(fmtD(row.querySelector('.dt').value)||'без даты');
    return uxRow('Платёж '+row.cells[0].textContent,v.join(' · '));
  }).join('')+'</div>';
}
function syncDealSchedule(prompt=true){
  clearTimeout(_schedT);_schedT=null;
  const count=parseInt(field('f_months').value);
  if(!(count>=1&&count<=120)){
    if(prompt)markFieldError('f_months','Срок договора — от 1 до 120 месяцев.');
    return false;
  }
  const rows=[...field('schedBody').rows];
  const losses=rows.slice(count).filter(row=>row.querySelector('[data-manual]'));
  if(losses.length){
    if(prompt){
      field('f_months').value=rows.length;
      dealSummary();
      showConfirm('Сократить срок до '+count+' мес.?','При сокращении удалятся ручные правки.'+manualSummary(losses)+
        'Остальные ручные строки останутся в графике.',()=>{
          field('f_months').value=count;
          calcSched();
        },{label:'Сократить срок',cancel:'Оставить '+rows.length+' мес.',danger:true});
    }
    return false;
  }
  calcSched();
  return true;
}
function calcSched(saved=null,force=''){
  const {price,prepay,date,payDay,count}=scheduleInputs();
  if(count<1||count>120)return;
  const tb=field('schedBody');
  const previous=dealEditor.basis;
  const reviseCount=!previous||previous.count!==count||tb.rows.length!==count;
  const sizes=reviseCount||previous.price!==price||previous.prepay!==prepay||force==='size'||force==='all';
  const dates=reviseCount||previous.date!==date||previous.payDay!==payDay||force==='dates'||force==='all';
  if(!sizes&&!dates)return;
  dealEditor.basis={price,prepay,count,date,payDay};
  const current=[...tb.rows];
  // При удалении ручных строк вызов приходит только после явного выбора.
  for(const row of current.slice(count))row.remove();
  const rows=current.slice(0,count);
  const locked=rows.map(r=>r.querySelector('.sz[data-manual]'));
  const reserved=locked.reduce((sum,input)=>sum+(input?Math.round(parseNum(input.value)*100):0),0);
  const plan=schedPlan(price,R2(prepay+reserved/100),count-locked.filter(Boolean).length);
  const fragment=document.createDocumentFragment();
  let next=0;
  for(let m=0;m<count;m++){
    const row=rows[m]||scheduleLine(m+1);
    const sz=row.querySelector('.sz'),dt=row.querySelector('.dt');
    const due=computePayDate(date,m,payDay);
    if(sizes&&!locked[m]){
      const normal=plan[next++]||0;
      const amount=saved?R2(saved['размер'+(m+1)]||0):normal;
      if(sz.value!==fmt(amount))sz.value=fmt(amount);
      if(saved&&amount!==normal)sz.setAttribute('data-manual','');
    }
    if(dates&&!dt.hasAttribute('data-manual')){
      const value=saved?toInput(saved['дата'+(m+1)]||''):due;
      if(dt.value!==value)dt.value=value;
      if(saved&&value!==due)dt.setAttribute('data-manual','');
    }
    if(!rows[m])fragment.append(row);
  }
  if(fragment.childElementCount){applyFmtToInputs(fragment);tb.append(fragment);}
  schedWarn();
}
function schedWarn(){
  const warn=field('schedWarn'),tb=field('schedBody');
  const diff=R2(schedSum()-schedTarget()),manual=tb.querySelectorAll('tr:has([data-manual])');
  const parts=[];
  if(manual.length)parts.push('Ручные правки сохранятся в платежах '+[...manual].map(r=>r.cells[0].textContent).join(', ')+'.');
  if(Math.abs(diff)>=0.005)parts.push((diff>0?'В графике лишние ':'В графике не хватает ')+rubText(Math.abs(diff))+'. Проверьте суммы.');
  warn.textContent=parts.join(' ');
  warn.classList.toggle('on',!!parts.length);
  dealSummary();
}
function recalcSched(all){return resetPlan(all?'all':'size');}
function recalcDates(){return resetPlan('dates');}
function resetPlan(kind){
  const {price,prepay,date,payDay,count}=scheduleInputs();
  if(kind!=='size'&&!date)return markFieldError('f_date','Укажите дату оформления.');
  if(!syncDealSchedule())return;
  const rows=[...field('schedBody').rows],normal=schedPlan(price,prepay,count),changes=[];
  for(const [m,row] of rows.entries()){
    const s=row.querySelector('.sz'),d=row.querySelector('.dt'),due=computePayDate(date,m,payDay);
    if(kind!=='dates'&&s.hasAttribute('data-manual')&&parseNum(s.value)!==normal[m])
      changes.push(uxRow('Платёж '+(m+1),rubText(parseNum(s.value))+' → '+rubText(normal[m])));
    if(kind!=='size'&&d.hasAttribute('data-manual')&&d.value!==due)
      changes.push(uxRow('Платёж '+(m+1),(fmtD(d.value)||'без даты')+' → '+fmtD(due)));
  }
  const run=()=>{
    markFormDirty(field('mClient'));
    for(const row of rows){
      if(kind!=='size')row.querySelector('.dt').removeAttribute('data-manual');
      if(kind!=='dates')row.querySelector('.sz').removeAttribute('data-manual');
    }
    calcSched(null,kind);
  };
  if(!changes.length)return run();
  showConfirm('Заменить ручные правки?','<div class="sched-changes">'+changes.join('')+'</div>'+
    (kind==='dates'?'Суммы останутся прежними.':kind==='size'?'Даты останутся прежними.':''),
    run,{label:'Заменить',cancel:'Оставить правки'});
}
// Для денежных операций сервер проверяет календарный день по Москве.
function prepayBusinessDay(d=new Date()){
  return new Date(d.getTime()+3*3600000).toISOString().slice(0,10);
}
function bookedPrepayDay(payment,operation){
  const value=dTs(payment?.date||operation?.date);
  return value&&Number.isFinite(value.getTime())?prepayBusinessDay(value):toInput(payment?.dateStr||operation?.dateStr||'');
}
function prepayStamp(){
  const day=field('f_prepayDate').value,now=new Date();
  // У даты в прошлом нет времени ввода. Храним полдень, как для обычной оплаты.
  const date=day===prepayBusinessDay(now)?now:new Date(day+'T12:00:00+03:00');
  return {date,dateStr:fmtD(day)};
}
function validatePrepayDate(review){
  const input=field('f_prepayDate'),day=input.value;
  if(_cid&&(!review||review.booked!==dealEditor.bookedDay)){
    toast('Первый взнос изменился. Откройте договор заново.','ter');return false;
  }
  if(review&&!review.changed)return true;
  const wasClosed=review?.booked&&closedMk(safeDateFromInput(review.booked));
  if(wasClosed){
    markFieldError('f_prepay',mkLabel(wasClosed)+' уже закрыт у инвесторов. Изменить взнос нельзя.');
    return false;
  }
  if(!(parseNum(field('f_prepay').value)>0))return true;
  const error=text=>{markFieldError(input,text);return false;};
  input.max=prepayBusinessDay();
  if(!day||!/^\d{4}-\d{2}-\d{2}$/.test(day))return error('Укажите дату первого взноса.');
  if(day>input.max)return error('Дата первого взноса не может быть в будущем.');
  if(review?.dateChanged&&review.old&&!review.linked)return error('Нет связанного платежа или операции кассы. Проверьте историю взноса.');
  const closed=closedMk(safeDateFromInput(day));
  if(closed)return error(mkLabel(closed)+' уже закрыт у инвесторов. Изменить взнос нельзя.');
  return true;
}
// Дата договора и дата правки не заменяют дату уже проведённого платежа.
function dealPrepayment(){
  if(!_cid)return null;
  const c=S.clients.find(x=>x.id===_cid);
  if(!c)return null;
  const p=S.payments.find(x=>x.clientId===_cid&&x.type==='prepay');
  const op=S.kassaOps.find(o=>o.type==='prepay_in'&&o.refId===_cid)||paymentCashLink(p);
  const old=R2(c.prepay),amount=R2(parseNum(field('f_prepay').value));
  const from=op?.wallet||c.prepayWallet||p?.wallet||'',to=field('f_prepayPt').value;
  const wallet=walletByVal(from)?.name||op?.walletName||p?.payType||'Счёт не указан';
  const booked=bookedPrepayDay(p,op),date=fmtD(booked);
  const selected=field('f_prepayDate').value;
  const dateChanged=!!(old&&amount&&selected!==field('f_prepayDate').defaultValue);
  const changed=old!==amount||!!(amount&&from&&to&&from!==to)||dateChanged;
  const change=R2(amount-old);
  const key=JSON.stringify([_cid,old,from,date,op?.id,p?.id,amount,to,selected]);
  const oldInfo=old?[date||'Даты нет',wallet,rubText(old)].join(' · '):'Первого взноса не было';
  let message=uxRow('Уже учтено',oldInfo);
  if(changed){
    if(amount)message+=uxRow('Станет',(fmtD(selected)||'Укажите дату')+' · '+rubText(amount)+' · '+(walletByVal(to)?.name||'Счёт не выбран'));
    else message+='<p>Запись о первом взносе будет удалена из платежей и кассы.</p>';
    if(op){
      if(amount&&from===to&&!change)message+='<p class="ux-hint">Остаток счёта не изменится. Поступление будет учтено за выбранную дату.</p>';
      else if(amount&&from===to)message+=uxRow('Изменение в кассе',(change>0?'+':'−')+rubText(Math.abs(change)),change<0?'cr':'cg');
      else{
        message+=uxRow(wallet,'−'+rubText(old),'cr');
        if(amount)message+=uxRow(walletByVal(to)?.name||'Новый счёт','+'+rubText(amount),'cg');
      }
    }else if(amount)message+=uxRow('Приход в кассу','+'+rubText(amount),'cg');
    if(amount&&date&&!dateChanged)message+='<p class="ux-hint">Дата взноса останется прежней.</p>';
  }else if(old)message+='<p class="ux-hint">Дата, сумма и счёт первого взноса не изменятся.</p>';
  return {amount,old,changed,key,message,booked,dateChanged,linked:!!(p&&op)};
}
function dealSummary(){
  const {price,prepay,count,payDay,date}=scheduleInputs();
  const target=R2(price-prepay),sum=schedSum(),rows=field('schedBody').rows;
  const review=dealPrepayment(),record=field('dealPrepay');
  // Старый договор без записи платежа не должен показывать вымышленную дату.
  const legacy=review?.old&&!review.booked&&!review.changed;
  const hasDate=prepay>0&&!legacy;
  const dateInput=field('f_prepayDate');
  field('prepayDateGroup').hidden=!hasDate;
  dateInput.disabled=!hasDate;
  dateInput.required=hasDate;
  if(!hasDate)clearFieldError(dateInput);
  const balance=price?rubText(target):'—';
  const first=rows[0],last=rows[rows.length-1];
  const due=r=>fmtD(r?.querySelector('.dt')?.value);
  const plan=price>0&&first?uxRow('Первый платёж',due(first)||'Укажите дату')+
    (last!==first?uxRow('Последний',due(last)||'Укажите дату'):''):'';
  const ready=price>0&&rows.length===count&&target===sum;
  field('dealOptionsHint').textContent=[payDay?payDay+'-е число':'По дате договора',prepay?field('f_prepayPt').selectedOptions[0]?.textContent:''].filter(Boolean).join(' · ');
  field('dealPlanHint').textContent=price>0?rows.length+' '+invPlural(rows.length,'платёж','платежа','платежей')+' · '+rubText(sum):'';
  field('dealPlanTotal').innerHTML=uxRow('После первого взноса',balance)+uxRow('В графике платежей',rubText(sum),ready?'cg':'cy')+
    '<progress aria-label="Сумма графика от остатка" value="'+(target>0?Math.max(0,Math.min(sum,target)):0)+'" max="'+Math.max(target,1)+'"></progress>';
  const terms=field('dealTermsTotal');terms.hidden=!price;
  if(price){
    const cents=row=>Math.round(parseNum(row.querySelector('.sz').value)*100);
    const monthly=first?cents(first):0;
    const same=ready&&!!first&&[...rows].every(row=>cents(row)===monthly);
    terms.innerHTML=uxRow('Остаток после взноса',balance,'cg')+
      '<div class="ux-hint">'+(same?count+' × '+rubText(monthly/100):ready?'Суммы по месяцам различаются. Сверьте график.':_schedT?'Обновляем график…':'Проверьте сумму графика.')+'</div>';
  }
  record.hidden=!(review?.old||review?.changed);
  if(!record.hidden){
    record.className=review.changed?'ux-warning':'ux-feature';
    record.innerHTML=review.message;
  }
  field('dealReview').innerHTML='<h3>Проверка договора</h3><div class="ux-hint">'+esc(fmtD(date)||'Укажите дату')+' · '+count+' мес.</div>'+
    uxRow('Клиент',field('f_name').value||'Не выбран')+uxRow('Цена продажи',price?rubText(price):'—')+
    uxRow('Первый взнос',rubText(prepay))+
    (prepay?uxRow('Дата первого взноса',legacy?'Не записана':fmtD(dateInput.value)||'Укажите дату'):'')+
    (prepay?uxRow('Счёт',field('f_prepayPt').selectedOptions[0]?.textContent||'Не выбран'):'')+
    uxRow('В рассрочку',balance,'cg')+plan+
    (price&&!ready?'<div class="ux-hint">'+(_schedT?'Обновляем график…':'Сумма или срок графика не совпадают с условиями.')+'</div>':'')+
    (!price?'<div class="ux-hint">После ввода цены появятся суммы и даты.</div>':'');
}
