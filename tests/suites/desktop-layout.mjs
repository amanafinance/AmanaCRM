import {device,reseed,login,noErrors,check} from '../lib.mjs';
export default async function(){
  await reseed();
  const {p,ctx,errs}=await device();
  try{
    await login(p);
    await p.evaluate(()=>goTo('people'));
    for(const [width,height] of [[1366,768],[1920,1080],[2048,1198]]){
      await p.setViewportSize({width,height});
      await p.waitForTimeout(150);
      const gap=await p.evaluate(()=>innerHeight-field('pplList').getBoundingClientRect().bottom);
      check('Клиенты занимают высоту окна '+width,gap>=0&&gap<=18,gap);
    }
    await p.evaluate(()=>{
      S.wallets=[...S.wallets,...['Карта 2','Карта 3'].map((name,n)=>({id:'extra'+n,type:'card',balance:0,name}))];
      goTo('kassa');S.kTab='opex';renderKassa();
    });
    const pos=()=>p.locator('#kWallets>.sc').evaluateAll(cards=>cards.map(c=>c.getBoundingClientRect().height));
    const heights=await pos();
    await p.click('#bankWalletToggle');
    check('Сводка не растянулась',JSON.stringify(await pos())===JSON.stringify(heights));
    check('Счета под сводкой в один ряд',await p.evaluate(()=>{
      const cards=[...document.querySelectorAll('#bankWallets .ux-row')];
      return cards.length===3&&cards.every(e=>e.offsetTop===cards[0].offsetTop)&&field('bankWallets').offsetWidth>field('kWallets').offsetWidth*.9;
    }));
    const group=p.locator('#kList .cash-row-actions').first();
    const boxes=await group.evaluate(e=>[...e.children].map(b=>b.getBoundingClientRect().toJSON()));
    check('Одинаковые кнопки на одной линии',boxes[0].y===boxes[1].y&&boxes[0].width===boxes[1].width&&boxes[0].height===boxes[1].height&&boxes[0].right<boxes[1].left,boxes);
    if(process.env.CASH_SHOT)await p.screenshot({path:process.env.CASH_SHOT});
    await group.locator('button').first().click();check('Изменение открывается',await p.isVisible('#mKassa'));await p.evaluate(()=>closeM('mKassa'));
    await group.locator('button').last().click();check('Удаление требует подтверждения',await p.isVisible('#cfOk'));await p.click('#cfCancel');
    noErrors('Таблицы',errs);
  }finally{await ctx.close();}
}
