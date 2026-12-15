import fs from 'node:fs/promises';
import {createHash,randomInt,randomUUID} from 'node:crypto';
import {device,login,reseed,check,noErrors,PB_URL,pbAdmin,authToken} from '../lib.mjs';

const origin='https://amanafinance.ru', url=PB_URL+'/api/amana/cabinet';
const json={'Content-Type':'application/json'};
const post=(endpoint,body,headers={})=>fetch(endpoint,{method:'POST',headers:{...json,...headers},body:JSON.stringify(body)});
const read=(body,from=origin)=>post(url,body,{Origin:from});
const access=(token,action,version='',personId='buyer')=>post(url+'/access',{action,version,personId},{Authorization:token});
const item=(c,id,data)=>({c,id,data});
const seed=async(...docs)=>{
  const response=await post(PB_URL+'/api/amana/test/seed',{docs},{Authorization:await pbAdmin()});
  if(!response.ok)throw Error('Не удалось создать учебные данные');
};
const asDay=d=>new Date(Date.now()+10800000+d*86400000).toISOString().slice(0,10);
const ru=d=>asDay(d).split('-').reverse().join('.');
const stamp=d=>({$date:asDay(d)+'T09:00:00.000Z'});
const compact=async locator=>(await locator.innerText()).replace(/\s/g,'');
const scheduleLabels=['Оплачен','Оплачен частично','Просрочен','Ожидается','Ожидается','Погашен скидкой'];
async function checkSchedule(card){
  await card.click();
  const details=card.locator('.ac-details');
  await details.waitFor({state:'visible'});
  const labels=await details.locator('.ac-status').allTextContents();
  const text=await compact(details);
  check('График использует статусы CRM и отдельно показывает закрытые платежи',
    JSON.stringify(labels)===JSON.stringify(scheduleLabels)&&text.includes('Закрыто2из6')&&
    (await compact(card.locator('.ac-arrears')))==='Просрочено17150₽');
  check('До конца отсрочки частичная оплата показывает взнос и остаток без просрочки',
    (await compact(details.locator('.ac-row').nth(1))).includes(ru(6)+'Платёж2Сучётомотсрочки')&&
    (await compact(details.locator('.ac-split')))==='Внесено3000,25₽Осталось14149,75₽');
  check('В карточке есть условия, без списка операций и суммы с первым взносом',
    text.includes('Стоимость132900₽Первыйвзнос30000₽Скидка17150₽')&&
    !text.includes('Историяплатежей')&&!text.includes('Внесеноспервымвзносом'));
}
// Номера создаются только для временной базы, с несуществующим кодом зоны 000.
const suffix=randomInt(100000,1000000);
const testPhone=n=>'8000'+suffix+n;
const mobile=testPhone(1),contract='26-0026';
const formattedMobile=mobile.replace(/^8(\d{3})(\d{3})(\d{2})(\d{2})$/,'+7 ($1) $2-$3-$4');
const person={name:'Учебный покупатель',phones:[mobile],whatsapp:testPhone(2),addr:'Скрытый адрес',no:'К-00010'};
const deal={contractId:contract,clientPid:'buyer',phones:[testPhone(3)],name:person.name,product:'Товар <b>тест</b>',
  months:6,price:132900,cost:110000,prepay:30000,partner:'Скрытый поставщик',comment:'Скрытая заметка',
  date:ru(-120),createdAt:stamp(-120),guarantors:[{name:'Поручитель',phones:[testPhone(4)]}],
  defer:{2:{date:asDay(6),note:'Скрытый комментарий'}}};
[-65,-35,-5,0,25,55].forEach((days,i)=>{deal['размер'+(i+1)]=17150;deal['дата'+(i+1)]=ru(days);});
async function fixture(){
  await reseed({empty:true});
  const payment=(id,type,amount)=>item('payments',id,{clientId:'deal',type,amount,date:stamp(-40),wallet:'w1',note:'Скрытая оплата'});
  await seed(item('persons','buyer',person),item('clients','deal',deal),
    item('persons','namesake',{...person,no:'К-1000000'}),
    item('clients','other',{...deal,contractId:'26-0027',clientPid:'namesake',product:'Скрытый товар',
      guarantors:[{name:person.name,pid:'buyer'}]}),
    item('clients','old',{...deal,contractId:'00027',clientPid:'',phones:[mobile]}),
    item('wallets','w1',{name:'Наличные',type:'cash',balance:50150.25,isDefault:true}),
    payment('pre','prepay',30000),payment('paid','payment',20150.25),payment('discount','discount',17150),
    item('payments','unrelated',{clientId:'old',type:'payment',amount:4000,date:stamp(-1)}));
}

