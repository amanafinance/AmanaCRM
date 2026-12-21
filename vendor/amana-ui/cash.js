function cashFilterChanged(){
  _kassaShown=50;
  renderKassa();
}
function resetCashFilters(){
  for(const id of ['cashSearch','cashWallet','cashType','cashFrom','cashTo'])field(id).value='';
  verifyRanges(field('cashFilters'));
  cashFilterChanged();
}
function toggleCashFilters(show=field('cashFilters').hidden){
  field('cashFilters').hidden=!show;
  field('cashFiltersButton').setAttribute('aria-expanded',String(show));
}
let cashPeriod={from:'',to:''};
function cashFilteredOperations(){
  const q=field('cashSearch').value.toLowerCase().trim().replace(/^№\s*/,'');
  uxOptions(field('cashWallet'),S.wallets.map(w=>[w.id,w.name+(w.archived?' · закрыт':'')]),'Все счета');
  uxOptions(field('cashType'),Object.keys(kTypeMeta).filter(k=>S.kTab==='all'||kMeta(k).group===S.kTab).map(k=>[k,kMeta(k).name]),'Все операции');
  const [wallet,type]=['cashWallet','cashType'].map(id=>field(id).value);
  const a=field('cashFrom').value,b=field('cashTo').value;
  // Обновление базы и поиск не должны применять некорректный диапазон.
  if(!a||!b||a<=b)cashPeriod={from:a,to:b};
  const {from,to}=cashPeriod;
  const count=[wallet,type,from||to].filter(Boolean).length;
  auditUI.filterCount('cashFiltersButton',count);
  const deals=q?new Map(S.clients.map(c=>[c.id,c])):null;
  return S.kassaOps.filter(o=>{
    if(wallet&&o.wallet!==wallet&&o.walletTo!==wallet||type&&type!==o.type)return false;
    if(from||to){
      const d=opDate(o),day=d&&dayKey(d);
      if(!day||from&&day<from||to&&day>to)return false;
    }
    if(!q)return true;
    const c=o.refType==='client'?deals.get(o.refId):null;
    return [o.desc,o.contractId,o.clientName,c?.name,c?.contractId,c?.partner,kMeta(o.type).name]
      .some(t=>t&&String(t).toLowerCase().includes(q));
  });
}
document.getElementById('cashFilters').onchange=()=>{
  if(verifyRanges(field('cashFilters')))cashFilterChanged();
};
document.getElementById('cashChecks').addEventListener('click',event=>{
  const {showWallet,fixWallet:id}=event.target.dataset;
  if(id)fixWallet(id);
  if(!showWallet)return;
  goTo('kassa');
  field('kTabs').querySelector('.ft').click();
  resetCashFilters();toggleCashFilters(true);
  field('cashWallet').value=showWallet;
  cashFilterChanged();field('cashTools').scrollIntoView({block:'start'});
});
function matchesPurchase(c,q){
  return !q||[c.contractId,c.name,c.product,c.partner].some(v=>String(v||'').toLowerCase().includes(q))||
    phoneMatches(customerPhones(c),q);
}
function closePurchaseList(){
  const input=field('koClientSearch');
  input.setAttribute('aria-expanded','false');
  input.removeAttribute('aria-activedescendant');
  field('koClientDropdown').style.display='none';
}
function renderPurchaseOptions(results,limit,search,dd){
  dd.replaceChildren();
  search.setAttribute('aria-expanded','true');
  search.removeAttribute('aria-activedescendant');
  const status=document.createElement('div');
  status.className='ux-hint';
  status.textContent=results.length?'Найдено договоров · '+results.length:'Нет подходящих договоров для закупки.';
  dd.append(status);
  results.slice(0,limit).forEach((c,i)=>{
    const left=koOutstanding(c);
    const btn=document.createElement('button');
    btn.type='button';btn.className='purchase-option';btn.id='ko-result-'+i;
    btn.innerHTML='<b>'+esc(c.contractId||'—')+' · '+esc(c.name)+'</b><span>'+esc(c.product||'')+' · '+esc(c.partner||'Сторонний')+'</span>'+
      (left===null?'':'<strong class="cg">Осталось '+rubText(left)+'</strong>');
    btn.onclick=()=>koChoose(c.id);
    dd.append(btn);
  });
  if(results.length>limit){
    const more=document.createElement('button');
    more.type='button';more.className='btn bgh';more.textContent='Показать ещё '+Math.min(50,results.length-limit);
    more.onclick=()=>{koClientSearchInput(false,limit+50);field('ko-result-'+limit)?.focus();};
    dd.append(more);
  }
  dd.style.display='block';
}
function purchaseSearchKey(e){
  const input=field('koClientSearch'),dd=field('koClientDropdown');
  if(dd.style.display!=='block')return;
  const keys=['ArrowDown','ArrowUp','Escape','Enter'];
  if(!keys.includes(e.key))return;
  e.preventDefault();e.stopPropagation();
  if(e.key==='Escape'){closePurchaseList();return;}
  const options=[...dd.querySelectorAll('button')];
  let index=options.findIndex(b=>b.classList.contains('selected'));
  if(e.key==='Enter'){options[index]?.click();return;}
  if(!options.length)return;
  options[index]?.classList.remove('selected');
  index=e.key==='ArrowDown'?Math.min(options.length-1,index+1):Math.max(0,index-1);
  const selected=options[index];
  selected.classList.add('selected');
  selected.scrollIntoView({block:'nearest'});
  input.setAttribute('aria-activedescendant',selected.id);
}

