import {device,login,check,noErrors} from '../lib.mjs';
import {auditFixture} from './audit.mjs';

export default async function(){
  await auditFixture({contact:true});
  const {p,ctx,errs}=await device({mobile:true,vp:{width:360,height:770}});
  try{
    p.setDefaultTimeout(7500);
    await login(p);
    const compact=async selector=>(await p.innerText(selector)).replace(/\s/g,'');
    const review=()=>compact('.confirm-msg');
    const onDeal=()=>p.evaluate(()=>{
      const c=S.clients.find(x=>x.id==='c26'),s=getStats(c);
      return {due:payableOverdue(c,s),left:s.balance,cash:walletByVal('w1').balance,partial:s.schedule[1].paid,
        finish:s.schedule[3].size,control:deferOf(c,2)?.date,day:s.schedule[1].date};
    });
    const dates=await p.evaluate(()=>[0,4].map(n=>{const d=today();d.setDate(d.getDate()+n);return dayKey(d);}));
    await p.evaluate(()=>{goTo('reminders');openPay('c26',4);});
    await p.click('#mpFull');
    check('04. Весь долг подставляется одной кнопкой',await p.evaluate(()=>parseNum(field('mpAmt').value)===32000));
    await p.click('#mpFill');
    check('04. Из формы можно вернуться к сумме выбранного месяца',await p.evaluate(()=>parseNum(field('mpAmt').value)===12000));
    await p.click('[onclick="confirmPay()"]');
    check('05. При подтверждении видно, что выбранный месяц останется открытым',(await review()).includes('Платёж4останетсяоткрытым'));
    await p.click('#cfCancel');
    for(const [a,count,part] of [[1000,1,'останется7000₽'],[8000,1,'8000₽·закрыт'],[12000,2,'4000₽·останется8000₽'],[32000,3,'32000₽→0₽']]){
      await p.fill('#mpAmt',String(a));
      const text=await compact('#paymentSplit');
      check('04. На вводе '+a+' показано распределение с предыдущих месяцев',text.includes(part)&&
        (a>20000||text.includes('Платёж4останетсяоткрытым'))&&await p.locator('#paymentSplit .pay-split .pay-review-row').count()===count,text);
    }
    await p.evaluate(()=>{closeM('mPay');openDisc('c26');});
    for(const [a,count,part] of [[3000,1,'12000₽→9000₽'],[12000,1,'12000₽→0₽'],[15000,2,'12000₽→9000₽']]){
      await p.fill('#mdAmt',String(a));
      const text=await compact('#discountView');
      check('28. Скидка '+a+' уменьшает последние взносы',text.includes(part)&&text.includes('26-0026')&&text.includes('Платёж4')&&
        (text.match(/Платёж/g)||[]).length===count,text);
    }
    await p.fill('#mdAmt','3000');await p.click('[onclick="confirmDisc()"]');
    check('28. Предпросмотр ещё не меняет долг',(await onDeal()).left===32000&&(await review()).includes('29000₽'));
    await p.click('#cfOk');
    await p.waitForFunction(()=>!_saving&&!field('mDisc').classList.contains('on')&&paysOf('c26').length===2);
    let st=await onDeal();
    check('28. Скидка уменьшила долг, сохранила кассу и просрочку',st.left===29000&&st.cash===26000&&st.due===20000,st);
    await p.evaluate(()=>{const d=paysOf('c26').find(x=>x.type==='discount');cancelPay(d.id,'c26',d.amount,'discount');});
    let text=await review();
    check('67. Отмена скидки показывает договор, долг и отсутствие движения по кассе',
      ['АннаСоколова','26-0026','3000₽','32000₽','Кассанеменяется'].every(s=>text.includes(s)),text);
    await p.click('#cfOk');await p.waitForFunction(()=>paysOf('c26').length===1);
    st=await onDeal();
    check('67. После отмены скидки восстановлен график, деньги на месте',st.left===32000&&st.cash===26000&&st.due===20000,st);
    await p.evaluate(()=>cancelPay('p26','c26',16000,'payment'));
    text=await review();
    check('67. Для платежа видны дата, имя, номер, счёт, сумма и новый долг',
      [st.day,'АннаСоколова','26-0026','Наличные','16000₽','48000₽'].every(s=>text.includes(s)),text);
    await p.click('#cfCancel');
    await p.evaluate(()=>{openComment('c26');});
    check('29. При редактировании видны имя, договор и место показа комментария',
      (await compact('#mcName')).includes('АннаСоколова·26-0026')&&(await compact('#mcHint')).includes('контролеплатежей'));
    await p.click('#mcDel');
    check('29. Перед удалением указаны договор и комментарий',(await review()).includes('26-0026')&&(await review()).includes('Позвонитьв18часов'));
    await p.click('#cfCancel');
    check('29. Отказ сохранил текст в форме и в договоре',await p.evaluate(()=>field('mcText').value==='Позвонить в 18 часов'&&field('mcText').value===S.clients.find(c=>c.id==='c26').comment));
    // Проверяем только формируемый URL. Ни один запрос в WhatsApp не отправляется.
    await p.evaluate(()=>{
      closeM('mComment');
      window.testChats=[];window.open=url=>{testChats.push(url);return testChats.length===1?null:{opener:null};};
      S.wa.overdue=S.wa.soon='Здравствуйте, {имя}. Сумма {сумма}, долг {остаток}, просрочено {просрочено}';
      openWA('c26',4);
    });
    const message=async()=>(await p.inputValue('#remMessage')).replace(/\s/g,'');
    text=await message();
    check('06. Выбор всей просрочки подставляет 20 000, верный номер и обращение',text==='Здравствуйте,АннаСоколова.Сумма20000,долг32000,просрочено20000'&&
      (await compact('#remRecipient')).includes('80001000008')&&await p.evaluate(()=>!testChats.length),text);
    await p.fill('#remMessage','Исправленный текст');
    await p.selectOption('#remReason','single');
    text=await message();
    check('06. Вариант одного будущего взноса не относит его к просрочке',text.includes('Сумма12000,долг32000,просрочено0')&&(await compact('#remBasis')).includes('платежа4'),text);
    await p.selectOption('#remReason','late');
    await p.click('#openReminder');
    check('06, 69. При блокировке выделен отредактированный текст, шаблон прежний',await p.evaluate(()=>{
      const el=field('remMessage');
      return el.value==='Исправленный текст'&&el.selectionStart===0&&el.selectionEnd===el.value.length&&S.wa.overdue.includes('{сумма}')&&field('mReminder').classList.contains('on');
    }));
    await p.click('#openReminder');
    await p.evaluate(()=>openChat('c26'));
    check('06, 69. Чат без текста и напоминание различаются, отметка об отправке не появляется',await p.evaluate(()=>
      testChats.length===3&&new URL(testChats[1]).searchParams.get('text')==='Исправленный текст'&&testChats[2]==='https://wa.me/70001000008'&&
      !S.clients.find(c=>c.id==='c26').lastRemind&&!field('mReminder').classList.contains('on')&&formatReminder('Здравствуйте, {имя}.',{'фио':'','имя':''})==='Здравствуйте.'));
    await p.evaluate(()=>openDefer('c26',2));
    for(const n of [1,7,14]){
      const btn=p.locator('#dfChoices [data-days="'+n+'"]');
      await btn.click();
      check('16. Срок в днях от сегодня · '+n,await btn.getAttribute('aria-pressed')==='true'&&
        await p.locator('#dfChoices [aria-pressed="true"]').count()===1&&await p.evaluate(days=>{
          const date=today();date.setDate(date.getDate()+days);return field('dfDate').value===dayKey(date);
        },n));
    }
    text=await compact('#dfInfo');
    check('16. Отсрочка выделяет фактический остаток частичного взноса',text.includes('12000₽')&&text.includes('4000₽')&&text.includes('8000₽')&&text.includes(st.day),text);
    await p.fill('#dfDate',dates[1]);await p.evaluate(()=>saveDefer());
    const later=await onDeal();
    check('16. Перенос влияет на взыскание, сохраняет платёж, дату и долг',later.control===dates[1]&&later.due===12000&&later.partial===4000&&later.day===st.day&&later.left===32000,later);
    await p.evaluate(()=>openDefer('c26',2));await p.fill('#dfDate',dates[0]);
    check('16. Более ранняя дата сопровождается пояснением',(await compact('#dfWarning')).includes('раньше'));
    await p.click('#dfDel');text=await review();
    check('68. Перед снятием показаны исходная дата и 8000 к взысканию',text.includes(st.day)&&text.includes('8000₽'),text);
    await p.click('#cfCancel');
    check('68. Отказ сохранил отсрочку',(await onDeal()).control===dates[1]);
    check('16. Перестановка полей отсрочки не меняет версию, изменение текста меняет',await p.evaluate(()=>{
      const c=S.clients.find(x=>x.id==='c26'),d=c.defer[2],before=JSON.stringify(paymentChecks(c));
      c.defer[2]=Object.fromEntries(Object.entries(d).reverse());
      return JSON.stringify(paymentChecks(c))===before&&
        JSON.stringify(paymentChecks({...c,defer:{2:{...d,note:'Новый срок'}}}))!==before;
    }));
    // Сервер получает те же значения в другом порядке.
    await p.route('**/api/amana/commit',async route=>{
      const json=route.request().postDataJSON();
      const test=json.checks.expect.find(e=>e.f==='defer');
      test.v[2]=Object.fromEntries(Object.entries(test.v[2]).reverse());
      await route.continue({postData:JSON.stringify(json)});
    },{times:1});
    await p.click('#dfDel');await p.click('#cfOk');await p.waitForFunction(()=>!field('mDefer').classList.contains('on'));
    st=await onDeal();
    check('68. Снятие вернуло ровно эту просрочку',st.due===20000&&!st.control&&st.partial===4000&&st.cash===26000,st);
    // На втором устройстве снимают платёж уже после проверки формы на первом.
    const other=await device();
    try{
      await login(other.p);
      // Одинаковый день, но на втором устройстве успели изменить договорённость.
      await p.evaluate(()=>openDefer('c26',2));await p.fill('#dfDate',dates[1]);
      await p.fill('#dfNote','До вечера');await p.evaluate(()=>saveDefer());
      await other.p.waitForFunction(()=>S.clients.find(x=>x.id==='c26').defer?.[2]?.note==='До вечера');
      await p.evaluate(()=>openDefer('c26',2));await p.click('#dfDel');
      await p.route('**/api/amana/commit',async route=>{
        await other.p.evaluate(async()=>{openDefer('c26',2);field('dfNote').value='Утром';await saveDefer();});
        await route.continue();
      },{times:1});
      await p.click('#cfOk');
      await p.waitForFunction(()=>field('mDefer').innerText.includes('Откройте отсрочку заново'));
      await p.waitForFunction(()=>S.clients.find(x=>x.id==='c26').defer?.[2]?.note==='Утром');
      check('68. Устаревшее снятие не стирает поправку комментария на втором устройстве',
        await p.isVisible('#mDefer')&&(await onDeal()).control===dates[1]);
      await p.evaluate(()=>{closeM('mDefer');openDefer('c26',2);});
      await p.click('#dfDel');await p.click('#cfOk');await p.waitForFunction(()=>!field('mDefer').classList.contains('on'));
      await other.p.waitForFunction(()=>!S.clients.find(x=>x.id==='c26').defer?.[2]);
      await p.evaluate(()=>openDefer('c26',2));await p.fill('#dfDate',dates[1]);
      await other.p.evaluate(()=>cancelPay('p26','c26',16000,'payment'));
      await p.route('**/api/amana/commit',async route=>{
        await other.p.click('#cfOk');
        await other.p.waitForFunction(()=>!paysOf('c26').length);
        await route.continue();
      },{times:1});
      await p.evaluate(()=>saveDefer());
      await p.waitForFunction(()=>!paysOf('c26').length);
      st=await onDeal();
      check('16, 67. При одновременной отмене платежа устаревшая отсрочка не записана',
        !st.control&&st.left===48000&&st.cash===10000&&st.partial===0&&await p.isVisible('#mDefer'),st);
      await p.evaluate(()=>closeM('mDefer'));
      noErrors('Второе устройство',other.errs);
    }finally{await other.ctx.close();}
    await p.evaluate(()=>{goTo('settings');selectTemplate('overdue');});
    await p.fill('#waOverdue','');
    for(const btn of await p.locator('#waTags button').all())await btn.click();
    text=await compact('#waExample');
    check('10. Все девять подстановок работают на примере',!text.includes('{')&&['АннаСоколова','26-0026','8000','56000','20000','диван'].every(k=>text.includes(k)),text);
    await p.fill('#waOverdue','{ошибка}');await p.evaluate(()=>resetWaTpl());await p.click('#cfCancel');
    check('10. Неизвестное поле подсвечено, сброс отменён и чат не открылся',await p.evaluate(()=>field('waProblem').textContent.includes('{ошибка}')&&field('waOverdue').value==='{ошибка}'&&settingsDrafts.has('wa')&&testChats.length===3));
    noErrors('Платежи, отсрочки и напоминания',errs);
  }finally{await ctx.close();}
}
