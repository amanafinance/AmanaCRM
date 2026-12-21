import {device,reseed,login,noErrors,check,wait} from '../lib.mjs';
export default async function(){
  await reseed();
  const {p,ctx,errs}=await device({mobile:true,vp:{width:320,height:740}});
  p.setDefaultTimeout(7500);
  try{
    await login(p);
    await p.evaluate(()=>{goTo('kassa');field('kPurchaseDebts').open=true;renderPurchaseDebts();});
    const allDebts=await p.textContent('#kPurchaseDebtTotal');
    await p.fill('#debtSearch','№ 00002');
    check('33. Итог по найденным договорам отделён от общего долга',await p.evaluate(all=>{
      const match=field('debtMatches')?.innerText;
      const subtotal=[...field('kPurchaseDebtList').querySelectorAll('.purchase-debt-row strong')].reduce((v,e)=>v+parseNum(e.textContent),0);
      return subtotal>0&&subtotal<parseNum(all)&&match?.includes(rubText(subtotal))&&field('kPurchaseDebtTotal').textContent===all;
    },allDebts));
    await p.fill('#debtSearch','несуществующий поставщик');
    check('33. Пустая выдача не обнуляет долг за товар',await p.textContent('#kPurchaseDebtTotal')===allDebts&&await p.isVisible('#kPurchaseDebtList .inv-muted'));
    await p.fill('#debtSearch','00002');
    await p.click('[data-pay-debt="c1"]');
    check('33. Оплата привязана к выбранной сделке',await p.evaluate(()=>koSelectionValid()&&field('koClientId').value==='c1'&&parseNum(field('koAmt').value)===koOutstanding(S.clients.find(x=>x.id==='c1'))));
    await p.fill('#koAmt','5000,25');
    await p.click('#splitAdd');
    await p.fill('#splitRows input','2000,15');
    const before=await p.evaluate(()=>Object.fromEntries(S.wallets.map(w=>[w.id,w.balance])));
    check('33. Распределение с копейками без переполнения',await p.evaluate(()=>purchaseParts(5000.25,'w1').parts[0].amount===3000.1&&field('mKassa').firstElementChild.scrollWidth<=320));
    check('33. Видна сумма с основного счёта',await p.evaluate(()=>field('splitHint').innerText.includes(rubText(3000.1))));
    await p.selectOption('#koWallet','w2');
    check('33. При совпадении счетов выбор сброшен, сумма остаётся для проверки',await p.evaluate(()=>
      !field('splitRows').querySelector('select').value&&purchaseParts(5000.25,'w2').error&&
      parseNum(field('splitRows').querySelector('input').value)===2000.15&&!purchasePaid('c1')));
    await p.selectOption('#koWallet','w1');
    await p.selectOption('#splitRows select','w2');
    await p.fill('#splitRows input','5000,26');
    await p.click('#koCommit');await wait(p,150);
    check('33. Лишняя копейка не списана',await p.evaluate(()=>!purchasePaid('c1')&&!!field('mKassa').querySelector('[aria-invalid=true]')));
    await p.fill('#splitRows input','2000,15');
    await p.evaluate(()=>{walletByVal('w2').balance=2000;});
    await p.click('#koCommit');
    check('33. Недостаток на втором счёте не списывает первый',await p.evaluate(b=>
      !!field('confirmLayer').querySelector('.confirm-title')&&walletByVal('w1').balance===b.w1&&!purchasePaid('c1'),before));
    await p.evaluate(b=>{closeConfirmation();walletByVal('w2').balance=b.w2;},before);
    let body;
    p.on('request',req=>{if(req.url().endsWith('/api/amana/commit'))body=req.postDataJSON();});
    await p.click('#koCommit');await p.waitForFunction(()=>purchasePaid('c1')===5000.25);
    check('33. Оба списания в одном запросе',body?.ops?.filter(o=>o.c==='kassaOps').length===2);
    check('33. Куплен один товар, остальные долги не затронуты, оба счёта сходятся',await p.evaluate(b=>{
      const calc=walletCalc();
      return purchasePaid('c0')===0&&purchasesOf('c1').length===2&&R2(b.w1-walletByVal('w1').balance)===3000.1&&R2(b.w2-walletByVal('w2').balance)===2000.15&&S.wallets.every(w=>R2(calc[w.id]-w.balance)===0);
    },before));
    await p.evaluate(()=>{openKassaOp();field('koClientSearch').value='00003';koClientSearchInput();});
    await p.press('#koClientSearch','ArrowDown');await p.press('#koClientSearch','Enter');
    check('88. Стрелка и Enter выбирают результат',await p.evaluate(()=>koSelection?.id==='c2'));
    await p.fill('#koClientSearch','');await p.press('#koClientSearch','Escape');
    check('88. Escape закрывает только список',await p.evaluate(()=>field('mKassa').classList.contains('on')&&field('koClientDropdown').style.display==='none'));
    await p.selectOption('#koType','transfer');
    check('34. Перевод на себя недоступен',await p.evaluate(()=>![...field('koWalletTo').options].some(o=>o.value===field('koWallet').value)));
    await p.fill('#koAmt','1000');await p.click('#koSwap');
    check('34. После обмена видны оба счёта и общий баланс',await p.evaluate(()=>field('koWallet').value==='w2'&&field('koWalletTo').value==='w1'&&field('koImpact').innerText.includes('Общий баланс')));
    await p.evaluate(()=>{closeM('mKassa');goTo('kassa');});
    await p.click('#cashFiltersButton');
    await p.fill('#cashFrom','2025-01-01');await p.fill('#cashTo','2026-12-31');
    await p.fill('#cashTo','2024-12-31');
    check('32. Обновление с перепутанными датами не сбрасывает последний корректный период',await p.evaluate(()=>{
      renderKassa();
      return !!field('cashFilters').querySelector('.bounds-issue')&&cashPeriod.from==='2025-01-01'&&cashPeriod.to==='2026-12-31';
    }));
    await p.click('#cashFilters button[onclick="resetCashFilters()"]');
    check('32. Сброс убирает и предупреждение о периоде',await p.evaluate(()=>!cashPeriod.from&&!cashPeriod.to&&!field('cashFilters').querySelector('.bounds-issue,[aria-invalid=true]')));
    await p.click('#cashFiltersButton');
    await p.fill('#cashSearch','00002');
    check('32. Операции ищутся по договору во всей истории',await p.evaluate(()=>cashFilteredOperations().length===S.kassaOps.filter(o=>o.contractId==='00002'||o.desc?.includes('00002')).length&&cashFilteredOperations().some(o=>S.kassaOps.indexOf(o)>50)));
    // Вносим деньги на третий счёт через обычный перевод.
    const third=await p.evaluate(async()=>{
      field('newWallet').value='Вторая карта';await addWallet();
      const id=S.wallets.find(w=>w.name==='Вторая карта').id;
      openKassaOp();field('koType').value='transfer';kassaTypeChanged();field('koWallet').value='w1';fillTransferTo();field('koWalletTo').value=id;
      field('koAmt').value='2000';await saveKassaOp();return id;
    });
    await p.waitForFunction(id=>walletByVal(id).balance===2000,third);
    await p.evaluate(()=>{openKassaOp();koClientPick('c2');});
    await p.selectOption('#koWallet','w1');
    await p.fill('#koAmt','6000,08');
    await p.click('#splitAdd');
    await p.selectOption('#splitRows select','w2');
    await p.fill('#splitRows input','2000,05');
    await p.click('#splitAdd');
    await p.locator('#splitRows input').nth(1).fill('1000,01');
    check('33. Видны разные суммы трёх счетов, повторный выбор недоступен',await p.evaluate(id=>{
      const list=purchaseParts(6000.08,'w1').parts;
      return list.length===3&&list[0].amount===3000.02&&list[1].amount===2000.05&&list[2].id===id&&list[2].amount===1000.01&&
        field('splitAdd').hidden&&[...field('splitRows').querySelectorAll('select')].every(e=>e.options.length===1)&&
        field('splitRows').querySelectorAll('input[aria-label]').length===2;
    },third));
    await p.click('#koCommit');await p.waitForFunction(()=>purchasePaid('c2')===6000.08);
    check('33. Оплата с трёх счетов прошла вместе, долг уменьшен на общую сумму',await p.evaluate(id=>{
      const calc=walletCalc(),c=S.clients.find(x=>x.id==='c2');
      return walletByVal(id).balance===999.99&&purchasesOf('c2').length===3&&koOutstanding(c)===R2(c.cost-6000.08)&&
        S.wallets.every(w=>R2(calc[w.id]-w.balance)===0);
    },third)&&body.ops.filter(o=>o.c==='kassaOps').length===3);
    await p.evaluate(()=>{openKassaEdit('manual1');});
    await p.fill('#koAmt','1200');await p.click('#koCommit');
    await p.evaluate(()=>{S.kassaOps.find(o=>o.id==='manual1').desc='Изменено на другом устройстве';});
    await p.click('#cfOk');
    check('74. При другом описании старое подтверждение правки не проходит',await p.evaluate(()=>
      S.kassaOps.find(o=>o.id==='manual1').amount===1000&&field('mKassa').classList.contains('on')&&
      field('mKassa').innerText.includes('уже изменили')));
    await p.evaluate(()=>closeM('mKassa'));
    await p.evaluate(()=>{field('cashSearch').value='';walletByVal('w2').balance+=500;renderKassa();});
    check('В кассе предупреждение, без ручной сверки',await p.isVisible('#cashWarning')&&await p.isHidden('#kRecon'));
    await p.click('#cashWarning button');
    check('Подробнее открывает проверки в безопасности',await p.isVisible('#page-security #cashChecks'));
    check('72. Расхождение раскрывается, без записи корректировки',await p.evaluate(()=>field('kRecon').open&&field('reconList').innerText.includes('500')&&field('reconList').querySelector('[data-show-wallet=w2]')!==null));
    noErrors('Закупка и сверка',errs);
  }finally{await ctx.close();}
}
