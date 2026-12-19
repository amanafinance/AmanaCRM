const journalFieldNames={date_q:'Дата',date_from:'С',date_to:'По',type:'Действие',desc:'Поиск'};
function showJournalChoices(){
  const target=field('journalChoices');
  target.replaceChildren();
  if(document.activeElement!==field('journalQuery'))field('journalQuery').value=S.JF.desc;
  for(const [key,name] of Object.entries(journalFieldNames)){
    const value=S.JF[key];
    if(!value)continue;
    const label=name+' '+(key==='date_from'||key==='date_to'?fmtD(value):value);
    const chip=document.createElement('button');
    chip.type='button';chip.className='btn bgh bsm';
    chip.textContent=label+' ×';
    chip.setAttribute('aria-label','Снять условие «'+label+'»');
    chip.onclick=()=>clearJournalChoice(key);
    target.append(chip);
  }
  if(target.childElementCount){
    const reset=document.createElement('button');
    reset.className='btn bgh bsm';reset.textContent='Сбросить всё';
    reset.onclick=()=>clearJournalChoice();
    target.append(reset);
  }
}
function searchJournalText(){
  const q=field('journalQuery').value.trim();
  if(q===S.JF.desc)return;
  S.JF.desc=q;loadJournal();
}
function clearJournalChoice(key){
  if(key)S.JF[key]='';else for(const k of Object.keys(journalFieldNames))S.JF[k]='';
  field('journalQuery').value=S.JF.desc;
  loadJournal();
}
function openJournalFilters(){
  field('jfShort').value=S.JF.date_q;
  field('jfText').value=S.JF.desc;
  field('jfStart').value=S.JF.date_from;
  field('jfEnd').value=S.JF.date_to;
  openM('mJournal');
  loadJournalChoices();
}
function loadJournalChoices(){
  return populateJournalTypes(field('jfType'),field('jfApply'),field('jfRetry'));
}
function applyJournalFilters(){
  if(field('jfApply').disabled||!verifyRanges(field('mJournal')))return;
  S.JF={type:field('jfType').value,desc:field('jfText').value.trim(),date_q:field('jfShort').value.trim(),
    date_from:field('jfStart').value,date_to:field('jfEnd').value};
  closeM('mJournal');
  loadJournal();
}
function journalRecords(visible){
  const deals=new Map(S.clients.map(c=>[c.id,c]));
  const payments=new Map(S.payments.map(p=>[p.id,p.clientId]));
  const cash=new Map(S.kassaOps.filter(o=>o.refType==='client').map(o=>[o.id,o.refId]));
  return visible.map((j,index)=>{
    const touched=Array.isArray(j.changes)?j.changes:[];
    const linked=new Set(touched.map(x=>x.collection==='clients'?x.id:x.collection==='payments'?
      payments.get(x.id):x.collection==='kassaOps'?cash.get(x.id):null).filter(Boolean));
    const id=j.deal?.id||(linked.size===1?[...linked][0]:null);
    const deleted=j.deal?.removed||touched.some(x=>x.collection==='clients'&&x.id===id&&x.action==='delete');
    const c=!deleted&&id&&deals.get(id);
    const info=j.deal||c;
    const caption=id?'<div class="j-deal">'+esc([info?.name,info?.date,'ID '+id].filter(Boolean).join(' · '))+'</div>':'';
    const details=(Array.isArray(j.details)?j.details:[]).filter(Boolean);
    const more=details.length?'<details class="j-change"><summary>Подробности</summary>'+
      details.map(text=>'<div>'+esc(text)+'</div>').join('')+'</details>':'';
    const link=c?'<button type="button" class="btn bgh bsm" data-index="'+index+'" data-deal="'+esc(id)+'" onclick="journalOpenDeal(this)">Открыть договор '+esc(c.contractId||'')+'</button>':'';
    return '<div class="j-entry">'+esc(j.description||'')+caption+
      (j.user?'<div class="j-user">'+esc(j.user)+'</div>':'')+more+link+'</div>';
  });
}
// При возврате сохраняем уже загруженные страницы, а не только первую сотню.
let journalReturn=null;
function journalOpenDeal(button){
  const id=button.dataset.deal,index=Number(button.dataset.index);
  if(!S.clients.some(x=>x.id===id)){
    renderJournal();toast('Этого договора больше нет в базе.','ter');return;
  }
  journalReturn={index,entryId:_jd[index]?.entryId,query:JSON.stringify(S.JF),offset:button.getBoundingClientRect().top,
    expanded:button.closest('.j-entry').querySelector('details')?.open};
  openC(id);
}
function resumeJournal(){
  const anchor=journalReturn;
  journalReturn=null;
  if(!anchor||!restoringRoute||!can('v_journal')||anchor.query!==JSON.stringify(S.JF)||!_jd[anchor.index]||
    _jd[anchor.index].entryId!==anchor.entryId)return false;
  renderJournal();
  const link=[...field('jList').querySelectorAll('[data-index="'+anchor.index+'"]')].find(x=>x.getClientRects().length);
  if(link){
    const details=link.closest('.j-entry').querySelector('details');
    if(details&&anchor.expanded)details.open=true;
    requestAnimationFrame(()=>{
      if(!pageOn('journal')||!link.isConnected)return;
      window.scrollBy(0,link.getBoundingClientRect().top-anchor.offset);
      link.focus({preventScroll:true});
    });
  }
  return true;
}