export default async function(){
  await fixture();
  const {p,ctx,errs}=await device({mobile:true,vp:{width:320,height:740}});
  const admin={Authorization:await pbAdmin()};
  try{
    p.setDefaultTimeout(7500);
    await login(p);
    const token=await p.evaluate(()=>window.DB.pb.authStore.token);
    const limited=randomUUID()+'@example.test',password=randomUUID();
    await post(PB_URL+'/api/collections/users/records',{email:limited,password,passwordConfirm:password,verified:true,perms:',deal_edit,'},admin);
    const staff=await authToken(limited,password);
    const denied=await Promise.all(['preview','issue','status','copy','revoke'].map(a=>access(staff,a)));
    check('Управление и просмотр доступны только владельцу',denied.every(r=>r.status===403)&&(await access('','issue')).status===401);
    const options=await fetch(url,{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'}});
    check('Сайт может отправить POST с JSON',options.ok&&[origin,'*'].includes(options.headers.get('access-control-allow-origin')));
    await p.evaluate(()=>openPerson('p:buyer'));
    const open=async()=>{
      await p.click('#personCabinet');
      await p.waitForSelector('#cabinetIssue:visible');
    };
    const close=()=>p.click('#cabinetClose');
    await open();
    await p.click('#cabinetOpen');
    await p.waitForSelector('#cabinetView .ac-deal');
    check('Просмотр до выдачи кода показывает только покупки клиента',await p.locator('#cabinetView button.ac-deal').count()===1&&
      (await p.innerText('#cabinetView')).includes(contract)&&!(await p.innerText('#cabinetView')).includes('Скрыт')&&
      !(await (await access(token,'status')).json()).active);
    await checkSchedule(p.locator('#cabinetView .ac-deal'));
    check('В предпросмотре открывается только выбранная рассрочка',await p.isVisible('#cabinetView .ac-detail')&&
      !await p.isVisible('#cabinetView .ac-top')&&!await p.isVisible('#cabinetView button.ac-deal'));
    await p.getByRole('button',{name:'Все рассрочки',exact:true}).click();
    check('Все рассрочки возвращает к списку в предпросмотре',await p.isVisible('#cabinetView .ac-top')&&!await p.isVisible('.ac-details'));
    await p.click('#cabinetBack');
    await p.click('#cabinetIssue');
    await p.waitForSelector('#cabinetCode:visible');
    const code=await p.textContent('#cabinetCode');
    const keys={number:person.no,phone:formattedMobile,code:code.toLowerCase()};
    check('Управление кабинетом помещается на 320 px',code.length===19&&await p.evaluate(()=>{
      const m=document.querySelector('#mCabinet .modal');return m.scrollWidth<=m.clientWidth+1&&
        document.documentElement.scrollWidth<=innerWidth+1;
    }));
    const current=await (await access(token,'status')).json();
    check('Обычный просмотр не раскрывает код, устаревшие запросы отклоняются',current.active&&!current.code&&
      (await access(token,'issue')).status===409&&(await access(token,'copy')).status===409);
    await close();
    check('После закрытия код и выписка очищены',!(await p.textContent('#cabinetCode'))&&!(await p.textContent('#cabinetView')));
    await p.evaluate(()=>{
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.testCopied=text;}}});
      openC('deal');
    });
    await p.click('#cDetail .cd-more summary');
    await p.getByRole('button',{name:'Личный кабинет',exact:true}).click();
    await p.click('#cabinetCopy');
    await p.waitForFunction(()=>window.testCopied);
    check('Тот же код можно скопировать из сделки после закрытия окна',
      (await p.evaluate(()=>window.testCopied))===code&&(await (await access(token,'status')).json()).version===current.version);
    await close();
    await p.evaluate(()=>openPerson('p:buyer'));
    const list=async(c,headers)=>(await (await fetch(PB_URL+'/api/collections/'+c+'/records',{headers})).json()).items||[];
    const history=await list('journal',admin),saved=await list('cabinetProfiles',admin);
    check('Коды зашифрованы, прямое чтение коллекции закрыто, в журнале нет секретов',
      !(await list('cabinetProfiles',{Authorization:token})).length&&saved.length===1&&!!saved[0].sealed&&
      history.some(x=>x.data.type==='Выдан код кабинета')&&history.some(x=>x.data.type==='Получен код кабинета')&&
      ![code,code.replaceAll('-','')].some(s=>JSON.stringify([history,saved]).includes(s)));
    const legacyCode=Array.from({length:16},()=>randomInt(2,10)).join('');
    const old=await post(PB_URL+'/api/collections/cabinetAccess/records',{
      deal:'deal',binding:'test',digest:createHash('sha256').update(legacyCode).digest('hex')},admin);
    const wrong=[{...keys,phone:deal.guarantors[0].phones[0]},{...keys,phone:person.whatsapp},{...keys,phone:deal.phones[0]},
      {...keys,number:'К-1000000'},{...keys,code:legacyCode},{contract,phone:mobile,code}];
    const failures=await Promise.all(wrong.map(k=>read(k)));
    check('Номер договора, прежний код, WhatsApp, поручитель и чужой профиль не подходят',
      old.ok&&failures.every(x=>x.status===403)&&new Set(await Promise.all(failures.map(x=>x.text()))).size===1);
    check('Другому сайту и запросу через адресную строку данные не выдаются',
      (await read(keys,'https://example.org')).status===403&&!(await fetch(url)).ok);
    const response=await read(keys),profile=await response.json(),data=profile.deals[0];
    check('Кабинет изолирован даже при одинаковых ФИО и телефоне',response.ok&&response.headers.get('cache-control')?.includes('no-store')&&
      profile.number===person.no&&profile.name===person.name&&profile.deals.length===1&&data.contract===contract&&
      Object.keys(data).sort().join(',')==='balance,contract,discount,months,overdue,payments,prepay,price,product'&&
      data.payments.every(x=>Object.keys(x).sort().join(',')==='amount,date,deferred,left,month,paid,status')&&!JSON.stringify(profile).includes('Скрыт'));
    const crm=await p.evaluate(()=>{const c=S.clients.find(x=>x.id==='deal'),s=getStats(c);return [s.balance,payableOverdue(c,s),s.received];});
    check('Первый взнос учтён один раз, скидка с конца, оплаты с начала',
      data.balance===65599.75&&crm[2]===50150.25&&data.discount===17150&&data.payments[5].status==='скидка'&&
      data.payments[5].paid===0&&data.payments[1].paid===3000.25&&data.payments[1].left===14149.75);
    check('Суммы совпадают с CRM, отсрочка и сегодняшний платёж не просрочены',
      crm[0]===data.balance&&crm[1]===data.overdue&&data.overdue===17150&&
      data.payments[1].date===ru(6)&&data.payments[1].deferred&&data.payments[1].status==='частично_будущее'&&data.payments[3].status==='ожидается');
    const second={...deal,contractId:'26-10000',months:1,price:8100,cost:7000,prepay:0,
      product:'Планшет',дата1:ru(0),размер1:8100};
    await seed(item('clients','new',second),item('clients','done',{...second,contractId:'26-0025',product:'Наушники',archived:true}),
      item('payments','paidExtra',{clientId:'new',type:'payment',amount:100.35,date:stamp(-2)}),
      item('payments','full',{clientId:'done',type:'payment',amount:8100,date:stamp(-15)}));
    const updated=await (await read({...keys,number:'k 00010'})).json(),s=updated.summary;
    check('Новая покупка появляется без перевыпуска кода, закрытая остаётся в истории',
      updated.deals.length===3&&updated.deals.some(x=>x.contract==='26-10000')&&s.active===2&&s.completed===1);
    check('Ближайшая дата собирает остатки платежей всех сделок, просрочка не прибавляется дважды',
      s.next.date===ru(0)&&s.next.amount===25149.65&&s.overdue===17150&&s.balance===73599.40);
    const preview=await (await access(token,'preview')).json();
    check('Владелец видит ту же сводку без секретов',preview.summary.balance===s.balance&&preview.deals.length===3&&
      !preview.code&&!preview.phone&&!preview.version);
    check('Клиент и владелец не получают историю операций и итог с первым взносом',
      [...updated.deals,...preview.deals].every(d=>!('history' in d)&&!('received' in d)));
    if(process.env.CALCULATOR_HTML)await site(p,keys);
    await seed(item('clients','new',{...second,дата1:ru(-1)}));
    await open();await p.click('#cabinetOpen');
    const late=p.locator('#cabinetView .ac-deal[data-contract="26-10000"]');
    await late.click();
    check('После срока просрочена только неоплаченная часть платежа',
      (await late.locator('.ac-status').innerText())==='Просрочен частично'&&
      (await compact(late.locator('.ac-split')))==='Внесено100,35₽Просрочено7999,65₽'&&
      (await compact(late.locator('.ac-arrears')))==='Просрочено7999,65₽');
    await p.click('#cabinetBack');
    check('Назад в окне CRM возвращает к трём договорам клиента',await p.locator('#cabinetView button.ac-deal').count()===3);
    await p.click('#cabinetBack');
    await p.click('#cabinetIssue');await p.click('#cfOk');
    await p.waitForSelector('#cabinetCode:visible');
    const next={...keys,code:await p.textContent('#cabinetCode')};
    check('Перевыпуск отзывает прежний код и защищает от действий второй вкладки',
      (await read(keys)).status===403&&(await read(next)).ok&&(await access(token,'revoke',current.version)).status===409);
    await p.click('#cabinetRevoke');await p.click('#cfOk');await p.waitForSelector('#cabinetIssue:visible');
    check('Закрытие доступа действует сразу на все сделки',(await read(next)).status===403&&!(await list('cabinetProfiles',admin)).length);
    const issued=await (await access(token,'issue')).json();
    const newer={...keys,code:issued.code};
    await seed(item('persons','buyer',{...person,phones:[testPhone(6)]}));
    check('После смены телефона код не подходит со старым или новым номером',
      (await read(newer)).status===403&&(await read({...newer,phone:testPhone(6)})).status===403);
    await seed(item('persons','buyer',person));
    check('Возврат прежнего телефона не восстанавливает код',!(await (await access(token,'status')).json()).active);
    const twin=await (await access(token,'issue','','namesake')).json();
    const other=await (await read({...keys,number:twin.number,code:twin.code})).json();
    check('Семизначный номер и однофамилец с тем же телефоном получают только свои покупки',
      other.deals.length===1&&other.deals[0].contract==='26-0027');
    await seed(item('persons','empty',{...person,no:'К-00012',phones:[]}));
    const empty=await (await access(token,'preview','','empty')).json();
    check('Клиент без покупок и телефона доступен для просмотра, но не для выдачи кода',!empty.deals.length&&
      !empty.summary.next&&empty.summary.balance===0&&(await access(token,'issue','','empty')).status===409);
    await seed(item('clients','malformed',{...second,contractId:'26-0028',дата1:'31.02.2026'}));
    const partial=await (await access(token,'preview')).json();
    check('Ошибка даты в одном графике не скрывает остальные сделки и не занижает итог',
      partial.summary===null&&partial.deals.filter(x=>x.unavailable).length===1&&partial.deals.filter(x=>!x.unavailable).length===3);
    await seed(item('persons','namesake',{...person,no:'К-1000000',phones:[formattedMobile]}));
    check('Изменение только формата телефона сохраняет код',
      (await (await access(token,'status','','namesake')).json()).active);
    await fetch(PB_URL+'/api/collections/persons/records/namesake',{method:'DELETE',headers:admin});
    await seed(item('persons','namesake',{...person,no:'К-1000000'}));
    check('При удалении профиля доступ не наследуется даже с прежним идентификатором',
      !(await (await access(token,'status','','namesake')).json()).version);
    let status=0;
    for(let i=0;i<22&&status!==429;i++)status=(await read({})).status;
    check('Ограничена частота обращений',status===429);
    noErrors('Кабинет в CRM',errs);
  }finally{await ctx.close();}
}

