// Карточки, быстрые вкладки и фильтры. Одни и те же данные на узком экране
// и в таблице, в том числе два договора на один телефон.
import {reseed,device,login,check,noErrors} from '../lib.mjs';
export default async function(){
  await reseed();
  const {p,errs,ctx}=await device({mobile:true,vp:{width:390,height:844}});
  try{
    await login(p);
    p.setDefaultTimeout(5600);
    const orig=await p.evaluate(()=>{
      // Номер намеренно длиннее, чем в старой тестовой базе.
      S.persons=S.persons.map(x=>x.id==='P0'?{...x,no:'К-00001',phones:['80001000000'],whatsapp:'80001000099'}:x);
      goBase('people');
      return {id:S.persons.find(x=>x.id==='P0').no,num:pNo(1)};
    });
    for(const width of [390,1366]){
      await p.setViewportSize({width,height:844});
      const search=await p.evaluate(()=>{
        const result={};
        for(const [section,input,root] of [['people','peopleFind','pplList'],['clients','dealFind','cList'],['reminders','remFind','remContent']]){
          goBase(section);
          const items={};
          for(const q of ['К-1','k1','К-00001','+7 (000) 100-00-00','8 000 100 00 00']){
            field(input).value=q;field(input).dispatchEvent(new Event('input',{bubbles:true}));
            const css=innerWidth<768?'.mcard[data-key]':'tr[data-key]';
            items[q]=[...field(root).querySelectorAll(css)].map(r=>r.dataset.key).sort().join();
          }
          clearListSearch(input);
          result[section]=items;
        }
        return result;
      });
      for(const [page,values] of Object.entries(search)){
        const keys=Object.values(values);
        check('19, 59, 94. '+width+' '+page+' — короткий номер и обе записи сотового',new Set(keys).size===1&&!!keys[0]&&
          (page==='people'?keys[0]==='person-p:P0':page==='clients'?keys[0]==='deal-c0,deal-c150':true),values);
      }
    }
    const abroad=await p.evaluate(()=>[
      phoneMatches(['+80001000000'],'+7 000 100 00 00'),
      phoneMatches(['+80001000000'],'+8 000 100 00 00'),
      phoneMatches(['+49 0000 123-4567'],'+4900001234567'),
      S.persons.find(x=>x.id==='P0').no,pNo(1)
    ]);
    check('19, 59. Иностранный префикс сохранён, поиск не перенумеровывает клиентов',!abroad[0]&&abroad[1]&&abroad[2]&&abroad[3]===orig.id&&abroad[4]===orig.num,abroad);
    // Введённые границы не попадают в отбор до применения.
    await p.setViewportSize({width:390,height:844});
    await p.evaluate(()=>{goBase('clients');openMobileFilter();});
    await p.fill('#mf_bfrom','90000');await p.fill('#mf_bto','10000');
    check('18. Не применяется обратный диапазон',await p.isVisible('#mfOver .bounds-issue')&&await p.isDisabled('#mfOver .mft .bg')&&await p.evaluate(()=>!S.CF.bal_from));
    await p.click('#mfOver .bounds-issue button');
    const before=await p.evaluate(()=>({count:matchingDeals(readDealFilters()).length,
      preview:document.querySelector('.filter-preview').textContent,labels:[field('mf_bfrom'),field('mf_bto')].map(e=>e.getAttribute('aria-label'))}));
    await p.click('#mfOver .mft .bg');
    check('18, 87. После обмена границ число сделок совпадает, подписи различаются',
      await p.evaluate(n=>matchingDeals(S.CF).length===n&&n>0&&field('mfBadgeClients').textContent==='1',before.count)&&
      before.preview.includes(String(before.count))&&before.labels.every(l=>l.includes('рублей'))&&new Set(before.labels).size===2,before);
    await p.click('#page-clients .ftabs .ft:nth-child(2)');
    await p.evaluate(()=>openMobileFilter());
    check('18. Смена вкладки сохраняет условия',await p.inputValue('#mf_bfrom')==='10000'&&await p.inputValue('#mf_bto')==='90000');
    await p.click('#mfOver .mft .bgh');
    await p.click('#page-clients .ftabs .ft:first-child');
    await p.evaluate(()=>{goBase('people');openPplFilter();});
    await p.fill('#pflt_debt_from','0');await p.fill('#pflt_debt_to','0');
    await p.click('#mfOver .mft .bg');
    check('21. Нулевой диапазон сохранён и не пропускает положительные остатки',await p.evaluate(()=>
      S.PF.debt.from==='0'&&S.PF.debt.to==='0'&&matchingPeople(S.PF).list.every(g=>g.debt===0)));
    await p.evaluate(()=>{openPplFilter();resetPeopleFilters();openPerson('p:P0');});
    check('22. Телефон отдельно от WhatsApp, договоры доступны из одной карточки',await p.evaluate(()=>{
      const view=field('personBody');
      return view.querySelector('.person-actions a[href^="tel:"]').href==='tel:+70001000000'&&
        view.querySelector('.person-actions a[href^="https:"]').href==='https://wa.me/70001000099'&&
        view.querySelectorAll('.deal-card').length===2&&view.textContent.includes('Ближайший платёж');
    }));
    await p.evaluate(()=>openC('c0'));
    const overview=await p.evaluate(()=>{
      const c=S.clients.find(c=>c.id==='c0'),s=getStats(c);
      const text=document.querySelector('.deal-overview').textContent;
      return text.includes(rubText(s.balance))&&text.includes(rubText(s.overdue))&&!!document.querySelector('.deal-overview progress');
    });
    check('24. Суммы в карточке договора совпадают с графиком',overview);
    for(const id of ['schedb_c0','cphb_c0']){
      const button=p.locator('button[aria-controls="'+id+'"]');
      const old=await button.getAttribute('aria-expanded');
      await button.press('Enter');const opened=await button.getAttribute('aria-expanded');
      await button.press('Space');const closed=await button.getAttribute('aria-expanded');
      check('84. Enter и пробел управляют блоком '+id,opened!==old&&closed===old);
    }
    await p.evaluate(()=>{goBase('people');openPersonForm();});
    await p.fill('#pf_name','Клиент 3');
    await p.fill('#pfPhones input','123');await p.click('#pfSave');
    check('61. Короткий номер отмечен у поля',await p.getAttribute('#pfPhones input','aria-invalid')==='true');
    await p.fill('#pfPhones input','');await p.click('#pfSave');
    const name1=await p.textContent('#pfWarn');await p.fill('#pf_name','Клиент 4');
    const cleared=await p.textContent('#pfWarn');await p.click('#pfSave');
    check('60, 61. Пустой телефон допустим, смена ФИО требует нового решения',
      name1.includes('Клиент 3')&&!cleared&&(await p.textContent('#pfWarn')).includes('Клиент 4')&&await p.isVisible('#pfWarn button'));
    await p.fill('#pf_name','Проверка Раздельных Номеров');
    await p.fill('#pfPhones input','80001000087');
    await p.fill('#pf_addr','Адрес из паспорта');await p.fill('#pf_actual','Другой адрес');
    await p.fill('#pf_wa','80001000086');
    await p.check('#pfSamePhone');await p.check('#pfSameAddress');
    check('23. Переключатели берут данные из видимых полей',await p.inputValue('#pf_wa')===await p.inputValue('#pfPhones input')&&await p.inputValue('#pf_actual')==='Адрес из паспорта');
    await p.uncheck('#pfSamePhone');await p.uncheck('#pfSameAddress');
    await p.click('#pfSave');
    await p.waitForFunction(()=>!_saving&&S.persons.some(x=>x.name==='Проверка Раздельных Номеров'));
    const stored=await p.evaluate(()=>{
      const person=S.persons.find(x=>x.name==='Проверка Раздельных Номеров');
      openPersonForm('p:'+person.id);
      return [field('pfPhones').querySelector('input').value.replace(/\s/g,''),field('pf_wa').value.replace(/\s/g,''),field('pf_addr').value,field('pf_actual').value,field('pfSamePhone').checked,field('pfSameAddress').checked];
    });
    check('23. После открытия отдельные адреса и номера начинаются с введённой цифры',stored.join('|')==='80001000087|80001000086|Адрес из паспорта|Другой адрес|false|false',stored);
    await p.fill('#pfPhones input','+80001000007');
    await p.fill('#pf_wa','+80001000007');
    await p.click('#pfSave');
    await p.waitForFunction(()=>!_saving&&!field('mPerson').classList.contains('on'));
    const number=await p.evaluate(()=>{
      const person=S.persons.find(x=>x.name==='Проверка Раздельных Номеров');
      openPersonForm('p:'+person.id);
      return [field('pfPhones').querySelector('input').value.replace(/\s/g,''),field('pfSamePhone').checked,
        samePhoneEntry('80001000007','70001000007'),samePhoneEntry('+80001000007','80001000007')];
    });
    check('19, 23. Совпадение учитывает пробелы, различает +8, 8 и 7',number.join('|')==='+80001000007|true|false|false',number);
    await p.fill('#pf_note','Изменена только заметка');await p.click('#pfSave');
    await p.waitForFunction(()=>!_saving&&!field('mPerson').classList.contains('on'));
    const links=await p.evaluate(()=>{
      const person=S.persons.find(x=>x.name==='Проверка Раздельных Номеров');
      openPerson('p:'+person.id);
      return [person.phones[0],person.whatsapp,...[...field('personBody').querySelectorAll('.person-actions a')].map(a=>a.href)];
    });
    check('19, 61. При повторной записи международный номер сохранён и обе ссылки верны',
      links.join('|')==='+80001000007|+80001000007|tel:+80001000007|https://wa.me/80001000007',links);
    await p.evaluate(()=>{openNew();pickChoose('f_name');});
    await p.fill('#f_name','К-1');
    check('59. Выбор в сделке находит ровно одного клиента по К-1',await p.locator('#f_name_l [data-person-key]').count()===1&&await p.getAttribute('#f_name_l [data-person-key]','data-person-key')==='p:P0');
    await p.evaluate(()=>pickSet('f_name',encodeURIComponent('p:P0')));
    check('62. Для изменения и замены клиента две отдельные кнопки не ниже 44 px',await p.evaluate(()=>{
      const buttons=[...document.querySelectorAll('#f_name_i .pick-actions button')];
      return buttons.length===2&&buttons.every(b=>b.getBoundingClientRect().height>=44);
    }));
    await p.evaluate(()=>closeM('mClient'));
    noErrors('Списки и профиль клиента',errs);
  }finally{await ctx.close();}
}
