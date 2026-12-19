function syncPhoneLabels(){
  field('pfPhones').querySelectorAll('input').forEach((input,i)=>{
    input.setAttribute('aria-label','Сотовый телефон '+(i+1));
    const remove=input.nextElementSibling;
    if(remove){remove.setAttribute('aria-label','Убрать телефон '+(i+1));remove.onclick=()=>removePersonPhone(remove);}
  });
}
function removePersonPhone(btn){
  btn.parentElement.remove();markFormDirty(field('mPerson'));syncPhoneLabels();
}
function samePhoneEntry(a,b){
  const digits=v=>String(v||'').replace(/[()\s-]/g,'');
  return !!digits(a)&&digits(a)===digits(b);
}
function preparePersonFields(person){
  const first=field('pfPhones').querySelector('input');
  syncPhoneLabels();
  field('pfSamePhone').checked=samePhoneEntry(person?.whatsapp,first.value);
  field('pfSameAddress').checked=!!person?.addr&&person.addr===person.actualAddr;
  first.oninput=field('pf_addr').oninput=syncPersonFields;
  field('pf_name').oninput=()=>{
    _pf.dupOk=false;field('pfWarn').replaceChildren();field('pfSave').textContent=person?'Сохранить':'Создать клиента';
  };
  field('pf_name').oninput();syncPersonFields();
}
function syncPersonFields(){
  for(const [id,switchId,source] of [
    ['pf_wa','pfSamePhone',field('pfPhones').querySelector('input')],
    ['pf_actual','pfSameAddress',field('pf_addr')]
  ]){
    const target=field(id),same=field(switchId).checked;
    if(same){
      if(!target.readOnly)target.dataset.previous=target.value;
      target.value=source.value;
    }else if(target.readOnly)target.value=target.dataset.previous||'';
    target.readOnly=same;
    target.closest('.fgp').hidden=same;
  }
}
function chooseExistingPerson(key){
  const p=personIndex().get(key);if(!p)return;
  const cb=_pf.cb;
  showConfirm('Открыть найденную карточку?',esc(pLabel(p))+'<br>Введённые здесь изменения не сохранятся.',()=>{
    closeM('mPerson');
    if(cb)openPersonForm(key,'',cb);else openPerson(encodeURIComponent(key));
  },{label:'Открыть карточку',cancel:'Продолжить ввод'});
}
function personActions(g){
  const call=whatsAppChatNumber(g.phones[0]);
  const chat=whatsAppChatNumber(personWhatsApp(g));
  return `<div class="ux-grid person-actions">
    ${call?`<a class="btn bgh" href="tel:+${call}">${TEL_ICO}Позвонить</a>`:'<span class="ux-hint">Телефон не указан</span>'}
    ${chat?`<a class="btn bgt" href="https://wa.me/${chat}" rel="noopener" target="_blank">${WA_ICO}WhatsApp</a>`:'<span class="ux-hint">Нет номера WhatsApp</span>'}
  </div>
  <div class="ux-feature">
    ${uxRow('Общий долг',rubText(g.debt))}${uxRow('Из него просрочено',rubText(g.over),g.over>0?'cr':'')}
    ${g.total?'<progress class="ux-progress" aria-label="Оплачено" value="'+g.paid+'" max="'+g.total+'"></progress>':''}
    ${uxRow('Всего оплатил',rubText(g.paid)+' из '+rubText(g.total))}
    <div class="ux-hint">Активных сделок · ${g.active} &nbsp; Завершённых · ${g.done}</div>
    <details><summary>Адреса и контакты</summary>
      ${g.phones.map(phone=>{
        const tel=whatsAppChatNumber(phone);
        return tel?'<a class="cd-tel" href="tel:+'+tel+'">'+esc(fmtPhone(phone))+'</a>':esc(fmtPhone(phone));
      }).join(' ')}
      ${uxRow('Номер WhatsApp',fmtWhatsAppNumber(personWhatsApp(g))||'—')}
      ${uxRow('Фактический адрес',g.actualAddr||'—')}${uxRow('Адрес по прописке',g.addr||'—')}
      ${g.note?uxRow('Заметка',g.note):''}
    </details>
  </div>`;
}
function nextInstallmentLine(c,stats){
  const rows=stats.schedule.filter(x=>R2(x.size-x.paid)>0).map(x=>{
    const d=deferOf(c,x.month);
    return {amount:R2(x.size-x.paid),date:d?safeDateFromInput(d.date):parseD(x.date)};
  }).filter(x=>x.date).sort((a,b)=>a.date-b.date);
  if(!rows.length)return '';
  return uxRow('Ближайший платёж',rubText(rows[0].amount)+' · '+fmtD(rows[0].date),rows[0].date<today()?'cr':'');
}
function dealBalanceSummary(c,stats){
  const paid=stats.received;
  return `<div class="ux-feature deal-overview">
    <strong>${esc(c.product||'Товар')}</strong>
    <div class="ux-grid">
      <div>Остаток долга<b>${rubText(stats.balance)}</b></div>
      <div>Просрочено<b class="${stats.overdue>0?'cr':''}">${rubText(stats.overdue)}</b></div>
    </div>
    <progress class="ux-progress" aria-label="Погашено с учётом скидок" max="${Math.max(c.price,1)}" value="${paid+stats.totalDiscount}"></progress>
    <span>Внесено ${rubText(paid)} из ${rubText(c.price)} · ${c.months} мес.</span>
    ${stats.totalDiscount?uxRow('Скидка',rubText(stats.totalDiscount)):''}
    ${stats.overpaid>0?uxRow('Переплата',rubText(stats.overpaid),'cr'):''}
  </div>`;
}
function archiveAdvice(c){
  const debt=getStats(c).balance;
  return debt>0.004?'До архива нужно погасить '+rubText(debt)+'.':'Договор можно отправить в архив.';
}
function blockedArchive(c,s){
  if(!can('deal_arch'))return '';
  return `<button class="cd-mi" disabled>В архив</button><div class="ux-hint">Сначала погасите долг ${rubText(s.balance)}.</div>
    <button class="cd-mi" data-schedule="schedb_${esc(c.id)}" onclick="showDealPayments(this)">К графику платежей</button>`;
}
function showDealPayments(button){
  const body=field(button.dataset.schedule),header=body.previousElementSibling;
  if(!body.classList.contains('on'))header.click();
  header.focus();header.scrollIntoView({block:'center'});
}
function viewExample(key){
  const examples={
    bal:'42 000 ₽',debt:'42 000 ₽',over:'7 000 ₽',price:'64 000 ₽',months:'8',product:'Телефон',phone:'8 000 000 00 01',
    no:'К-00001',status:'Просрочка',state:'Просрочка',date:'01.09.2026',next:'7 000 ₽ · 01.12.2026',deals:'1',active:'1',
    cost:'54 000 ₽',monthly:'7 000 ₽',paid:'22 000 ₽',total:'64 000 ₽',prepay:'8 000 ₽',margin:'10 000 ₽',guar:'0',done:'0',
    lastpay:'7 000 ₽ · 01.11.2026',lastPay:'01.11.2026',lastDate:'01.09.2026',addr:'Садовая, 1',partner:'Магазин',
    gname:'Иван Петров',comment:'Позвонить вечером',note:'После 18 часов'
  };
  return examples[key]||'—';
}
