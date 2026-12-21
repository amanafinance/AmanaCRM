import {reseed,device,login,check,noErrors,pbAdmin,PB_URL,URL_CRM} from '../lib.mjs';
export default async function(){
  await reseed();
  const when=new Date(),date=when.toISOString().slice(0,10);
  const logs=Array.from({length:132},(_,i)=>({c:'journal',id:'historyt'+i,
    data:{type:'Проверка перехода',description:'Договор №00001',date:{$date:new Date(when.getTime()-i*5000).toISOString()},
      dateStr:date.split('-').reverse().join('.'),time:'12:00',
      changes:[{collection:'clients',id:i===0?'gone':'c0',action:i===0?'delete':'update'}]}}));
  await fetch(PB_URL+'/api/amana/test/seed',{method:'POST',
    headers:{Authorization:await pbAdmin(),'Content-Type':'application/json'},body:JSON.stringify({docs:logs})});
  const {p,ctx,errs}=await device({mobile:true,vp:{width:390,height:844}});
  p.setDefaultTimeout(7500);
  await p.goto(URL_CRM);
  await p.click('#loginSubmit');
  check('49. Подсказки о незаполненных данных озвучиваются, курсор в почте',
    await p.evaluate(()=>document.activeElement===field('lemail')&&field('lemail').getAttribute('aria-invalid')==='true'&&!!field('field-error-lpass')));
  await p.fill('#lemail','a@test.ru');await p.press('#lemail','Enter');
  check('49. Enter со строкой почты выделяет поле пароля',
    await p.evaluate(()=>document.activeElement===field('lpass')&&!field('field-error-lemail')&&!!field('field-error-lpass')));
  await login(p);
  await p.evaluate(()=>goTo('finance'));
  await p.click('#nav-more');
  check('50. Вложенная страница отмечена, история стоит в конце разделов',
    await p.evaluate(()=>field('nav-more').classList.contains('on')&&field('nav-finance2').getAttribute('aria-current')==='page'&&
      [...field('nb-sub-more').querySelectorAll('button[id]')].at(-1).id==='nav-journal2'));
  await p.click('.more-theme');
  check('50. Смена темы оставляет открытым «Обзор»',await p.evaluate(()=>pageOn('finance')));
  await p.click('#nav-journal2');
  await p.waitForFunction(()=>!journalBusy&&_jd.length===100);
  await p.click('#journalSearchBar button[type=button]');
  await p.selectOption('#jfType','Проверка перехода');
  await p.fill('#jfText','00001');
  await p.fill('#jfStart','2024-01-02');
  await p.fill('#jfEnd','2024-01-01');
  await p.click('#jfApply');
  check('83. Неверный диапазон не закрывает фильтры',await p.isVisible('#mJournal .bounds-issue'));
  await p.click('#mJournal .bounds-issue button');
  check('83. Границы можно поменять одной кнопкой',await p.inputValue('#jfStart')==='2024-01-01');
  await p.fill('#jfEnd','');await p.click('#jfApply');
  await p.waitForFunction(()=>!journalBusy);
  check('46, 83. Условия видны и снимаются по одному',await p.locator('#journalChoices button').count()===4);
  await p.locator('#journalChoices button').first().click();await p.waitForFunction(()=>!journalBusy);
  check('66. По номеру удалённой сделки не открывается другая',await p.locator('#jList .j-cards .kcard').first().locator('[data-deal]').count()===0);
  await p.click('.journal-more button');await p.waitForFunction(()=>!journalBusy&&_jd.length===132);
  const link=p.locator('.j-cards [data-index="120"]');
  await link.scrollIntoViewIfNeeded();
  const y=(await link.boundingBox()).y;
  await link.click();
  check('46. Переход открывает нужное дело',await p.evaluate(()=>S.curClient==='c0'&&pageOn('client')));
  await p.click('#page-client .bback');
  await p.waitForFunction(()=>pageOn('journal')&&document.activeElement.dataset.index==='120');
  check('46. Возврат на ту же страницу истории, сохранены строка и условия',
    Math.abs((await link.boundingBox()).y-y)<5&&await p.evaluate(()=>_jd.length===132&&S.JF.type==='Проверка перехода'&&S.JF.desc==='00001'));
  await p.evaluate(async()=>{
    const db=window.DB,c=S.clients.find(x=>x.id==='c3');
    await db.updateDoc(db.doc(db.db,'clients',c.id),{comment:'Тест привязки'});
    S.JF={type:'Комментарий к договору',desc:'Клиент 3'};await loadJournal();
  });
  check('66. Новые записи сохраняют клиента, дату и внутренний ключ',
    await p.evaluate(()=>_jd.some(j=>j.deal?.id==='c3'&&j.deal?.date&&j.deal?.name==='Клиент 3')));
  await p.evaluate(async()=>{goTo('settings');jumpDirectory('partList');field('newPart').value='Проверка';await addPart();});
  const row=p.locator('.supplier-row[data-supplier="Проверка"]');
  const phone=row.locator('input');
  await p.route('**/api/amana/commit',r=>r.fulfill({status:400,contentType:'application/json',body:JSON.stringify({code:'bad',message:'test error 0x888'})}),{times:1});
  await phone.fill('80001234567');
  check('79. Изменение номера относится к конкретному поставщику',await phone.getAttribute('aria-label')==='Телефон поставщика Проверка'&&/Изменено/.test(await row.innerText()));
  await phone.blur();
  await row.getByText('Повторить',{exact:true}).waitFor();
  check('79. При отказе текст номера сохранён',await phone.inputValue()==='80001234567');
  await row.getByText('Повторить',{exact:true}).click();
  await p.waitForFunction(()=>S.partnerPhones['Проверка']==='80001234567');
  check('79. После повтора статус у нужной строки',/Сохранено/.test(await row.innerText()));
  await p.click('.settings-jump button:nth-child(3)');
  const wallet=p.locator('#walletList [data-wallet="w2"]');
  check('80. Счёт с ненулевым остатком закрыть нельзя',await wallet.getByRole('button',{name:'Закрыть'}).isDisabled());
  await wallet.getByRole('button',{name:'Перевести остаток'}).click();
  check('80. Переход заполняет только форму перевода',
    await p.evaluate(()=>field('koType').value==='transfer'&&field('koWallet').value==='w2'&&field('koWalletTo').value!=='w2'&&parseNum(field('koAmt').value)===walletByVal('w2').balance));
  await p.evaluate(()=>closeM('mKassa'));
  await wallet.getByRole('button',{name:'Сверка'}).click();
  check('80. В сверке доступен нужный счёт',await p.isVisible('#kRecon [data-wallet-check="w2"]'));
  const error=await p.evaluate(()=>{reportPageError(new TypeError('not a function super-secret'));return field('toast').textContent;});
  check('93. Необработанная ошибка не показывает технические подробности',!error.includes('super-secret')&&/истори/.test(error),error);
  noErrors('профиль и история',errs);await ctx.close();
}
