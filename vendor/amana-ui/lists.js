function reminderRowsFor(filters,tab){
  let rows=remRows();
  const search=field('remFind').value.trim();
  if(search){
    const deals=[...new Map(rows.map(r=>[r.c.id,r.c])).values()];
    const matches=new Set(quickFindRows(deals,search,c=>[c.contractId,c.oldContractId]).map(c=>c.id));
    rows=rows.filter(r=>matches.has(r.c.id));
  }
  const {date,amount,days}=filters;
  const list=rows.filter(r=>(!date||reminderInRange(r.eff&&!isNaN(r.eff)?dayKey(r.eff):null,date))&&
    reminderInRange(r.left,amount)&&reminderInRange(r.over?r.days:null,days)&&reminderTabMatches(r,tab));
  if(filters.sort==='recent')list.sort((a,b)=>b.eff-a.eff);
  if(filters.sort==='big')list.sort((a,b)=>b.left-a.left);
  if(filters.sort==='small')list.sort((a,b)=>a.left-b.left);
  return list;
}
function reminderTabMatches(r,tab){
  return tab==='deferred'?!!r.df:tab==='overdue'?r.over:tab==='today'?r.todayDue:tab==='soon'?r.soon:tab==='partial'?r.partial:true;
}
function dealPhones(c){
  return [...customerPhones(c),...dealGuarantorRefs(c).flatMap(g=>pMaps().byId.get(g.pid)?.phones||[])];
}
function dealsByCustomer(){
  const groups=new Map();
  for(const c of S.clients){
    if(!c.clientPid)continue;
    if(!groups.has(c.clientPid))groups.set(c.clientPid,[]);
    groups.get(c.clientPid).push(c);
  }
  return groups;
}
function labelRanges(area){
  const title=field('fdo_title')?.textContent||'Значение';
  const names={fdi_pfrom:'Цена продажи',fdi_ppfrom:'Предоплата',fdi_cfrom:'Себестоимость'};
  for(const line of area.querySelectorAll('.mf-dates,.mf-range,.fdo-row')){
    const name=names[line.querySelector('input')?.id]||
      line.closest('.mf-sec')?.querySelector('.lbl')?.textContent||title;
    line.querySelectorAll('input').forEach((input,i)=>{
      const currency=/сумм|долг|цен|стоим|остат|плат[её]ж|взнос|просрочк|наценк|оплат|получено/i.test(name)&&input.type!=='date';
      const n=name.replace(/ от–до/i,'').replace(/, ₽$/,'');
      if(!input.getAttribute('aria-label'))input.setAttribute('aria-label',n+(i?' до':' от')+(currency?', рублей':''));
      if(currency&&input.type==='number'){input.step='0.01';input.inputMode='decimal';}
    });
  }
  if(area.id==='fdo_body'){
    const labels={fdi_df:'Дата от',fdi_dt:'Дата до',fdi_dq:'Поиск по части даты',fdi_phone:'Телефон',fdi_v:title==='№'?'Номер договора':title};
    for(const input of area.querySelectorAll('input,select')){
      if(!input.getAttribute('aria-label')&&labels[input.id])
        input.setAttribute('aria-label',labels[input.id]);
    }
  }
}
function markQuickFilters(root=document){
  root.querySelectorAll('.ftabs .ft').forEach(el=>{
    const active=String(el.classList.contains('on'));
    if(el.getAttribute('aria-pressed')!==active)el.setAttribute('aria-pressed',active);
  });
}
const quickGroups=new MutationObserver(records=>{
  for(const item of records){
    if(item.type==='attributes'){
      if(item.target.matches('.ft'))item.target.setAttribute('aria-pressed',String(item.target.classList.contains('on')));
    }else if(item.target.matches('.ftabs')){
      markQuickFilters(item.target.parentElement);
    }else{
      for(const node of item.addedNodes)if(node.nodeType===1){
        if(node.matches('.ftabs'))markQuickFilters(item.target);
        else if(node.querySelector('.ftabs'))markQuickFilters(node);
      }
    }
  }
});
for(const group of document.querySelectorAll('.ftabs,#invContent,#invPg,#finBody,#kList,#dStats')){
  quickGroups.observe(group,{subtree:true,attributes:true,attributeFilter:['class'],childList:true});
}
markQuickFilters();
for(const id of ['remCount','pplCount','cCount','kassaDate'])document.getElementById(id)?.setAttribute('role','status');
function newListSelection(id,state){
  const node=field(id),key=JSON.stringify(state);
  if(node._selectionKey===key)return false;
  node._resetPosition=!!node._selectionKey;node._selectionKey=key;
  return true;
}
function listRowKey(row){return row.tagName+':'+row.dataset.key;}
function listScroller(node){
  for(let parent=node;parent&&parent!==document.body;parent=parent.parentElement){
    if(parent.scrollHeight>parent.clientHeight+1&&/^(auto|scroll)$/.test(getComputedStyle(parent).overflowY))return parent;
  }
  return document.scrollingElement;
}
// Сохраняем видимую запись при синхронизации, в том числе если выше появилась новая.
function listPosition(node){
  const mobile=matchMedia('(max-width:768px)').matches;
  const rows=node.querySelectorAll(mobile?'.mcard[data-key]':'tr[data-key]');
  if(!rows.length||!rows[0].getClientRects().length)return null;
  const scroll=listScroller(rows[0].parentElement);
  if(!scroll.scrollTop)return null;
  const rect=scroll===document.scrollingElement?{top:0,bottom:innerHeight}:scroll.getBoundingClientRect();
  const header=mobile?node.closest('.page')?.querySelector('.quick-find'):node.querySelector('thead');
  const top=Math.max(rect.top,header?.getBoundingClientRect().bottom||0);
  // При переносе длинного имени высота части строк может измениться.
  // В первую очередь держим на месте выбранную видимую запись.
  const active=document.activeElement.closest('[data-key]');
  if(active&&node.contains(active)){
    const a=active.getBoundingClientRect();
    if(a.bottom>top&&a.top<rect.bottom)return {scroll,key:listRowKey(active),y:a.top};
  }
  let start=0,end=rows.length;
  while(start<end){
    const mid=(start+end)>>1;
    if(rows[mid].getBoundingClientRect().bottom<=top)start=mid+1;else end=mid;
  }
  if(!rows[start])return null;
  return {scroll,key:listRowKey(rows[start]),y:rows[start].getBoundingClientRect().top};
}
function patchList(node,html){
  const pos=node._resetPosition?null:listPosition(node);
  const template=document.createElement('template');template.innerHTML=html;
  const fragment=template.content;
  const old=new Map([...node.querySelectorAll('[data-key]')].map(e=>[listRowKey(e),e]));
  const focus=document.activeElement,active=focus.closest('[data-key]');
  const activeKey=active&&node.contains(active)?listRowKey(active):'';
  const actions='button,a,[tabindex]';
  const focusIndex=activeKey?[...active.querySelectorAll(actions)].indexOf(focus):-1;
  const next=new Map();
  for(const row of fragment.querySelectorAll('[data-key]')){
    const key=listRowKey(row);
    const target=row.matches('tr')?row.querySelector('td[onclick]')||row:row.querySelector('.mcard-top[onclick]')||row;
    if(row.dataset.key.startsWith('rem-')&&row.matches('tr')&&widePaymentList.matches){
      target.tabIndex=0;target.setAttribute('role','button');target.setAttribute('aria-label','Выбрать платёж '+row.textContent.trim().slice(0,100));
      target.setAttribute('aria-pressed',String(row.dataset.key===selectedPaymentKey));
      row.classList.toggle('selected-payment',row.dataset.key===selectedPaymentKey);
    }else if(target.hasAttribute('onclick')){
      target.tabIndex=0;target.setAttribute('role','link');
    }
    const prior=old.get(key);
    if(prior&&prior.isEqualNode(row)){
      next.set(key,prior);
    }else next.set(key,row);
  }
  // Неподвижные заголовки, прокрутка и неизменившиеся строки остаются в DOM.
  function sync(parent,fresh){
    // Удалённая строка не должна сдвигать остальные узлы через insertBefore.
    if(parent.querySelector('[data-key]')){
      for(const row of [...parent.children])if(row.dataset.key&&!next.has(listRowKey(row)))row.remove();
    }
    let current=parent.firstChild;
    for(const child of [...fresh.childNodes]){
      const key=child.dataset?.key&&listRowKey(child);
      if(key){
        const desired=next.get(key);
        if(desired!==current){
          if(current?.dataset?.key&&listRowKey(current)===key)current.replaceWith(desired);
          else parent.insertBefore(desired,current);
        }
        current=desired.nextSibling;continue;
      }
      if(!current){parent.append(child);continue;}
      if(current.nodeType===1&&child.nodeType===1&&current.tagName===child.tagName&&
          !current.dataset.key&&current.className===child.className&&child.querySelector('[data-key]')){
        sync(current,child);current=current.nextSibling;
      }else if(!current.isEqualNode(child)){
        const oldChild=current;current=current.nextSibling;oldChild.replaceWith(child);
      }else current=current.nextSibling;
    }
    while(current){const nextChild=current.nextSibling;current.remove();current=nextChild;}
  }
  sync(node,fragment);
  if(activeKey&&next.has(activeKey)&&document.activeElement!==focus){
    const row=next.get(activeKey);
    (focusIndex<0?row:row.querySelectorAll(actions)[focusIndex])?.focus({preventScroll:true});
  }
  if(pos&&next.get(pos.key)?.isConnected){
    const shift=next.get(pos.key).getBoundingClientRect().top-pos.y;
    if(Math.abs(shift)>0.5)pos.scroll.scrollTop+=shift;
  }
  if(node._resetPosition){
    for(const box of [node,node.closest('.tbl-wrap'),...node.querySelectorAll('.ppl-desk,.rem-desk')])if(box)box.scrollTop=0;
    if(matchMedia('(max-width:768px)').matches&&node.getClientRects().length){
      const search=node.closest('.page')?.querySelector('.quick-find');
      const listStart=node.closest('.card')?.getBoundingClientRect().top??node.getBoundingClientRect().top;
      if(search){
        const hiddenHeight=search.getBoundingClientRect().bottom-listStart;
        if(hiddenHeight>1)window.scrollBy(0,-hiddenHeight);
      }
    }
    node._resetPosition=false;
  }
}
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||!['Enter',' '].includes(e.key)||!e.target.matches('[data-key][tabindex], [data-key] [tabindex][onclick],.ux-open'))return;
  e.preventDefault();e.target.click();
});

