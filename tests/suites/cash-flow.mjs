import {device,reseed,login,noErrors,check,wait} from '../lib.mjs';
export default async function(){
  await reseed();
  const {p,ctx,errs}=await device({mobile:true,vp:{width:320,height:740}});
  p.setDefaultTimeout(7500);
  try{
    await login(p);
    await p.evaluate(()=>{goTo('kassa');field('kPurchaseDebts').open=true;renderPurchaseDebts();});
    await p.fill('#debtSearch','00002');
    await p.click('[data-pay-debt="c1"]');
    check('33. Оплата привязана к выбранной сделке',await p.evaluate(()=>koSelectionValid()&&field('koClientId').value==='c1'&&parseNum(field('koAmt').value)===koOutstanding(S.clients.find(x=>x.id==='c1'))));
    await p.fill('#koAmt','5000,25');
    await p.click('#splitAdd');
    await p.fill('#splitRows input','2000,15');
    const before=await p.evaluate(()=>Object.fromEntries(S.wallets.map(w=>[w.id,w.balance])));
    check('33. Распределение с копейками без переполнения',await p.evaluate(()=>purchaseParts(5000.25,'w1').parts[0].amount===3000.1&&field('mKassa').firstElementChild.scrollWidth<=320));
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
    await p.fill('#cashSearch','00002');
    check('32. Операции ищутся по договору во всей истории',await p.evaluate(()=>cashFilteredOperations().length===S.kassaOps.filter(o=>o.contractId==='00002'||o.desc?.includes('00002')).length&&cashFilteredOperations().some(o=>S.kassaOps.indexOf(o)>50)));
    await p.evaluate(()=>{field('cashSearch').value='';walletByVal('w2').balance+=500;renderKassa();});
    check('72. Расхождение раскрывается, без записи корректировки',await p.evaluate(()=>field('kRecon').open&&field('reconList').innerText.includes('500')&&field('reconList').querySelector('[data-show-wallet=w2]')!==null));
    noErrors('Закупка и сверка',errs);
  }finally{await ctx.close();}
}
