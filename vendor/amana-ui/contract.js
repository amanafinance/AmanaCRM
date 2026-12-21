// Поля паспорта живут в открытой форме и в готовом PDF, без записи в базу.
function missingContractFields(person){
  return [
    ['passportSeries',/^\d{4}$/.test(person.passportSeries.trim()),'серия','Введите 4 цифры серии.'],
    ['passportNumber',/^\d{6}$/.test(person.passportNumber.trim()),'номер','Введите 6 цифр номера.'],
    ['issuer',!!person.issuer.trim(),'кем выдан','Укажите, кем выдан паспорт.'],
    ['issued',validPassportDate(person.issued),'дата выдачи','Введите действительную дату в формате ДД.ММ.ГГГГ.']
  ].filter(([,ok])=>!ok);
}
function contractPartyStatus(index){
  if(index<0)return;
  const person=contractDraft.persons[index],missing=missingContractFields(person);
  field('partyProgress'+index).textContent=(4-missing.length)+' из 4';
  const notice=field('partyMissing'+index);
  notice.textContent=missing.length?'Осталось проверить — '+missing.map(row=>row[2]).join(', ')+'.':'Все обязательные поля заполнены.';
  notice.classList.toggle('cg',!missing.length);
  const tab=field('partySwitch').children[index+1];
  tab.setAttribute('aria-label',tab.textContent+' · '+person.name+' · '+notice.textContent);
}
function selectContractParty(index){
  const d=contractDraft;if(!d||d.preparing||index< -1||index>=d.persons.length)return;
  d.selectedParty=index;
  field('contractFields').querySelectorAll('[data-party]').forEach(section=>{section.hidden=+section.dataset.party!==index;});
  const tabs=[...field('partySwitch').children];
  tabs.forEach((tab,k)=>tab.setAttribute('aria-pressed',String(k===index+1)));
  const current=tabs[index+1];
  current.scrollIntoView({block:'nearest',inline:'nearest'});
  field('contractPrevious').textContent=index===-1?'Отмена':'Назад';
  field('contractContinue').textContent=index<0?(d.saleType==='service'?'К заказчику':'К покупателю'):
    index===d.persons.length-1?'Предпросмотр договора':'К поручителю'+(d.persons.length>2?' '+(index+1):'');
  contractPartyStatus(index);
  field('mContract').querySelector('.modal').scrollTop=0;
}
function previousContractParty(){
  const d=contractDraft;if(!d||d.preparing)return;
  if(d.selectedParty<0)requestDialogClose('mContract');
  else selectContractParty(d.selectedParty-1);
}
function checkContractParty(i){
  if(i<0)return true;
  const missing=missingContractFields(contractDraft.persons[i]);
  if(!missing.length)return true;
  selectContractParty(i);
  const [key,,,message]=missing[0];
  markFieldError(field('contractParty'+i).querySelector('[data-field="'+key+'"]'),message);
  return false;
}
function nextContractParty(){
  const d=contractDraft;if(!d||d.preparing)return;
  if(d.selectedParty===d.persons.length-1)return previewContract();
  if(checkContractParty(d.selectedParty))selectContractParty(d.selectedParty+1);
}
async function prepareContractPdf(d){
  if(d.preparing||d!==contractDraft)return;
  const form=field('contractFields'),button=field('contractContinue'),back=field('contractPrevious'),status=field('contractFileStatus');
  d.preparing=true;
  if(form){
    form.disabled=button.disabled=back.disabled=true;
    form.setAttribute('aria-busy','true');
    status.className='ux-hint';status.hidden=false;
    status.textContent='Готовлю PDF…';
    button.textContent='Готовлю PDF…';
  }
  let timeout;
  try{
    const build=async()=>{
      await loadContractPdf();
      if(contractDraft!==d||!d.preparing)return;
      return new Promise(resolve=>window.pdfMake.createPdf(contractDefinition(d)).getBlob(resolve));
    };
    const stop=new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('Время ожидания PDF истекло')),45000);});
    const pdf=await Promise.race([build(),stop]);
    if(contractDraft!==d)return;
    if(!pdf?.size)throw new Error('Пустой документ');
    if(d.url)URL.revokeObjectURL(d.url);
    d.blob=pdf;d.url=URL.createObjectURL(pdf);
    renderContractPreview();
  }catch(error){
    if(contractDraft!==d)return;
    if(!form)return toast('Не удалось подготовить PDF. Вернитесь к форме и повторите.','ter');
    status.className='ux-warning';
    status.textContent='PDF не готов. Данные остались в форме. Проверьте подключение и повторите.';
    button.textContent='Повторить';
    button.onclick=previewContract;
  }finally{
    clearTimeout(timeout);
    d.preparing=false;
    if(form?.isConnected){
      form.disabled=button.disabled=back.disabled=false;
      form.removeAttribute('aria-busy');
    }
  }
}
