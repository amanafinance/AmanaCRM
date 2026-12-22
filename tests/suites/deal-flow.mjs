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
  const days=await p.evaluate(()=>{
    const d=today(),previous=day=>dayKey(new Date(d.getFullYear(),d.getMonth()-1,day));
    d.setDate(d.getDate()+1);
    return {contract:previous(18),paid:previous(17),corrected:previous(16),future:dayKey(d)};
  });
  const label=day=>day.split('-').reverse().join('.');
  await p.fill('#f_date',days.contract);
  await next();
  check('Нет суммы — поле даты первого взноса скрыто',!await p.isVisible('#f_prepayDate'));
  await p.fill('#f_product',name);
  await p.fill('#f_price','600000');
  await p.fill('#f_prepay','100000');
  await p.fill('#f_months','5');
  await p.waitForFunction(()=>field('schedBody').rows.length===5&&schedSum()===500000);
  check('Пять платежей по 100 000 без ложного предупреждения',/5 × 100\s000/.test(await p.innerText('#dealTermsTotal'))&&(await amount()).every(x=>x===100000));
  await p.fill('#f_price','600000,01');
  await p.waitForFunction(()=>schedSum()===500000.01);
  check('Разница в одну копейку видна',/Суммы по месяцам различаются/.test(await p.innerText('#dealTermsTotal')));
  await p.fill('#f_price','132900');
  await p.fill('#f_cost','98000');
  await p.fill('#f_prepay','30000');
  await p.fill('#f_months','6');
  check('Для нового взноса предложен сегодняшний день',await p.evaluate(()=>field('f_prepayDate').value===dayKey(today())));
  await p.fill('#f_prepayDate',days.future);
  await next();
  check('Будущий взнос отклонён на шаге условий',await p.isVisible('#field-error-f_prepayDate'));
  await p.fill('#f_prepayDate','');
  await next();
  check('Пустую дату не заменяем сегодняшней при сохранении',await p.isVisible('#field-error-f_prepayDate'));
  await p.fill('#f_prepayDate',days.paid);
  await next();
  check('Проверка показывает взнос 17-го, первый платёж назначен по договору от 18-го',
    (await p.innerText('#dealReview')).includes(label(days.paid))&&(await p.locator('#schedBody .dt').first().inputValue()).endsWith('-18'));
  check('26. Переход на график ничего не проводит, 102 900 разделены на 6',await count()===before&&(await amount()).length===6&&(await amount()).every(x=>x===17150));
  const dates=p.locator('#schedBody .dt');
  const manual=await dates.nth(1).evaluate(i=>i.value.slice(0,8)+'15');
  await dates.nth(1).fill(manual);
  await p.click('#dealBack');
  await p.fill('#f_price','133500');
  await p.click('#dealOptions h3');
  check('День платежа и счёт всегда доступны',await p.isVisible('#f_payDay')&&await p.isVisible('#f_prepayPt')&&!await p.locator('details#dealOptions').count());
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
  const figures=()=>p.evaluate(({id,days})=>{
    const c=S.clients.find(x=>x.id===id),ctx=finCtx();
    function day(key){
      const a=safeDateFromInput(key),b=new Date(a);b.setDate(b.getDate()+1);
      const f=finFactF(monthKey(a),ctx,a,b);
      return [f.prepay,f.sales];
    }
    return {cash:S.wallets.map(w=>[w.id,w.balance]),contract:c.date,plan:getStats(c).schedule.map(x=>[x.date,x.size]),
      orig:day(days.paid),fixed:day(days.corrected),sale:day(days.contract)};
  },{id,days});
  const base=await figures();
  check('Взнос 17-го поступил в кассу и отчёт, продажа осталась 18-го',
    saved.payments[0][2]===label(days.paid)&&saved.cash[0][2]===label(days.paid)&&base.contract===label(days.contract)&&
    base.orig[0]===30000&&base.orig[1]===0&&base.sale[0]===0&&base.sale[1]===132900,base);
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
  await p.evaluate(id=>{closeM('mClient');openEdit(id);},id);
  check('Открывается сохранённая дата взноса',await p.inputValue('#f_prepayDate')===days.paid);
  await p.fill('#f_prepayDate',days.corrected);
  await next();
  const prompt=await p.innerText('#confirmLayer');
  check('При исправлении видны обе даты и отсутствие повторного прихода',
    prompt.includes(label(days.paid))&&prompt.includes(label(days.corrected))&&prompt.includes('не изменится'),prompt);
  await p.click('#cfCancel');
  check('Отказ от переноса сохраняет старую дату',JSON.stringify(await receipt())===JSON.stringify(saved));
  await next();await p.click('#cfOk');
  await p.waitForSelector('#mClient',{state:'hidden',timeout:8500});
  await p.waitForFunction(({id,date})=>S.payments.some(x=>x.clientId===id&&x.dateStr===date)&&
    S.kassaOps.some(x=>x.refId===id&&x.dateStr===date),{id,date:label(days.corrected)},{timeout:10000});
  const corrected=await receipt(),after=await figures();
  check('Дата изменена в тех же записях, счёт и график не изменились',
    JSON.stringify(corrected)===JSON.stringify(saved).replaceAll(label(days.paid),label(days.corrected))&&
    JSON.stringify(base.cash)===JSON.stringify(after.cash)&&JSON.stringify(base.plan)===JSON.stringify(after.plan)&&
    after.contract===base.contract&&after.orig[0]===0&&after.fixed[0]===30000,{corrected,after});
  const perf=await p.evaluate(()=>{
    openNew();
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
  await p.evaluate(()=>{closeM('mClient');openNew('p:P0');});
  await p.fill('#f_date',days.contract);
  await p.fill('#f_product','Без взноса');
  await p.fill('#f_cost','50000');
  await p.fill('#f_price','60000');
  await next();
  await p.waitForSelector('#mClient',{state:'hidden',timeout:8500});
  await p.waitForFunction(()=>S.clients.some(x=>x.product==='Без взноса'));
  const late=await p.evaluate(()=>{
    const c=S.clients.find(x=>x.product==='Без взноса');openEdit(c.id);return c.id;
  });
  await p.fill('#f_prepay','10000');
  await p.fill('#f_prepayDate',days.paid);
  await next();await p.click('#cfOk',{timeout:5000});
  await p.waitForSelector('#mClient',{state:'hidden',timeout:8500});
  await p.waitForFunction(id=>S.payments.some(x=>x.clientId===id)&&S.kassaOps.some(x=>x.refId===id),late,{timeout:10000});
  check('В уже созданную сделку можно добавить взнос за предыдущий день',await p.evaluate(({id,paid,contract})=>{
    const pay=S.payments.filter(x=>x.clientId===id),cash=S.kassaOps.filter(x=>x.refId===id);
    return S.clients.find(x=>x.id===id).date===contract&&pay.length===1&&cash.length===1&&
      [pay[0],cash[0]].every(x=>x.dateStr===paid&&x.amount===10000);
  },{id:late,paid:label(days.paid),contract:label(days.contract)}));
  noErrors('оформление договора',errs);
  await ctx.close();
}
