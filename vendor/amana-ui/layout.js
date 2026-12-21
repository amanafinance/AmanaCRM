
(()=>{
const $=id=>document.getElementById(id);
const small=matchMedia('(max-width:768px)');
const cols=crmIcon('view',18),funnel=crmIcon('filter',18);
const dialog=$('listOptions');
function panel(title,body,act,fn){
 dialog.innerHTML='<div class="ddCap"><h2 id="ddTitle">'+title+'</h2><button class="btn bgh" aria-label="Закрыть" id="ddClose">'+crmIcon('x',18)+'</button></div><div class="ddBody">'+body+'</div><div class="ddCap"><button class="btn bgh" id="ddCancel">Отмена</button><button class="btn bg" id="ddGo">'+act+'</button></div>';
 $('ddCancel').onclick=$('ddClose').onclick=()=>dialog.close();
 $('ddGo').onclick=()=>{if(fn()!==false)dialog.close()};
 dialog.showModal();
}
let prefs={};try{prefs=JSON.parse(localStorage.getItem('amana-list-fields-v1')||'{}')}catch{}
const layouts={
 cash:[['Дата','#kList .kcard-day',1],['Тип','#kList .kcard-top .badge',2],['Счёт','#kList .kcard-meta>span:first-child',4],['Баланс после','#kList .kcard-meta>span:nth-child(2)',5],['Описание','#kList .kcard-desc',6]],
 rem:[['Сделка','.pay-mobile .mcard-id',3],['Дата оплаты','.pay-mobile .pay-date>span',1],['Срок','.pay-mobile .pay-date>div',5],['Комментарий','.pay-mobile .pay-mobile-note',6]],
 debt:[['Клиент','.purchase-debt-row>div:first-child>.inv-muted:nth-child(2)'],['Оплачено','.purchase-debt-row>div:first-child>.inv-muted:nth-child(3)']]
};
const style=document.createElement('style');document.head.append(style);
function setView(){
 let css='';
 for(const [k,rows] of Object.entries(layouts))for(const [name,sel,n]of rows){
 const root=k==='cash'?'#kList':'.rem-desk';
 if(prefs[k+name]===false)css+=sel+(n?','+root+' th:nth-child('+n+'),'+root+' tr:not(.day-sep) td:nth-child('+n+'):not([colspan])':'')+'{display:none!important}';
 }
 style.textContent=css;
}
function adjust(k){
 panel('Настройка вида',layouts[k].map(([label],i)=>'<label>'+label+'<input type="checkbox" id="dd'+i+'" '+(prefs[k+label]===false?'':'checked')+'></label>').join(''),'Сохранить',()=>{layouts[k].forEach(([l],i)=>prefs[k+l]=$('dd'+i).checked);try{localStorage.setItem('amana-list-fields-v1',JSON.stringify(prefs))}catch{}setView()});
}
setView();
let supplier='',settled=false;
const acceptDebt=(d)=> (!supplier||d.partner===supplier)&&(!settled||getStats(d).balance<=0);
function debtTools(){
 const suppliers=[...new Set([supplier,...S.clients.map(c=>c.partner)].filter(Boolean))].sort();
 panel('Фильтры','<span>Поставщик</span><select id="debtSupplier" class="inp"><option value="">Все</option></select><label>Клиент рассчитался<input type="checkbox" id="debtSettled"></label><button id="ddReset" class="btn bgh">Сбросить</button>','Применить',()=>{
 supplier=$('debtSupplier').value;settled=$('debtSettled').checked;
 filterCount('debtFilters',Number(!!supplier)+Number(settled));renderPurchaseDebts()
 });
 for(const v of suppliers)$('debtSupplier').add(new Option(v,v));
 $('debtSupplier').value=supplier;$('debtSettled').checked=settled;$('ddReset').onclick=()=>{$('debtSupplier').value='';$('debtSettled').checked=false};
}
const viewButtons=[];
const filterCount=(id,n)=>{let b=$(id);if(!b)return;const badge=b.querySelector('span.tryCount');if(badge){badge.hidden=!n;badge.textContent=n||''}b.classList.toggle('hasFilter',!!n)};
function toolbar(id,k){
 const input=$(id),page=input.closest('.page');
 let wrap=input.parentElement;
 if(k==='debt'){wrap=document.createElement('div');input.before(wrap);wrap.append(input)}
 wrap.classList.add('tryRow');
 let f=wrap.querySelector('button')||(k!=='debt'&&page.querySelector('button.mobile-filter-btn'));
 if(!f){f=document.createElement('button');f.id='debtFilters';f.onclick=debtTools}
 const badge=f.querySelector('.mf-badge,.rem-filter-count')||document.createElement('span');
 if(!badge.id){badge.classList.add('tryCount');badge.hidden=true}
 f.classList.add('btn','bgh','tryAction');
 f.title='Фильтры';f.setAttribute('aria-label','Фильтры');
 f.innerHTML=funnel+'<span class="tryLabel">Фильтры</span>';f.append(badge);
 const v=document.createElement('button');v.className='btn bgh tryAction';v.innerHTML=cols+'<span class="tryLabel"></span>';viewButtons.push(v);
 if(k==='deals'||k==='people'){
  v.classList.add('mobile-filter-btn');
  page.querySelectorAll('.mobile-filter-btn,.vw-btn-pc').forEach(b=>{if(b!==f)b.remove()});
  v.onclick=()=>openView(k==='people'?'pcols':small.matches?'card':'cols');
 }else v.onclick=()=>adjust(k);
 wrap.append(f,v);
}
for(const [id,k] of [['dealFind','deals'],['peopleFind','people'],['remFind','rem'],['cashSearch','cash'],['debtSearch','debt']])toolbar(id,k);
function rename(){viewButtons.forEach(b=>{b.title=small.matches?'Вид карточки':'Колонки';b.setAttribute('aria-label',b.title);b.querySelector('span').textContent=b.title})}
small.addEventListener('change',rename);rename();
  const by=id=>document.getElementById(id);
  const el=(tag,cls)=>Object.assign(document.createElement(tag),{className:cls});
  function icon(name){
    const slot=document.createElement('template');slot.innerHTML=crmIcon(name,18);
    return slot.content.firstElementChild;
  }
  const compact=matchMedia('(max-width:768px)');
  const sections=['sellerSettings','partList','walletList','waSoon'];
  const tabs=[...document.querySelectorAll('.settings-jump button')];
  const cards=sections.map(id=>by(id).closest('.card'));
  const directoryLinks=el('nav','audit-links');
  directoryLinks.setAttribute('aria-label','Разделы справочников');
  tabs.forEach((tab,i)=>{
    const card=cards[i];
    if(!card.id)card.id='audit-section-'+i;
    tab.setAttribute('aria-controls',card.id);
    const link=el('button','audit-jump');link.type='button';
    link.append(tab.textContent,icon('right'));link.onclick=()=>directory(sections[i],true);
    directoryLinks.append(link)
  });
  cards[0].parentNode.append(directoryLinks);
  function directory(id,scroll=false){
    const index=sections.indexOf(id);
    if(index===-1)return;
    for(let i=0;i<tabs.length;i++){
      tabs[i].setAttribute('aria-pressed',String(index===i));
      cards[i].hidden=i!==index;
      directoryLinks.children[i].hidden=i===index
    }
    if(scroll){tabs[index].focus({preventScroll:true});tabs[index].parentElement.scrollIntoView({block:'start'})}
  }
  directory(sections[0]);
  const sec=[...document.querySelectorAll('.security-links button')];
  function security(i){
    sec.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
    by('staffCard').hidden=i===2;
    by('bkCard').hidden=i!==2;
  }
  sec.forEach((b,i)=>b.addEventListener('click',()=>security(i),true));

  const group=el('div','audit-base');
  by('nav-clients').after(group);
  const areas=['people','clients','reminders'];
  const glyphs=['base','doc','calendar'];
  areas.forEach((id,i)=>{
    const b=el('button','nb');b.type='button';b.dataset.area=id;
    b.append(icon(glyphs[i]),by('page-'+id).querySelector('h1').textContent);b.onclick=()=>goBase(id);group.append(b)
  });
  function page(p){
    if(p==='settings')directory(sections[0]);
    const active=p==='person'?'people':p==='client'?'clients':p;
    for(const b of group.children){
      const on=b.dataset.area===active;
      b.classList.toggle('on',on);b.setAttribute('aria-current',on?'page':'false')
    }
  }
  document.querySelectorAll('.tryRow').forEach(row=>{
    const lens=icon('search');lens.classList.add('audit-lens');row.prepend(lens);
    if(!row.querySelector('input').getAttribute('aria-label')&&!row.querySelector('label'))row.querySelector('input').setAttribute('aria-label',row.querySelector('input').placeholder)
  });
  function deal(){
    const root=by('cDetail'),feature=root.querySelector('.deal-overview'),actions=root.querySelector('.cd-acts');
    if(!feature||!actions)return;
    const pay=root.querySelector('.cd-pay'),badge=root.querySelector('.cd-meta .badge')||feature.querySelector('.badge');
    if(compact.matches){
      if(pay)feature.append(pay);
      if(badge)feature.prepend(badge)
    }else{
      if(pay)actions.prepend(pay);
      if(badge)root.querySelector('.cd-meta').append(badge)
    }
  }
  compact.addEventListener('change',deal);
  const note=by('mpNote').closest('.fgp');
  const fold=el('details','audit-note');
  const title=el('summary','');title.append(icon('view'),note.querySelector('label').textContent,icon('right'));
  note.before(fold);fold.append(title,note);
  new MutationObserver(()=>{if(!by('mPay').classList.contains('on'))fold.open=false}).observe(by('mPay'),{attributes:true,attributeFilter:['class']});
  const checks=by('cashChecks');
  const wrap=el('div','audit-checks');by('kPurchaseDebts').before(wrap);
  wrap.append(by('kPurchaseDebts'),checks);
  const toggle=el('details','audit-check');
  const sum=el('summary','');
  const result=el('span','audit-check-state');
  sum.append(icon('ok'),'Сверка и проверка',result,icon('down'));
  checks.before(toggle);toggle.append(sum,checks);
  function checkResult(){
    const labels=[by('reconBadge'),by('checkBadge')];
    const good=labels.every(v=>v.querySelector('.ba,.bd,.cg'))&&labels.every(v=>!v.querySelector('.bo,.cr,.by2'));
    const alert=labels.some(v=>v.querySelector('.bo,.cr,.by2'));
    if(alert)toggle.open=true;
    result.textContent=alert?'Проверить':good?'Всё в порядке':'';
    result.classList.toggle('cr',alert)
  }
  const watch=new MutationObserver(checkResult);
  for(const id of ['reconBadge','checkBadge'])watch.observe(by(id),{childList:true,subtree:true,characterData:true});
  checkResult();
  window.auditUI={page,directory,security,deal,acceptDebt,filtered:()=>!!(supplier||settled),filterCount};
})();