// Дополнительная сквозная проверка с HTML из отдельного репозитория calculator.
// Внешние сайты не открываются, оба адреса обслуживаются локально.
async function site(owner,keys){
  const html=await fs.readFile(process.env.CALCULATOR_HTML,'utf8');
  const js=await fs.readFile(new URL('../../vendor/amana-cabinet/view.js',import.meta.url),'utf8');
  const {ctx,p,errs}=await device({mobile:true,vp:{width:320,height:740}});
  try{
    const traffic=[];
    let pause=false;
    p.setDefaultTimeout(7500);
    await p.route(origin+'/',route=>route.fulfill({contentType:'text/html',body:html}));
    await p.route('https://crm-amana.ru/vendor/amana-cabinet/view.js?v=3',route=>route.fulfill({
      contentType:'text/javascript',body:js,headers:{'Access-Control-Allow-Origin':origin}}));
    await p.route('https://crm-amana.ru/api/amana/cabinet',async route=>{
      const req=route.request();
      traffic.push(req);
      const response=await read(req.postDataJSON());
      const body=await response.text();
      if(pause)await new Promise(r=>setTimeout(r,350));
      await route.fulfill({status:response.status,body,headers:{'Content-Type':'application/json','Access-Control-Allow-Origin':origin}}).catch(()=>{});
    });
    await p.goto(origin+'/#lk');
    await p.fill('#inputCustomer','26-0001');await p.fill('#inputPhone',keys.phone);
    await p.fill('#inputCode',keys.code);await p.press('#inputCode','Enter');
    check('Форма запрашивает номер клиента, номер договора отклоняет до запроса',
      (await p.getAttribute('#inputCustomer','placeholder'))==='К-00010'&&traffic.length===0&&
      (await p.innerText('#loginError')).includes('К-00010'));
    await p.fill('#inputCustomer','K-00010');
    await p.press('#inputCode','Enter');
    await p.waitForSelector('#dashboardSection.visible');
    const fits=()=>p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&
      [...document.querySelectorAll('.dashboard.visible,.ac-summary,.ac-row,.ac-stat,.ac-status,.ac-figures,.ac-figure')].every(e=>e.scrollWidth<=e.clientWidth+1));
    const stats=async()=> (await p.innerText('.ac-top')).replace(/\s/g,'');
    const card=p.locator('.ac-deal[data-contract="26-0026"]');
    check('Сайт на 320 px показывает общую сумму и три рассрочки без графиков',
      (await stats()).includes('73599,4')&&await fits()&&await p.locator('button.ac-deal').count()===3&&!await p.isVisible('.ac-details'));
    await p.evaluate(()=>window.scrollTo({top:180,behavior:'instant'}));
    const top=await p.evaluate(()=>scrollY);
    await checkSchedule(card);
    check('Отдельный экран графика без списка и данных других договоров',
      await fits()&&await p.locator('.ac-deal').count()===1&&!await p.isVisible('.ac-top')&&
      p.url()===origin+'/#lk'&&await p.evaluate(()=>scrollY===0&&!JSON.stringify(history.state).includes('26-0026'))&&
      (await p.innerText('.ac-details')).includes('Платёж 6')&&
      (await p.innerText('#customerPortfolio')).includes('<b>тест</b>')&&!await p.locator('#customerPortfolio b').count());
    check('Данные входят только в тело запроса, нет токена сотрудника и сохранённого пароля',
      traffic.length===1&&traffic[0].method()==='POST'&&!traffic[0].url().includes('?')&&!traffic[0].headers().authorization&&
      await p.evaluate(()=>!localStorage.length&&!sessionStorage.length&&document.querySelector('#inputCode').value===''));
    await p.evaluate(()=>scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
    check('Кнопка возврата остаётся видна внизу графика',await p.locator('.ac-back').evaluate(b=>{
      const r=b.getBoundingClientRect();return r.top>=document.querySelector('.site-header').getBoundingClientRect().bottom&&r.bottom<=innerHeight;
    }));
    await p.click('.ac-back');
    await p.waitForSelector('.ac-top');
    check('Все рассрочки возвращает к той же позиции и карточке',await p.evaluate(y=>Math.abs(scrollY-y)<2,top)&&
      await card.evaluate(b=>document.activeElement===b)&&!await p.isVisible('.ac-details'));
    await card.click();
    await p.goBack();await p.waitForSelector('.ac-top');
    check('Назад в браузере открывает список без повторного входа',await p.locator('button.ac-deal').count()===3&&traffic.length===1);
    await p.goForward();await p.waitForSelector('.ac-detail');
    check('Вперёд снова открывает нужную рассрочку',await card.isVisible()&&traffic.length===1);
    await owner.evaluate(async()=>{_cid='deal';await savePay(500,'w1');});
    await p.click('#cabinetRefresh');
    await p.waitForFunction(()=>!document.querySelector('#cabinetRefresh').disabled);
    check('При обновлении открыт тот же договор с новым остатком',await p.isVisible('.ac-details')&&
      (await compact(card.locator('.ac-summary'))).includes('65099,75₽'));
    await p.click('.ac-back');await p.waitForSelector('.ac-top');
    check('Оплата из CRM уменьшила итог в списке',(await stats()).includes('73099,4'));
    await card.click();
    await p.setViewportSize({width:1280,height:850});
    check('Кабинет помещается на компьютере',await fits());
    pause=true;await p.click('#cabinetRefresh');await p.click('#cabinetLogout');
    await p.waitForTimeout(500);
    check('Запоздалый ответ не открывает кабинет после выхода',
      await p.isVisible('#loginSection')&&!(await p.textContent('#customerPortfolio')));
    await p.goBack();await p.goForward();
    check('История браузера после выхода не восстанавливает данные',!(await p.textContent('#customerPortfolio')));
    noErrors('Кабинет на сайте',errs);
  }finally{await ctx.close();}
}
