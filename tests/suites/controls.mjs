import {device,reseed,login,check,noErrors} from '../lib.mjs';

export default async function(){
  await reseed();
  const {p,ctx,errs}=await device({mobile:true,vp:{width:390,height:844}});
  try{
    p.setDefaultTimeout(5800);
    await login(p);
    for(const width of [390,1366]){
      await p.setViewportSize({width,height:844});
      for(const [section,status] of [['people','pplCount'],['clients','cCount'],['reminders','remCount'],['kassa','cashMatches']]){
        await p.evaluate(s=>s==='kassa'?goTo('kassa'):goBase(s),section);
        const tabs=p.locator('#page-'+section+' .ftabs').first();
        const active=async()=>tabs.evaluate(el=>[...el.querySelectorAll('button.ft')].map(b=>[b.getAttribute('aria-pressed'),b.classList.contains('on')]));
        const valid=arr=>arr.filter(x=>x[1]).length===1&&arr.every(([state,on])=>state===String(on));
        const first=await active();
        await tabs.locator('button.ft').nth(1).press('Enter');
        const second=await active();
        check('90. '+width+' '+section+' — выбранная кнопка и итог доступны для чтения',valid(first)&&valid(second)&&second[1][1]&&
          await p.getAttribute('#'+status,'role')==='status'&&!!(await p.textContent('#'+status)).trim(),[first,second]);
        await tabs.locator('button.ft').first().press('Enter');
      }
      const bank=p.locator('#bankWalletToggle');
      await bank.press('Space');
      const opened=await p.isVisible('#bankWallets')&&await bank.getAttribute('aria-expanded')==='true';
      await bank.press('Enter');
      check('85. '+width+' — карточка счетов с клавиатуры не теряет фокус',
        opened&&!await p.isVisible('#bankWallets')&&await bank.getAttribute('aria-expanded')==='false'&&await bank.evaluate(e=>e===document.activeElement));
      for(const [page,list] of [['clients','cList'],['people','pplList']]){
        await p.evaluate(s=>goBase(s),page);
        const row=p.locator('#'+list+' [data-key]:visible').first();
        const keys=await row.evaluate(el=>[el,...el.querySelectorAll('[tabindex]')].filter(e=>e.tabIndex===0&&e.getAttribute('role')==='link').length);
        const key=await row.getAttribute('data-key');
        await p.locator('#'+list+' [role=link][tabindex="0"]:visible').first().press('Enter');
        check('85. '+width+' '+page+' — один переход с клавиатуры открывает выбранную запись',keys===1&&
          await p.evaluate(key=>key==='person-'+S.curPerson&&pageOn('person')||key==='deal-'+S.curClient&&pageOn('client'),key),[key,keys]);
      }
      await p.evaluate(()=>{goTo('investors');setInvTab('list',field('invTabs').querySelector('.ft'));});
      const who=p.locator('#invContent .inv-person:visible,#invContent .ux-open[role=link]:visible').first();
      const label=await who.innerText();await who.press('Enter');
      check('85. '+width+' — открывается выбранный участник пула',await p.evaluate(text=>pageOn('investor')&&text.includes(S.inv.find(i=>i.id===S.curInv).name),label));
      await p.evaluate(()=>goTo('investors'));
      await p.locator('#invTabs button').nth(1).click();
      const month=p.locator('#invContent .month-open:visible').first();
      const caption=await month.textContent();await month.press('Space');
      check('85. '+width+' — доступно распределение за выбранный месяц',await p.isVisible('#mInvMonth')&&(await p.textContent('#mInvMonth .mtitle')).toLowerCase().includes(caption.toLowerCase()),caption);
      await p.evaluate(()=>closeM('mInvMonth'));
      await p.evaluate(()=>{openInv('INV1');openInvOp('deposit','INV1');});
      check('87. '+width+' — сумма вклада связана с подписью',await p.evaluate(()=>field('ioAmt').labels?.[0].textContent.includes('Сумма')));
      await p.evaluate(()=>{closeM('mInvOp');goBase('people');openPersonForm();});
      check('87. '+width+' — добавление номера подписано',await p.isVisible('#mPerson [aria-label="Добавить телефон"]'));
      await p.click('#mPerson [aria-label="Добавить телефон"]');
      check('87. '+width+' — номера и удаление различимы',await p.evaluate(()=>[...field('pfPhones').querySelectorAll('input,button')].map(e=>e.getAttribute('aria-label')).join('|')==='Сотовый телефон 1|Сотовый телефон 2|Убрать телефон 2'));
      await p.evaluate(()=>closeM('mPerson'));
    }
    noErrors('Доступные элементы управления',errs);
  }finally{await ctx.close();}
}
