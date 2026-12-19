function orderedDefer(value){
  if(!value||typeof value!=='object')return value;
  if(Array.isArray(value))return value.map(orderedDefer);
  return Object.fromEntries(Object.keys(value).sort().map(key=>[key,orderedDefer(value[key])]));
}
function paymentDate(deal,row){
  const shift=deferOf(deal,row.month);
  return shift?safeDateFromInput(shift.date):parseD(row.date);
}
function renderPaymentContext(c){
  const amount=field('mpAmt'),stats=getStats(c),month=Number(amount.dataset.month);
  const payment=stats.schedule.find(r=>r.month===month);
  const left=payment?R2(payment.size-payment.paid):0;
  const due=payment&&paymentDate(c,payment);
  const detail=left>0?' · Платёж '+month+' из '+c.months+' · '+esc(due?fmtD(due):payment.date):'';
  field('mpName').innerHTML='<b>'+esc(c.name)+'</b>'+(c.contractId?' · Договор №'+esc(c.contractId):'')+
    '<div class="pay-context">Всего осталось '+rubText(stats.balance)+detail+'</div>'+
    (left>0?'<span class="pay-sr">К оплате по графику '+rubText(left)+'</span>':'');
  amount.max=stats.balance;
  const buttons=field('mpShortcuts');
  buttons.replaceChildren();
  const shortcut=(id,label,value)=>{
    const b=document.createElement('button');
    b.type='button';b.id=id;b.className='btn bgh bsm';b.textContent=label+' · '+rubText(value);
    b.onclick=()=>{
      amount.value=fmt(value);
      amount.dispatchEvent(new Event('input',{bubbles:true}));
      amount.focus();
    };
    buttons.append(b);
  };
  if(left>0)shortcut('mpFill','По графику',left);
  shortcut('mpFull','Весь долг',stats.balance);
  paymentInputPreview();
}
function paymentInputPreview(){
  const view=field('paymentSplit'),input=field('mpAmt'),amount=R2(parseNum(input.value));
  const c=S.clients.find(x=>x.id===_cid);
  view.hidden=!c||!(amount>0);
  if(view.hidden){view.replaceChildren();return;}
  const stats=getStats(c);
  if(amount>R2(stats.balance)){view.textContent='Сумма больше долга '+rubText(stats.balance);return;}
  view.innerHTML=paymentPreview(c,amount);
}
function discountPreview(){
  const view=field('discountView'),amount=R2(parseNum(field('mdAmt').value)),deal=S.clients.find(c=>c.id===_cid);
  view.hidden=!deal||!(amount>0);
  if(view.hidden){view.replaceChildren();return;}
  const now=getStats(deal);
  if(amount>R2(now.balance)){view.textContent='Скидка больше долга.';return;}
  const after=calcStats(deal,[...paysOf(deal.id),{type:'discount',amount}]);
  let result='<b>'+esc(deal.name)+' · '+esc(deal.contractId)+'</b>'+uxRow('Долг после скидки',rubText(after.balance),'cg');
  now.schedule.forEach((prev,i)=>{
    const was=R2(prev.size-prev.paid),row=after.schedule[i],left=R2(row.size-row.paid);
    if(was>left)result+=uxRow('Платёж '+prev.month+' · '+prev.date,rubText(was)+' → '+rubText(left));
  });
  view.innerHTML=result+'<div class="ux-hint">Остатки меняются с конца графика. Деньги в кассе не изменятся.</div>';
}
function nextControlDate(button){
  const d=today();
  d.setDate(d.getDate()+Number(button.dataset.days));
  return dayKey(d);
}
function deferByDays(button){
  const input=field('dfDate');
  input.value=nextControlDate(button);
  input.dispatchEvent(new Event('input',{bubbles:true}));
}
function previewDefer(){
  const c=S.clients.find(x=>x.id===_df.cid),p=c&&getStats(c).schedule.find(x=>x.month===_df.m);
  if(!p)return;
  const input=field('dfDate'),warning=field('dfWarning'),prior=paymentDate(c,p);
  for(const button of field('dfChoices').children){
    button.setAttribute('aria-pressed',String(input.value===nextControlDate(button)));
  }
  const sooner=input.value&&prior&&input.value<dayKey(prior);
  const date=input.value&&safeDateFromInput(input.value);
  warning.className=sooner?'ux-warning':'ux-hint';
  warning.textContent=(sooner?'Напоминание появится раньше текущей даты контроля. ':'')+
    (date?'Дата контроля · '+fmtD(date)+'. ':'Меняется только дата контроля. ')+
    'График и внесённые суммы сохраняются.';
}
let reminderDraft=null;
function reviewReminder(c,x,ph,month){
  const row=month&&x.s.schedule.find(r=>r.month===month&&R2(r.size-r.paid)>0);
  const overdue=payableOverdue(c,x.s);
  const options=[];
  if(overdue>0)options.push(['late','Просрочка · '+rubText(overdue)]);
  const selected=row||x.it;
  const due=paymentDate(c,selected);
  const single={it:selected,s:x.s,left:R2(selected.size-selected.paid),due,
    days:due?Math.round((today()-due)/86400000):0,single:true};
  if(overdue!==single.left||single.days<=0||x.it.month!==selected.month)
    options.push(['single','Платёж '+selected.month+' · '+rubText(single.left)]);
  field('remRecipient').innerHTML=uxRow(c.name,fmtWhatsAppNumber(dealWhatsApp(c)))+
    uxRow('Договор',c.contractId)+(month&&x.it.month!==month?'<div class="ux-warning">Выбран платёж '+month+
    '. Есть более ранний долг. Уточните, о какой сумме напомнить.</div>':'');
  reminderDraft={id:c.id,ph,x,single,overdue,texts:{},version:JSON.stringify(paymentChecks(c))};
  uxOptions(field('remReason'),options);
  field('remReason').selectedIndex=0;
  field('remMessage').oninput=e=>{reminderDraft.texts[field('remReason').value]=e.target.value;};
  paintReminder();openM('mReminder');
}
function paintReminder(){
  const d=reminderDraft,c=S.clients.find(c=>c.id===d.id);if(!c)return;
  const reason=field('remReason').value,late=reason==='late',x=late?d.x:d.single;
  field('remMessage').value=d.texts[reason]??waText(c,x);
  field('remBasis').textContent=late?'К взысканию с учётом отсрочек · '+rubText(d.overdue)+
    '. Первый срок · '+fmtD(x.due):'Остаток платежа '+x.it.month+' · '+rubText(x.left)+' на '+(x.due?fmtD(x.due):x.it.date);
}
function openReminderChat(){
  const d=reminderDraft,c=S.clients.find(c=>c.id===d?.id);
  if(!c||whatsAppChatNumber(dealWhatsApp(c))!==d.ph||JSON.stringify(paymentChecks(c))!==d.version){
    toast('Договор или номер изменился. Откройте напоминание заново.','ter');return;
  }
  const msg=field('remMessage').value.trim();
  const url='https://wa.me/'+d.ph+(msg?'?text='+encodeURIComponent(msg):'');
  const opened=window.open(url,'_blank');
  if(!opened){
    field('remMessage').focus();field('remMessage').select();
    toast('Чат не открылся. Скопируйте выделенный текст или разрешите открытие окон.','ter');return;
  }
  try{opened.opener=null;}catch{}
  closeM('mReminder');reminderDraft=null;
}

