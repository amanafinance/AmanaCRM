// Этот модуль загружают оба сайта. Он получает только выписку и не знает код клиента.
const css = `
.am-portal{
  --ac-ink:var(--ink,var(--text));--ac-muted:var(--ink-muted,var(--t2));
  --ac-panel:var(--surface-raised,var(--bg2));--ac-inset:var(--surface,var(--bg3));
  --ac-ok:var(--brand,var(--green));--ac-late:var(--danger,var(--red));--ac-partial:var(--warning,var(--yellow));
  --ac-line:var(--line,var(--brd));color:var(--ac-ink);font-size:14px;line-height:1.45;
  overflow-wrap:anywhere;font-variant-numeric:tabular-nums;container-type:inline-size
}
.am-portal .ac-name{font-weight:750;font-size:21px;line-height:1.25;margin:0 0 4px;letter-spacing:-.02em}
.am-portal .ac-sub{font-size:13px;font-weight:500;color:var(--ac-muted)}
.am-portal .ac-top{padding:17px 18px;background:var(--forest,var(--bg3));border-radius:18px;color:var(--on-night,var(--text));margin:16px 0 10px}
.am-portal .ac-top .ac-sub{color:inherit;opacity:.88}
.am-portal .ac-total{font-size:29px;font-weight:800;line-height:1.25;letter-spacing:-.025em;margin:4px 0 12px}
.am-portal .ac-counts{display:flex;flex-flow:row wrap;gap:6px 16px;border-top:1px solid currentColor;border-color:color-mix(in srgb,currentColor 17%,transparent);padding-top:10px;font-size:13px}
.am-portal .ac-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.am-portal .ac-stat,.am-portal .ac-deal,.am-portal .ac-empty{background:var(--ac-panel);border:1px solid var(--ac-line);border-radius:15px;box-shadow:var(--shadow-sm,none)}
.am-portal .ac-stat{padding:13px 15px}
.am-portal .ac-value{font-size:19px;letter-spacing:-.025em;font-weight:750;margin:4px 0}
.am-portal .ac-title{font-size:19px;font-weight:750;margin:22px 0 12px}
.am-portal .ac-deal{margin:0 0 10px}
.am-portal .ac-summary{padding:16px;display:grid;align-items:center;grid-template-columns:minmax(0,1fr) minmax(auto,max-content);gap:12px}
.am-portal button.ac-summary{width:100%;font:inherit;text-align:left;color:inherit;cursor:pointer;grid-template-columns:minmax(0,1fr) minmax(auto,max-content) 14px}
.am-portal .ac-summary:focus-visible,.am-portal .ac-back:focus-visible{outline:2px solid var(--ac-ok);outline-offset:2px}
.am-portal button.ac-summary:after,.am-portal .ac-back:before{content:'';display:block;width:8px;height:8px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(-45deg)}
.am-portal button.ac-summary:after{color:var(--ac-muted)}
.am-portal .ac-nav{padding:6px 0 10px}
.am-portal .ac-back{display:inline-flex;align-items:center;gap:10px;min-height:44px;font:inherit;font-weight:700;font-size:15px;cursor:pointer;color:var(--ac-ok);border:0;border-radius:12px;background:var(--ac-inset);padding:8px 14px}
.am-portal .ac-back:before{transform:rotate(135deg)}
.am-portal .ac-detail .ac-product{font-size:20px;line-height:1.3;margin-bottom:4px}
.am-portal .ac-product{font-size:16px;font-weight:700}
.am-portal .ac-amount{font-weight:750;font-size:16px;letter-spacing:-.02em}
.am-portal .ac-right{text-align:right;min-width:0}
.am-portal .ac-ok{color:var(--ac-ok)}
.am-portal .ac-late{color:var(--ac-late)}
.am-portal .ac-arrears{margin-top:4px;font-size:13px;font-weight:650}
.am-portal .ac-details{padding:0 16px 5px}
.am-portal .ac-figures{display:flex;flex-wrap:wrap;gap:10px 16px;background:var(--ac-inset);padding:12px;border-radius:11px}
.am-portal .ac-figure{flex:1 1 max-content;min-width:0}
.am-portal .ac-figure strong{display:block;font-size:15px;font-weight:700;margin-top:2px}
.am-portal .ac-heading{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:3px 8px;margin:18px 0 8px;font-size:16px;font-weight:700}
.am-portal .ac-progress{display:block;appearance:none;width:100%;height:4px;border:0;border-radius:4px;overflow:hidden;background:var(--ac-line);accent-color:var(--ac-ok)}
.am-portal .ac-progress::-webkit-progress-bar{background:var(--ac-line)}
.am-portal .ac-progress::-webkit-progress-value{background:var(--ac-ok)}
.am-portal .ac-progress::-moz-progress-bar{background:var(--ac-ok)}
.am-portal .ac-schedule{list-style:none;margin:0;padding:0}
.am-portal .ac-row{display:grid;align-items:center;grid-template-columns:1fr minmax(0,1.3fr) 1fr;gap:4px 10px;padding:13px 0}
.am-portal .ac-row+.ac-row{border-top:1px solid var(--ac-line)}
.am-portal .ac-date{font-weight:650;font-size:15px}
.am-portal .ac-row .ac-amount{grid-column:3;grid-row:1;text-align:right}
.am-portal .ac-status{justify-self:start;display:flex;align-items:center;gap:6px;max-width:100%;padding:4px 9px;border-radius:12px;font-size:13px;line-height:1.3;font-weight:650;color:var(--ac-muted);background:var(--ac-inset);background:color-mix(in srgb,currentColor 8%,var(--ac-panel))}
.am-portal .ac-status:before{content:'';flex:none;width:6px;height:6px;background:currentColor;border-radius:50%}
.am-portal .ac-status.ac-paid{color:var(--ac-ok)}
.am-portal .ac-status.ac-partial{color:var(--ac-partial)}
.am-portal .ac-status.ac-overdue{color:var(--ac-late)}
.am-portal .ac-split{grid-column:1/-1;margin-top:5px;padding:9px 12px}
.am-portal .ac-split .ac-figure:last-child{text-align:right}
.am-portal .ac-empty{padding:14px}
@container(max-width:540px){
  .am-portal .ac-row{grid-template-columns:minmax(0,1fr) minmax(auto,max-content);gap:4px 8px;align-items:baseline}
  .am-portal .ac-when{grid-row:1/3;align-self:start}
  .am-portal .ac-row .ac-amount{grid-column:2}
  .am-portal .ac-status{grid-column:2;justify-self:end}
}
@container(max-width:440px){
  .am-portal .ac-summary{grid-template-columns:minmax(0,1fr);gap:8px 10px;padding:13px}
  .am-portal button.ac-summary{grid-template-columns:minmax(0,1fr) 12px}
  .am-portal .ac-summary:after{grid-column:2;grid-row:1}
  .am-portal .ac-summary>.ac-right{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:4px 8px;grid-column:1/-1}
  .am-portal .ac-stat{padding:12px}
  .am-portal .ac-value{font-size:17px}
  .am-portal .ac-details{padding:0 13px 4px}
  .am-portal .ac-status{font-size:12px}
  .am-portal .ac-when .ac-sub{margin-top:3px}
}
@container(max-width:345px){
  .am-portal .ac-grid{grid-template-columns:minmax(0,1fr)}
  .am-portal .ac-stat{display:grid;grid-template-columns:1fr auto;column-gap:6px;align-items:center}
  .am-portal .ac-stat .ac-value{grid-area:1/2/3/3;max-width:145px;text-align:right}
  .am-portal .ac-row{grid-template-columns:minmax(92px,1fr) minmax(0,max-content)}
  .am-portal .ac-figures{gap:8px;padding:9px}
  .am-portal .ac-status{padding:4px 7px;gap:4px}
  .am-portal .ac-heading .ac-sub{font-size:12px}
}
`;

