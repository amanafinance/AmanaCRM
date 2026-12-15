// Доступ привязан к записи persons. Сходство имён и телефонов не связывает сделки.
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const deny = e => e.json(403, {error:'access'});
const clean = v => typeof v === 'string' ? v.trim() : '';
function customerNo(value) {
  const match = /^(?:[KК]-?)?(\d{5,18})$/i.exec(clean(value).replace(/\s/g,'').replace(/[–‑—]/g,'-'));
  return match && /[1-9]/.test(match[1]) ? 'К-' + match[1] : '';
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
function primary(p) {
  return Array.isArray(p.phones) ? String(p.phones.find(v=>phone(v)) || '') : '';
}
function identity(app, id) {
  const p = doc(app,'persons',id);
  if (!p || p.archived) return null;
  const number = customerNo(p.no), originalPhone = primary(p), mobile = phone(originalPhone);
  const meta = doc(app,'settings','meta');
  const binding = $security.sha256(JSON.stringify([id, number, mobile, p.createdAt && p.createdAt.$date, meta && meta.epoch]));
  return {id,number,mobile,originalPhone,binding,name:clean(p.name)};
}
function invalidateChangedProfile(app,record) {
  const old = JSON.parse(record.original().getString('data') || '{}');
  const p = JSON.parse(record.getString('data') || '{}');
  if (phone(primary(old)) === phone(primary(p)) && customerNo(old.no) === customerNo(p.no) && !p.archived) return;
  const access = one(app,'cabinetProfiles','person = {:id}',{id:record.id});
  if (access) app.delete(access);
}

// Ключ создаётся при первой выдаче внутри транзакции. Хранится в закрытом
// каталоге PocketBase, вне публичных файлов, базы данных и выгрузок CRM.
function encryptionKey(app,create) {
  const path = app.dataDir() + '/amana-cabinet.key';
  if (create && !$os.readDir(app.dataDir()).some(file => file.name() === 'amana-cabinet.key')) {
    $os.writeFile(path,$security.randomString(32),384); // 0600
  }
  return toString($os.readFile(path));
}
const formatted = code => code.match(/.{4}/g).join('-');
function access(e, app) {
  noCache(e);
  if (e.auth.collection().name !== '_superusers' && e.auth.getString('perms') !== '*') return deny(e);
  const {personId:id, action, version} = e.requestInfo().body || {};
  if (!/^[\w-]{1,100}$/.test(clean(id)) || !['status','preview','issue','copy','revoke'].includes(action)) {
    return e.json(400, {error:'request'});
  }
  let result;
  app.runInTransaction(tx => {
    const owner = identity(tx,id);
    if (!owner) return;
    if (action === 'preview') {
      result = portfolio(tx,owner);
      return;
    }
    const current = one(tx,'cabinetProfiles','person = {:id}',{id});
    const valid = !!(current && current.getString('binding') === owner.binding);
    const state = {active:valid,version:current ? current.id : '',number:owner.number,phone:owner.originalPhone};
    if (action === 'status') { result = state; return; }
    if (state.version !== version) return;
    const audit = type => require(`${__hooks}/amana_audit.js`).audit(tx,e,type,'Клиент '+owner.number);
    if (action === 'copy') {
      if (!valid) return;
      const code = toString($security.decrypt(current.getString('sealed'),encryptionKey(tx,false)));
      if (!$security.equal(current.getString('digest'),$security.sha256(code))) return;
      audit('Получен код кабинета');
      result = {...state,code:formatted(code)};
      return;
    }
    if (action === 'issue' && (!owner.mobile || !owner.number)) return;
    if (current) tx.delete(current);
    if (action === 'issue') {
      const code = $security.randomStringWithAlphabet(16, alphabet);
      const record = new Record(tx.findCollectionByNameOrId('cabinetProfiles'));
      record.set('person', id);
      record.set('digest', $security.sha256(code));
      record.set('binding', owner.binding);
      record.set('sealed', $security.encrypt(code,encryptionKey(tx,true)));
      tx.save(record);
      result = {...state,active:true,version:record.id,code:formatted(code)};
      audit(valid ? 'Сменён код кабинета' : 'Выдан код кабинета');
    } else {
      result = {...state,active:false,version:''};
      if (current) audit('Доступ к кабинету закрыт');
    }
  });
  return result ? e.json(200,result) : e.json(409,{error:'stale'});
}

const money = v => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const displayDate = iso => iso.split('-').reverse().join('.');
function isoDate(raw) {
  const s = clean(raw).replace(/^(\d\d)\.(\d\d)\.(\d{4})$/, '$3-$2-$1');
  if (!/^\d{4}-\d\d-\d\d$/.test(s) || !isFinite(Date.parse(s)) ||
      new Date(s).toISOString().slice(0,10) !== s) return '';
  return s;
}
function paymentDate(entry) {
  const ms = Date.parse(entry.date && entry.date.$date);
  if (Number.isFinite(ms)) return new Date(ms + 10800000).toISOString().slice(0,10);
  return entry.dateStr ? isoDate(entry.dateStr) : '';
}
function statement(c,entries,today) {
  const contract = clean(c.contractId);
  const card = {contract:/^\d{2}-(?:\d{4}|[1-9]\d{4,})$/.test(contract) ? contract : '',product:clean(c.product)};
  const invalid = {...card,unavailable:true};
  if (!(+c.months >= 1 && +c.months <= 120 && Number.isInteger(+c.months) && +c.price > 0)) return invalid;
  const stats = require(`${__hooks}/amana_model.js`).installments(
    c, entries, new Date(today), s => new Date(isoDate(s)), money);
  let overdue = 0, outstanding = 0;
  const payments = stats.schedule.map(p => {
    const month = p.month, amount = money(p.size), paid = money(p.paid);
    const left = money(amount - paid);
    const original = isoDate(p.date);
    const defer = c.defer && c.defer[month];
    const due = defer && defer.date ? isoDate(defer.date) : original;
    if (!original || !due || !Number.isFinite(left) || left < 0 || paid < 0) return null;
    const late = due < today && left > 0;
    outstanding += left;
    if (late) overdue += left;
    const status = p.discounted ? 'скидка' : left === 0 ? 'оплачен'
      : paid > 0 ? (late ? 'частично' : 'частично_будущее')
      : late ? 'просрочен' : 'ожидается';
    return {month,date:displayDate(due),deferred:due !== original,
      amount,paid:p.discounted ? 0 : paid,left,status};
  });
  if (payments.includes(null) || stats.overpaid || money(outstanding) !== money(stats.balance)) return invalid;
  // Только дата, вид и сумма. Никаких касс, комментариев или данных сотрудника.
  const history = entries.filter(p => ['payment','prepay','discount'].includes(p.type))
    .map(p => ({date:paymentDate(p),type:p.type,amount:money(p.amount)}))
    .sort((a,b) => b.date.localeCompare(a.date));
  for (const p of history) p.date = displayDate(p.date);
  return {...card,price:money(c.price),prepay:money(c.prepay || 0),months:payments.length,
    received:money(stats.received),discount:money(stats.totalDiscount),balance:money(stats.balance),
    overdue:money(overdue),payments,history};
}
function portfolio(app,owner) {
  const today = new Date(Date.now()+10800000).toISOString().slice(0,10);
  const records = app.findRecordsByFilter('clients','data.clientPid = {:id}','-d,-id',0,0,{id:owner.id});
  // Одна выборка оплат на профиль. Поручительства и однофамильцы исключены.
  const rows = arrayOf(new DynamicModel({data:''}));
  app.db().newQuery(`
    SELECT p.data AS data FROM payments p
    JOIN clients c ON c.id = json_extract(p.data,'$.clientId')
    WHERE json_extract(c.data,'$.clientPid') = {:id}
  `).bind({id:owner.id}).all(rows);
  const byDeal = new Map();
  for (const row of rows) {
    const p = JSON.parse(row.data);
    if (!byDeal.has(p.clientId)) byDeal.set(p.clientId,[]);
    byDeal.get(p.clientId).push(p);
  }
  const deals = [];
  for (const record of records) {
    const c = JSON.parse(record.getString('data'));
    if (c.clientPid !== owner.id) continue;
    deals.push(statement(c,byDeal.get(record.id) || [],today));
  }
  let active=0, balance=0, overdue=0, nextDay='', nextAmount=0;
  for (const d of deals) {
    if (d.unavailable) return {number:owner.number,name:owner.name,deals,summary:null};
    if (d.balance > 0) active++;
    balance += d.balance;
    overdue += d.overdue;
    for (const p of d.payments) {
      if (p.left <= 0) continue;
      const due = isoDate(p.date);
      if (due < today) continue;
      if (!nextDay || due < nextDay) { nextDay = due; nextAmount=0; }
      if (due === nextDay) nextAmount += p.left;
    }
  }
  const summary = {active,completed:deals.length-active,balance:money(balance),overdue:money(overdue),
    next:nextDay ? {date:displayDate(nextDay),amount:money(nextAmount)} : null};
  return {number:owner.number,name:owner.name,deals,summary};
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
  const mobile = phone(clean(body.phone)), number = customerNo(body.number);
  if (!mobile || !number || !/^[A-HJ-NP-Z2-9]{16}$/.test(code)) return deny(e);
  let answer;
  try {
    const digest = $security.sha256(code);
    app.runInTransaction(tx => {
      const access = one(tx,'cabinetProfiles','digest = {:digest}',{digest});
      if (!access) return;
      const owner = identity(tx,access.getString('person'));
      if (!owner || owner.mobile !== mobile || owner.number !== number ||
          !$security.equal(owner.binding, access.getString('binding'))) return;
      answer = portfolio(tx,owner);
    });
  } catch (_) {
    return e.json(503,{error:'unavailable'});
  }
  return answer ? e.json(200,answer) : deny(e);
}
module.exports = {read,access,invalidateChangedProfile};
