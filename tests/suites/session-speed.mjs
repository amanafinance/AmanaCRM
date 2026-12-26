import {reseed,device,login,check,URL_CRM} from '../lib.mjs';
export default async function(){
  await reseed();
  const {p,ctx}=await device({mobile:true,vp:{width:390,height:844}});
  const cache=page=>page.evaluate(async()=> (await indexedDB.databases()).filter(d=>d.name.startsWith('amana_pb_')).length);
  try{
    await login(p);
    const saved=await p.evaluate(async()=>{
      const deal=id=>S.clients.find(c=>c.id===id);
      const old=getStats(deal('c0')),other=getStats(deal('c1')),count=S.payments.length;
      _cid='c0';await savePay(101,'w1');
      const now=getStats(deal('c0'));
      return {delta:old.balance-now.balance,untouched:getStats(deal('c1'))===other,n:S.payments.length-count};
    });
    check('После оплаты меняется только расчёт нужного договора',saved.delta===101&&saved.untouched&&saved.n===1,saved);
    const tab=await ctx.newPage();
    await tab.goto(URL_CRM);
    await tab.waitForFunction(()=>window.AUTH?.currentUser&&S.clients.length===200);
    check('Данные доступны в двух вкладках до выхода',await cache(p)>0);
    await p.evaluate(()=>{localStorage.setItem('amana_theme','light');doLogout();});
    for(const page of [p,tab]){
      await page.waitForSelector('#lemail:visible',{timeout:15000});
      await page.waitForTimeout(700);
      check('После выхода нет сессии, данных на экране и копии базы',!(await cache(page))&&await page.evaluate(()=>!window.AUTH.currentUser&&!S.clients.length&&!S.payments.length&&localStorage.getItem('amana_theme')==='light'));
    }
    await tab.close();
    await login(p);
    check('Новый вход загружает данные заново',await p.evaluate(()=>SYNC_STATS.server.clients===200&&S.payments.some(x=>x.amount===101)));
    await p.route('**/api/collections/users/auth-refresh*',r=>r.fulfill({status:401,json:{message:'expired'}}));
    await p.evaluate(()=>window.dispatchEvent(new Event('online')));
    await p.waitForSelector('#lemail:visible',{timeout:15000});
    check('После отзыва доступа локальная база удалена',!(await cache(p)));
  }finally{await ctx.close();}
}
