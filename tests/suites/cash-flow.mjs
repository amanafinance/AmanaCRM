import {device,reseed,login,noErrors,check,wait} from '../lib.mjs';
export default async function(){
  await reseed();
  const {p,ctx,errs}=await device({mobile:true,vp:{width:320,height:740}});
  p.setDefaultTimeout(7500);
  try{
    await login(p);
    await p.evaluate(()=>{goTo('kassa');field('kPurchaseDebts').open=true;renderPurchaseDebts();});
    check('Остатки за день, обратный порядок, следующий день и поиск',await p.evaluate(()=>{
      const previous=S.kassaOps;
      const row=(id,day,hour,cashRecordedAt,amount,wallet,type='payment_in')=>{
        const date=new Date(2027,0,day,hour);
        return {id,date,dateStr:fmtD(date),cashRecordedAt,amount,wallet,type,desc:id};
      };
      try{
        S.kassaOps=[
          row('second',1,12,5,12000,'w2'),
          row('first',1,12,4,7300,'w1'),
          {...row('transfer',1,19,2,116000,'source','transfer'),walletTo:'w1'},
          row('cash',0,10,1,40750,'w1'),row('card',0,10,1,30790,'w2'),
          row('start',0,10,1,116000,'source'),row('next',2,1,3,100,'w1')
        ];
        renderKassa();
        const totals=selector=>Array.from(document.querySelectorAll(selector),el=>
          el.textContent.replace(/\s/g,'').match(/общий:?(\d+)/)?.[1]).slice(0,4).join(',');
        const expected='206940,206840,194840,187540';
        if(totals('#kList .kcard')!==expected||totals('#kList tbody tr:not(.day-sep)')!==expected)return false;
        field('cashSearch').value='first';renderKassa();
        return totals('#kList .kcard')==='194840'&&parseNum(field('kList').querySelector('.kcard-bal').textContent)===164050;
      }finally{S.kassaOps=previous;field('cashSearch').value='';renderKassa();}
    }));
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
    check('33. Для закупки только один счёт',await p.evaluate(()=>!field('splitAdd')&&!field('purchaseSplit')&&field('koWalletToRow').style.display==='none'));
    const before=await p.evaluate(()=>Object.fromEntries(S.wallets.map(w=>[w.id,w.balance])));
    check('33. Старая форма с двумя счетами отклоняется без списаний',await p.evaluate(async b=>{
      const {writeBatch,db,collection,doc}=window.DB,batch=writeBatch(db);
      for(const wallet of ['w1','w2']){
        batch.set(doc(collection(db,'kassaOps')),{type:'purchase',amount:10,wallet,
          auto:false,date:new Date(),refType:'client',refId:'c1',desc:'Закупка'});
        batch.update(doc(db,'wallets',wallet),WINC(-10));
      }
      try{await batch.commit({wallets:{w1:-10,w2:-10},expect:purchaseChecks('c1')});return false;}
      catch(e){return e.message.includes('выберите один счёт')&&!purchasePaid('c1')&&S.wallets.every(w=>w.balance===b[w.id]);}
    },before));
    await p.selectOption('#koWallet','w2');
    await p.evaluate(()=>{walletByVal('w2').balance=2000;});
    await p.click('#koCommit');
    check('33. Нехватка на выбранном счёте не затрагивает остальные',await p.evaluate(b=>
      !!field('confirmLayer').querySelector('.confirm-title')&&walletByVal('w1').balance===b.w1&&!purchasePaid('c1'),before));
    await p.evaluate(b=>{closeConfirmation();walletByVal('w2').balance=b.w2;},before);
    await p.selectOption('#koWallet','w1');
    let body;
    p.on('request',req=>{if(req.url().endsWith('/api/amana/commit'))body=req.postDataJSON();});
    await p.click('#koCommit');await p.waitForFunction(()=>purchasePaid('c1')===5000.25);
    check('Время создания операции пришло с сервера',await p.evaluate(()=>Number.isFinite(purchasesOf('c1')[0].cashRecordedAt)));
    check('33. В запросе одно списание',body?.ops?.filter(o=>o.c==='kassaOps').length===1);
    check('33. Сумма списывается только с выбранного счёта',await p.evaluate(b=>{
      const calc=walletCalc();
      return purchasePaid('c0')===0&&purchasesOf('c1').length===1&&R2(b.w1-walletByVal('w1').balance)===5000.25&&b.w2===walletByVal('w2').balance&&S.wallets.every(w=>R2(calc[w.id]-w.balance)===0);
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
    // У 12-го договора есть оплаты за прошлые месяцы даже до 4-го числа.
    await p.fill('#cashSearch','00012');
    check('32. Операции ищутся по договору во всей истории',await p.evaluate(()=>cashFilteredOperations().length===S.kassaOps.filter(o=>o.contractId==='00012'||o.desc?.includes('00012')).length&&cashFilteredOperations().some(o=>S.kassaOps.indexOf(o)>50)));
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
    await p.click('#koCommit');await p.waitForFunction(()=>purchasePaid('c2')===6000.08);
    check('33. При трёх счетах всё равно одно списание',await p.evaluate(id=>
      walletByVal(id).balance===2000&&purchasesOf('c2').length===1&&koOutstanding(S.clients.find(x=>x.id==='c2'))===R2(S.clients.find(x=>x.id==='c2').cost-6000.08),third));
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
