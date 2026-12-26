import {device,reseed,login,noErrors,check,PB_URL,pbAdmin} from '../lib.mjs';
export default async function(){
  await reseed();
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
    await p.click('[data-settle="dep1"]');
    await p.click('#cfCancel');
    check('Отмена сохраняет капитал',await p.evaluate(()=>invModel().tcapNow.dep1===1000000));
    await p.click('[data-settle="dep1"]');
    await p.selectOption('#settleWallet','w1');
    await p.click('#cfOk');
    await p.waitForFunction(()=>!_saving&&invModel().tcapNow.dep1===0);
    await p.reload();await p.waitForFunction(()=>window.AUTH?.currentUser&&S.wallets.length&&S.kassaOps.some(o=>o.settlementId)&&S.invOps.some(x=>x.settlementId));
    check('Единый расчёт после перезагрузки',await p.evaluate(prev=>{
      const M=invModel(),a=AmanaModel.settlement(M,'dep1');
      return a.locked&&a.pending&&!a.cap&&!a.pay&&!M.tranches.dep1.op.autoOwn&&M.tcapNow.dep0===3000000&&
        R2(prev-S.wallets.find(w=>w.id==='w1').balance)===1015501&&S.kassaOps.some(o=>o.settlementId&&o.type==='other_exp'&&o.amount===0.4);
    },prev));
    const founder=await p.evaluate(()=>{
      openInv('INV0');
      return AmanaModel.settlement(invModel(),'dep3');
    });
    check('Капитал и прибыль учредителя округляются вместе',founder.extra===0.05&&founder.total===515501);
    await p.click('[data-settle="dep3"]');
    await p.selectOption('#settleWallet','w2');
    if(process.env.SETTLE_PREVIEW)await p.screenshot({path:process.env.SETTLE_PREVIEW});
    await p.click('#cfOk');
    await p.waitForFunction(()=>!_saving&&invModel().tcapNow.dep3===0);
    check('Повторное подтверждение не списывает деньги',await p.evaluate(async a=>{
      await commitSettlement('dep3',a,'w2');
      const M=invModel(),op=M.tranches.dep3.op;
      return !op.autoOwn&&!op.autoCompany&&!M.tpay.dep3&&M.tcapNow.dep0===3000000&&
        S.kassaOps.filter(o=>o.settleDep==='dep3').reduce((n,o)=>n+Math.round(o.amount*100),0)===51550100;
    },founder));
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
    await p.click('[data-settle="dep2"]');
    await p.selectOption('#settleWallet','w1');
    await p.click('#cfOk');
    await p.waitForFunction(()=>!_saving&&invModel().tpay.dep2===0);
    check('Окончательный расчёт не затрагивает второй вклад',await p.evaluate(({prev,earned})=>{
      const M=invModel();
      return M.tpay.dep1>0&&M.tcapNow.dep1===0&&M.tcapNow.dep2===0&&
        R2(prev-S.wallets.find(w=>w.id==='w1').balance)===1015501+Math.ceil(earned)&&
        !document.querySelector('[data-settle="dep2"]');
    },{prev,earned}));
    noErrors('Закрытие',errs);
  }finally{await ctx.close();}
}
