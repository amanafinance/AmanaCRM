// Сайт не получает токен сотрудника, документы базы или доступ к поиску клиентов.
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const deny = e => e.json(403, {error:'access'});
const clean = v => typeof v === 'string' ? v.trim() : '';
function contractNo(value) {
  const s = clean(value).replace(/^№\s*/, '').replace(/[–‑—]/g, '-');
  // Год обязателен. После 9999 счётчик сделок продолжает расти.
  return /^\d{2}-(?!0000$)(?:\d{4}|[1-9]\d{4,11})$/.test(s) ? s : '';
}
function phone(value) {
  const s = String(value || '').trim().replace(/[\s()-]/g, '');
  const match = /^(?:\+?7|8)?(\d{10})$/.exec(s);
  return match ? '7' + match[1] : '';
}
function noCache(e) {
  const h = e.response.header();
  h.set('Cache-Control', 'private, no-store');
  h.set('Vary', 'Origin');
  h.set('X-Content-Type-Options', 'nosniff');
}
function limited(app, ip) {
  // Атомарный счётчик на минуту. Число ключей ограничено, IP не хранится.
  const key = 'cabinet:' + $security.sha256(ip).slice(0, 4);
  const minute = Math.floor(Date.now()/60000);
  let blocked = false;
  app.store().setFunc(key, old => {
    const n = Math.floor(old / 100) === minute ? old % 100 : 0;
    blocked = n >= 20;
    return minute * 100 + Math.min(n + 1, 20);
  });
  return blocked;
}
function one(app, collection, where, args) {
  return app.findRecordsByFilter(collection, where, '', 1, 0, args)[0];
}
function doc(app, collection, id) {
  const r = one(app, collection, 'id = {:id}', {id});
  return r ? JSON.parse(r.getString('data')) : null;
}
function identity(app, id) {
  const c = doc(app, 'clients', id);
  if (!c || c.archived) return null;
  // Если есть связь с карточкой, старые телефоны из копии договора не подходят.
  const p = c.clientPid ? doc(app, 'persons', c.clientPid) : c;
  if (!p || p.archived || !Array.isArray(p.phones)) return null;
  const primary = p.phones.find(v => phone(v));
  const mobile = phone(primary);
  const contract = contractNo(String(c.contractId || ''));
  if (!mobile || !contract) return null;
  const meta = doc(app, 'settings', 'meta');
  const binding = $security.sha256(JSON.stringify([
    id, c.createdAt && c.createdAt.$date, c.clientPid, mobile, contract, meta && meta.epoch
  ]));
  return {c, mobile, primary:String(primary), contract, binding};
}

// Управление из меню сделки. Одновременно действует один код. В базе только его хеш.
function access(e, app) {
  noCache(e);
  if (e.auth.collection().name !== '_superusers' && e.auth.getString('perms') !== '*') return deny(e);
  const {id, action, version} = e.requestInfo().body || {};
  if (!/^[\w-]{1,100}$/.test(clean(id)) || !['status','issue','revoke'].includes(action)) {
    return e.json(400, {error:'request'});
  }
  let result;
  app.runInTransaction(tx => {
    const current = one(tx,'cabinetAccess','deal = {:id}',{id});
    const owner = identity(tx, id);
    const valid = !!(current && owner && current.getString('binding') === owner.binding);
    const state = {active:valid, version:current ? current.id : '', phone:owner ? owner.primary : '',
      contract:owner ? owner.contract : ''};
    if (action === 'status') { result = state; return; }
    if (state.version !== version || (action === 'issue' && !owner)) return;
    if (current) tx.delete(current);
    if (action === 'issue') {
      const code = $security.randomStringWithAlphabet(16, alphabet);
      const record = new Record(tx.findCollectionByNameOrId('cabinetAccess'));
      record.set('deal', id);
      record.set('digest', $security.sha256(code));
      record.set('binding', owner.binding);
      tx.save(record);
      result = {...state, active:true, version:record.id, code:code.match(/.{4}/g).join('-')};
    } else {
      result = {...state, active:false, version:''};
      if (!current) return;
    }
    const type = action === 'issue' ? 'Выдан код кабинета' : 'Доступ к кабинету закрыт';
    require(`${__hooks}/amana_audit.js`).audit(tx, e, type, owner ? 'Договор №' + owner.contract : type);
  });
  return result ? e.json(200, result) : e.json(409, {error:'stale'});
}

