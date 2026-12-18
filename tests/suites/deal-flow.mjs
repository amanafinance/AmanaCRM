// Один и тот же документ в пошаговой и обычной формах. Никаких данных рабочего сайта.
import {reseed,device,login,check,noErrors} from '../lib.mjs';
export default async function(){
  await reseed();
  const {p,ctx,errs}=await device({mobile:true,vp:{width:390,height:844}});
  await login(p);
  const name='Проверка графика';
  await p.evaluate(()=>{goTo('clients');openNew('p:P0');});
  const count=()=>p.evaluate(()=>S.clients.length),before=await count();
  const next=()=>p.click('#mCBtn');
  const amount=()=>p.evaluate(()=>[...field('schedBody').rows].map(row=>parseNum(row.querySelector('.sz').value)));
  await next();
  await p.fill('#f_product',name);
  await p.fill('#f_price','132900');
  await p.fill('#f_cost','98000');
  await p.fill('#f_prepay','30000');
  await p.fill('#f_months','6');
  await next();
  check('26. Переход на график ничего не проводит, 102 900 разделены на 6',await count()===before&&(await amount()).length===6&&(await amount()).every(x=>x===17150));
  const dates=p.locator('#schedBody .dt');
  const manual=await dates.nth(1).evaluate(i=>i.value.slice(0,8)+'15');
  await dates.nth(1).fill(manual);
  await p.click('#dealBack');
  await p.fill('#f_price','133500');
  await p.locator('#dealOptions summary').click();
  await p.fill('#f_payDay','8');
  await p.fill('#f_months','7');
  await next();
  check('07. При смене срока, цены и дня ручная дата остаётся, сумма сходится',
    await dates.count()===7&&await dates.nth(1).inputValue()===manual&&
    (await dates.first().inputValue()).endsWith('-08')&&await p.evaluate(()=>schedSum()===103500));
  await p.locator('#dealPlan .deal-calc button').last().click();
  check('07. До сброса виден изменяемый платёж',/Платёж 2/.test(await p.innerText('#confirmLayer')));
  await p.click('#cfCancel');
  check('07. Отмена пересчёта сохраняет дату',await dates.nth(1).inputValue()===manual);
  await p.click('#dealBack');
  await p.fill('#f_months','1');await p.locator('#f_months').blur();
  await p.click('#cfCancel');
  check('07. Удаление строки отменяет и сокращение срока',await p.inputValue('#f_months')==='7'&&await dates.count()===7);
  await p.fill('#f_months','6');
  await p.fill('#f_price','132900');
  await next();
  const sizes=p.locator('#schedBody .sz');
  await sizes.first().fill('17000');
  await next();
  check('07. Ручная сумма, нарушающая итог, не исправляется при записи молча',
    await count()===before&&/График не сходится/.test(await p.innerText('#confirmLayer'))&&(await amount())[0]===17000);
  await p.locator('#confirmLayer button').first().click();
  await p.locator('#dealPlan .deal-calc button').first().click();await p.click('#cfOk');
  check('07. Сброс сумм не сбрасывает даты',await dates.nth(1).inputValue()===manual&&(await amount()).every(v=>v===17150));
  await p.keyboard.press('Escape');
  check('27. В предупреждении видны товар и время жизни черновика',
    (await p.innerText('#confirmLayer')).includes(name)&&/перезагрузки/.test(await p.innerText('#confirmLayer')));
  await p.click('#cfCancel');
  await p.goBack();
  await p.click('#cfAlternate');
  await p.evaluate(()=>openNew());
  check('27. Возврат после «Назад» восстанавливает шаг и ручные строки',
    await dates.first().isVisible()&&await dates.nth(1).inputValue()===manual&&await p.inputValue('#f_product')===name);
  await p.setViewportSize({width:320,height:680});
  const fits=()=>p.evaluate(()=>{const form=field('mClient').querySelector('.modal');return form.scrollWidth<=form.clientWidth+1;});
  check('26. График помещается на 320 px',await fits());
  await p.click('#dealMode');
  check('26. Единая форма сохраняет значения всех шагов',await fits()&&await p.isVisible('#f_name')&&await p.inputValue('#f_product')===name&&(await amount()).length===6);
  await next();
  await p.waitForSelector('#mClient',{state:'hidden',timeout:4500});
  await p.waitForFunction(n=>S.clients.some(x=>x.product===n),name);
  const id=await p.evaluate(n=>S.clients.find(x=>x.product===n).id,name);
  const receipt=()=>p.evaluate(id=>({payments:S.payments.filter(x=>x.clientId===id).map(x=>[x.id,x.amount,x.dateStr,x.wallet]),
    cash:S.kassaOps.filter(x=>x.refId===id).map(x=>[x.id,x.amount,x.dateStr,x.wallet])}),id);
  await p.waitForFunction(id=>S.payments.some(x=>x.clientId===id)&&S.kassaOps.some(x=>x.refId===id),id);
  const saved=await receipt();
  check('26. Сохранён один договор и один взнос',await count()===before+1&&saved.payments.length===1&&saved.cash.length===1,saved);
  await p.setViewportSize({width:1320,height:840});
  await p.evaluate(id=>openEdit(id),id);
  await p.fill('#f_product','Товар после изменения');
  check('11, 54. При правке товара сводка справа, взнос сохраняется',await p.evaluate(()=>
    field('dealReview').getBoundingClientRect().left>field('dealTerms').getBoundingClientRect().right&&
    field('dealPrepay').textContent.includes('не изменятся')&&document.activeElement===field('f_product')));
  await next();
  await p.waitForSelector('#mClient',{state:'hidden',timeout:4500});
  check('11. Не изменились деньги, дата, счёт и идентификаторы',JSON.stringify(await receipt())===JSON.stringify(saved));
  await p.evaluate(id=>openEdit(id),id);
  await p.fill('#f_prepay','0');await next();
  check('11. Запрашивается подтверждение удаления, видна сумма',
    /Убрать первый взнос/.test(await p.innerText('#confirmLayer'))&&/30\s*000/.test(await p.innerText('#confirmLayer')));
  await p.click('#cfCancel');
  check('11. После отказа не изменилось ни одной операции',JSON.stringify(await receipt())===JSON.stringify(saved));
  const perf=await p.evaluate(()=>{
    closeM('mClient');openNew();
    const start=performance.now(),first=field('schedBody').rows[0];
    field('f_months').value='120';monthsInput(true);
    const ms=performance.now()-start;
    const stable=first===field('schedBody').rows[0];
    const last=field('schedBody').rows[119];
    field('f_price').value='1200000';calcSched();
    return {ms,stable,last:field('schedBody').rows[119]===last,sum:schedSum(),rows:field('schedBody').rows.length};
  });
  check('64. 120 строк за один проход, старые строки на месте при изменении цены',perf.stable&&perf.last&&perf.sum===1200000&&perf.rows===120,perf);
  console.log('  График из 120 строк, мс',Math.round(perf.ms));
  noErrors('оформление договора',errs);
  await ctx.close();
}