const fmt = new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
const rub = value => fmt.format(value) + ' ₽';
function el(tag,cls,...contents) {
  const node=document.createElement(tag);
  node.className=cls;
  node.append(...contents);
  return node;
}
const block = (cls,...parts) => el('div',cls,...parts);
const sub = text => block('ac-sub',text);
const figure = (label,value,cls='') => block('ac-figure',sub(label),el('strong',cls,rub(value)));
// Срок и статус уже рассчитаны сервером с учётом отсрочки и московской даты.
const statuses = {
  'оплачен':['Оплачен','ac-paid'],
  'скидка':['Погашен скидкой','ac-paid'],
  'частично_будущее':['Оплачен частично','ac-partial'],
  'частично':['Просрочен частично','ac-overdue'],
  'просрочен':['Просрочен','ac-overdue'],
  'ожидается':['Ожидается','']
};
function schedule(p) {
  const [label,tone]=statuses[p.status] || ['Статус уточняется',''];
  const when=block('ac-when',block('ac-date',p.date),sub('Платёж '+p.month));
  if(p.deferred) when.append(sub('С учётом отсрочки'));
  const item=el('li','ac-row',when,block('ac-amount',rub(p.amount)),block('ac-status '+tone,label));
  if(p.paid>0 && p.left>0){
    const late=p.status==='частично';
    item.append(block('ac-figures ac-split',figure('Внесено',p.paid),
      figure(late?'Просрочено':'Осталось',p.left,late?'ac-late':'')));
  }
  return item;
}
function details(d) {
  const terms=block('ac-figures',figure('Стоимость',d.price),figure('Первый взнос',d.prepay));
  if(d.discount) terms.append(figure('Скидка',d.discount));
  const closed=d.payments.filter(p=>p.left===0).length;
  const progress=el('progress','ac-progress');
  progress.max=d.months;
  progress.value=closed;
  progress.setAttribute('aria-label','Закрыто платежей');
  return block('ac-details',terms,
    block('ac-heading','График платежей',sub('Закрыто '+closed+' из '+d.months)),
    progress,el('ol','ac-schedule',...d.payments.map(schedule)));
}
function summary(d,open) {
  const info=block('',block('ac-product',d.product||'Рассрочка'),sub(d.contract?'Договор '+d.contract:'Договор'));
  if (d.unavailable) return block('ac-deal ac-empty',info,sub('Суммы уточняются. Обратитесь к продавцу.'));
  if(d.overdue) info.append(block('ac-arrears ac-late','Просрочено '+rub(d.overdue)));
  const right=block('ac-right',block(d.balance?'ac-sub':'ac-sub ac-ok',d.balance?'Остаток долга':'Завершена'),
    block('ac-amount',rub(d.balance)));
  if (!open) return block('ac-summary',info,right);
  const entry=el('button','ac-deal ac-summary',info,right);
  entry.type='button';
  entry.dataset.contract=d.contract;
  entry.addEventListener('click',()=>open(d));
  return entry;
}
function list(data,open) {
  const view=block('am-portal',block('ac-name',data.name||'Мой кабинет'),sub(data.number?'Клиент '+data.number:'Номер не присвоен'));
  const s=data.summary;
  if (s) {
    const next=s.next;
    view.append(block('ac-top',sub('Общий остаток долга'),block('ac-total',rub(s.balance)),
      block('ac-counts',block('','Активных '+s.active),block('','Завершённых '+s.completed))),
      block('ac-grid',block('ac-stat',sub('Ближайший платёж'),block('ac-value',next?rub(next.amount):'—'),
        sub(next?next.date:'Нет предстоящих платежей')),
      block('ac-stat',sub('Просрочка'),block('ac-value '+(s.overdue?'ac-late':'ac-ok'),rub(s.overdue)),
        sub(s.overdue?'Входит в остаток долга':'Нет просрочки'))));
  } else {
    view.append(block('ac-empty','Общий итог недоступен. По одной из рассрочек нужно уточнить данные.'));
  }
  view.append(block('ac-title','Мои рассрочки'));
  if (!data.deals.length) view.append(block('ac-empty','Пока нет оформленных рассрочек.'));
  const rank=d=>d.unavailable?1:d.overdue?0:d.balance?1:2;
  for (const d of [...data.deals].sort((a,b)=>rank(a)-rank(b))) view.append(summary(d,open));
  return view;
}
export function renderCabinet(mount,data,{scroller=window,browserBack=false}={}) {
  const style=el('style','',css);
  let selected=null, listTop=0, marker=null, last=null;
  const offset=()=>scroller===window ? window.scrollY : scroller.scrollTop;
  const scroll=top=>scroller.scrollTo({top,behavior:'instant'});
  function showList(focusDeal){
    selected=null;
    mount.replaceChildren(style,list(data,open));
    if(focusDeal){
      const button=[...mount.querySelectorAll('button.ac-deal')].find(e=>e.dataset.contract===focusDeal.contract);
      button?.focus({preventScroll:true});
      scroll(listTop);
    }
  }
  function showDetail(d){
    selected=d;
    const back=el('button','ac-back','Все рассрочки');
    back.type='button';
    back.addEventListener('click',backToList);
    const card=block('ac-deal ac-detail',summary(d),details(d));
    card.dataset.contract=d.contract;
    mount.replaceChildren(style,block('am-portal',block('ac-nav',back),card));
    back.focus({preventScroll:true});
    scroll(0);
  }
  function open(d){
    listTop=offset();
    if(browserBack){
      // В историю браузера попадает только случайная метка экрана.
      try {
        marker=crypto.randomUUID();
        history.pushState({amanaDetail:marker},'');
        last=d;
      } catch { marker=null; }
    }
    showDetail(d);
  }
  function backToList(){
    if(!selected)return false;
    if(marker && history.state?.amanaDetail===marker)history.back();
    else showList(selected);
    return true;
  }
  function navigate(event){
    if(marker && event.state?.amanaDetail===marker && last)showDetail(last);
    else if(selected)showList(selected);
  }
  if(browserBack)window.addEventListener('popstate',navigate);
  showList();
  return {
    backToList,
    update(next){
      data=next;
      // После обновления списка порядок договоров может измениться.
      const current=d=>d?.contract && data.deals.find(item=>item.contract===d.contract&&!item.unavailable);
      last=current(last);
      if(!selected)return showList();
      const refreshed=current(selected);
      if(!refreshed)return backToList();
      showDetail(refreshed);
    },
    destroy(){
      window.removeEventListener('popstate',navigate);
      mount.replaceChildren();
    }
  };
}