const widePaymentList=matchMedia('(min-width:1050px)');
widePaymentList.addEventListener('change',()=>renderReminders());
let groupPayments=false,selectedPaymentKey='',paymentView=[];
const paymentKey=r=>'rem-'+r.c.id+'-'+r.month;
const paymentPersonKey=r=>r.c.clientPid||'deal:'+r.c.id;
function updatePaymentSelection(view){
  paymentView=view;
  if(!view.some(r=>paymentKey(r)===selectedPaymentKey))selectedPaymentKey=view.length?paymentKey(view[0]):'';
}
function paymentListTools(){
  return '<div class="payment-tools"><button class="btn bgh" aria-pressed="'+groupPayments+'" onclick="togglePaymentGroups(this)">'+(groupPayments?'По дате':'Сгруппировать по клиенту')+'</button></div>';
}
function togglePaymentGroups(button){
  groupPayments=!groupPayments;renderReminders();field('remContent').querySelector('.payment-tools button')?.focus({preventScroll:true});
}
function paymentGroupRow(view,index,list){
  if(!groupPayments||!widePaymentList.matches)return '';
  const row=view[index],id=paymentPersonKey(row);
  if(index&&paymentPersonKey(view[index-1])===id)return '';
  let amount=0,count=0;
  for(let i=index;i<list.length&&paymentPersonKey(list[i])===id;i++){amount+=list[i].left;count++;}
  return '<tr class="pay-group"><td colspan="7">'+esc(row.c.name)+' · '+count+' '+invPlural(count,'платёж','платежа','платежей')+' · '+rubText(R2(amount))+'</td></tr>';
}
function paymentProgress(r){
  return '<progress class="ux-progress" max="'+Number(r.size)+'" value="'+Number(r.paid)+'" aria-label="Оплачено по графику"></progress>';
}
function paymentInspector(due,buttons){
  const r=paymentView.find(r=>paymentKey(r)===selectedPaymentKey);
  if(!r)return '';
  const c=r.c,tel=whatsAppChatNumber((c.phones||[]).find(Boolean)||'');
  return `<aside class="ux-panel payment-inspector" aria-live="polite">
    <strong>${esc(c.name)}</strong>
    <div class="ux-hint">${esc(c.contractId)} · ${esc(c.product||'')}</div>
    ${uxRow('Платёж '+r.month+' из '+c.months,fmtD(r.eff))}
    ${due(r)}${uxRow('К оплате',rubText(r.left),r.over?'cr':'')}
    ${paymentProgress(r)}
    ${c.comment?'<div class="ux-warning">'+esc(c.comment)+'</div>':''}
    <div class="ux-stack">${buttons(r)}
      ${tel?'<a class="btn bgh" href="tel:+'+tel+'">Позвонить</a>':''}
      <button type="button" class="btn bgh" data-id="${esc(c.id)}" onclick="openC(this.dataset.id)">Перейти в договор</button>
    </div>
  </aside>`;
}
const remBox=document.getElementById('remContent');
function selectPaymentRow(row,focus){
  if(!row||!widePaymentList.matches)return;
  selectedPaymentKey=row.dataset.key;
  renderReminders(true);
  if(focus)field('remContent').querySelector('.selected-payment [tabindex]')?.focus();
}
remBox.addEventListener('click',e=>{
  const tr=e.target.closest('.rem-desk tr[data-key]');
  if(!tr||e.target.closest('button,a')||!widePaymentList.matches)return;
  e.stopPropagation();selectPaymentRow(tr,false);
},true);
remBox.addEventListener('keydown',e=>{
  const tr=e.target.closest('.rem-desk tr[data-key]');
  if(!tr||!['ArrowDown','ArrowUp'].includes(e.key)||!widePaymentList.matches)return;
  const rows=[...remBox.querySelectorAll('tr[data-key]')];
  e.preventDefault();selectPaymentRow(rows[rows.indexOf(tr)+(e.key==='ArrowDown'?1:-1)],true);
});