function fillTransferTo(){
  const from=field('koWallet').value;
  uxOptions(field('koWalletTo'),activeWallets().filter(w=>w.id!==from).map(w=>[w.id,w.name+' · '+rubText(w.balance)]));
  field('koSwap').disabled=!field('koWalletTo').value;
  koCheckSelection();
}
function swapTransfer(){
  const src=field('koWallet'),dest=field('koWalletTo'),previous=src.value;
  if(!dest.value)return;
  src.value=dest.value;fillTransferTo();dest.value=previous;koAmtHint();
}
function addPurchaseWallet(){
  const first=field('koWallet').value;
  const used=new Set([first,...[...field('splitRows').querySelectorAll('select')].map(e=>e.value)]);
  const available=activeWallets().filter(w=>!used.has(w.id));
  if(!available.length)return;
  const row=document.createElement('div');
  row.className='ux-grid split-row';
  row.innerHTML='<label><span></span><select class="inp sel"></select></label><label>Сумма, ₽<input class="inp num-fmt" inputmode="decimal" type="text"></label><button class="btn bgh" type="button">Убрать счёт</button>';
  row.querySelector('select').add(new Option(available[0].name,available[0].id));
  const rest=R2(parseNum(field('koAmt').value)-[...field('splitRows').querySelectorAll('input')].reduce((s,e)=>s+(parseNum(e.value)||0),0));
  const short=R2(rest-Math.max(0,walletByVal(first)?.balance||0));
  if(short>0&&available[0].balance>0)row.querySelector('input').value=fmt(Math.min(short,available[0].balance));
  row.querySelector('button').onclick=()=>{
    row.remove();refreshPurchaseWallets();koAmtHint();markFormDirty(field('mKassa'));
    field('splitAdd').focus({preventScroll:true});
  };
  row.querySelector('input').oninput=koAmtHint;
  row.querySelector('select').onchange=()=>{refreshPurchaseWallets();koAmtHint();};
  field('splitRows').append(row);
  refreshPurchaseWallets();markFormDirty(field('mKassa'));koAmtHint();row.querySelector('input').focus();
}
// Изменение первого счёта не должно молча перенаправить часть платежа на другой счёт.
function refreshPurchaseWallets(){
  const rows=Array.from(field('splitRows').children),first=field('koWallet').value;
  const ids=rows.map(row=>row.querySelector('select').value);
  rows.forEach((row,i)=>{
    const selector=row.querySelector('select'),number=i+2;
    const available=activeWallets().filter(w=>w.id!==first&&!ids.some((id,j)=>i!==j&&id===w.id));
    const selected=available.find(w=>w.id===selector.value);
    const label='Счёт '+number;
    row.querySelector('span').textContent=label;
    uxOptions(selector,available.map(w=>[w.id,w.name+' · '+rubText(w.balance)]),selected?'':'Выберите счёт');
    row.querySelector('input').setAttribute('aria-label','Сумма со счёта '+number+', рублей');
    row.querySelector('button').setAttribute('aria-label','Убрать счёт '+number);
  });
}
// Вводятся общая сумма и доли дополнительных счетов. Разницу до копейки платит первый счёт.
function purchaseParts(total,first){
  let remaining=Math.round(total*100);
  const ids=new Set([first]),parts=[];
  for(const row of field('splitRows').children){
    const select=row.querySelector('select'),input=row.querySelector('input');
    const id=select.value,amount=Math.round(parseNum(input.value)*100);
    if(!id||ids.has(id))return {error:'Выберите разные счета.',target:select};
    if(!Number.isSafeInteger(amount)||amount<=0||amount>=remaining)
      return {error:'Введите сумму больше нуля. На первом счёте должна остаться часть к оплате.',target:input};
    ids.add(id);remaining-=amount;
    parts.push({id,amount:amount/100});
  }
  parts.unshift({id:first,amount:remaining/100});
  if(parts.some(part=>!activeWallets().some(w=>w.id===part.id)))return {error:'Выберите открытые счета.',target:field('koWallet')};
  return {parts};
}
function cashImpactRows(effect){
  return Object.entries(effect).map(([id,delta])=>{
    const w=walletByVal(id),balance=R2(w?.balance||0),after=R2(balance+delta);
    return uxRow(w?.name||'Счёт',rubText(balance)+' → '+rubText(after),after<0?'cr':'');
  }).join('');
}
// Поля, которые кассир видел при открытии. Сервер сверяет их в той же транзакции.
let cashOriginal='';
function cashOperationChecks(op){
  return ['type','wallet','walletTo','amount','dateStr','desc','refId'].map(f=>({
    c:'kassaOps',id:op.id,exists:true,f,v:op[f]??null
  }));
}
function purchaseChecks(id){
  const c=S.clients.find(x=>x.id===id);
  return c&&can('v_cost')?[{c:'clients',id,exists:true,f:'cost',v:c.cost}]:[{c:'clients',id,exists:true}];
}
function cashEditReady(old,next,approvedVersion){
  if(cashOriginal!==JSON.stringify(cashOperationChecks(old))){
    toast('Операцию уже изменили. Откройте её заново и проверьте данные.','ter');return false;
  }
  const was=old.dateStr||fmtD(opDate(old)),now=fmtD(next.d);
  const oldTo=old.walletTo||'',oldDeal=old.type==='purchase'?old.refId||'':'';
  if(old.wallet===next.wid&&oldTo===next.wtid&&oldDeal===next.clientId&&R2(old.amount)===next.amt&&was===now)return true;
  renderCashImpact();
  const version=JSON.stringify([cashOriginal,next.type,next.amt,next.wid,next.wtid,next.clientId,now,next.desc,field('koImpact').textContent]);
  if(approvedVersion===version)return true;
  const lines=(label,amount,from,to,date,deal)=>uxRow(label,rubText(amount))+
    '<div class="ux-hint">'+esc([date,wName(from)+(to?' → '+wName(to):''),deal].filter(Boolean).join(' · '))+'</div>';
  const changed=approvedVersion?'<div class="ux-warning">Данные изменились. Сверьте расчёт ещё раз.</div>':'';
  const review=changed+lines('Было',old.amount,old.wallet,oldTo,was,old.contractId)+
    lines('Станет',next.amt,next.wid,next.wtid,now,next.clientId?field('koClientSearch').value:'');
  showConfirm('Изменить операцию?', '<div class="audit-choice">'+review+'<div class="ux-panel">'+field('koImpact').innerHTML+'</div></div>',()=>{
    if(_koEdit===old.id&&field('mKassa').classList.contains('on'))return saveKassaOp(version);
  },{label:'Изменить операцию',cancel:'Назад'});
  return false;
}
function cashReversal(o){
  const reverse=kassaEffect(o.type,-R2(o.amount),o.wallet,o.walletTo);
  return '<div class="ux-panel"><b>После удаления</b>'+cashImpactRows(reverse)+'</div>'+
    '<div class="ux-hint">'+(o.type==='transfer'?'Перевод отменится на обоих счетах. ':'')+
    'Запись об удалении останется в истории действий.</div>';
}
function renderCashImpact(){
  const type=field('koType').value,amount=R2(parseNum(field('koAmt').value)||0);
  const from=field('koWallet').value,to=field('koWalletTo').value;
  const split=type==='purchase'&&!_koEdit&&activeWallets().length>1;
  const extra=field('splitRows').childElementCount,splitHint=field('splitHint');
  field('purchaseSplit').hidden=!split&&!extra;
  field('splitAdd').hidden=extra>=activeWallets().length-1;
  field('koAmtLabel').textContent=extra?'Всего, ₽ *':'Сумма, ₽ *';
  if(type==='purchase')field('koWalletLbl').textContent=extra?'Основной счёт':'Счёт';
  splitHint.hidden=!extra;
  splitHint.textContent=extra?'Укажите суммы с дополнительных счетов. Остаток спишется с основного.':'';
  const block=field('koImpact'),action=field('koCommit');
  const verb=_koEdit?'Сохранить':type==='transfer'?'Перевести':type==='purchase'?'Оплатить':'Списать';
  action.textContent=verb+(amount>0?' '+rubText(amount):'');
  block.hidden=false;
  if(type==='transfer'&&!to){block.textContent='Для перевода нужны два открытых счёта.';return;}
  if(!from||amount<=0){block.hidden=true;return;}
  const old=_koEdit?S.kassaOps.find(o=>o.id===_koEdit):null;
  let change=kassaEffect(type,amount,from,to),rows='';
  if(type==='purchase'&&!_koEdit&&extra){
    const result=purchaseParts(amount,from);
    if(result.error){block.innerHTML='<span class="cy">'+esc(result.error)+'</span>';return;}
    splitHint.textContent='С основного счёта «'+wName(from)+'» спишется '+rubText(result.parts[0].amount)+'.';
    change=Object.fromEntries(result.parts.map(p=>[p.id,-p.amount]));
    rows='<b>Списание по счетам</b>'+result.parts.map(p=>uxRow(wName(p.id),rubText(p.amount))).join('');
  }
  if(old)for(const [id,n] of Object.entries(kassaEffect(old.type,old.amount,old.wallet,old.walletTo)))change[id]=R2((change[id]||0)-n);
  rows+='<b>Остатки после операции</b>'+cashImpactRows(change);
  if(type==='transfer')rows+=uxRow('Общий баланс',rubText(R2(S.wallets.reduce((sum,w)=>sum+Number(w.balance||0),0))));
  if(type==='purchase'&&koSelectionValid()&&can('v_cost')){
    const left=R2(koOutstanding(S.clients.find(c=>c.id===koSelection.id))-amount);
    rows+=uxRow(left<0?'Превышение':'Долг поставщику',rubText(Math.abs(left)),left<0?'cr':'cg');
  }
  block.innerHTML=rows;
}
async function saveSplitPurchase(parts,clientId,date,desc){
  if(_saving)return;
  const deal=S.clients.find(c=>c.id===clientId);
  if(!deal||!can('purchase')||!koSelectionValid())return;
  const effects=Object.fromEntries(parts.map(p=>[p.id,-p.amount]));
  const short=walletShort(effects);
  if(short){walletBlock(short);return;}
  _saving=true;
  try{
    // Одна транзакция, один requestId и одна история. Отдельная операция на счёт
    // позволяет сверять и корректировать каждую часть обычным способом.
    const {writeBatch,db,collection,doc}=window.DB,batch=writeBatch(db);
    for(const {id,amount} of parts){
      const wallet=walletByVal(id);
      batch.set(doc(collection(db,'kassaOps')),{
        type:'purchase',amount,wallet:id,walletName:wallet.name,desc,auto:false,
        date,dateStr:fmtD(date),refType:'client',refId:deal.id,clientName:deal.name,
        contractId:deal.contractId
      });
      batch.update(doc(db,'wallets',id),WINC(-amount));
    }
    await batch.commit({wallets:effects,expect:purchaseChecks(deal.id)});
    closeM('mKassa');toast('Закупка оплачена. Счетов · '+parts.length,'tok');
  }catch(e){toast(e.message,'ter');}
  finally{_saving=false;}
}

function openCashChecks(){
  if(!can('v_kassa')||!pageAllowed('security'))return;
  goTo('security');
  field('dataCheckTab').click();
}
function updateCashWarning(){
  const alert=field('cashWarning');
  const balance=field('reconBadge').querySelector('.bo'),issues=field('checkBadge').querySelector('.bo');
  alert.hidden=!can('v_kassa')||!(balance||issues);
  if(alert.hidden)return;
  const details=pageAllowed('security');
  alert.querySelector('button').hidden=!details;
  field('cashWarningText').textContent=[balance?'Сверка касс · '+balance.textContent:'',
    issues?'Проверка базы · '+issues.textContent:'',details?'':'Сообщите владельцу.'].filter(Boolean).join(' • ');
}
