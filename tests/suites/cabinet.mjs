import fs from 'node:fs/promises';
import {device,login,reseed,check,noErrors,PB_URL,pbAdmin,authToken} from '../lib.mjs';

const origin='https://amanafinance.ru', url=PB_URL+'/api/amana/cabinet';
const json={'Content-Type':'application/json'};
const post=(endpoint,body,headers={})=>fetch(endpoint,{method:'POST',headers:{...json,...headers},body:JSON.stringify(body)});
const read=(body,from=origin)=>post(url,body,{Origin:from});
const access=(token,action,version='',id='deal')=>post(url+'/access',{action,version,id},{Authorization:token});
const item=(c,id,data)=>({c,id,data});
const seed=async(...docs)=>{
  const response=await post(PB_URL+'/api/amana/test/seed',{docs},{Authorization:await pbAdmin()});
  if(!response.ok)throw Error('Не удалось создать учебные данные');
};
const asDay=d=>new Date(Date.now()+10800000+d*86400000).toISOString().slice(0,10);
const ru=d=>asDay(d).split('-').reverse().join('.');
const stamp=d=>({$date:asDay(d)+'T09:00:00.000Z'});
const mobile='80001000001',contract='26-0026';
const person={name:'Учебный клиент',phones:[mobile],whatsapp:'80001000002',addr:'Скрытый адрес',no:'К-00001'};
const deal={contractId:contract,clientPid:'buyer',phones:['80001000003'],name:person.name,product:'Товар <b>тест</b>',
  months:6,price:132900,cost:110000,prepay:30000,partner:'Скрытый поставщик',comment:'Скрытая заметка',
  date:ru(-120),createdAt:stamp(-120),guarantors:[{name:'Поручитель',phones:['80001000004']}],
  defer:{2:{date:asDay(6),note:'Скрытый комментарий'}}};
[-65,-35,-5,0,25,55].forEach((days,i)=>{deal['размер'+(i+1)]=17150;deal['дата'+(i+1)]=ru(days);});
async function fixture(){
  await reseed({empty:true});
  const payment=(id,type,amount)=>item('payments',id,{clientId:'deal',type,amount,date:stamp(-40),wallet:'w1',note:'Скрытая оплата'});
  await seed(item('persons','buyer',person),item('clients','deal',deal),
    item('clients','old',{...deal,contractId:'00027',clientPid:'',phones:[mobile]}),
    item('wallets','w1',{name:'Наличные',type:'cash',balance:50150.25,isDefault:true}),
    payment('pre','prepay',30000),payment('paid','payment',20150.25),payment('discount','discount',17150),
    item('payments','unrelated',{clientId:'old',type:'payment',amount:4000,date:stamp(-1)}));
}

