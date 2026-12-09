import assert from 'node:assert/strict';
import {authToken, check, device, login, noErrors, PB_URL, pbAdmin, reseed} from '../lib.mjs';

const stats = page => page.evaluate(() => ({
  deals:S.clients.length, payments:S.payments.length, cash:S.kassaOps.length,
  balances:S.wallets.map(wallet => wallet.balance), total:S.clients.reduce((sum,deal) => sum+deal.price,0),
}));
const first = page => page.locator('#planResults :is(.plan-table tr,.plan-card)').filter({hasText:'Тестовый ноутбук'}).filter({visible:true});
async function openPlans(page) {
  await page.evaluate(() => goBase('clients'));
  await page.locator('#planDealTab').click();
  await page.waitForFunction(() => dealPlansLoaded);
}
async function createPlan(page, product, amounts = {}) {
  await page.getByRole('button',{name:'+ Предстоящая сделка',exact:true}).click();
  const values = {planName:'Клиент 3', planProduct:product, planPrice:'96000', planPrepay:'24000',
    planTerm:'6', planDate:'12.12.2026', planComment:'Уточнить цвет', ...amounts};
  for (const [field, value] of Object.entries(values)) await page.locator('#'+field).fill(value);
  await page.getByRole('button',{name:'Сохранить карточку', exact:true}).click();
  await page.waitForFunction(product => dealPlans.some(plan => plan.product===product),product,{timeout:10000});
}

export default async function() {
  await reseed();
  const wide = await device({vp:{width:1250,height:900}});
  const phone = await device({mobile:true,vp:{width:320,height:820}});
  const {p} = wide;
  await Promise.all([login(p),login(phone.p)]);
  const old = await stats(p);
  await Promise.all([openPlans(p),openPlans(phone.p)]);
  await createPlan(p,'Тестовый ноутбук');
  await phone.p.waitForFunction(() => dealPlans.length===1,null,{timeout:10000});
  assert.deepEqual(await stats(p),old);
  check('карточка появляется на втором устройстве без договора, платежа и изменения остатков',await first(phone.p).isVisible());
  check('мобильная вкладка умещается на ширине 320 пикселей', !(await phone.p.evaluate(() => document.documentElement.scrollWidth>innerWidth+1)));
  await phone.p.locator('#planSearch').fill('другой товар');
  check('поиск скрывает карточку, если товар не совпадает',await phone.p.getByText('По этому запросу ничего не найдено.').isVisible());
  await phone.p.locator('#planSearch').clear();

  // Оба устройства открывают одну карточку до того, как любое из них сохранит договор.
  for (const page of [p,phone.p]) {
    await first(page).getByRole('button',{name:'Оформить сделку',exact:true}).click();
    assert.equal(await page.locator('#f_name').inputValue(),'Клиент 3');
    assert.equal(await page.locator('#f_product').inputValue(),'Тестовый ноутбук');
    assert.equal(await page.locator('#f_prepay').inputValue(),'');
    assert.match(await page.locator('#planPrepayHint').innerText(),/24\s000/);
    await page.locator('#f_cost').fill('73000');
    await page.locator('#f_prepay').fill('24000');
    await page.evaluate(() => {calcSched();schedWarn();});
  }
  await Promise.all([p.locator('#mCBtn').click(),phone.p.locator('#mCBtn').click()]);
  await p.waitForFunction(() => dealPlans[0]?.status==='converted',null,{timeout:15000});
  await Promise.all([p,phone.p].map(page => page.waitForFunction(() => !window.DB.writeState().writing)));
  const current = await stats(p);
  const contract = await p.evaluate(() => S.clients.find(deal => deal.product==='Тестовый ноутбук'));
  check('одновременное оформление создало один договор, один платёж и одну кассовую запись',
    current.deals===old.deals+1 && current.payments===old.payments+1 && current.cash===old.cash+1 &&
    current.total===old.total+96000 && current.balances.reduce((a,b)=>a+b,0)-old.balances.reduce((a,b)=>a+b,0)===24000 &&
    !!contract.sourcePlanId && contract.planRevision===undefined,current);
  const winner = await p.locator('#mClient').isVisible() ? phone.p : p;
  check('карточка из истории ведёт к созданному договору',await winner.evaluate(() => {
    togglePlanHistory();
    return [...document.querySelectorAll('#planResults button')].some(button => button.textContent.startsWith('Договор №'));
  }));
  await winner.evaluate(() => togglePlanHistory());

  await createPlan(winner,'Тестовая мебель');
  const currentPlan = winner.locator('#planResults :is(.plan-card,.plan-table tr)').filter({hasText:'Тестовая мебель'}).filter({visible:true});
  await currentPlan.getByRole('button',{name:'Изменить',exact:true}).click();
  await winner.getByRole('button',{name:'Отменить сделку',exact:true}).click();
  await winner.locator('#confirmLayer').getByRole('button',{name:'Отменить сделку',exact:true}).click();
  await winner.waitForFunction(() => dealPlans.some(plan => plan.product==='Тестовая мебель'&&plan.status==='cancelled'));
  assert.deepEqual(await stats(winner),current);
  const backup = await winner.evaluate(async () => {
    const B = await window.DB.bkDump();
    const included = Object.keys(B.collections.dealPlans).length;
    delete B.collections.dealPlans; delete B.counts.dealPlans;
    return {included, legacy:window.DB.bkCheck(B)};
  });
  check('копия включает карточки, принимается и прежняя копия',backup.included===2 && !backup.legacy,backup);

  await fetch(PB_URL+'/api/collections/users/records',{method:'POST',
    headers:{Authorization:await pbAdmin(),'Content-Type':'application/json'},
    body:JSON.stringify({email:'plans-read@test.ru',password:'test12345',passwordConfirm:'test12345',verified:true,perms:',pay,'})});
  const employee = await authToken('plans-read@test.ru','test12345');
  const response = await fetch(PB_URL+'/api/amana/commit',{method:'POST',headers:{Authorization:employee,'Content-Type':'application/json'},
    body:JSON.stringify({ops:[{t:'set',c:'dealPlans',id:'employee-plan',d:{status:'planned'}}]})});
  check('без права создавать договоры карточки сохранять нельзя',response.status===403);
  noErrors('предстоящие сделки', [...wide.errs,...phone.errs]);
}
