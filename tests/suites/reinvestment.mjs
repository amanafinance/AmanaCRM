import {reseed,device,login,check,autoConfirm} from '../lib.mjs';
export default async function(){
  await reseed();
  const {p,ctx,errs}=await device({mobile:true,vp:{width:390,height:844}});
  try{
    await login(p);
    p.setDefaultTimeout(10000);
    await p.evaluate(()=>{goTo('investors');openInv('INV1');openInvOp('deposit','INV1');});
    check('Новый вклад по умолчанию без реинвеста',!(await p.isChecked('#ioAutoOwn')));
    await p.check('#ioAutoOwn');
    await p.evaluate(()=>{field('ioAmt').value='1000';field('ioPct').value='50';field('ioWallet').value='w2';return saveInvOp();});
    await p.waitForFunction(()=>!_saving&&S.invOps.some(o=>o.autoOwn));
    const other=await p.evaluate(()=>S.invOps.find(o=>o.autoOwn).id);
    await p.uncheck('[data-dep="'+other+'"][data-key="autoOwn"]');
    await p.waitForFunction(()=>!_saving&&!S.invOps.some(o=>o.autoOwn));
    await p.check('[data-dep="dep1"][data-key="autoOwn"]');
    await p.waitForFunction(()=>!_saving&&invModel().tranches.dep1.op.autoOwn);
    check('Два вклада одного инвестора независимы',await p.evaluate(id=>!invModel().tranches[id].op.autoOwn,other));
    await p.evaluate(()=>openInv('INV0'));
    await p.check('[data-dep="dep0"][data-key="autoCompany"]');
    await p.waitForFunction(()=>!_saving&&invModel().tranches.dep0.op.autoCompany);
    const before=await p.evaluate(()=>{
      const M=invModel(),mk=M.firstOpen,d=invComputeMonth(M,mk);
      const f=d.rows.find(r=>r.invId==='INV0'),i=d.rows.find(r=>r.invId==='INV1');
      goTo('investors');openInvMonth(mk);
      return {mk,cap:M.poolCap,cash:M.kassaTotal,company:f.fromComp,own:f.toInv,inv:i.total};
    });
    await p.click('#imBtn');
    check('Расчёт до закрытия', (await p.textContent('.confirm-msg')).includes('В реинвест'));
    await p.click('#cfOk');
    await p.waitForFunction(()=>!_saving&&invModel().lastClosed&&S.invOps.filter(o=>o.type==='reinvest').length===2);
    const result=await p.evaluate(b=>{
      const M=invModel(),ops=M.ops.filter(o=>o.type==='reinvest');
      return {cap:M.poolCap,cash:M.kassaTotal,founder:M.bal.INV0.payable,investor:M.bal.INV1.payable,
        time:ops.every(o=>o.auto&&o.month===b.mk&&+o._d===+invD(M.closed[b.mk].closedAt)),
        locked:monthBlockers(M,b.mk).length};
    },before);
    check('Реинвест по времени сервера, только выбранные источники, без движения кассы',
      before.company>0&&before.inv>0&&result.time&&!result.locked&&result.cash===before.cash&&
      Math.abs(result.cap-before.cap-before.inv-before.company)<0.005&&result.investor===0&&
      Math.abs(result.founder-before.own)<0.005,{before,result});
    await autoConfirm(p);
    await p.evaluate(m=>invReopenMonth(m),before.mk);
    await p.waitForFunction(()=>!invModel().lastClosed&&!S.invOps.some(o=>o.auto));
    check('Отмена возвращает капитал и сохраняет настройки',await p.evaluate(cap=>invModel().poolCap===cap&&invModel().tranches.dep1.op.autoOwn,before.cap));
    check('Без ошибок интерфейса',!errs.length,errs);
  }finally{await ctx.close();}
}
