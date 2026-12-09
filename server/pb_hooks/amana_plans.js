// Карточка становится оформленной в той же транзакции, что и новый договор.
function validate({cache, load, Fail, nowIso, canSeeCost}) {
  const fail = (message) => { throw new Fail('plan_state', message); };
  const time = {$date: nowIso};
  const text = (value, limit, required) => {
    if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) {
      throw new Fail('bad', 'Проверьте поля предстоящей сделки.', 400);
    }
    return value.trim();
  };
  const amount = (value) => {
    if (!Number.isFinite(value) || value < 0 || !Number.isSafeInteger(Math.round(value * 100))) {
      throw new Fail('bad', 'Укажите действительную сумму.', 400);
    }
    return Math.round(value * 100) / 100;
  };
  for (const plan of Object.values(cache).filter(s => s.c === 'dealPlans' && s.dirty)) {
    if (plan.del) fail('Предстоящую сделку можно отменить в списке.');
    if (plan.existed && plan.orig.status !== 'planned') fail('Карточка уже оформлена или отменена.');
    const revision = (plan.orig.revision || 0) + 1;
    const d = plan.data;
    if (d.status === 'cancelled' && plan.existed) {
      plan.data = {...plan.orig, status:'cancelled', revision, updatedAt:time};
      continue;
    }
    if (d.status !== 'planned') fail('Проверьте статус предстоящей сделки.');
    const date = text(d.plannedDate, 10, false);
    const parsedDate = new Date(date + 'T00:00:00Z');
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0,10) !== date)) {
      throw new Fail('bad', 'Укажите действительную дату оформления.', 400);
    }
    if (!Number.isInteger(d.months) || d.months < 0 || d.months > 120) {
      throw new Fail('bad', 'Укажите срок от 1 до 120 месяцев.', 400);
    }
    const price = amount(d.price), prepay = amount(d.plannedPrepay);
    if (price > 0 && prepay >= price) throw new Fail('bad', 'Первый взнос должен быть меньше цены.', 400);
    const cost = canSeeCost ? amount(d.cost) : (plan.orig.cost || 0);
    if (canSeeCost && cost > 0 && price > 0 && cost >= price) throw new Fail('bad', 'Себестоимость должна быть меньше цены.', 400);
    plan.data = {
      name:text(d.name, 200, true), product:text(d.product, 300, true),
      price, plannedPrepay:prepay, months:d.months, plannedDate:date, note:text(d.note, 2000, false),
      partner:text(d.partner, 300, false), cost, status:'planned', revision, createdAt:plan.orig.createdAt || time, updatedAt:time
    };
  }
  for (const deal of Object.values(cache).filter(s => s.c === 'clients' && s.dirty && !s.del)) {
    if (deal.existed) {
      if (deal.data.sourcePlanId !== deal.orig.sourcePlanId || deal.data.planRevision !== undefined) {
        fail('Историю оформления договора изменить нельзя.');
      }
      continue;
    }
    const planId = deal.data.sourcePlanId;
    if (planId === undefined && deal.data.planRevision === undefined) continue;
    const plan = load('dealPlans', planId);
    if (plan.orig.status === 'converted' && plan.orig.dealId === deal.id && deal.data.planRevision === undefined) {
      continue; // восстановление того же договора из корзины
    }
    if (!plan.existed || plan.dirty || plan.orig.status !== 'planned') fail('Карточка уже оформлена, отменена или недоступна.');
    if (deal.data.planRevision !== plan.orig.revision) fail('Карточка изменена. Откройте её заново и проверьте условия.');
    delete deal.data.planRevision;
    plan.data = {...plan.orig, status:'converted', dealId:deal.id, contractId:deal.data.contractId, revision:plan.orig.revision + 1, updatedAt:time};
    plan.dirty = true;
  }
}
module.exports = {validate};
