function reminderRowsFor(filters,tab){
  let rows=remRows();
  const search=field('remFind').value.trim();
  if(search){
    const deals=[...new Map(rows.map(r=>[r.c.id,r.c])).values()];
    const matches=new Set(quickFindRows(deals,search,c=>[c.contractId,c.oldContractId]).map(c=>c.id));
    rows=rows.filter(r=>matches.has(r.c.id));
  }
  const {date,amount,days}=filters;
  return rows.filter(r=>(!date||reminderInRange(r.eff&&!isNaN(r.eff)?dayKey(r.eff):null,date))&&
    reminderInRange(r.left,amount)&&reminderInRange(r.over?r.days:null,days)&&reminderTabMatches(r,tab));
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
  for(const line of area.querySelectorAll('.mf-dates,.mf-range,.fdo-row')){
    const name=line.closest('.mf-sec')?.querySelector('.lbl')?.textContent||
      field('fdo_title')?.textContent||'Значение';
    line.querySelectorAll('input').forEach((input,i)=>{
      if(!input.getAttribute('aria-label'))input.setAttribute('aria-label',
        name.replace(/ от–до/i,'')+(i?' до':' от')+(/сумм|долг|цен|стоим|остат|платёж|взнос|просрочк|наценк/i.test(name)&&input.type!=='date'?', рублей':''));
    });
  }
}
function markQuickFilters(root=document){
  root.querySelectorAll('.ftabs .ft').forEach(el=>{
    const active=String(el.classList.contains('on'));
    if(el.getAttribute('aria-pressed')!==active)el.setAttribute('aria-pressed',active);
  });
}
const quickGroups=new MutationObserver(records=>{
  for(const item of records)if(item.target.matches('.ft'))item.target.setAttribute('aria-pressed',String(item.target.classList.contains('on')));
});
for(const group of document.querySelectorAll('.ftabs'))quickGroups.observe(group,{subtree:true,attributes:true,attributeFilter:['class']});
markQuickFilters();
for(const id of ['remCount','pplCount','cCount','kassaDate'])document.getElementById(id)?.setAttribute('role','status');
function newListSelection(id,state){
  const node=field(id),key=JSON.stringify(state);
  if(node._selectionKey===key)return false;
  node._selectionKey=key;node._resetPosition=true;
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
  const top=scroll===document.scrollingElement?0:scroll.getBoundingClientRect().top;
  let start=0,end=rows.length;
  while(start<end){
    const mid=(start+end)>>1;
    if(rows[mid].getBoundingClientRect().bottom<=top)start=mid+1;else end=mid;
  }
  if(!rows[start]||!scroll.scrollTop)return null;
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
    if(row.dataset.key.startsWith('rem-')&&row.matches('tr')){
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
    let current=parent.firstChild;
    for(const child of [...fresh.childNodes]){
      const key=child.dataset?.key&&listRowKey(child);
      if(key){
        const desired=next.get(key);
        if(desired!==current)parent.insertBefore(desired,current);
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
    node._resetPosition=false;
  }
}
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||!['Enter',' '].includes(e.key)||!e.target.matches('[data-key][tabindex], [data-key] [tabindex][onclick],.ux-open'))return;
  e.preventDefault();e.target.click();
});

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
  if(!groupPayments)return '';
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
  const c=r.c,tel=waPhone((c.phones||[]).find(Boolean)||'');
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
  if(!row||!matchMedia('(min-width:1050px)').matches)return;
  selectedPaymentKey=row.dataset.key;
  renderReminders(true);
  if(focus)field('remContent').querySelector('.selected-payment [tabindex]')?.focus();
}
remBox.addEventListener('click',e=>{
  const tr=e.target.closest('.rem-desk tr[data-key]');
  if(!tr||e.target.closest('button,a')||!matchMedia('(min-width:1050px)').matches)return;
  e.stopPropagation();selectPaymentRow(tr,false);
},true);
remBox.addEventListener('keydown',e=>{
  const tr=e.target.closest('.rem-desk tr[data-key]');
  if(!tr||!['ArrowDown','ArrowUp'].includes(e.key)||!matchMedia('(min-width:1050px)').matches)return;
  const rows=[...remBox.querySelectorAll('tr[data-key]')];
  e.preventDefault();selectPaymentRow(rows[rows.indexOf(tr)+(e.key==='ArrowDown'?1:-1)],true);
});
