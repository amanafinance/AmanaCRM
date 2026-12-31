import {PB_URL,pbAdmin,check,reseed,device,login,noErrors} from '../lib.mjs';
export default async function(){
  const url=PB_URL+'/api/collections/users/';
  let token;
  const call=async(path,options={})=>{
    const r=await fetch(path,options);
    if(!r.ok)throw Error(path+' '+r.status);
    return r.json();
  };
  const history=async()=> (await call(PB_URL+'/api/amana/staff',{headers:{Authorization:token}})).list.find(u=>u.email==='a@test.ru').devices;
  for(const key of ['old','new1','new1','new2','new3','new4']){
    token=(await call(url+'auth-with-password',{method:'POST',headers:{'Content-Type':'application/json','X-Amana-Device':'test-'+key},body:JSON.stringify({identity:'a@test.ru',password:'test12345'})})).token;
  }
  await new Promise(r=>setTimeout(r,200));
  const rows=await history();
  check('Пять входов по порядку, без объединения повторных',rows.map(d=>d.key).join()==='test-new4,test-new3,test-new2,test-new1,test-new1',rows);
  check('Новый и повторный браузер различаются',rows[3]?.kind==='known'&&rows[4]?.kind==='new');
  await call(url+'auth-refresh',{method:'POST',headers:{Authorization:token}});
  await new Promise(r=>setTimeout(r,200));
  check('Продление сессии не вытесняет входы',JSON.stringify((await history()).map(d=>[d.key,d.last]))===JSON.stringify(rows.map(d=>[d.key,d.last])));
  const admin={Authorization:await pbAdmin()};
  const records=await call(PB_URL+'/api/collections/devices/records?perPage=500',{headers:admin});
  const user=(await call(PB_URL+'/api/amana/staff',{headers:{Authorization:token}})).me;
  const own=records.items.filter(r=>r.user===user);
  check('Сервер хранит только пять записей без IP и полного User-Agent',own.length===5&&own.every(d=>!d.ua&&!d.ip));
  await reseed();
  const {p,ctx,errs}=await device({mobile:true,vp:{width:390,height:844}});
  try{
    await login(p);
    await p.evaluate(()=>goTo('security'));
    await p.waitForSelector('#staffBody .st-row',{timeout:10000});
    const owner=p.locator('#staffBody .st-row').filter({hasText:'это вы'});
    const rights=owner.locator('.st-buttons button').first(),historyToggle=owner.locator('summary');
    check('Нет дублирующей кнопки устройств',!await p.locator('.security-links').getByText('Устройства').count());
    const top=()=>rights.evaluate(btn=>btn.getBoundingClientRect().top-btn.closest('article').getBoundingClientRect().top);
    const y=await top();
    await historyToggle.click();
    check('Пять входов, кнопка «Права» на месте',await owner.locator('.st-dev-it:visible').count()===5&&await top()===y);
    if(process.env.STAFF_SHOT)await p.screenshot({path:process.env.STAFF_SHOT});
    await historyToggle.click();
    check('После сворачивания история не видна',!await owner.locator('.st-dev-it:visible').count());
    await owner.locator('.st-more').click();
    check('Себя нельзя отключить или удалить',await p.locator('.st-menu button').count()===2);
    await p.locator('.st-menu button').first().click();
    check('Выход требует подтверждения',await p.isVisible('#cfOk'));
    await p.click('#cfCancel');
    for(const width of [320,390,430]){
      await p.setViewportSize({width,height:844});
      check('Карточки без обрезки '+width,await p.evaluate(()=>[...document.querySelectorAll('#staffCard,.st-row,.st-title')].every(el=>el.scrollWidth<=el.clientWidth+1)));
    }
    for(const id of ['bkCard','cashChecks','staffCard']){
      await p.click('.security-links button[aria-controls="'+id+'"]');
      check('Открывается '+id,await p.isVisible('#'+id));
    }
    noErrors('История входов',errs);
  }finally{await ctx.close();}
}
