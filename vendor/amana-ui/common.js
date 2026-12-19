// Показываем только текст. Разметку для действий добавляют сами формы.
function uxRow(label,value,tone=''){
  return `<div class="ux-row"><span>${esc(String(label))}</span><b class="${tone}">${esc(String(value))}</b></div>`;
}
function uxOptions(select,items,first){
  const keep=select.value;
  select.replaceChildren(...(first?[new Option(first,'')]:[]),...items.map(([id,label])=>new Option(label,id)));
  if([...select.options].some(o=>o.value===keep))select.value=keep;
}
// Сравнение не меняет ни исходный номер, ни его отображение.
function phoneMatches(phones,query){
  const text=String(query||'').trim();
  if(!/^[+\d() .-]+$/.test(text))return false;
  function canonical(value){
    const digits=String(value).replace(/\D/g,'');
    return digits.length===11&&digits[0]==='8'&&!String(value).trim().startsWith('+')?'7'+digits.slice(1):digits;
  }
  const q=canonical(text);
  return !!q&&(phones||[]).some(v=>{
    const full=canonical(v);
    if(q.length>=11||text.startsWith('+')&&q.length>=10)return full===q;
    return full.includes(q)||String(v).replace(/\D/g,'').includes(q);
  });
}
function customerPhones(c){
  const p=pMaps().byId.get(c.clientPid);
  return [...(c.phones||[]),...(p?.phones||[])].filter(Boolean);
}
function verifyRanges(area,{focus=true}={}){
  if(!area)return true;
  area.querySelectorAll('.bounds-issue').forEach(e=>e.clearIssue());
  const ranges=area.id==='cashFilters'?[area]:[...area.querySelectorAll('.mf-dates,.mf-range,.fdo-row,.ux-dates')];
  if(area.id==='fdo_body'&&area.querySelector('#fdi_df'))ranges.push(area);
  for(const el of ranges){
    const [a,b]=el.querySelectorAll(el.id==='fdo_body'?'input[type=date]':'input');
    if(!a||!b)continue;
    a.removeAttribute('aria-invalid');b.removeAttribute('aria-invalid');
    if(!a.value||!b.value)continue;
    const value=e=>e.type==='date'?e.value:parseNum(e.value);
    if(value(a)<=value(b))continue;
    const warn=document.createElement('div');warn.className='bounds-issue field-error';warn.role='alert';
    warn.textContent=a.type==='date'?'Дата начала позже даты окончания. ':'Значение «от» больше значения «до». ';
    const swap=document.createElement('button');swap.type='button';swap.className='btn bgh bsm';swap.textContent='Поменять местами';
    swap.onclick=()=>{
      [a.value,b.value]=[b.value,a.value];clear();
      a.dispatchEvent(new Event('input',{bubbles:true}));a.dispatchEvent(new Event('change',{bubbles:true}));a.focus();
    };
    function clear(){warn.remove();[a,b].forEach(i=>{i.removeAttribute('aria-invalid');i.removeEventListener('input',clear);});}
    warn.clearIssue=clear;
    warn.append(swap);if(el===area)el.append(warn);else el.after(warn);
    [a,b].forEach(i=>{i.setAttribute('aria-invalid','true');i.addEventListener('input',clear);});
    const details=a.closest('details');if(details)details.open=true;
    if(focus){a.focus();warn.scrollIntoView({block:'nearest'});}
    return false;
  }
  return true;
}
