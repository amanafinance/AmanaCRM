import {device,reseed,login,noErrors,check,PB_URL,pbAdmin} from '../lib.mjs';
export default async function(){
  await reseed();
  const docs=[],now=new Date(),date=n=>({$date:new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+n,1,0)).toISOString()});
  const mk=date(-1).$date.slice(0,7);
  docs.push({c:'invMonths',id:mk,data:{month:mk,rows:[],net:0,poolCap:4000000}});
  for(const id of ['done','pending','empty','archive']){
    docs.push({c:'investors',id,data:{name:'Тест '+id,role:'investor',archived:id==='archive'}});
  }
  for(const id of ['done','pending','INV1']){
    docs.push({c:'invOps',id:'d'+id,data:{type:'deposit',invId:id,amount:50000,pct:50,date:date(-2)}},
      {c:'invOps',id:'w'+id,data:{type:'withdraw',invId:id,depId:'d'+id,amount:50000,date:date(id==='pending'?0:-1)}});
  }
  const res=await fetch(PB_URL+'/api/amana/test/seed',{method:'POST',headers:{'Content-Type':'application/json',Authorization:await pbAdmin()},body:JSON.stringify({docs})});
  if(!res.ok)throw Error('seed '+res.status);
  for(const width of [390,1280]){
    const {p,ctx,errs}=await device({mobile:width<500,vp:{width,height:844}});
    try{
      await login(p);p.setDefaultTimeout(6000);
      await p.evaluate(()=>goTo('investors'));
      const list=p.locator('#invContent .mcard:visible,#invContent tr.crow:visible');
      const stats=await p.innerText('#invStats');
      for(const [key,n,match] of [['active',2,'Учредитель'],['done',1,'Тест done'],['pending',1,'Тест pending'],['archive',1,'Тест archive'],['all',6,'Тест empty']]){
        await p.click('#invFilters [data-filter="'+key+'"]');
        check(width+' '+key,await list.count()===n&&(await list.allTextContents()).join().includes(match)&&await p.innerText('#invStats')===stats);
      }
      if(width===390&&process.env.PREVIEW_DIR){
        await p.evaluate(()=>field('invFilters').scrollIntoView({block:'start'}));
        await p.screenshot({path:process.env.PREVIEW_DIR+'/filters.png'});
      }
      for(const n of [2,3]){
        await p.click('#invTabs button:nth-child('+n+')');
        check(width+' вкладка '+n+' без фильтров участников',!await p.locator('#invFilters').count());
      }
      noErrors('Фильтры '+width,errs);
    }finally{await ctx.close();}
  }
}
