// Проверяем фактические узлы и координаты, а не только счётчики над таблицей.
import {reseed,device,login,check,noErrors} from '../lib.mjs';
export default async function(){
  await reseed();
  const {p,errs,ctx}=await device({mobile:true,vp:{width:390,height:844}});
  try{
    await login(p);
    p.setDefaultTimeout(4800);
    for(const width of [390,1366]){
      await p.setViewportSize({width,height:844});
      await p.evaluate(()=>{goBase('clients');if(_clientsShown<100)loadMoreClients();});
      const result=await p.evaluate(async()=>{
        const mobile=innerWidth<768,selector=mobile?'.mcard[data-key]':'tr[data-key]';
        const list=field('cList'),rows=()=>[...list.querySelectorAll(selector)];
        const watch=rows()[65],target=mobile?watch:watch.querySelector('[tabindex]');
        target.focus({preventScroll:true});
        watch.scrollIntoView({block:'center'});
        await new Promise(requestAnimationFrame);
        const count=rows().length,y=watch.getBoundingClientRect().top;
        const old=S.clients,first=rows()[0].dataset.key.slice(5);
        // Новый договор над загруженной частью, данные старой строки выше курсора изменены.
        const newDeal={...old.find(c=>c.id===first),id:'navNew',contractId:'29-9001'};
        S.clients=[newDeal,...old.map(c=>c.id===first?{...c,name:'Изменение выше курсора'}:c)];
        renderClients();
        await new Promise(requestAnimationFrame);
        const dz=watch.getBoundingClientRect().top-y;
        const preserved=watch.isConnected&&document.activeElement===target&&rows().length>=count;
        const changed=rows()[0].dataset.key==='deal-navNew'&&rows()[1].textContent.includes('Изменение выше курсора');
        S.clients=old;renderClients();
        const removed=!rows().some(r=>r.dataset.key==='deal-navNew')&&watch.isConnected;
        const updateId=watch.dataset.key.slice(5);
        S.clients=old.map(c=>c.id===updateId?{...c,name:'Изменение выбранной строки'}:c);
        renderClients();
        const active=document.activeElement.closest('[data-key]');
        const replaced=active&&active.dataset.key===watch.dataset.key&&active.textContent.includes('Изменение выбранной строки');
        S.clients=old;renderClients();
        const distinct=rows().length===new Set(rows().map(r=>r.dataset.key)).size;
        field('dealFind').value='Клиент';field('dealFind').dispatchEvent(new Event('input',{bubbles:true}));
        await new Promise(requestAnimationFrame);
        const start=rows()[0].getBoundingClientRect().top;
        const maxTop=mobile?document.querySelector('#page-clients .quick-find').getBoundingClientRect().bottom+100:field('dealTable').getBoundingClientRect().top+100;
        const after=rows().length;
        clearListSearch('dealFind');
        return {count,after,dz,preserved,changed,removed,replaced,distinct,start,maxTop};
      });
      check('91, 92. '+width+' — видимая строка и фокус при добавлении, удалении и изменении выше неё',
        result.preserved&&result.changed&&result.removed&&result.count>=100&&Math.abs(result.dz)<=1,result);
      check('92. '+width+' — замена выбранной строки сохраняет фокус, дубликатов нет',result.replaced&&result.distinct,result);
      check('91. '+width+' — новый поиск с первой порции',result.after===50&&result.start>=0&&result.start<result.maxTop,result);
      if(width===390){
        await p.evaluate(()=>openView('card'));
        const box=p.locator('#vwList .vw-row.on .vw-chk input').first();
        const before=await p.textContent('#vwPreview');
        await box.press('Space');
        check('25. Новый пример, фокус на переключателе, итоги отдельно, без стрелок вверх и вниз',
          before!==await p.textContent('#vwPreview')&&await p.evaluate(()=>document.activeElement.matches('.vw-chk input')&&
            !!field('vwTotals').querySelector('.vw-total')&&!field('vwList').querySelector('button')));
        const moved=await p.evaluate(()=>document.activeElement.parentElement.textContent);
        await p.keyboard.press('Alt+ArrowDown');
        check('25. Изменение порядка с клавиатуры сохраняет фокус на той же строке',await p.evaluate(moved=>
          document.activeElement.matches('.vw-chk input')&&document.activeElement.parentElement.textContent===moved&&
          document.activeElement.closest('.vw-row').dataset.i==='1',moved));
        await p.locator('#vwTotals summary').click();
        const total=p.locator('#vwTotalsBody input').first();
        const prior=await total.isChecked();
        await total.click();
        check('25. Итог меняется независимо от видимости поля',await total.isChecked()!==prior&&
          await p.evaluate(()=>_vw.tmp.card.filter(totalEnabled).length===field('vwTotalsBody').querySelectorAll(':checked').length));
        await p.evaluate(()=>{vwReset();closeM('mView');});
      }
    }
    const desktop=await p.evaluate(()=>{
      const body=field('cList'),table=field('dealTable');
      return {scroll:table.tabIndex,wide:table.scrollWidth>table.clientWidth,hint:!field('dealScrollHint').hidden,
        region:table.getAttribute('aria-label'),links:[...body.querySelectorAll('tr[data-key]')].every(tr=>tr.querySelectorAll('[tabindex="0"][role=link]').length===1),
        buttons:body.querySelectorAll('thead button').length};
    });
    check('85, 86. В таблице по одной ссылке на сделку и кнопки заголовков, у широкой таблицы подсказка',desktop.scroll===0&&desktop.region&&desktop.links&&desktop.buttons>0&&desktop.wide===desktop.hint,desktop);
    const first=p.locator('#cList tr[data-key] [tabindex]').first();
    const id=await first.evaluate(e=>e.closest('tr').dataset.key.slice(5));
    await first.press('Enter');
    check('85. Enter открывает выбранный договор',await p.evaluate(id=>pageOn('client')&&S.curClient===id,id));
    await p.evaluate(()=>goBase('reminders'));
    const controls=p.locator('#remTabs .ft');
    await controls.nth(3).click();
    check('90. У шести вкладок ровно одна активная, итог объявляется',await controls.count()===6&&
      await p.locator('#remTabs [aria-pressed=true]').count()===1&&await controls.nth(3).getAttribute('aria-pressed')==='true'&&await p.getAttribute('#remCount','role')==='status');
    await p.locator('#remContent .selected-payment [tabindex]').first().press('ArrowDown');
    const chosen=await p.evaluate(()=>{
      const r=paymentView[1];
      return {key:paymentKey(r),id:r.c.id,month:r.month,name:r.c.name,number:r.c.contractId,summary:field('remCount').textContent};
    });
    check('52. Стрелка выбирает вторую строку в панели',await p.evaluate(expected=>
      document.activeElement?.closest('tr')?.dataset.key===expected.key&&selectedPaymentKey===expected.key&&
      document.querySelector('.payment-inspector').textContent.includes(expected.number),chosen));
    const inspector=p.locator('.payment-inspector');
    await inspector.locator('.bg').click();
    check('52. Оплата привязана к выбранному месяцу',await p.evaluate(c=>_cid===c.id&&+field('mpAmt').dataset.month===c.month,chosen));
    await p.evaluate(()=>closeM('mPay'));
    await inspector.locator('.bb').click();
    check('52. Отсрочка привязана к выбранному месяцу',await p.evaluate(c=>_df.cid===c.id&&_df.m===c.month,chosen));
    await p.evaluate(()=>closeM('mDefer'));
    await inspector.locator('.bwa').click();
    check('52. Напоминание тому же человеку по выбранному платежу',await p.evaluate(c=>reminderDraft?.id===c.id&&reminderDraft.single.it.month===c.month,chosen));
    await p.evaluate(()=>closeM('mReminder'));
    await p.click('.payment-tools button');
    check('52. Группировка не меняет итог и выделение',await p.evaluate(c=>field('remCount').textContent===c.summary&&
      field('remContent').querySelector('.pay-group')&&selectedPaymentKey===c.key,chosen));
    await p.click('.payment-tools button');
    await p.click('.rem-filter-btn');
    await p.selectOption('#remSort','big');
    await p.fill('[name=amount_from]','50000');await p.fill('[name=amount_to]','1000');
    check('15. Диапазон проверяется до применения',await p.isVisible('#mfOver .bounds-issue')&&await p.isDisabled('#mfOver [type=submit]'));
    await p.click('#mfOver .bounds-issue button');
    const estimate=await p.locator('#mfOver .ux-panel').textContent();
    await p.click('#mfOver [type=submit]');
    const matches=await p.evaluate(()=>{
      const rows=reminderRowsFor(remFilters,_remTab);
      return {sorted:rows.every((r,i)=>!i||r.left<=rows[i-1].left),count:rows.length,amount:rubText(R2(rows.reduce((n,r)=>n+r.left,0)))};
    });
    check('15. Сортировка и сумма после применения совпадают с расчётом',matches.sorted&&matches.count>0&&estimate.includes(String(matches.count))&&estimate.includes(matches.amount),{estimate,matches});
    noErrors('Длинные списки и выбор платежа',errs);
  }finally{await ctx.close();}
}
