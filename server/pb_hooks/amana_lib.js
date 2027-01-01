// Amana CRM: запись в базу одной транзакцией с проверками.
// Подключается из amana.pb.js через require — у каждого запроса свой экземпляр.
//
// Запрос POST /api/amana/commit:
//   { ops: [ {t:'set', c, id, d, merge?}, {t:'update', c, id, d}, {t:'delete', c, id}, {t:'counter', c:'settings', id, n} ],
//     checks: { expect: [{c, id, f?, v?, exists?}], wallets: {id: изменение}, deal: {id, seq} } }
// Особые значения внутри d: {$date: ISO} — дата, {$op:'now'} — время сервера, {$op:'inc', v} — прибавить,
//   {$op:'del'} — удалить поле, {$op:'union', v:[…]} / {$op:'remove', v:[…]} — добавить/убрать из списка.
// Ответ: { u, docs: [{c, id, data, u, del}], counters: {id: первый номер} } или ошибка { code, message }.

const COLS = { clients: 1, payments: 1, kassaOps: 1, wallets: 1, persons: 1, investors: 1, invOps: 1, invMonths: 1, settings: 1, journal: 1, trash: 1 };
const APPEND_ONLY = { journal: 1, trash: 1 };
const ID_RE = /^[A-Za-z0-9_-]{1,100}$/;
const MAX_OPS = 1000;

const r2 = (v) => Math.round(v * 100) / 100;
// 12345.5 → «12 345,5» (toLocaleString на сервере недоступен)
const money = (v) => { const n = r2(v), neg = n < 0, p = Math.abs(n).toFixed(2).replace(/\.?0+$/, '').split('.'); return (neg ? '-' : '') + p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + (p[1] ? ',' + p[1] : ''); };
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isOp = (v) => isPlain(v) && typeof v.$op === 'string';
const isDate = (v) => isPlain(v) && typeof v.$date === 'string' && Object.keys(v).length === 1;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Для расчёта оплаты важны номера и даты отсроченных платежей. Порядок полей JSON
// у пришедшей из браузера отсрочки и у той же отсрочки в базе может различаться.
function deferredDates(value) {
  return Object.keys(value || {}).sort().filter(k => value[k] && value[k].date).map(k => [k, value[k].date]);
}

// Правка и снятие отсрочки защищают также текст договорённости и дату
// её записи. Порядок свойств в JSON может меняться при чтении из базы.
function sameDefer(a,b) {
  if(a===b)return true;
  if(Array.isArray(a))return Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>sameDefer(v,b[i]));
  if(!isPlain(a)||!isPlain(b))return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.prototype.hasOwnProperty.call(b,k)&&sameDefer(a[k],b[k]));
}

function Fail(code, message, status) { this.code = code; this.message = message; this.status = status || 409; }

// Значение поля после применения особой операции
function applyOp(cur, op, nowIso) {
  switch (op.$op) {
    case 'now': return { $date: nowIso };
    case 'inc': { const base = typeof cur === 'number' ? cur : 0; return base + Number(op.v || 0); }
    case 'union': { const a = Array.isArray(cur) ? cur.slice() : []; (op.v || []).forEach((x) => { if (!a.some((y) => same(x, y))) a.push(x); }); return a; }
    case 'remove': { const a = Array.isArray(cur) ? cur : []; return a.filter((y) => !(op.v || []).some((x) => same(x, y))); }
    default: throw new Fail('bad', 'Неизвестная операция ' + op.$op, 400);
  }
}
// Значение без особых операций (для полей, которые записываются целиком)
function resolve(v, nowIso) {
  if (isOp(v)) { if (v.$op === 'del') return undefined; return applyOp(undefined, v, nowIso); }
  if (Array.isArray(v)) return v.map((x) => resolve(x, nowIso));
  if (isPlain(v) && !isDate(v)) { const o = {}; Object.keys(v).forEach((k) => { const r = resolve(v[k], nowIso); if (r !== undefined) o[k] = r; }); return o; }
  return v;
}
// set с merge: вложенные объекты сливаются
function mergeInto(cur, patch, nowIso) {
  const out = isPlain(cur) ? Object.assign({}, cur) : {};
  Object.keys(patch).forEach((k) => {
    const v = patch[k];
    if (isOp(v)) { if (v.$op === 'del') delete out[k]; else out[k] = applyOp(out[k], v, nowIso); }
    else if (isPlain(v) && !isDate(v)) out[k] = mergeInto(isPlain(out[k]) && !isDate(out[k]) ? out[k] : {}, v, nowIso);
    else out[k] = resolve(v, nowIso);
  });
  return out;
}
// update: поля верхнего уровня заменяются целиком (особые операции работают)
function updateInto(cur, patch, nowIso) {
  const out = Object.assign({}, cur);
  Object.keys(patch).forEach((k) => {
    const v = patch[k];
    if (isOp(v)) { if (v.$op === 'del') delete out[k]; else out[k] = applyOp(out[k], v, nowIso); }
    else { const r = resolve(v, nowIso); if (r === undefined) delete out[k]; else out[k] = r; }
  });
  return out;
}
const dateMs = (data) => { const v = data && data.date; if (isDate(v)) { const t = Date.parse(v.$date); return isNaN(t) ? 0 : t; } return 0; };

