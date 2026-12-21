import {reseed,device,login,check,noErrors} from '../lib.mjs';
export default async function(){
 await reseed();
 const {p,ctx,errs}=await device({mobile:true,vp:{width:390,height:844},clock:new Date()});
 p.setDefaultTimeout(7500);
 try{
  await login(p);
  const count=()=>p.evaluate(()=>[S.persons.length,S.clients.length]);
  const start=await count();
  const tap=sel=>p.locator(sel).tap();
  const tick=async(sel,text)=>{
   await p.clock.fastForward(60000);
   await p.fill(sel,text);
  };
  await p.evaluate(()=>{goBase('people');openPersonForm();});
  const name='Тест Временный';
  await p.fill('#pf_name',name);
  await p.fill('#pfPhones input','80000000333');
  const address='Тестовый адрес дома 1';
  for(let i=1;i<=address.length;i++)await tick('#pf_addr',address.slice(0,i));
  await tap('#mPerson .m-x');await p.waitForSelector('#cfCancel');
  check('После 20 минут ввода крестик срабатывает на касание',await p.isVisible('#cfOk'));
  await tap('#cfCancel');
  await p.fill('#pf_note','Заполнено вручную');
  await tap('#mPerson .mft .bgh');await p.waitForSelector('#cfCancel');
  check('Отмена открывает вопрос, текст остаётся в форме',await p.inputValue('#pf_addr')===address&&await p.isVisible('#cfOk'));
  await tap('#cfCancel');await p.focus('#pf_addr');await tap('#pfSave');
  await p.waitForSelector('#mPerson',{state:'hidden'});
  check('Сохранить после долгого ввода создаёт ровно одну карточку',(await count())[0]===start[0]+1&&await p.evaluate(n=>S.persons.filter(x=>x.name===n).length===1,name));
  await p.evaluate(()=>{goBase('clients');openNew('p:P0')});
  await tap('#mCBtn');
  const product='Тест долгого ввода 123';
  for(let i=1;i<=product.length;i++)await tick('#f_product',product.slice(0,i));
  await tick('#f_cost','98000');await tick('#f_price','132900');await tick('#f_prepay','30000');await tick('#f_months','6');
  await tap('#mClient .m-x');await p.waitForSelector('#cfCancel');
  check('После 25 минут работы в форме сделки крестик вызывает подтверждение',await p.isVisible('#cfAlternate'));
  await tap('#cfCancel');await p.focus('#f_months');await tap('#mCBtn');
  check('Переход из условий работает, осталось 102 900 на 6 месяцев',await p.evaluate(()=>field('schedBody').rows.length===6&&schedSum()===102900));
  await p.clock.fastForward(130000);
  await tap('#mCBtn');await p.waitForSelector('#mClient',{state:'hidden'});
  await p.waitForFunction(t=>S.clients.some(x=>x.product===t),product);
  check('Сделка и первый взнос записаны один раз',(await count())[1]===start[1]+1&&await p.evaluate(t=>{
   const c=S.clients.find(x=>x.product===t);return paysOf(c.id).filter(r=>r.type==='prepay'&&r.amount===30000).length===1&&S.kassaOps.filter(o=>o.refId===c.id&&o.type==='prepay_in').length===1;
  },product));
  noErrors('Долгое заполнение',errs);
 }catch(e){console.log('Долгая форма',await p.evaluate(()=>({open:document.querySelector('.mover.on')?.id,err:document.querySelector('.mover.on .form-error')?.innerText,dialog:field('confirmLayer')?.innerText,active:document.activeElement?.id})).catch(()=>null));throw e;}
 finally{await ctx.close();}
}