const templateValues={'имя':'Анна','фио':'Анна Соколова','договор':'26-0026','сумма':'8 000','дата':'15.12.2026','дней':'3','остаток':'56 000','просрочено':'20 000','товар':'диван'};
let templateKey='soon';
function formatReminder(template,values){
  return String(template||'').replace(/Здравствуйте,\s*\{(?:имя|фио)\}/gi,match=>values['фио']?match:'Здравствуйте')
    .replace(/\{([а-яё]+)\}/gi,(m,k)=>values[k.toLowerCase()]??m);
}
function templateUnknown(text){
  return [...new Set((text.match(/\{[^{}]*\}/g)||[]).filter(t=>!Object.hasOwn(templateValues,t.slice(1,-1).toLowerCase())))];
}
function templateExample(){
  const text=field(WA_IDS[templateKey]).value,unknown=templateUnknown(text);
  field('waExample').textContent=formatReminder(text,templateValues);
  field('waProblem').textContent=unknown.length?'Неизвестные подстановки · '+unknown.join(', '):'';
}
function selectTemplate(key){
  templateKey=key;
  WA_KEYS.forEach((item,i)=>{
    field(WA_IDS[item]).closest('label').hidden=item!==key;
    field('waTabs').children[i].setAttribute('aria-pressed',String(item===key));
  });
  if(!field('waTags').childElementCount){
    for(const word of Object.keys(templateValues)){
      const button=document.createElement('button');button.type='button';
      button.className='btn bgh bsm';button.textContent='{'+word+'}';
      button.onclick=()=>{
        const el=field(WA_IDS[templateKey]);
        el.setRangeText(button.textContent,el.selectionStart,el.selectionEnd,'end');
        el.focus();el.dispatchEvent(new Event('input',{bubbles:true}));
      };
      field('waTags').append(button);
    }
  }
  templateExample();
}
