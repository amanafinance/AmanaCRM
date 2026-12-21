// Номер редактируется по имени поставщика. Индекс может измениться при синхронизации.
const supplierEdits=new Map();
function renderSupplierSettings(){
  const target=field('partList');
  if(target.contains(document.activeElement)&&document.activeElement.matches('input'))return;
  for(const name of supplierEdits.keys())if(!S.partners.includes(name))supplierEdits.delete(name);
  target.innerHTML=S.partners.map(name=>{
    if(name==='Сторонний')return '<div class="sit locked"><div>Сторонний <span class="ux-hint">· номер вводится в договоре</span></div></div>';
    const draft=supplierEdits.get(name);
    const value=draft?.text??fmtPhone(S.partnerPhones[name]||'');
    return '<div class="sit supplier-row" data-supplier="'+esc(name)+'"><div><strong>'+esc(name)+'</strong></div>'+
      '<label>Телефон<input class="inp part-ph" type="tel" aria-label="Телефон поставщика '+esc(name)+'" value="'+esc(value)+'" oninput="editSupplierPhone(this)" onchange="setPartPhone(this.closest(\'.sit\').dataset.supplier,this.value)"/></label>'+
      '<div class="supplier-state" role="status"></div><div class="ux-actions">'+
      '<button class="btn bgh bsm" onclick="supplierAction(this,renamePart)">Переименовать</button>'+
      '<button class="btn br bsm" onclick="supplierAction(this,removePart)">Удалить</button></div></div>';
  }).join('');
  for(const row of target.querySelectorAll('.supplier-row'))supplierStatus(row);
}
function supplierAction(button,action){
  const name=button.closest('.sit').dataset.supplier;
  const index=S.partners.indexOf(name);
  if(index<0)return renderSupplierSettings();
  action(index);
}
function supplierStatus(row){
  const name=row.dataset.supplier,draft=supplierEdits.get(name);
  const el=row.querySelector('.supplier-state');
  el.textContent=draft?.status||'Сохранено';
  el.classList.toggle('cy',!!draft&&!draft.pending);
  if(!draft){
    const phone=row.querySelector('input');
    if(phone!==document.activeElement)phone.value=fmtPhone(S.partnerPhones[name]||'');
  }
  for(const button of row.querySelectorAll('.ux-actions button'))button.disabled=!!draft?.pending;
  if(!draft?.failed)return;
  const button=document.createElement('button');
  button.type='button';button.className='btn bgh bsm';button.textContent='Повторить';
  button.onclick=()=>setPartPhone(name,draft.text);
  el.append(button);
}
function showSupplierState(name){
  for(const row of field('partList').querySelectorAll('.supplier-row'))if(row.dataset.supplier===name)supplierStatus(row);
}
function editSupplierPhone(input){
  const row=input.closest('.supplier-row'),name=row.dataset.supplier;
  supplierEdits.set(name,{text:input.value,status:'Изменено'});
  supplierStatus(row);
}
async function setPartPhone(supplier,v){
  const name=typeof supplier==='number'?S.partners[supplier]:supplier;
  if(!S.partners.includes(name)||name==='Сторонний')return;
  const value=String(v).replace(/[^\d+]/g,'');
  const draft={text:v,status:'Сохраняю…',pending:true};
  supplierEdits.set(name,draft);showSupplierState(name);
  try{
    const {setDoc,deleteField}=window.DB;
    await setDoc(partRef(),{phones:{[name]:value||deleteField()}},{merge:true});
    if(supplierEdits.get(name)!==draft)return;
    if(value)S.partnerPhones[name]=value;else delete S.partnerPhones[name];
    supplierEdits.delete(name);
  }catch(error){
    draft.pending=false;
    const uncertain=error?.code==='pending'&&error.requestId;
    draft.failed=!uncertain;draft.requestId=uncertain;
    draft.status=uncertain?'Проверяем запись. Не повторяйте её.':'Не удалось сохранить. Номер оставлен в поле.';
  }
  showSupplierState(name);
}
function renderWalletSettings(){
  const visible=can('v_kassa'),totals=visible?walletCalc():{};
  const active=activeWallets();
  field('walletList').innerHTML=active.map(w=>{
    const standard=standardWallet(w),balance=R2(w.balance);
    const action=!visible||walletHasHistory(w.id)?'Закрыть':'Удалить';
    const mismatch=visible&&Math.abs(R2(balance-(totals[w.id]||0)))>=0.005;
    const blocked=visible&&(balance!==0||mismatch);
    const note=standard?'Стандартный счёт':mismatch?'Перед закрытием сверьте остаток с операциями.':
      blocked?'Для закрытия остаток должен быть нулевым.':action==='Закрыть'?'История останется. Счёт можно открыть снова.':'На счёте нет операций.';
    const transfer=blocked&&balance>0&&can('kassa_ops')&&active.length>1;
    return '<div class="sit wallet-row" data-wallet="'+esc(w.id)+'"><div><strong>'+esc(w.name)+'</strong>'+
      '<div class="ux-hint">'+(w.type==='cash'?'Наличные':'Карта / Счёт')+(visible?' · '+rubText(balance):'')+'</div>'+
      '<div class="ux-hint">'+note+'</div></div><div class="ux-actions">'+
      (transfer&&!standard?'<button type="button" class="btn bgh bsm" onclick="walletShortcut(this,true)">Перевести остаток</button>':'')+
      (blocked&&!standard&&pageAllowed('security')&&can('v_kassa')?'<button type="button" class="btn bgh bsm" onclick="walletShortcut(this,false)">Сверка</button>':'')+
      '<button class="btn bgh bsm" onclick="renameWallet(this.closest(\'.sit\').dataset.wallet)">Переименовать</button>'+
      (standard?'':'<button class="btn br bsm" '+(blocked?'disabled ':'')+'onclick="removeWallet(this.closest(\'.sit\').dataset.wallet)">'+action+'</button>')+
      '</div></div>';
  }).join('');
  const archived=S.wallets.filter(w=>w.archived);
  field('walletArchive').hidden=!archived.length;
  field('walletArchiveTitle').textContent='Закрытые счета ('+archived.length+')';
  field('walletArchiveList').innerHTML=archived.map(w=>
    '<div class="sit" data-wallet="'+esc(w.id)+'"><div>'+esc(w.name)+'<div class="ux-hint">История сохранена. Можно вернуть в список счетов.</div></div>'+
    '<button class="btn bgh bsm" onclick="reopenWallet(this.closest(\'.sit\').dataset.wallet)">Открыть снова</button></div>'
  ).join('');
}
function walletShortcut(button,transfer){
  const id=button.closest('.sit').dataset.wallet;
  const wallet=activeWallets().find(w=>w.id===id);
  if(!wallet||!can('v_kassa'))return;
  if(transfer&&can('kassa_ops')){
    openKassaOp();field('koType').value='transfer';kassaTypeChanged();
    field('koWallet').value=id;fillTransferTo();
    field('koAmt').value=fmt(wallet.balance);
    koAmtHint();koCheckSelection();
    return;
  }
  const go=()=>{
    openCashChecks();
    const card=field('kRecon');card.open=true;
    const row=[...card.querySelectorAll('[data-wallet-check]')].find(x=>x.dataset.walletCheck===id);
    const inner=row?.closest('details');
    if(inner)inner.open=true;
    (row||card).scrollIntoView({block:'center'});
  };
  if(settingsDrafts.size)guardSettings(go);else go();
}

function supplierResult(event){
  const id=event.detail?.requestId;
  if(!id)return;
  for(const [name,draft] of supplierEdits){
    if(draft.requestId!==id)continue;
    if(event.type==='amanaWriteRecovered'){
      const value=draft.text.replace(/[^\d+]/g,'');
      if(value)S.partnerPhones[name]=value;else delete S.partnerPhones[name];
      supplierEdits.delete(name);
    }else{
      draft.status='Сохранение отменено. Номер остался в поле.';
      draft.failed=true;delete draft.requestId;
    }
    showSupplierState(name);
  }
}
window.addEventListener('amanaWriteRecovered',supplierResult);
window.addEventListener('amanaWriteCancelled',supplierResult);
