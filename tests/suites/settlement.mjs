import {device,reseed,login,noErrors,check,PB_URL,pbAdmin} from '../lib.mjs';
export default async function(){
  // До 4-го числа текущий месяц без оплат. Для сценария без убытка расход относится к прошлому месяцу.
  await reseed({previousMonthExpense:true});
  const docs=[{c:'invOps',id:'profit1',data:{invId:'INV1',depId:'dep1',type:'profit',amount:15500.60,auto:true,date:{$date:new Date(Date.now()-86400000).toISOString()}}}];
  const now=new Date(),date=day=>({$date:new Date(now.getFullYear(),now.getMonth()-3,day,12).toISOString()});
  docs.push({c:'invOps',id:'dep2',data:{type:'deposit',invId:'INV1',amount:500000,pct:50,date:date(1)}},
    {c:'invOps',id:'out2',data:{type:'withdraw',invId:'INV1',depId:'dep2',amount:500000,date:date(17)}});
  docs.push({c:'invOps',id:'dep3',data:{type:'deposit',invId:'INV0',amount:500000.35,date:date(1),autoCompany:true,autoOwn:true}},
    {c:'invOps',id:'profit3',data:{invId:'INV0',depId:'dep3',type:'profit',amount:15500.60,auto:true,date:date(17)}});
  const result=await fetch(PB_URL+'/api/amana/test/seed',{method:'POST',
    headers:{'Content-Type':'application/json',Authorization:await pbAdmin()},body:JSON.stringify({docs})});
  if(!result.ok)throw Error('seed '+result.status);
  const {p,ctx,errs}=await device({mobile:true,vp:{width:390,height:844}});
  try{
    await login(p);
    p.setDefaultTimeout(7500);
    const prev=await p.evaluate(async()=>{
      const {db,doc,updateDoc}=window.DB;
      await updateDoc(doc(db,'invOps','dep1'),{autoOwn:true});
      openInv('INV1');return S.wallets.find(w=>w.id==='w1').balance;
    });
    const review=async(type,inv,id,w)=>{
      await p.evaluate(([type,inv])=>openInvOp(type,inv),[type,inv]);
      await p.selectOption('#ioDep',id);await p.selectOption('#ioWallet',w);
      await p.click('#ioAll');await p.click('#ioBtn');
    };
    check('Нет отдельной кнопки закрытия',!await p.locator('[data-settle]').count());
    await review('withdraw','INV1','dep1','w1');
    await p.click('#cfCancel');
    check('Отмена сохраняет капитал',await p.evaluate(()=>invModel().tcapNow.dep1===1000000));
    await p.click('#ioBtn');await p.click('#cfOk');
    await p.waitForFunction(()=>!_saving&&invModel().tcapNow.dep1===0);
    await p.reload();await p.waitForFunction(()=>window.AUTH?.currentUser&&S.wallets.length&&S.kassaOps.some(o=>o.settlementId)&&S.invOps.some(x=>x.settlementId));
    check('Вывод не списал прибыль и отключил реинвест',await p.evaluate(prev=>{
      const M=invModel(),a=AmanaModel.settlement(M,'dep1');
      return a.locked&&a.pending&&!a.cap&&a.pay===15500.6&&!M.tranches.dep1.op.autoOwn&&M.tcapNow.dep0===3000000&&
        R2(prev-S.wallets.find(w=>w.id==='w1').balance)===1000000;
    },prev));
    await p.evaluate(()=>openInv('INV0'));
    await review('withdraw','INV0','dep3','w2');
    check('Доплата показана до подтверждения',(await p.innerText('#confirmLayer')).includes('0,65'));
    if(process.env.SETTLE_PREVIEW)await p.screenshot({path:process.env.SETTLE_PREVIEW});
    await p.click('#cfOk');
    await p.waitForFunction(()=>!_saving&&invModel().tcapNow.dep3===0);
    check('Округлён только капитал, прибыль сохранена',await p.evaluate(()=>{
      const M=invModel(),op=M.tranches.dep3.op;
      return !op.autoOwn&&!op.autoCompany&&M.tpay.dep3===15500.6&&M.tcapNow.dep0===3000000&&
        S.kassaOps.filter(o=>o.settleDep==='dep3').reduce((n,o)=>n+Math.round(o.amount*100),0)===50000100;
    }));
    const earned=await p.evaluate(async()=>{
      openInv('INV1');
      const M=invModel(),mk=M.firstOpen;
      const expected=invComputeMonth(M,mk).rows.find(r=>r.invId==='INV1').deps.find(d=>d.depId==='dep2').total;
      await invCloseMonth(mk);
      return expected;
    });
    await p.waitForFunction(()=>invModel().tpay.dep2>0);
    check('Прошлый месяц начислен до даты вывода, следующий без прибыли',await p.evaluate(earned=>{
      const M=invModel();
      return earned>0&&M.tpay.dep2===earned&&!AmanaModel.settlement(M,'dep2').pending&&
        !invComputeMonth(M,M.firstOpen).rows.some(r=>r.deps.some(d=>d.depId==='dep2'&&d.total));
    },earned));
    await review('payout','INV1','dep2','w1');
    await p.click('#cfOk');
    await p.waitForFunction(()=>!_saving&&invModel().tpay.dep2===0);
    check('Окончательный расчёт не затрагивает второй вклад',await p.evaluate(({prev,earned})=>{
      const M=invModel();
      return M.tpay.dep1>0&&M.tcapNow.dep1===0&&M.tcapNow.dep2===0&&
        R2(prev-S.wallets.find(w=>w.id==='w1').balance)===1000000+Math.ceil(earned)&&
        !AmanaModel.settlement(M,"dep2").pending;
    },{prev,earned}));
    noErrors('Закрытие',errs);
  }finally{await ctx.close();}
}
