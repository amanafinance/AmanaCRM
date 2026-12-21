// Пять сценариев из аудита. Отдельная временная база с известным остатком и одной отсрочкой.
import {device,login,reseed,check,noErrors,PB_URL,pbAdmin} from '../lib.mjs';

export async function auditFixture({contact=false}={}){
  await reseed({empty:true});
  const docs=[],add=(c,id,data)=>docs.push({c,id,data});
  const day=n=>{const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()+n);return d;};
  const date=n=>day(n).toLocaleDateString('ru-RU'),stamp=n=>({$date:day(n).toISOString()});
  const wallet={name:'Наличные',type:'cash',balance:26000,isDefault:true};
  add('wallets','w1',wallet);
  function deal(i,cost,sizes,days,paid,defer){
    const id='c'+i,contractId='26-00'+i,name='Клиент '+i;
    const c={name,contractId,product:'Товар '+i,partner:'Поставщик '+i,phones:[],guarantors:[],date:date(-85),
      createdAt:stamp(-85),price:sizes.reduce((a,b)=>a+b),months:sizes.length,prepay:0,cost,defer};
    if(contact&&i===26)Object.assign(c,{name:'Анна Соколова',phones:['80001000006'],whatsapp:'80001000008',comment:'Позвонить в 18 часов'});
    sizes.forEach((v,j)=>{c['размер'+(j+1)]=v;c['дата'+(j+1)]=date(days[j]);});
    add('clients',id,c);
    if(!paid)return;
    const fields={contractId,amount:paid,wallet:'w1',date:stamp(-25),dateStr:date(-25)};
    add('payments','p'+i,{...fields,clientId:id,name:c.name,type:'payment',payType:wallet.name,kassaOpId:'k'+i});
    add('kassaOps','k'+i,{...fields,type:'payment_in',walletName:wallet.name,auto:true,refType:'client',refId:id,paymentId:'p'+i});
  }
  deal(26,30000,[12000,12000,12000,12000],[-55,-25,-10,20],16000);
  deal(25,400000,[7000,565000],[-5,25]);
  deal(24,8000,[10000],[-30],10000);
  deal(23,11000,[14000],[-5],0,{1:{date:day(3).toLocaleDateString('sv-SE'),note:'Перенос'}});
  const res=await fetch(PB_URL+'/api/amana/test/seed',{method:'POST',
    headers:{'Content-Type':'application/json',Authorization:await pbAdmin()},body:JSON.stringify({docs})});
  if(!res.ok)throw Error('Не создана тестовая база');
}
export default async function(){
  await auditFixture();
  const {p,ctx,errs}=await device({mobile:true,vp:{width:320,height:740}});
  const other=await device();
  try{
    p.setDefaultTimeout(7500);
    await Promise.all([login(p),login(other.p)]);
    const fits=()=>p.evaluate(()=>[...document.querySelectorAll('.confirm-box,.confirm-msg,.confirm-actions,.settings-jump')].every(e=>e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().right<=innerWidth+1));
    await p.evaluate(()=>{goTo('finance');setFinanceTab('money');});
    const group=p.locator('.overdue-group');
    const texts=(await group.allTextContents()).map(s=>s.replace(/\s/g,''));
    check('13. У каждой группы своя сумма, доля и число договоров',texts.length===3&&
      texts[0].includes('27000₽·4,4%·2договора')&&texts[1].includes('41000₽·6,6%·3договора')&&texts[2].includes('14000₽·2,3%·1договор'),texts);
    for(const [i,n] of [3,4,1].entries()){
      await group.nth(i).locator('summary').click();
      check('13. В группе '+(i+1)+' каждый платёж показан один раз',await group.nth(i).locator('button:visible').count()===n);
    }
    await group.last().locator('button').click();
    check('13. Из расшифровки открывается нужный договор',await p.evaluate(()=>pageOn('client')&&S.curClient==='c23'));
    await p.evaluate(()=>{goTo('kassa');openKassaOp();});
    const find=number=>p.fill('#koClientSearch','26-00'+number);
    const pick=async n=>{await find(n);await p.click('.purchase-option');};
    await pick(26);await find(25);await p.press('#koClientSearch','Enter');
    check('01. После исправления цифры нет старой привязки и суммы, Enter ничего не записал',
      await p.evaluate(()=>!field('koClientId').value&&!field('koAmt').value&&!field('koDesc').value&&field('koCommit').disabled&&S.kassaOps.length===2));
    await pick(25);await p.fill('#koAmt','3000');await pick(24);
    check('01. Для суммы, введённой вручную, есть выбор на узком экране',await p.isVisible('#cfAlternate')&&await fits());
    await p.click('#cfAlternate');
    check('03. Договор погашен клиентом, но закупка доступна с ручной суммой',await p.evaluate(()=>field('koClientId').value==='c24'&&parseNum(field('koAmt').value)===3000));
    await p.click('#koCommit');
    await p.waitForFunction(()=>purchasePaid('c24')===3000&&!field('mKassa').classList.contains('on'));
    await p.evaluate(()=>openKassaOp());await pick(24);
    check('01, 03. Осталось 5 000 поставщику, у клиента ноль, остальные договоры без закупок',
      await p.evaluate(()=>parseNum(field('koAmt').value)===5000&&getStats(S.clients.find(x=>x.id==='c24')).balance===0&&
        purchasePaid('c25')===0&&purchasePaid('c26')===0&&walletByVal('w1').balance===23000));
    await p.evaluate(()=>{closeM('mKassa');openPay('c26',2);});
    await p.fill('#mpAmt','12000');await p.click('[onclick="confirmPay()"]');
    const preview=async()=> (await p.innerText('.confirm-msg')).replace(/\s/g,'');
    const msg=await preview();
    check('05. Разбивка, просрочка и остаток видны до записи, на кнопке сумма',
      msg.includes('32000₽→20000₽')&&msg.includes('20000₽→8000₽')&&msg.includes('8000₽·закрыт')&&msg.includes('4000₽·останется8000₽')&&
      (await p.innerText('#cfOk')).replace(/\s/g,'')==='Записать12000₽'&&await fits(),msg);
    // Вторая оплата ровно между нажатием кнопки и проверкой на сервере.
    await p.route('**/api/amana/commit',async route=>{
      await other.p.evaluate(async()=>{_cid='c26';await savePay(5000,'w1');});
      await route.continue();
    },{times:1});
    await p.click('#cfOk');
    await p.waitForSelector('.confirm-msg:has-text("Данные изменились")');
    await p.waitForFunction(()=>walletByVal('w1').balance===28000);
    check('05. Сервер отклонил устаревшую оплату и показан свежий расчёт',
      (await preview()).includes('27000₽→15000₽')&&await p.evaluate(()=>paysOf('c26').length===2&&walletByVal('w1').balance===28000));
    await p.click('#cfOk');
    await p.waitForFunction(()=>paysOf('c26').length===3&&!field('mPay').classList.contains('on'));
    check('05. После повторного подтверждения деньги зачислены один раз',
      await p.evaluate(()=>getStats(S.clients.find(x=>x.id==='c26')).balance===15000&&walletByVal('w1').balance===40000));
    await p.evaluate(()=>openPay('c23',1));await p.fill('#mpAmt','14000');await p.click('[onclick="confirmPay()"]');
    check('05. Неистёкшая отсрочка не даёт просрочку в подтверждении',(await preview()).includes('отсрочек0₽→0₽'));
    await other.p.evaluate(async()=>{_cid='c23';await savePay(1000,'w1');});
    await p.waitForFunction(()=>paysOf('c23').length===1);
    await p.click('#cfOk');
    check('05. Завышенная после другой оплаты сумма не проходит',await p.evaluate(()=>field('mpAmt').getAttribute('aria-invalid')==='true'&&paysOf('c23').length===1));
    await p.evaluate(()=>closeM('mPay'));
    await p.evaluate(()=>goTo('settings'));
    check('09. На телефоне доступны быстрые переходы',await p.locator('.settings-jump button:visible').count()===4&&await fits());
    await p.fill('#sellerNameSetting','Учебный продавец');await p.click('.settings-jump button:last-child');await p.fill('#waSoon','Тестовое сообщение');
    await p.evaluate(()=>goTo('dashboard'));await p.click('#cfCancel');
    check('09. Остаться сохраняет оба черновика',await p.evaluate(()=>pageOn('settings')&&settingsDrafts.size===2&&field('waSoon').value==='Тестовое сообщение'));
    await ctx.setOffline(true);
    await p.evaluate(()=>goTo('dashboard'));await p.click('#cfOk');
    await p.waitForFunction(()=>!savingSettings);
    check('09. Без связи черновики не пропадают',await p.evaluate(()=>pageOn('settings')&&settingsDrafts.size===2&&field('sellerNameSetting').value==='Учебный продавец'&&field('waSoon').value==='Тестовое сообщение'));
    await ctx.setOffline(false);
    await p.evaluate(()=>history.back());await p.click('#cfOk');
    await p.waitForFunction(()=>pageOn('kassa')&&!settingsDrafts.size);
    await other.p.waitForFunction(()=>sellerDetails.name==='Учебный продавец'&&S.wa.soon==='Тестовое сообщение');
    check('09. Назад позволяет сохранить оба раздела вместе',await other.p.evaluate(()=>sellerDetails.name==='Учебный продавец'&&S.wa.soon==='Тестовое сообщение'));
    await p.evaluate(()=>goTo('settings'));await p.fill('#sellerNameSetting','Отменённая правка');
    await p.evaluate(()=>goTo('dashboard'));await p.click('#cfAlternate');
    check('09. Отказ возвращает сохранённые значения',await p.evaluate(()=>pageOn('dashboard')&&field('sellerNameSetting').value==='Учебный продавец'&&!settingsDrafts.size));
    noErrors('Аудит',errs.concat(other.errs));
  }finally{await ctx.close();await other.ctx.close();}
}
