// Интерфейс: перетаскивание колонок, телефоны поставщиков, проверка базы на странице кассы
import {reseed,device,login,check,noErrors,wait} from '../lib.mjs';
export default async function(){
  await reseed();
  const {p,errs,ctx}=await device();await login(p);
  // перетаскивание колонок мышью
  await p.evaluate(()=>openView('cols'));await wait(p,300);
  const names=()=>p.$$eval('#vwList .vw-row span',a=>a.map(x=>x.textContent));
  const n0=await names(),on0=await p.evaluate(()=>_vw.tmp.cols.filter(x=>x.on).map(x=>x.k).sort().join());
  const rows=await p.$$('#vwList .vw-row');const a=await rows[0].boundingBox(),c=await rows[3].boundingBox();
  await p.mouse.move(a.x+a.width/2,a.y+a.height/2);await p.mouse.down();
  for(let i=1;i<=12;i++){await p.mouse.move(a.x+a.width/2,a.y+a.height/2+(c.y+c.height*0.7-a.y-a.height/2)*i/12);await wait(p,16);}
  await p.mouse.up();await wait(p,200);
  const n1=await names();
  check('колонку можно перетащить мышью',n1[3]===n0[0],[n0.slice(0,4),n1.slice(0,4)]);
  check('галочки при перетаскивании не переключаются',on0===await p.evaluate(()=>_vw.tmp.cols.filter(x=>x.on).map(x=>x.k).sort().join()));
  await p.evaluate(()=>vwSave());await wait(p,500);
  await p.evaluate(()=>goTo('settings'));
  // Список успевает получить поставщика по подписке ещё до ответа на запись.
  await p.route('**/api/amana/commit',async route=>{
    const response=await route.fetch();
    await p.waitForFunction(()=>S.partners.includes('Эльдорадо'),null,{timeout:6000});
    await route.fulfill({response});
  },{times:1});
  await p.evaluate(async()=>{goTo('settings');document.getElementById('newPart').value='Эльдорадо';document.getElementById('newPartPh').value='89281112233';await addPart();});
  const supplierCards=name=>p.locator('#partList .sit > div:first-child').evaluateAll((cards,value)=>
    cards.filter(card=>card.textContent.trim()===value).length,name);
  check('справочники показывают одну карточку, даже если подписка пришла до ответа',await supplierCards('Эльдорадо')===1);
  await p.evaluate(()=>openNew('p:P3'));await wait(p,300);
  await p.fill('#f_partnerPhone','89990001122');await p.selectOption('#f_partner','Эльдорадо');
  check('телефон поставщика из настроек подставляется и не редактируется',await p.evaluate(()=>{const i=document.getElementById('f_partnerPhone');return i.value==='89281112233'&&i.readOnly;}));
  await p.selectOption('#f_partner','Сторонний');
  check('у «Стороннего» введённый номер сохраняется',await p.evaluate(()=>document.getElementById('f_partnerPhone').value==='89990001122'));
  await p.setViewportSize({width:320,height:640});
  await p.fill('#f_product','Тестовый товар');
  await p.fill('#f_price','132900');
  await p.click('#dealPartAdd');
  await p.fill('#dealPartName','Новый поставщик из сделки');
  await p.fill('#dealPartPhone','80000000002');
  await p.click('#mDealPartner button[type="submit"]');
  await p.waitForSelector('#mDealPartner',{state:'hidden'});
  const form=await p.evaluate(()=>({
    selected:document.getElementById('f_partner').value,
    count:[...document.getElementById('f_partner').options].filter(o=>o.value==='Новый поставщик из сделки').length,
    phone:document.getElementById('f_partnerPhone').value,
    product:document.getElementById('f_product').value,
    price:parseNum(document.getElementById('f_price').value)
  }));
  check('на телефоне новый поставщик выбирается один раз, его телефон подставляется и данные сделки сохраняются',
    form.selected==='Новый поставщик из сделки'&&form.count===1&&form.phone==='80000000002'&&
    form.product==='Тестовый товар'&&form.price===132900,form);
  await p.evaluate(()=>closeM('mClient'));
  await p.evaluate(()=>goTo('settings'));
  check('добавленный из сделки поставщик есть в справочниках в одном экземпляре',await supplierCards('Новый поставщик из сделки')===1);
  await p.click('.settings-jump button:nth-child(2)');
  const card=p.locator('#partList .sit').filter({hasText:'Новый поставщик из сделки'});
  await card.getByRole('button',{name:'Удалить'}).click();
  await p.click('#cfOk');
  await card.waitFor({state:'detached'});
  check('удаление убирает только выбранного поставщика',await supplierCards('Эльдорадо')===1&&await supplierCards('Новый поставщик из сделки')===0);
  await p.setViewportSize({width:1280,height:850});
  // проверка базы на странице кассы
  await p.evaluate(()=>goTo('kassa'));await wait(p,300);
  check('при отсутствии расхождений в кассе нет лишних блоков',await p.isHidden('#cashWarning')&&!await p.locator('#page-kassa #cashChecks').count());
  await p.evaluate(()=>openCashChecks());
  check('в безопасности есть «Проверка базы» без расхождений',/всё в порядке/.test(await p.$eval('#checkBadge',e=>e.textContent)));
  noErrors('интерфейс',errs);await ctx.close();
}