// Считаем условие, а не количество заполненных границ.
function dealFilterCount(filters){
  const active=new Set();
  for(const [key,value] of Object.entries(filters)){
    const set=v=>v!=null&&v!=='';
    if(key.startsWith('x_')?value&&[value.q,value.from,value.to].some(set):set(value))
      active.add(key.replace(/^x_/,'').replace(/_(q|from|to)$/,''));
  }
  return active.size;
}
function setupListFilters(layer,kind){
  const people=kind==='people';
  const form=layer.querySelector('.mf-body'),apply=layer.querySelector('.mft .bg');
  const section=id=>field(id)?.closest('.mf-sec');
  const add=ids=>ids.forEach(id=>{const el=section(id);if(el)form.append(el);});
  function fold(title,ids){
    const details=document.createElement('details');
    details.className='filter-fold';
    details.innerHTML='<summary>'+title+uiIcon('sortDown')+'</summary>';
    for(const id of ids){
      const el=section(id);
      if(!el)continue;
      if([...el.querySelectorAll('input,select')].some(e=>e.value.trim()))details.open=true;
      details.append(el);
    }
    form.append(details);
  }
  layer.querySelector('.mtitle').textContent=people?'Фильтры клиентов':'Фильтры сделок';
  if(people){
    add(['pflt_sort','pflt_debt_from','pflt_name']);
    fold('Контакты и адрес',['pflt_phone','pflt_addr']);
    fold('Просрочка и суммы',['pflt_over_from','pflt_total_from','pflt_paid_from']);
    fold('Число сделок',['pflt_deals_from','pflt_active_from','pflt_done_from','pflt_guar_from']);
    fold('Номер клиента и заметка',['pflt_no','pflt_note']);
  }else{
    add(['mf_partner','mf_bfrom','mf_dq']);
    fold('Статус и просрочка',['mf_xstatus','mf_ofrom']);
    fold('Товар и цена',['mf_product','mf_pfrom','mf_xprepay_from','mf_xcost_from','mf_xmargin_from']);
    fold('Срок и платежи',['mf_mfrom','mf_mpfrom','mf_xnext_from','mf_xpaid_from','mf_xlastpay_from']);
    fold('Клиент и поручитель',['mf_name','mf_phone','mf_addr','mf_xgname']);
    fold('Номер и комментарий',['mf_id','mf_xcomment']);
  }
  const phone=field(people?'pflt_phone':'mf_phone');
  if(phone){
    phone.inputMode='tel';
    phone.insertAdjacentHTML('afterend','<div class="ux-hint">Номера с +7 и 8 найдутся одинаково. Номер в карточке не изменится.</div>');
  }
  for(const range of form.querySelectorAll('.mf-range')){
    const name=range.previousElementSibling;
    if(!name)continue;
    const title=name.textContent.replace(' от–до','');
    const money=!/месяцев|сделок|активных|завершённых|поручитель/i.test(title);
    const unit=money?', ₽':'';
    name.remove();
    [...range.querySelectorAll('input')].forEach((input,i)=>{
      const label=document.createElement('label');
      label.textContent=(i?'До':title+' от')+unit;
      label.htmlFor=input.id;
      if(money){input.inputMode='decimal';input.step='0.01';}
      input.placeholder=i?'Любое':'0';
      input.before(label);label.append(input);
    });
  }
  const preview=document.createElement('div');
  preview.className='filter-preview';preview.setAttribute('role','status');
  form.append(preview);
  form.insertAdjacentHTML('beforeend','<div class="ux-hint filter-note">'+
    (people?'При сбросе первыми будут новые клиенты.':'При смене вкладки условия сохраняются.')+'</div>');
  function update(){
    if(!verifyRanges(form,{focus:false})){
      preview.replaceChildren();apply.disabled=true;apply.textContent='Применить';return;
    }
    apply.disabled=false;
    const list=people?matchingPeople(readPeopleFilters()).list:matchingDeals(readDealFilters());
    const total=R2(list.reduce((sum,c)=>sum+(people?c.debt:c._bal),0));
    const label=people?invPlural(list.length,'клиент','клиента','клиентов'):invPlural(list.length,'сделка','сделки','сделок');
    preview.innerHTML=uxRow(list.length+' '+label,rubText(total)+' долга','cg');
    apply.textContent='Применить · '+list.length;
  }
  form.addEventListener('input',update);
  form.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&e.target.matches('input:not([type=date])')){e.preventDefault();apply.click();}
  });
  update();
}