const money = v => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
function isoDate(raw) {
  const s = clean(raw).replace(/^(\d\d)\.(\d\d)\.(\d{4})$/, '$3-$2-$1');
  if (!/^\d{4}-\d\d-\d\d$/.test(s) || !isFinite(Date.parse(s)) ||
      new Date(s).toISOString().slice(0,10) !== s) throw new Error('Некорректная дата графика');
  return s;
}
function statement(app, id, owner) {
  const {c, contract} = owner;
  const today = new Date(Date.now() + 10800000).toISOString().slice(0, 10);
  const entries = app.findRecordsByFilter('payments', 'data.clientId = {:id}', '', 0, 0, {id})
    .map(r => JSON.parse(r.getString('data'))).filter(p => p.clientId === id);
  if (!(+c.months >= 1 && +c.months <= 120 && Number.isInteger(+c.months))) return null;
  const stats = require(`${__hooks}/amana_model.js`).installments(
    c, entries, new Date(today), s => new Date(isoDate(s)), money);
  let overdue = 0, outstanding = 0;
  const payments = stats.schedule.map(p => {
    const month = p.month, amount = money(p.size), paid = money(p.paid);
    const left = money(amount - paid);
    const original = isoDate(p.date);
    const defer = c.defer && c.defer[month];
    const due = defer && defer.date ? isoDate(defer.date) : original;
    const late = due < today && left > 0;
    outstanding += left;
    if (late) overdue += left;
    const status = p.discounted ? 'скидка' : left === 0 ? 'оплачен'
      : paid > 0 ? (late ? 'частично' : 'частично_будущее')
      : late ? 'просрочен' : 'ожидается';
    return {month, date:due.split('-').reverse().join('.'), deferred:due !== original,
      amount, paid:p.discounted ? 0 : paid, left, status};
  });
  // Не выдаём покупателю противоречивый график из старых или повреждённых записей.
  if (stats.overpaid || money(outstanding) !== money(stats.balance)) return null;
  return {contract, product:clean(c.product), price:money(c.price), prepay:money(c.prepay || 0),
    months:payments.length, received:money(stats.received), discount:money(stats.totalDiscount),
    balance:money(stats.balance), overdue:money(overdue), payments};
}

function read(e, app) {
  noCache(e);
  const origin = e.request.header.get('Origin');
  if (!['https://amanafinance.ru','https://www.amanafinance.ru'].includes(origin)) return deny(e);
  e.response.header().set('Access-Control-Allow-Origin',origin);
  if (limited(app, e.realIP())) return e.json(429, {error:'limit'});
  if (!/^application\/json(?:;|$)/i.test(e.request.header.get('Content-Type'))) return deny(e);
  const body = e.requestInfo().body || {};
  const code = clean(body.code).toUpperCase().replace(/[\s-]/g, '');
  const mobile = phone(clean(body.phone)), contract = contractNo(body.contract);
  if (!mobile || !contract || !/^[A-HJ-NP-Z2-9]{16}$/.test(code)) return deny(e);
  let answer;
  try {
    const digest = $security.sha256(code);
    // Проверяем право и читаем актуальные оплаты на одном снимке базы.
    app.runInTransaction(tx => {
      const access = one(tx,'cabinetAccess','digest = {:digest}',{digest});
      if (!access) return;
      const id = access.getString('deal');
      const owner = identity(tx, id);
      if (!owner || owner.mobile !== mobile || owner.contract !== contract ||
          !$security.equal(owner.binding, access.getString('binding'))) return;
      answer = statement(tx, id, owner);
    });
  } catch (_) {
    return e.json(503, {error:'unavailable'});
  }
  if (answer === undefined) return deny(e);
  return answer ? e.json(200, answer) : e.json(503, {error:'unavailable'});
}
module.exports = {read, access};
