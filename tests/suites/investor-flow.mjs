// Проверяем видимые суммы и подтверждения через интерфейс. Настоящие подписки
// двух вкладок работают с отдельной тестовой базой.
import {reseed,device,login,check,noErrors} from '../lib.mjs';
export default async function(){
  await reseed();
  const {p,errs,ctx}=await device({mobile:true,vp:{width:390,height:844}});
  const other=await device();
  try{
    await Promise.all([login(p),login(other.p)]);
    p.setDefaultTimeout(7500);
    const initial=await p.evaluate(()=>{
      goTo('investors');
      const M=invModel(),mk=M.months.find(m=>invMonthStatus(M,m).canClose);
      const d=invComputeMonth(M,mk),summary=field('invStats').textContent;
      return {mk,caption:mkLabel(mk),earned:d.rows.find(r=>r.invId==='INV1').total,
        cash:M.kassaTotal,capital:M.poolCap,overall:[M.poolCap,M.inDeals,invR(M.poolCap-M.inDeals),M.kassaTotal,0].every(v=>summary.includes(invMoney(v))),
        portions:d.rows.map(r=>invMoney(r.total)),total:invMoney(d.net)};
    });
    check('40. Общий капитал, тело в сделках, свободный капитал, касса и прибыль к выплате',initial.overall&&initial.capital===4000000&&initial.cash!==initial.capital,initial);
    await p.click('#invTabs button:nth-child(2)');
    check('41. Пока нет закрытых месяцев, нет обещанной доходности',
      await p.locator('.pool-earned .sv').textContent()==='—'&&!/годовых|годовая оценка/.test(await p.locator('#invPoolStats').textContent()));
    await p.evaluate(()=>openInv('INV1'));
    check('43, 76. До первого закрытия есть объяснение, нет доступной выплаты и подтверждённых процентов',
      await p.locator('.investor-balance button:disabled').count()===2&&
      (await p.locator('.investor-balance').textContent()).includes('после закрытия')&&
      !(await p.locator('.investor-actual').textContent()).includes('%'));
    await p.evaluate(()=>{goTo('investors');setInvTab('list',field('invTabs').querySelector('button'));});
    await p.click('#invStats button');
    const review=await p.locator('#imBody').textContent();
    check('45. Итог и подробный расчёт без повторной сводки',review.includes(initial.total)&&!review.includes('Распределение по участникам')&&initial.portions.every(x=>review.includes(x)));
    await p.click('#imBtn');
    check('45. Перед записью указан конкретный месяц и сумма',await p.evaluate(({caption,total})=>
      document.querySelector('.confirm-title').textContent.includes(caption.toLowerCase())&&document.querySelector('.confirm-msg').textContent.includes(total),initial));
    await p.click('#cfCancel');
    check('45. Отмена не меняет начисления',await p.evaluate(()=>!invModel().lastClosed&&!S.invOps.some(o=>o.type==='profit')));
    await p.click('#imBtn');
    await p.evaluate(()=>{const b=field('cfOk');b.click();b.click();});
    await p.waitForFunction(mk=>invModel().lastClosed===mk&&!_saving,initial.mk);
    const balances=await p.evaluate(mk=>({n:S.invOps.filter(o=>o.month===mk&&o.type==='profit').length,
      cash:invModel().kassaTotal,earned:invModel().bal.INV1.payable}),initial.mk);
    check('45. Повторный клик не дублирует начисления, касса не изменилась',balances.n===2&&balances.cash===initial.cash&&balances.earned===initial.earned,balances);
    await p.click('#invTabs button:nth-child(2)');
    check('41. В результате указаны фактический период и число месяцев',await p.evaluate(({caption,total})=>{
      const text=field('invPoolStats').textContent;
      return text.includes(total)&&text.includes(caption)&&text.includes('1 закрытый месяц')&&!/годовых/.test(text);
    },initial));
    await p.click('#invTabs button:nth-child(3)');
    await p.fill('#poolLogQuery','Инвес');
    check('42. Ввод не прерывается при обновлении журнала',await p.evaluate(()=>{
      const input=field('poolLogQuery');input.setSelectionRange(3,3);renderInvIfVisible();
      return document.activeElement===input&&input.selectionStart===3&&input.value==='Инвес';
    }));
    await p.click('#poolLog .ux-tools button');
    await p.selectOption('#poolLog [name=month]',initial.mk);
    await p.selectOption('#poolLog [name=dep]','dep1');
    const log=await p.evaluate(()=>{
      const el=field('poolLog');
      return {summary:el.querySelector('summary').textContent.replace(/\s/g,''),count:el.querySelectorAll('.inv-mob [data-inv-op]').length,
        total:invMoney(invModel().bal.INV1.payable,true).replace(/\s/g,'')};
    });
    check('42. В итогах только выбранный вклад',log.count===2&&log.summary.includes(log.total)&&log.summary.includes('+1000000₽'),log);
    await p.click('#poolLog [data-key-type=profit]');
    check('42. Фильтр начислений исключает пополнения',await p.locator('#poolLog .inv-jchip').count()===1&&await p.locator('#poolLog .inv-mob [data-inv-op]').count()===1);
    await p.click('#poolLog .inv-log-reset button');
    check('42. Сброс возвращает общие итоги',await p.locator('#poolLog .inv-mob [data-inv-op]').count()===4&&
      !(await p.inputValue('#poolLog [name=month]'))&&!(await p.inputValue('#poolLog [name=dep]'))&&!(await p.inputValue('#poolLogQuery')));
    await p.evaluate(()=>openInv('INV1'));
    const facts=await p.locator('.investor-actual').textContent();
    await p.click('#personReturn .report-switch button:nth-child(2)');
    check('43. Просмотр предварительных месяцев не меняет среднюю и итог за закрытые месяцы',
      facts===await p.locator('.investor-actual').textContent()&&facts.includes(await p.evaluate(()=>invRentFmt(invPersonStats(invModel(),'INV1').avg))));
    await p.evaluate(()=>{openDepEdit('dep1');invTermMode('id','term');});
    await p.fill('#idEnd','2038-10-25');
    const depHint=await p.locator('#idHint').textContent();
    check('77. Доля заблокирована с пояснением, старое и новое окончание видны',await p.isDisabled('#idPct')&&await p.isVisible('#idLock')&&depHint.includes('Без срока')&&depHint.includes('25.10.2038'),depHint);
    await p.evaluate(()=>{closeM('mInvDep');openInvOp('withdraw','INV1');});
    const limits=await p.evaluate(()=>{
      const old=S.wallets;
      try{
        S.wallets=old.map(w=>w.id==='w2'?{...w,balance:330400.25}:w);
        const select=field('ioWallet');
        select.value='w2';select.dispatchEvent(new Event('change'));
        const card=invOpLimits().max;
        field('ioAll').click();
        const all=parseNum(field('ioAmt').value),enough=!field('ioBtn').disabled;
        S.wallets=S.wallets.map(w=>w.id==='w2'?{...w,balance:10}:w);
        refreshInvestmentPreview();
        const low=field('ioBtn').disabled&&field('ioHint').textContent.includes('максимум');
        select.value='w1';select.dispatchEvent(new Event('change'));
        return {card,all,enough,low,cash:invOpLimits().max};
      }finally{S.wallets=old;refreshInvestmentPreview();}
    });
    check('44. Лимит по карте с копейками, обновление остатка и другой счёт',limits.card===330400.25&&limits.card===limits.all&&limits.enough&&limits.low&&limits.cash===1000000,limits);
    await p.fill('#ioAmt','50000');
    await p.click('#ioBtn');
    await other.p.waitForFunction(mk=>invModel().lastClosed===mk,initial.mk);
    await other.p.evaluate(()=>{openInvOp('withdraw','INV1');field('ioAmt').value='100';saveInvOp();field('cfOk').click();});
    await p.waitForFunction(()=>invOpLimits().max===999900);
    await p.click('#cfOk');
    check('44. Второе устройство изменило вклад, подтверждение требует повторной проверки',await p.evaluate(()=>
      field('mInvOp').classList.contains('on')&&field('mInvOp').querySelector('.form-error')?.textContent.includes('изменились')&&S.invOps.filter(o=>o.type==='withdraw').length===1));
    await p.evaluate(()=>{closeM('mInvOp');openInvOp('payout','INV1');});
    await p.selectOption('#ioWallet','w2');await p.fill('#ioAmt','1000');
    check('76. Видно, с какого счёта будет выплата',await p.evaluate(()=>field('ioHint').textContent.includes('Сбер')&&field('ioHint').textContent.includes(invMoney(invOpLimits().wb-1000))));
    const pre=await p.evaluate(()=>{
      closeM('mInvOp');openInvOp('reinvest','INV1');
      return {cash:invModel().kassaTotal,cap:invModel().bal.INV1.capital,pay:invModel().bal.INV1.payable};
    });
    await p.fill('#ioAmt','1000');
    check('76. Предварительный расчёт повторного вложения',await p.evaluate(cap=>field('ioHint').textContent.includes(invMoney(cap+1000))&&field('ioHint').textContent.includes('останутся в кассе'),pre.cap));
    await p.click('#ioBtn');await p.click('#cfOk');
    await p.waitForFunction(()=>!_saving&&S.invOps.some(o=>o.type==='reinvest'));
    const post=await p.evaluate(()=>({cash:invModel().kassaTotal,cap:invModel().bal.INV1.capital,pay:invModel().bal.INV1.payable}));
    check('76. Повторное вложение переводит прибыль в капитал, касса та же',post.cash===pre.cash&&post.cap===pre.cap+1000&&Math.abs(pre.pay-post.pay-1000)<0.001,{pre,post});
    await p.evaluate(mk=>openInvMonth(mk),initial.mk);
    check('78. Месяц с повторным вложением нельзя открыть',await p.isDisabled('#imReopen')&&await p.isVisible('#imBody button[data-op]'));
    await p.click('#imBody button[data-op]');
    await p.waitForSelector('#poolLog [data-inv-op].related');
    check('78. Переход к конкретной записи',await p.evaluate(()=>document.activeElement?.dataset.invOp===S.invOps.find(o=>o.type==='reinvest').id));
    const totalOps=await p.evaluate(()=>{openInvForm(null);return S.invOps.length;});
    await p.fill('#ifName','Тест без вклада');await p.click('#ifBtn');
    await p.waitForSelector('#cfOk');
    check('75. Можно отложить первый вклад',await p.textContent('#cfCancel')==='Позже'&&await p.textContent('#cfOk')==='Внести первый вклад');
    await p.click('#cfOk');
    check('75. Сначала пустая форма, деньги ещё не зачислены',await p.isVisible('#mInvOp')&&await p.inputValue('#ioAmt')===''&&await p.evaluate(n=>S.invOps.length===n&&_io.invId===S.curInv&&_io.type==='deposit',totalOps));
    noErrors('Два устройства и формы инвесторов',errs.concat(other.errs));
  }finally{await ctx.close();await other.ctx.close();}
}