function paymentMobileCard(r,due,buttons){
  const c=r.c,phone=(c.phones||[]).find(Boolean),tel=phone&&whatsAppChatNumber(phone);
  const title='Платёж '+r.month+' из '+(c.months||'—');
  const date=r.df?'<s>'+esc(r.date)+'</s>':esc(r.date);
  const call=tel?'<a class="btn bsm bgh" href="tel:+'+tel+'"><span>'+TEL_ICO+' Позвонить</span><span class="payment-phone">'+esc(fmtPhone(phone))+'</span></a>':'<span class="ux-hint">Нет телефона</span>';
  return `<div data-key="${esc(paymentKey(r))}" class="mcard pay-mobile${r.partial?' rem-partial':''}">
    <div class="mcard-top" data-id="${esc(c.id)}" onclick="openC(this.dataset.id)">
      <div class="mcard-name">${esc(c.name)}</div><div class="mcard-id">№${esc(c.contractId||'—')}</div>
    </div>
    <div class="pay-date"><span>${title} · ${date}</span><div>${due(r)}</div></div>
    <div class="pay-mobile-total"><span>К оплате</span><strong>${rubText(r.left)}</strong></div>
    ${paymentProgress(r)}
    ${c.comment?'<div class="pay-mobile-note">'+esc(c.comment)+'</div>':''}
    <div class="rem-btns">${buttons(r)}</div>
    <div class="rem-call">${call}${waBtn(c.id,r.month)}</div>
  </div>`;
}
