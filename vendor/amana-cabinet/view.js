// Этот модуль загружают оба сайта. Он получает только выписку и не знает код клиента.
const css = `
.am-portal{--ac-ink:var(--ink,var(--text));--ac-muted:var(--ink-muted,var(--t2));--ac-panel:var(--surface-raised,var(--bg2));--ac-ok:var(--brand,var(--green));--ac-late:var(--danger,var(--red));--ac-line:var(--line,var(--brd));color:var(--ac-ink);font-size:14px;line-height:1.45;overflow-wrap:anywhere;font-variant-numeric:tabular-nums;container-type:inline-size}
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
.am-portal .ac-summary{cursor:pointer;list-style:none;padding:15px;display:grid;align-items:center;grid-template-columns:minmax(0,1fr) auto 14px;gap:12px;border-radius:inherit}
.am-portal .ac-summary:focus-visible{outline:2px solid var(--ac-ok);outline-offset:2px}
.am-portal .ac-summary::-webkit-details-marker{display:none}
.am-portal .ac-summary:after{content:'';display:block;width:8px;height:8px;border:solid var(--ac-muted);border-width:0 1.8px 1.8px 0;transform:rotate(45deg);margin:0 0 4px}
.am-portal details[open]>.ac-summary:after{transform:rotate(225deg);margin:4px 0 0}
.am-portal .ac-product{font-size:16px;font-weight:700}
.am-portal .ac-amount{font-weight:750;font-size:16px}
.am-portal .ac-right{text-align:right;min-width:0}
.am-portal .ac-ok{color:var(--ac-ok)}
.am-portal .ac-late{color:var(--ac-late)}
.am-portal .ac-details{padding:0 15px 15px}
.am-portal .ac-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid var(--ac-line);line-height:1.4}
.am-portal .ac-row>div{min-width:0}
.am-portal .ac-row .ac-number{font-weight:650;text-align:right;min-width:37%}
.am-portal .ac-heading{margin:14px 0 9px;font-size:16px;font-weight:700}
.am-portal .ac-empty{padding:14px}
@container(max-width:440px){
  .am-portal .ac-summary{grid-template-columns:minmax(0,1fr) 12px;gap:8px 10px;padding:13px}
  .am-portal .ac-summary:after{grid-column:2;grid-row:1}
  .am-portal .ac-summary>.ac-right{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:4px 8px;grid-column:1/-1}
  .am-portal .ac-stat{padding:12px}
  .am-portal .ac-value{font-size:17px}
  .am-portal .ac-details{padding:0 13px 12px}
  .am-portal .ac-row .ac-sub{font-size:12px}
}
@container(max-width:345px){
  .am-portal .ac-grid{grid-template-columns:minmax(0,1fr)}
  .am-portal .ac-stat{display:grid;grid-template-columns:1fr auto;column-gap:6px;align-items:center}
  .am-portal .ac-stat .ac-value{grid-area:1/2/3/3;max-width:145px;text-align:right}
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
const row = (name,value) => block('ac-row',sub(name),block('ac-number',value));
const heading = text => block('ac-heading',text);
function schedule(p) {
  const left=block('',block('',p.date),sub('Платёж '+p.month));
  if (p.deferred) left.append(sub('С учётом отсрочки'));
  const paid = !p.left, late = ['просрочен','частично'].includes(p.status);
  const msg = p.status==='скидка' ? 'Погашен скидкой' : paid ? 'Оплачен'
    : late ? 'Просрочено '+rub(p.left) : p.paid ? 'Осталось '+rub(p.left) : 'Ожидается';
  const right=block('ac-right',block('ac-amount',rub(p.amount)));
  if (!paid && p.paid) right.append(sub('Внесено '+rub(p.paid)));
  right.append(block('ac-sub'+(paid?' ac-ok':late?' ac-late':''),msg));
  return block('ac-row',left,right);
}
function details(d) {
  const card=block('ac-details',
    row('Стоимость',rub(d.price)),row('Первый взнос',rub(d.prepay)),
    row('Внесено с первым взносом',rub(d.received)));
  if (d.discount) card.append(row('Скидка',rub(d.discount)));
  if (d.overdue) card.append(row('Просрочка',block('ac-late',rub(d.overdue))));
  const closed=d.payments.filter(p=>p.left===0).length;
  card.append(row('Закрыто платежей',closed+' из '+d.months),
    heading('График платежей'),...d.payments.map(schedule),heading('История платежей'));
  const labels={payment:'Оплата',prepay:'Первый взнос',discount:'Скидка'};
  if (!d.history.length) card.append(sub('В истории пока нет операций.'));
  for (const p of d.history) {
    card.append(block('ac-row',block('',block('',labels[p.type]),sub(p.date||'Дата не указана')),block('ac-number',rub(p.amount))));
  }
  return card;
}
function deal(d,opened) {
  const info=block('',block('ac-product',d.product||'Рассрочка'),sub(d.contract?'Договор '+d.contract:'Договор'));
  if (d.unavailable) return block('ac-deal ac-empty',info,sub('Суммы уточняются. Обратитесь к продавцу.'));
  const status=d.overdue?'Есть просрочка':d.balance?'Остаток долга':'Завершена';
  const right=block('ac-right',block('ac-sub'+(d.overdue?' ac-late':d.balance?'':' ac-ok'),status),
    block('ac-amount',rub(d.balance)));
  const entry=el('details','ac-deal',el('summary','ac-summary',info,right));
  entry.dataset.contract=d.contract;
  // Не строим длинные графики для свёрнутых карточек.
  function expand() {
    if (entry.open && entry.childElementCount===1) entry.append(details(d));
  }
  entry.addEventListener('toggle',expand);
  if (d.contract && opened.has(d.contract)) { entry.open=true; expand(); }
  return entry;
}
export function renderCabinet(mount,data) {
  const opened=new Set([...mount.querySelectorAll('details[open]')].map(e=>e.dataset.contract));
  const style=el('style','',css);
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
  for (const d of [...data.deals].sort((a,b)=>rank(a)-rank(b))) view.append(deal(d,opened));
  mount.replaceChildren(style,view);
}
