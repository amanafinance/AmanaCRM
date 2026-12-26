import {device,reseed,login,noErrors,check,PB_URL,pbAdmin} from '../lib.mjs';
export default async function(){
  await reseed();
  const docs=[0,1].map(n=>({c:'invOps',id:'profit'+n,data:{
    invId:'INV'+n,depId:'dep'+n,type:'profit',amount:15500.60,auto:true,
    date:{$date:new Date(Date.now()-86400000).toISOString()}
  }}));
  const result=await fetch(PB_URL+'/api/amana/test/seed',{method:'POST',
    headers:{'Content-Type':'application/json',Authorization:await pbAdmin()},body:JSON.stringify({docs})});
  if(!result.ok)throw Error('seed '+result.status);
  const {p,ctx,errs}=await device({mobile:true,vp:{width:390,height:844}});
  try{
    await login(p);
    p.setDefaultTimeout(9000);
    await p.evaluate(()=>goTo('investors'));
    for(const n of [0,1]){
      const prev=await p.evaluate(n=>{
        openInvOp('payout','INV'+n);
        return invOpLimits().wb;
      },n);
      await p.click('#ioAll');
      check('Точная выплата доступна',await p.evaluate(()=>parseNum(field('ioAmt').value)===15500.6));
      await p.click('#ioWhole');
      check('Целые рубли без автоматического списания',await p.evaluate(()=>
        parseNum(field('ioAmt').value)===15500&&field('ioHint').textContent.includes('60 коп.')&&invOpLimits().depPay===15500.6));
      if(!n&&process.env.PREVIEW_FILE)await p.screenshot({path:process.env.PREVIEW_FILE});
      await p.click('#ioBtn');await p.click('#cfOk');
      await p.waitForFunction(n=>!_saving&&invModel().tpay['dep'+n]===0.6,n);
      await p.evaluate(n=>openInvOp('payout','INV'+n),n);
      check('Списано 15 500 ₽, осталось 60 копеек',await p.evaluate(prev=>
        R2(prev-invOpLimits().wb)===15500&&field('ioWhole').hidden&&invOpLimits().max===0.6,prev));
      await p.evaluate(()=>closeM('mInvOp'));
    }
    await p.reload();await p.waitForFunction(()=>window.AUTH?.currentUser&&S.invOps.filter(x=>x.type==='payout').length===2);
    check('После входа оба остатка на месте',await p.evaluate(()=>invModel().tpay.dep0===0.6&&invModel().tpay.dep1===0.6));
    noErrors('Выплаты',errs);
  }finally{await ctx.close();}
}
