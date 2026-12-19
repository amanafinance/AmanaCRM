const backupEvents=['Подготовлена резервная копия','Запрошено скачивание копии'];
function renderBackup(){
  const el=field('bkBody');
  if(!el||el.dataset.on)return;
  el.dataset.on='1';
  el.innerHTML='<div class="perm-backup">'+
    '<div class="bk-t">В файле будут доступные вам договоры, клиенты, платежи, операции кассы, счета, инвесторы, история и настройки.</div>'+
    '<ol class="bk-steps"><li aria-current="step">1 · Подготовить</li><li>2 · Скачать</li></ol>'+
    '<div class="field-control"><label class="lbl" for="bkPw">Пароль для файла (необязательно)</label>'+
    '<input class="inp" type="password" id="bkPw" autocomplete="new-password" placeholder="Без пароля" oninput="backupPasswordChanged()"/></div>'+
    '<label class="ux-label" id="bkAgain" hidden>Повторите пароль<input class="inp" type="password" id="bkPwAgain" autocomplete="new-password" oninput="backupPasswordChanged()"/></label>'+
    '<div class="ux-warning" id="bkPrivacy">Без пароля любой, кто получит файл, сможет прочитать данные.</div>'+
    '<div class="bk-row"><button class="btn bg" id="bkDl" onclick="bkSave()">Подготовить копию</button></div>'+
    '<div id="bkSt" class="bk-st" aria-live="polite"></div><div class="bk-sep"></div></div>'+
    '<div class="perm-restore"><h3>Восстановление из файла</h3>'+
    '<div class="bk-t">Сначала можно посмотреть состав копии. Восстановление заменит текущие данные. История действий останется.</div>'+
    '<input type="file" id="bkFile" accept=".json,application/json" style="display:none" onchange="bkPick(this)"/>'+
    '<div class="bk-row"><button class="btn bgh" id="bkPickBtn" onclick="field(\'bkFile\').click()">Выбрать файл…</button></div>'+
    '<div id="bkRs" aria-live="polite"></div></div>';
}
function backupPasswordChanged(){
  _bkFile=null;
  field('bkSt').replaceChildren();
  const enabled=!!field('bkPw').value;
  field('bkAgain').hidden=!enabled;
  if(!enabled)field('bkPwAgain').value='';
  field('bkPrivacy').textContent=enabled?'Сохраните пароль отдельно. Без него восстановить данные из этого файла нельзя.':
    'Без пароля любой, кто получит файл, сможет прочитать данные.';
  const steps=field('bkBody').querySelector('.bk-steps');
  steps.firstElementChild.setAttribute('aria-current','step');
  steps.lastElementChild.removeAttribute('aria-current');
}
async function bkSave(){
  const btn=field('bkDl'),st=field('bkSt'),pw=field('bkPw').value;
  if(btn.disabled)return;
  if(pw&&pw!==field('bkPwAgain').value)return markFieldError('bkPwAgain','Пароли не совпадают.');
  btn.disabled=field('bkPw').disabled=field('bkPwAgain').disabled=true;
  btn.textContent='Готовлю копию…';
  st.textContent='';_bkFile=null;
  try{
    const file=await bkMake(pw),B=file.B;
    _bkFile=file;
    const steps=field('bkBody').querySelector('.bk-steps');
    steps.firstElementChild.removeAttribute('aria-current');
    steps.lastElementChild.setAttribute('aria-current','step');
    st.innerHTML='<div class="bk-ok">Копия подготовлена'+(file.enc?' с паролем':' без пароля')+'. '+bkSummary(B)+'.</div>'+
      (B.source==='device'?'<div class="bk-warn">Сервер не ответил. Копия сделана из данных на этом устройстве. Для восстановления нужна полная копия с сервера.</div>':'')+
      (B.partial?'<div class="bk-warn">В файле только доступные вам разделы. Для восстановления нужна полная копия.</div>':'')+
      '<div class="bk-row"><button class="btn bg" id="bkDownload" onclick="requestBackupFile()">'+
      (matchMedia('(pointer:coarse)').matches?'Сохранить файл':'Скачать файл')+'</button><span class="bk-fn">'+esc(file.name)+'</span></div>'+
      '<div id="bkDelivery">Файл ещё не передан браузеру.</div><div id="bkAudit"></div>';
    if(B.source==='server')await noteBackup(file,0);
  }catch(e){
    st.innerHTML='<div class="bk-err">Не удалось подготовить копию. Проверьте подключение и повторите.</div>';
  }finally{
    btn.disabled=field('bkPw').disabled=field('bkPwAgain').disabled=false;
    btn.textContent=_bkFile?'Подготовить заново':'Подготовить копию';
  }
}
async function noteBackup(file,index){
  try{await logA(backupEvents[index]);}
  catch(e){
    if(file===_bkFile&&field('bkAudit'))field('bkAudit').textContent='Не удалось подтвердить запись в истории. Проверьте её после подключения.';
  }
}
async function requestBackupFile(){
  const file=_bkFile,btn=field('bkDownload'),status=field('bkDelivery');
  if(!file||!btn||btn.disabled)return;
  btn.disabled=true;
  try{
    // Вызов системного диалога должен остаться в обработчике касания iPhone.
    const action=bkDeliver(file);
    if(file.B.source==='server')noteBackup(file,1);
    status.textContent=await action?'Запрос передан браузеру. Проверьте, что файл появился в загрузках или в «Файлах».':
      'Сохранение отменено. Файл можно запросить ещё раз.';
  }catch(e){status.textContent='Не удалось передать файл. Попробуйте ещё раз.';}
  finally{btn.disabled=false;}
}
function backupComparison(B,now){
  const sections=[['persons','Клиенты'],['clients','Сделки'],['payments','Платежи'],['kassaOps','Касса'],['investors','Инвесторы']];
  function size(file,k){
    if(!file||file.source!=='server'||!file.collections?.[k]||Array.isArray(file.collections[k])||
      typeof file.collections[k]!=='object'||file.partial)return 'Нет данных';
    const count=Object.keys(file.collections[k]).length;
    return count===file.counts?.[k]?String(count):'Не проверено';
  }
  return '<table class="bk-compare"><caption>Сравнение перед восстановлением</caption><thead><tr><th scope="col">Раздел</th><th scope="col">Сейчас</th><th scope="col">В файле</th></tr></thead><tbody>'+
    '<tr><th scope="row">Дата</th><td>'+bkDT(now?.createdAt)+'</td><td>'+bkDT(B.createdAt)+'</td></tr>'+
    sections.map(([k,label])=>{
      const a=size(now,k),b=size(B,k);
      return '<tr class="'+(a!==b?'cy':'')+'"><th scope="row">'+label+'</th><td>'+a+'</td><td>'+b+'</td></tr>';
    }).join('')+'</tbody></table>';
}
let currentStaffStep=1;
function securityJump(target){
  if(target==='devices'){
    const list=field('staffBody');
    const active=list.querySelector('.st-here')?.closest('details')||list.querySelector('.st-dev');
    if(!active)return toast('Пока нет списка входов.','ter');
    active.open=true;
    active.querySelector('summary').focus();
    active.scrollIntoView({block:'center'});
    return;
  }
  const card=field(target);
  card.tabIndex=-1;
  card.focus({preventScroll:true});
  card.scrollIntoView({block:'start'});
}
function staffChosenRights(){
  return field('stPreset').value==='owner'?'*':stBoxes().filter(b=>b.checked).map(b=>b.dataset.k);
}
function staffDependencies(changed){
  const switches=stBoxes(),status=field('stDependency');
  for(const box of switches){
    const row=box.closest('label');
    row.querySelector('.st-deps')?.remove();
    const requires=PERM_NEEDS[box.dataset.k];
    if(!requires||!box.checked)continue;
    const hint=document.createElement('small');hint.className='st-deps';
    hint.textContent='Также включены — '+requires.map(k=>PERM_LABEL[k].toLowerCase()).join(', ')+'.';
    row.querySelector('span').append(hint);
  }
  if(changed&&!changed.checked){
    const used=Object.keys(PERM_NEEDS).filter(k=>PERM_NEEDS[k].includes(changed.dataset.k));
    const remaining=(PERM_NEEDS[changed.dataset.k]||[]).filter(k=>switches.some(b=>b.dataset.k===k&&b.checked));
    status.textContent=used.length?'Без этого разрешения недоступны действия «'+used.map(k=>PERM_LABEL[k]).join('», «')+'».':
      remaining.length?'Остались включены права «'+remaining.map(k=>PERM_LABEL[k]).join('», «')+'». Проверьте, нужны ли они.':'';
  }else status.textContent=field('stPreset').value==='owner'?'У владельца есть все права. Для изменения отдельных прав выберите свой набор.':
    'Связанные права включаются вместе. На следующем шаге можно проверить весь список.';
}
function staffStep(step){
  if(_saving)return;
  if(step>1){
    const login=field('stEmail'),secret=field('stPw');
    const message=!_staffEdit&&!login.value.trim()?'Введите почту сотрудника.':
      !_staffEdit&&!login.validity.valid?'Проверьте адрес почты сотрудника.':'';
    if(message){staffStep(1);return markFieldError(login,message);}
    if((!_staffEdit||secret.value)&&secret.value.length<8){staffStep(1);return markFieldError(secret,'Пароль должен содержать не меньше 8 символов.');}
  }
  currentStaffStep=step;
  field('stErr').textContent='';
  [...field('staffSteps').children].forEach((tab,i)=>tab.setAttribute('aria-pressed',String(step===i+1)));
  ['stLogin','stRights','stReview'].forEach((id,i)=>{field(id).hidden=step!==i+1;});
  field('stBack').textContent=step===1?'Отмена':'Назад';
  field('stNext').textContent=step===1?'К правам':'Проверить права';
  field('stNext').hidden=step===3;
  field('stSave').hidden=step!==3;
  if(step===3)reviewStaffRights();
  const modal=field('mStaff').querySelector('.modal');
  modal.scrollTop=0;
  if(field('mStaff').classList.contains('on'))modal.focus({preventScroll:true});
}
function staffPrev(){
  if(currentStaffStep===1)requestDialogClose('mStaff');else staffStep(currentStaffStep-1);
}
function reviewStaffRights(){
  const permissions=staffChosenRights();
  const has=k=>permissions==='*'||permissions.includes(k);
  const items=keys=>keys.filter(has).map(k=>PERM_LABEL[k]).join(' · ')||'Нет';
  const full=PERM_KEYS.filter(has);
  const title=field('stName').value.trim(),email=field('stEmail').value.trim();
  field('stReview').innerHTML='<div class="ux-feature"><b>'+esc(title||email)+'</b>'+
    (title?'<p class="ux-hint">'+esc(email)+'</p>':'')+
    uxRow('Набор',field('stPreset').selectedOptions[0].textContent)+
    uxRow('Касса и остатки',has('v_kassa')?'Видны':'Скрыты')+
    uxRow('Денежные действия',items(['pay','pay_cancel','disc','kassa_ops','purchase','inv_ops']))+
    uxRow('Себестоимость',has('v_cost')?'Видна':'Скрыта')+
    uxRow('Выгрузка',has('backup')?'Excel и резервная копия':'Нет')+
    uxRow('Управление',items(['settings','restore','staff']))+'</div>'+
    (has('staff')?'<div class="ux-warning">Сотрудник сможет назначать любые права, в том числе себе.</div>':'')+
    '<details class="deal-section"><summary>Все выбранные права · '+full.length+'</summary>'+
    full.map(k=>'<div class="ux-hint">'+esc(PERM_LABEL[k])+'</div>').join('')+'</details>';
}