function commit(e, app) {
  const req = e.requestInfo().body || {};
  if(req.return!==undefined)return e.json(400,{code:'bad',message:'Такая операция не поддерживается'});
  // Корзину формирует сервер из исходной записи, а не из присланной браузером копии.
  const ops = (Array.isArray(req.ops) ? req.ops : []).filter(o=>o&&o.c!=='trash');
  const checks = Object.assign({},isPlain(req.checks)?req.checks:{});
  // Прежний сервер отклоняет этот маркер до записи: новая страница не сможет
  // записать деньги без подтверждения в короткое окно обновления сервера.
  checks.expect=(Array.isArray(checks.expect)?checks.expect:[]).filter(x=>!(x&&x.c==='__amana_write_v1'&&x.id==='protocol'));
  if (ops.length > MAX_OPS) return e.json(400, { code: 'bad', message: 'Слишком много изменений за раз' });
  const isAdmin = e.auth && e.auth.collection().name === '_superusers';
  if(!isAdmin&&ops.some(o=>o.c==='journal'))return e.json(403,{code:'denied',message:'Историю действий создаёт сервер'});
  const perms = isAdmin ? '*' : ((e.auth && e.auth.getString('perms')) || '');
  const now = Date.now(), nowIso = new Date(now).toISOString();
  let failure = null;
  let out = { u: now, docs: [], counters: {} };
  try {
    out=require(`${__hooks}/amana_requests.js`).run(app,e,req,'commit',tx=>{
      try { body(tx);return out; } catch (x) { if (x instanceof Fail) failure = x; throw x; }
    });
  } catch (err) {
    if (failure) return e.json(failure.status, { code: failure.code, message: failure.message });
    throw err;
  }
  return e.json(200, out);

  function body(tx) {
      // Открытая до отката вкладка не должна оформить отложенную карточку повторно.
      if (ops.some(o => o.c === 'clients' && o.d?.planRevision !== undefined)) {
        throw new Fail('plan_state', 'Предстоящие сделки сейчас недоступны. Обновите страницу.');
      }
      const cache = {}; // c/id -> {rec, data, exists, dirty, del}
      const load = (c, id) => {
        if (!COLS[c]) throw new Fail('bad', 'Неизвестный раздел ' + c, 400);
        if (typeof id !== 'string' || !ID_RE.test(id)) throw new Fail('bad', 'Недопустимый номер записи', 400);
        const k = c + '/' + id;
        if (!cache[k]) {
          let rec = null;
          try { rec = tx.findRecordById(c, id); } catch (err) { rec = null; }
          let data = null;
          if (rec) { try { data = JSON.parse(rec.getString('data') || 'null'); } catch (err) { data = null; } }
          cache[k] = { c, id, rec, data: isPlain(data) ? data : {}, orig: isPlain(data) ? data : {}, exists: !!rec, existed: !!rec, dirty: false, del: false };
        }
        return cache[k];
      };

      // 1. Проверки до записи
      (Array.isArray(checks.expect) ? checks.expect : []).forEach((x) => {
        if ((x.c === 'wallets' || x.c === 'kassaOps') && !has(perms, 'v_kassa')) throw new Fail('denied', 'Нет права на просмотр кассы', 403);
        if(['investors','invOps','invMonths'].includes(x.c)&&!has(perms,'v_inv'))throw new Fail('denied','Нет права на просмотр инвесторов',403);
        if(['journal','trash'].includes(x.c)&&!has(perms,'v_journal'))throw new Fail('denied','Нет права на историю',403);
        if(x.f==='cost'&&!has(perms,'v_cost'))throw new Fail('denied','Нет права на себестоимость',403);
        const s = load(x.c, x.id);
        if (x.exists !== undefined && s.exists !== !!x.exists) throw new Fail(x.exists ? 'missing' : 'exists', x.exists ? 'Запись не найдена' : 'exists');
        if (x.f !== undefined) {
          const cur = s.exists ? s.data[x.f] : undefined;
          let matches;
          if(x.c==='clients'&&x.f==='defer'){
            matches=checks.deal&&checks.deal.id===x.id
              ?same(deferredDates(cur),deferredDates(x.v))
              :sameDefer(cur??null,x.v??null);
          }else matches=same(cur===undefined?null:cur,x.v===undefined?null:x.v);
          if (!matches) throw new Fail('stale', 'Данные изменились на другом устройстве. Повторите.');
        }
      });
      if (has(perms, 'v_kassa') && isPlain(checks.wallets)) Object.keys(checks.wallets).forEach((id) => {
        const d = Number(checks.wallets[id]) || 0; if (d >= -0.004) return;
        const s = load('wallets', id); if (!s.exists) return;
        const b = r2(parseFloat(s.data.balance) || 0);
        if (r2(b + d) < -0.004) throw new Fail('short', 'Недостаточно средств: на счёте «' + (s.data.name || '') + '» ' + money(b) + '\u00a0₽, а нужно ' + money(-d) + '\u00a0₽. Счёт не может уйти в минус.');
      });
      let dealSeq = null;
      if (isPlain(checks.deal) && checks.deal.id) {
        if(!ops.some(o=>o.c==='payments'&&o.d&&o.d.clientId===checks.deal.id))throw new Fail('denied','Проверка договора нужна только для оплаты или скидки',403);
        const s = load('clients', checks.deal.id);
        const seq = s.exists ? (s.data.paySeq || 0) : 0;
        if (seq !== (checks.deal.seq || 0)) throw new Fail('stale', 'Договор изменился: только что на другом устройстве по нему провели оплату или скидку. Проверьте остаток и повторите.');
        dealSeq = { s, seq, paidCents: checks.deal.paidCents, discountCents: checks.deal.discountCents };
      }

      // 2. Изменения по порядку
      ops.forEach((op) => {
        if (!isPlain(op)) throw new Fail('bad', 'Неверная операция', 400);
        const s = load(op.c, op.id);
        const append = APPEND_ONLY[op.c] && !isAdmin;
        if (op.t === 'counter') {
          if (op.c !== 'settings' || !/^(pcounter|counter(-\d+)?)$/.test(op.id)) throw new Fail('bad', 'Неверный счётчик', 400);
          const n = Math.max(1, Math.floor(Number(op.n) || 1)), first = (s.exists ? (s.data.lastId || 0) : 0) + 1;
          s.data = Object.assign({}, s.data, { lastId: first + n - 1 }); s.exists = true; s.dirty = true; s.del = false;
          out.counters[op.id] = first;
          return;
        }
        if (op.t === 'delete') {
          if (append) throw new Fail('denied', 'Историю действий и корзину нельзя менять', 403);
          if (s.exists) { s.exists = false; s.del = true; s.dirty = true; s.data = {}; }
          return;
        }
        const d = isPlain(op.d) ? op.d : {};
        if (append && (s.exists || op.t !== 'set')) throw new Fail('denied', 'Историю действий и корзину нельзя менять', 403);
        if (op.t === 'set') s.data = op.merge ? mergeInto(s.exists ? s.data : {}, d, nowIso) : resolve(d, nowIso);
        else if (op.t === 'update') { if (!s.exists) throw new Fail('missing', 'Запись не найдена (' + op.c + ')', 404); s.data = updateInto(s.data, d, nowIso); }
        else throw new Fail('bad', 'Неверная операция ' + op.t, 400);
        s.exists = true; s.del = false; s.dirty = true;
      });
      if (dealSeq) { dealSeq.s.data = Object.assign({}, dealSeq.s.data, { paySeq: dealSeq.seq + 1 }); dealSeq.s.exists = true; dealSeq.s.dirty = true; }

      // 2a. Права сотрудника: что меняется → какое право нужно (владелец и администратор — без ограничений)
      if (perms !== '*') {
        if (req.mode === 'restore') { throw new Fail('denied', 'Восстановить всю базу может только владелец', 403); }
        else permsFor(ops, cache, perms).forEach((p) => { if (!has(perms, p)) throw new Fail('denied', 'Нет права: ' + (PERM_LABEL[p] || p), 403); });
        // без права видеть себестоимость её нельзя и изменить: остаётся прежней
        if (!has(perms, 'v_cost')) Object.keys(cache).forEach((k) => { const x = cache[k]; if (x.c === 'clients' && x.dirty && !x.del && x.existed && x.orig.cost !== undefined) x.data = Object.assign({}, x.data, { cost: x.orig.cost }); });
      }

      if (req.mode === 'reconcile' && perms !== '*') throw new Fail('denied','Нет права на сверку',403);
      if (req.mode !== 'restore') {
        validateReceipts(tx, cache, load, dealSeq, now);
        require(`${__hooks}/amana_finance.js`).validate({tx,cache,load,Fail,now,mode:req.mode});
      }

      // 3. Правило счетов: остаток не уходит в минус (пополнить счёт, который уже в минусе, можно)
      Object.keys(cache).forEach((k) => {
        const s = cache[k]; if (s.c !== 'wallets' || !s.dirty || s.del) return;
        const nb = Number(s.data.balance || 0), ob = s.existed ? Number((s.rec && JSON.parse(s.rec.getString('data') || '{}').balance) || 0) : 0;
        if (nb < -0.004 && (!s.existed || nb < ob)) throw new Fail('short', 'Недостаточно средств: счёт «' + (s.data.name || '') + '» не может уйти в минус.');
      });

      const changes=Object.values(cache).filter(s=>s.dirty&&s.c!=='journal'&&s.c!=='trash');
      if(changes.length){
        const actor=e.auth ? (e.auth.email()||e.auth.id) : 'сервер';
        changes.filter(s=>s.del&&s.existed).forEach(s=>{
          const trash=new Record(tx.findCollectionByNameOrId('trash'));
          trash.set('data',{coll:s.c,docId:s.id,data:s.orig,deletedAt:{$date:nowIso},deletedBy:actor});trash.set('u',now);trash.set('d',now);tx.save(trash);
        });
        const journal=new Record(tx.findCollectionByNameOrId('journal'));
        const summary=require(`${__hooks}/amana_journal.js`).describe(changes,load,req.mode);
        const businessTime=new Date(now+10800000).toISOString();
        journal.set('data',{
          ...summary,
          changes:changes.map(s=>({collection:s.c,id:s.id,action:s.del?'delete':s.existed?'update':'create'})),
          user:actor,userId:e.auth&&e.auth.id,date:{$date:nowIso},
          dateStr:businessTime.slice(0,10).split('-').reverse().join('.'),time:businessTime.slice(11,16)
        });
        journal.set('u',now);journal.set('d',now);tx.save(journal);
      }

      // 4. Сохранение
      Object.keys(cache).forEach((k) => {
        const s = cache[k]; if (!s.dirty) return;
        if (s.del) {
          if (s.rec) tx.delete(s.rec);
          const coll = tx.findCollectionByNameOrId('deleted'), t = new Record(coll);
          t.set('id', $security.randomStringWithAlphabet(20, 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'));
          t.set('data', { c: s.c, id: s.id }); t.set('u', now); t.set('d', 0);
          tx.save(t);
          if ((s.c === 'wallets' || s.c === 'kassaOps') && !has(perms, 'v_kassa')) return;
          out.docs.push({ c: s.c, id: s.id, del: true, u: now });
          return;
        }
        let rec = s.rec;
        if (!rec) { rec = new Record(tx.findCollectionByNameOrId(s.c)); rec.set('id', s.id); }
        if (s.c === 'kassaOps' && req.mode !== 'restore') {
          // Не сдвигать старые строки при редактировании, даже если нет журнала.
          const stamp = s.existed ? s.orig.cashRecordedAt : now;
          if (stamp) s.data.cashRecordedAt = stamp;
          else delete s.data.cashRecordedAt;
        }
        rec.set('data', s.data); rec.set('u', now); rec.set('d', dateMs(s.data));
        tx.save(rec);
        if ((s.c === 'wallets' || s.c === 'kassaOps') && !has(perms, 'v_kassa')) return;
        if (['investors','invOps','invMonths'].includes(s.c) && !has(perms,'v_inv')) return;
        out.docs.push({ c: s.c, id: s.id, data: s.c === 'clients' && !has(perms, 'v_cost') ? stripCost(s.data) : s.data, u: now });
      });
  }
}

// Денежные суммы сравниваются в копейках. Источник долга — записи внутри той же транзакции.
function validateReceipts(tx, cache, load, dealSeq, now) {
  const cents = value => Math.round(Number(value) * 100);
  const bad = message => { throw new Fail('bad', message, 400); };
  const changedStates = Object.values(cache).filter(s => s.dirty);
  const walletDelta = new Map(), newReceipts = new Set();
  const byDeal = new Map(), latestClosed = () => {
    const rows = tx.findRecordsByFilter('invMonths', '', '-id', 1, 0);
    return rows.length ? rows[0].id : '';
  };
  let closed;
  const businessDay = ms => new Date(ms + 3 * 3600000).toISOString().slice(0, 10);
  function checkDate(p, deal) {
    const ms = dateMs(p);
    if (!ms) bad('У платежа отсутствует дата');
    const day = businessDay(ms);
    if (closed === undefined) closed = latestClosed();
    if (day.slice(0, 7) <= closed) bad('Этот месяц уже закрыт у инвесторов');
    if (day > businessDay(now)) bad('Дата оплаты не может быть в будущем');
    const start = String(deal.date || '').replace(/^(\d\d)\.(\d\d)\.(\d{4})$/, '$3-$2-$1');
    if (start && day < start) bad('Дата оплаты раньше даты договора');
  }
  for (const s of changedStates) {
    if (s.c !== 'payments') continue;
    const p = s.exists ? s.data : s.orig;
    if (!['prepay','payment','discount'].includes(p.type)) bad('Неизвестный вид платежа');
    if (s.existed && s.exists && (p.type !== s.orig.type || p.clientId !== s.orig.clientId)) bad('Нельзя перенести платёж на другой договор или изменить его вид');
    if (p.type === 'prepay') continue;
    if (s.existed && s.exists) {
      if (!only(changed(s.orig, p), ['contractId','note','comment','commentDate'])) bad('Для изменения платежа отмените его и проведите заново');
      continue;
    }
    const deal = load('clients', p.clientId);
    if (!s.exists) {
      if (closed === undefined) closed = latestClosed();
      if (closed && dateMs(p) && businessDay(dateMs(p)).slice(0,7) <= closed) bad('Этот месяц уже закрыт у инвесторов');
    } else {
      if (!deal.existed || !deal.exists) bad('Договор не найден');
      if (!Number.isFinite(p.amount) || p.amount <= 0 || !Number.isSafeInteger(cents(p.amount)) || r2(p.amount) !== p.amount) bad('Проверьте сумму платежа');
      checkDate(p, deal.orig);
      byDeal.set(p.clientId, (byDeal.get(p.clientId) || 0) + cents(p.amount));
    }
    if (p.type !== 'payment') continue;
    if (!s.exists && !p.kassaOpId) continue; // старые платежи без кассовой проводки
    const movement = load('kassaOps', p.kassaOpId);
    if (!s.exists && !movement.existed) continue;
    const entry = s.exists ? movement.data : movement.orig;
    if (!movement.dirty || movement.exists !== s.exists || movement.existed !== s.existed ||
        entry.type !== 'payment_in' || entry.refId !== p.clientId || entry.paymentId !== s.id ||
        entry.wallet !== p.wallet || cents(entry.amount) !== cents(p.amount) ||
        (s.exists && (entry.auto !== true || entry.refType !== 'client' || dateMs(entry) !== dateMs(p)))) bad('Оплата и операция кассы должны совпадать');
    newReceipts.add(movement.id);
    walletDelta.set(p.wallet, (walletDelta.get(p.wallet) || 0) + (s.exists ? 1 : -1) * cents(p.amount));
  }
  for (const s of changedStates) {
    if (s.c === 'kassaOps' && (s.orig.type === 'payment_in' || s.data.type === 'payment_in') && !newReceipts.has(s.id)) {
      if (!s.existed || !s.exists || !only(changed(s.orig, s.data), ['contractId','desc','clientName','walletName'])) bad('Изменение кассовой операции должно соответствовать платежу');
    }
    if (byDeal.size && s.c === 'wallets' && !walletDelta.has(s.id)) bad('Платёж содержит постороннее изменение счёта');
    if (byDeal.size && s.c === 'kassaOps' && !newReceipts.has(s.id)) bad('Платёж содержит постороннюю операцию кассы');
    if (s.c === 'clients' && s.exists && (!s.existed || s.data.cost !== s.orig.cost || s.data.prepay !== s.orig.prepay) &&
        Number(s.data.prepay) > 0 && !(Number(s.data.prepay) < Number(s.data.cost))) bad('Предоплата должна быть ниже себестоимости');
  }
  for (const [id, delta] of walletDelta) {
    const wallet = load('wallets', id);
    if (!wallet.existed || !wallet.exists || !wallet.dirty || !only(changed(wallet.orig, wallet.data), ['balance']) ||
        !Number.isFinite(wallet.data.balance) || cents(wallet.data.balance) - cents(wallet.orig.balance || 0) !== delta) bad('Изменение остатка счёта не совпадает с оплатой');
  }
  for (const [id, amount] of byDeal) {
    const deal = load('clients', id);
    const previous = tx.findRecordsByFilter('payments', 'data.clientId = {:id}', '', 0, 0, { id });
    let paid = 0, discount = 0;
    for (const record of previous) {
      const p = JSON.parse(record.getString('data'));
      if (p.type === 'payment') paid += cents(p.amount);
      if (p.type === 'discount') discount += cents(p.amount);
    }
    // Удаление платежа или скидки тоже меняет разбивку, даже если номер оплаты не изменился.
    if (dealSeq && dealSeq.s === deal &&
        ((dealSeq.paidCents !== undefined && dealSeq.paidCents !== paid) ||
         (dealSeq.discountCents !== undefined && dealSeq.discountCents !== discount))) {
      throw new Fail('stale', 'Платежи изменились. Проверьте новый расчёт.');
    }
    const left = cents(deal.orig.price) - cents(deal.orig.prepay || 0) - paid - discount;
    if (!Number.isSafeInteger(left) || amount > left) bad('Сумма больше остатка долга');
    if (!dealSeq || dealSeq.s !== deal) {
      deal.data = Object.assign({}, deal.data, {paySeq: (deal.orig.paySeq || 0) + 1});
      deal.dirty = true;
    }
  }
}

// ---------- Права сотрудников ----------
// users.perms: "*" — владелец (всё), иначе ",право,право," . Названия — как в CRM (Настройки → Сотрудники).
const PERM_LABEL = {
  v_fin: 'дашборд и «Обзор»', v_kassa: 'касса и остатки счетов', v_inv: 'инвесторы', v_cost: 'себестоимость и наценка', v_journal: 'история действий',
  deal_new: 'создавать договоры', deal_edit: 'редактировать договоры', deal_arch: 'архив договоров', deal_del: 'удалять договоры', people: 'клиенты (карточки)',
  pay: 'принимать оплату', disc: 'делать скидку', pay_cancel: 'отменять оплату и скидку', kassa_ops: 'операции кассы', purchase: 'закупка товара',
  inv_ops: 'операции инвесторов', settings: 'настройки', backup: 'скачать копию', restore: 'восстановить из копии', staff: 'сотрудники и права',
};
const PERMS = Object.keys(PERM_LABEL);
const has = (perms, p) => perms === '*' || String(perms || '').indexOf(',' + p + ',') >= 0;
const normPerms = (v) => { if (v === '*') return '*'; const a = (Array.isArray(v) ? v : String(v || '').split(',')).map((x) => String(x).trim()).filter((x) => PERMS.indexOf(x) >= 0); return a.length ? ',' + a.filter((x, i) => a.indexOf(x) === i).join(',') + ',' : ''; };
const stripCost = (d) => { if (!isPlain(d)) return d; const o = Object.assign({}, d); delete o.cost; return o; };
const changed = (a, b) => { a = a || {}; b = b || {}; const ks = {}; Object.keys(a).forEach((k) => { ks[k] = 1; }); Object.keys(b).forEach((k) => { ks[k] = 1; }); return Object.keys(ks).filter((k) => !same(a[k], b[k])); };
const only = (keys, allowed) => keys.every((k) => allowed.indexOf(k) >= 0);
// Какие права нужны для этой транзакции: по тому, что и как меняется
function permsFor(ops, cache, perms) {
  const need = {}, touched = {};
  ops.forEach((o) => { touched[o.c] = 1; });
  const createsDeal = new Set(ops.filter(o=>o.c==='clients'&&cache['clients/'+o.id]&&!cache['clients/'+o.id].existed).map(o=>o.id));
  ops.forEach((o) => {
    const s = cache[o.c + '/' + o.id]; if (!s) return;
    const del = o.t === 'delete', isNew = !s.existed, rec = del ? s.orig : s.data, K = changed(s.orig, s.data).filter((k) => k !== 'paySeq');
    const want = (p) => { need[p] = 1; };
    switch (o.c) {
      case 'journal': case 'trash': return; // только дописываются (проверено выше)
      case 'settings':
        if (o.id === 'meta') { if (s.existed) want('restore'); return; } // метку базы меняет только восстановление из копии
        if (o.id==='ui') return;
        if (o.id==='pcounter') {if(!has(perms,'settings'))want('people');return;}
        if (/^counter(-\d+)?$/.test(o.id)) {if(!has(perms,'settings')&&!has(perms,'deal_del'))want('deal_new');return;}
        return want('settings');
      case 'persons': return want('people');
      case 'investors': case 'invOps': case 'invMonths': return want('inv_ops');
      case 'payments':
        if (del) return want('pay_cancel');
        if (isNew) return want(rec.type === 'payment' ? 'pay' : rec.type === 'discount' ? 'disc' : createsDeal.has(rec.clientId) ? 'deal_new' : 'deal_edit');
        if (only(K, ['note', 'comment', 'commentDate'])) return want('pay');
        if (only(K, ['contractId'])) return want('settings');
        return want('deal_edit');
      case 'clients':
        if (del) return want('deal_del');
        if (isNew) return want('deal_new');
        if (!K.length || only(K, ['comment', 'commentDate'])) return;
        if (only(K, ['archived', 'archivedAt'])) return want('deal_arch');
        if (only(K, ['contractId', 'oldContractId'])) return want('settings');
        return want('deal_edit');
      case 'wallets':
        if (del || isNew) return want('settings');
        if (only(K, ['balance'])) { if (!touched.kassaOps) want('kassa_ops'); return; }
        return want('settings');
      case 'kassaOps':
        if (['inv_in','inv_out','inv_pay'].includes(rec.type)) return want('inv_ops');
        if (rec.type === 'purchase') return want('purchase');
        if (['payment_in','prepay_in'].includes(rec.type) && rec.refType === 'client' && rec.auto && touched.payments) return; // право даёт связанный платёж
        return want('kassa_ops');
    }
  });
  return Object.keys(need);
}

// ---------- Сотрудники (Настройки → Сотрудники; нужно право staff) ----------
const myPerms = (e) => (e.auth && e.auth.collection().name === '_superusers') ? '*' : ((e.auth && e.auth.getString('perms')) || '');
const staffView = (r) => ({ id: r.id, email: r.email(), name: r.getString('name'), perms: r.getString('perms'), disabled: r.getBool('disabled'), created: r.getString('created') });
function staffGuard(e) { if (!has(myPerms(e), 'staff')) { e.json(403, { code: 'denied', message: 'Нет права: ' + PERM_LABEL.staff }); return false; } return true; }
function staffList(e, app) {
  if (!staffGuard(e)) return;
  const devs = {};
  for(const d of app.findAllRecords('devices')){
    const u=d.getString('user');
    (devs[u]=devs[u]||[]).push({key:d.getString('key'),name:d.getString('name'),last:d.getInt('last'),kind:d.getString('eventKind')||'legacy'});
  }
  const list = app.findAllRecords('users').map(staffView).sort((a, b) => (a.created < b.created ? -1 : 1))
    .map((u) => Object.assign(u, { devices: (devs[u.id] || []).sort((a, b) => b.last - a.last).slice(0,5) }));
  return e.json(200, { list, me: e.auth.id, perms: PERMS.map((k) => ({ k, label: PERM_LABEL[k] })) });
}
function staffSave(e, app) {
  if (!staffGuard(e)) return;
  const b = e.requestInfo().body || {}, mine = myPerms(e), id = e.request.pathValue('id');
  const requests=require(`${__hooks}/amana_requests.js`),kind='staff-save:'+(id||'new');
  const cached=requests.previous(app,e,requests.ticket(e,b,kind));if(cached)return e.json(200,cached.value);
  const bad = (m) => e.json(400, { code: 'bad', message: m });
  let perms = b.perms !== undefined ? normPerms(b.perms) : undefined;
  if (perms === '*' && mine !== '*') return e.json(403, { code: 'denied', message: 'Права владельца может выдать только владелец' });
  let r;
  if (id) {
    try { r = app.findRecordById('users', id); } catch (x) { return e.json(404, { code: 'missing', message: 'Сотрудник не найден' }); }
    const self = e.auth && r.id === e.auth.id;
    if (self && (b.disabled === true || (perms !== undefined && !has(perms, 'staff')))) return bad('Себе нельзя отключить вход или убрать право «сотрудники и права»');
    if (r.getString('perms') === '*' && mine !== '*') return e.json(403, { code: 'denied', message: 'Менять владельца может только владелец' });
  } else {
    const email = String(b.email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad('Проверьте email');
    if (!b.password) return bad('Укажите пароль');
    r = new Record(app.findCollectionByNameOrId('users'));
    r.set('email', email); r.set('verified', true); r.set('emailVisibility', false);
    if (perms === undefined) perms = '';
  }
  if (b.password) { if (String(b.password).length < 8) return bad('Пароль — не меньше 8 символов'); r.setPassword(String(b.password)); r.refreshTokenKey(); }
  if (b.name !== undefined) r.set('name', String(b.name).slice(0, 100));
  if (perms !== undefined) r.set('perms', perms);
  if (b.disabled !== undefined) { r.set('disabled', !!b.disabled); if (b.disabled) r.refreshTokenKey(); }
  if (b.logoutAll && id) r.refreshTokenKey(); // все входы этого сотрудника перестают действовать
  let result;try { result=requests.run(app,e,b,kind,tx=>{tx.save(r);require(`${__hooks}/amana_audit.js`).audit(tx,e,id?'Изменены права или вход сотрудника':'Создан сотрудник');return staffView(r);}); } catch (x) { if(x.status)throw x;return bad(/email/i.test(String(x)) ? 'Этот email уже занят' : 'Не сохранилось: ' + String(x).slice(0, 200)); }
  return e.json(200, result);
}
function staffDelete(e, app) {
  if (!staffGuard(e)) return;
  const id = e.request.pathValue('id'),b=e.requestInfo().body||{},requests=require(`${__hooks}/amana_requests.js`),kind='staff-delete:'+id;
  const cached=requests.previous(app,e,requests.ticket(e,b,kind));if(cached)return e.json(200,cached.value);
  if (e.auth && id === e.auth.id) return e.json(400, { code: 'bad', message: 'Себя удалить нельзя' });
  let r; try { r = app.findRecordById('users', id); } catch (x) { return e.json(404, { code: 'missing', message: 'Сотрудник не найден' }); }
  if (r.getString('perms') === '*' && myPerms(e) !== '*') return e.json(403, { code: 'denied', message: 'Удалить владельца может только владелец' });
  const result=requests.run(app,e,b,kind,tx=>{tx.delete(r);tx.findRecordsByFilter('devices','user = {:u}','',0,0,{u:id}).forEach(d=>tx.delete(d));require(`${__hooks}/amana_audit.js`).audit(tx,e,'Удалён сотрудник');return{ok:true};});
  return e.json(200, result);
}
// Себестоимость не уходит к тем, кому её видеть нельзя (списки, карточки, realtime)
function enrichClient(e) {
  const a = e.requestInfo && e.requestInfo.auth;
  if (a && a.collection().name === 'users' && !has(a.getString('perms'), 'v_cost')) {
    let d = null; try { d = JSON.parse(e.record.getString('data') || 'null'); } catch (x) { d = null; }
    if (isPlain(d)) e.record.set('data', e.record.collection().name==='trash'&&d.coll==='clients'?{...d,data:stripCost(d.data)}:stripCost(d));
  }
}


// ---------- История успешных входов без продлений сессии ----------
function devName(ua, app) {
  ua = String(ua || '');
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'Устройство';
  const br = /YaBrowser/.test(ua) ? 'Яндекс Браузер' : /Edg[A]?\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /CriOS|Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'браузер';
  return os + ' · ' + (app ? 'приложение на экране «Домой»' : br);
}
function noteDevice(e, app) {
  if(String(e.authMethod)!=='password')return;
  const rec = e.record; if (!rec || rec.collection().name !== 'users') return;
  // заголовки запроса: имена в нижнем регистре, «-» → «_» (так их отдаёт requestInfo)
  const hs = (e.requestInfo().headers) || {}, h = (n) => String(hs[n] || ''), ua = h('user_agent').slice(0, 1000);
  let key = h('x_amana_device').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);
  if (!key) { let x = 0; for (let i = 0; i < ua.length; i++) x = (x * 31 + ua.charCodeAt(i)) | 0; key = 'ua' + (x >>> 0).toString(36); }
  const isApp = h('x_amana_app') === '1';
  app.runInTransaction(tx=>{
    const recent=tx.findRecordsByFilter('devices','user = {:u}','-last,-id',0,0,{u:rec.id});
    const seen=recent.some(d=>d.getString('key')===key);
    const d=new Record(tx.findCollectionByNameOrId('devices'));
    d.set('user',rec.id);d.set('key',key);d.set('name',devName(ua,isApp));
    d.set('eventKind',seen?'known':'new');
    d.set('last',Math.max(Date.now(),recent.length?recent[0].getInt('last')+1:0));
    tx.save(d);
    for(const old of recent.slice(4))tx.delete(old);
  });
}

module.exports = { commit, Fail, staffList, staffSave, staffDelete, enrichClient, noteDevice, devName, has, PERMS };