export default async function(){
  await fixture();
  const {p,ctx,errs}=await device({mobile:true,vp:{width:320,height:740}});
  const admin={Authorization:await pbAdmin()};
  const token=await authToken('a@test.ru','test12345');
  try{
    p.setDefaultTimeout(7500);
    const limited='cabinet-staff@test.ru',password='test-staff-12';
    await post(PB_URL+'/api/collections/users/records',{email:limited,password,passwordConfirm:password,verified:true,perms:',deal_edit,'},admin);
    const staff=await authToken(limited,password);
    check('Код выдаёт только владелец',(await access(staff,'issue')).status===403&&
      (await access('','issue')).status===401);
    const options=await fetch(url,{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'}});
    check('Сайт может отправить POST с JSON',options.ok&&[origin,'*'].includes(options.headers.get('access-control-allow-origin')));
    await login(p);
    await p.evaluate(()=>openC('deal'));
    const open=async()=>{
      await p.click('#cDetail .cd-more summary');
      await p.getByRole('button',{name:'Личный кабинет',exact:true}).click();
      await p.waitForSelector('#cabinetIssue:visible');
    };
    await open();
    await p.click('#cabinetIssue');
    await p.waitForSelector('#cabinetCode:visible');
    const code=await p.textContent('#cabinetCode');
    const keys={contract,phone:'+7 (000) 100-00-01',code:code.toLowerCase()};
    check('Код выдан в карточке, окно помещается на 320 px',code.length===19&&await p.evaluate(()=>{
      const m=document.querySelector('#mCabinet .modal');return m.scrollWidth<=m.clientWidth+1;
    }));
    const current=await (await access(token,'status')).json();
    check('Код не выдаётся повторно и защищён от одновременной замены',current.active&&!current.code&&(await access(token,'issue')).status===409);
    await p.click('#mCabinet .mft button');
    check('После закрытия код очищен',!(await p.textContent('#cabinetCode')));
    const all=await (await fetch(PB_URL+'/api/collections/cabinetAccess/records',{headers:{Authorization:token}})).json();
    const history=await (await fetch(PB_URL+'/api/collections/journal/records',{headers:admin})).json();
    const saved=await (await fetch(PB_URL+'/api/collections/cabinetAccess/records',{headers:admin})).json();
    check('Обычное API закрыто, в журнале и списке разрешений нет кода',!all.items?.length&&saved.items.length===1&&
      history.items.some(x=>x.data.type==='Выдан код кабинета')&&![code,code.replaceAll('-','')].some(s=>JSON.stringify([history,saved]).includes(s)));
    const wrong=[{...keys,phone:'80001000004'},{...keys,phone:person.whatsapp},{...keys,phone:deal.phones[0]},
      {...keys,contract:'00027'},{...keys,code:'AAAAAAAAAAAAAAAA'},{contract,phone:mobile}];
    const failures=await Promise.all(wrong.map(k=>read(k)));
    check('Поручитель, WhatsApp, старый телефон, чужой договор и неверный код не подходят',
      failures.every(x=>x.status===403)&&new Set(await Promise.all(failures.map(x=>x.text()))).size===1);
    check('Другому сайту и запросу через адресную строку данные не выдаются',
      (await read(keys,'https://example.org')).status===403&&!(await fetch(url)).ok);
    const response=await read(keys),data=await response.json();
    check('Одна выписка без секретов, внутренних сведений и кэширования',response.ok&&response.headers.get('cache-control')?.includes('no-store')&&
      Object.keys(data).sort().join(',')==='balance,contract,discount,months,overdue,payments,prepay,price,product,received'&&
      data.payments.every(x=>Object.keys(x).sort().join(',')==='amount,date,deferred,left,month,paid,status')&&!JSON.stringify(data).includes('Скрыт'));
    const crm=await p.evaluate(()=>{const c=S.clients.find(x=>x.id==='deal'),s=getStats(c);return [s.balance,payableOverdue(c,s),s.received];});
    check('Первый взнос учтён один раз, скидка с конца, оплаты с начала',
      data.balance===65599.75&&data.received===50150.25&&data.discount===17150&&data.payments[5].status==='скидка'&&
      data.payments[5].paid===0&&data.payments[1].paid===3000.25&&data.payments[1].left===14149.75);
    check('Суммы совпадают с CRM, отсрочка и сегодняшний платёж не просрочены',
      JSON.stringify(crm)===JSON.stringify([data.balance,data.overdue,data.received])&&data.overdue===17150&&
      data.payments[1].date===ru(6)&&data.payments[1].deferred&&data.payments[3].status==='ожидается');
    if(process.env.CALCULATOR_HTML)await site(p,keys);
    await open();await p.click('#cabinetIssue');await p.click('#cfOk');
    await p.waitForSelector('#cabinetCode:visible');
    const next={...keys,code:await p.textContent('#cabinetCode')};
    check('При перевыпуске прежний код перестаёт действовать',(await read(keys)).status===403&&(await read(next)).ok);
    await p.click('#cabinetRevoke');await p.click('#cfOk');await p.waitForSelector('#cabinetIssue:visible');
    check('Владелец закрыл доступ с телефона',(await read(next)).status===403);
    const legacy=await (await access(token,'status','','old')).json();
    check('По договору без года нельзя выдать код',!legacy.active&&!legacy.contract&&!legacy.phone&&
      (await access(token,'issue','','old')).status===409);
    const other={...deal,contractId:'26-10000',clientPid:'',phones:[mobile]};
    await seed(item('clients','old',other));
    const older=await (await access(token,'issue','','old')).json();
    const oldKeys={code:older.code,contract:other.contractId,phone:mobile};
    check('Номер с годом работает и после 9999-й сделки',(await read(oldKeys)).ok);
    const issued=await (await access(token,'issue')).json();
    const updated={...keys,code:issued.code};
    await seed(item('persons','buyer',{...person,phones:['80001000006']}));
    check('После смены телефона код не подходит со старым или новым номером',
      (await read(updated)).status===403&&(await read({...updated,phone:'80001000006'})).status===403);
    await fetch(PB_URL+'/api/collections/clients/records/old',{method:'DELETE',headers:admin});
    await seed(item('clients','replacement',other));
    check('Повторная выдача номера договора не переносит доступ',(await read(oldKeys)).status===403);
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
  const {ctx,p,errs}=await device({mobile:true,vp:{width:320,height:740}});
  try{
    const traffic=[];
    let pause=false;
    p.setDefaultTimeout(6500);
    await p.route(origin+'/',route=>route.fulfill({contentType:'text/html',body:html}));
    await p.route('https://crm-amana.ru/api/amana/cabinet',async route=>{
      const req=route.request();
      traffic.push(req);
      const response=await read(req.postDataJSON());
      const body=await response.text();
      if(pause)await new Promise(r=>setTimeout(r,350));
      await route.fulfill({status:response.status,body,headers:{'Content-Type':'application/json','Access-Control-Allow-Origin':origin}}).catch(()=>{});
    });
    await p.goto(origin+'/#lk');
    await p.fill('#inputContract','00026');await p.fill('#inputPhone',keys.phone);
    await p.fill('#inputCode',keys.code);await p.press('#inputCode','Enter');
    check('Форма показывает только формат с годом и отклоняет старый номер до запроса',
      (await p.getAttribute('#inputContract','placeholder'))==='26-0001'&&traffic.length===0&&
      (await p.innerText('#loginError')).includes('26-0001'));
    await p.fill('#inputContract',keys.contract);
    await p.fill('#inputCode',keys.code);await p.press('#inputCode','Enter');
    await p.waitForSelector('#dashboardSection.visible');
    const fits=()=>p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&
      [...document.querySelectorAll('.dashboard.visible,.dash-stat,.payment-row')].every(e=>e.scrollWidth<=e.clientWidth+1));
    const stats=async()=> (await p.innerText('#dashStats')).replace(/\s/g,'');
    check('На сайте отображается график из CRM, вкладка на 320 px без переполнения',
      (await stats()).includes('65599,75')&&await fits()&&await p.locator('.payment-row').count()===6&&
      (await p.innerText('#dashInfo')).includes('<b>тест</b>')&&!await p.locator('#dashInfo b').count());
    check('Данные входят только в тело запроса, нет токена сотрудника и сохранённого пароля',
      traffic.length===1&&traffic[0].method()==='POST'&&!traffic[0].url().includes('?')&&!traffic[0].headers().authorization&&
      await p.evaluate(()=>!localStorage.length&&!sessionStorage.length&&document.querySelector('#inputCode').value===''));
    await owner.evaluate(async()=>{_cid='deal';await savePay(500,'w1');});
    await p.click('#cabinetRefresh');
    await p.waitForFunction(()=>!document.querySelector('#cabinetRefresh').disabled);
    check('500 ₽ из CRM сразу учтены после обновления',(await stats()).includes('65099,75'));
    await p.setViewportSize({width:1280,height:850});
    check('Кабинет помещается на компьютере',await fits());
    pause=true;await p.click('#cabinetRefresh');await p.click('#cabinetLogout');
    await p.waitForTimeout(500);
    check('Запоздалый ответ не открывает кабинет после выхода',
      await p.isVisible('#loginSection')&&!(await p.textContent('#dashInfo'))&&!(await p.textContent('#paymentsList')));
    noErrors('Кабинет на сайте',errs);
  }finally{await ctx.close();}
}
