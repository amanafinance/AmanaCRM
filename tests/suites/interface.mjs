// Интерфейс: карточка сделки, поиск, крестик в окнах, переименования, удаление клиента, ОПИУ, история, звонок
import {reseed,device,login,check,noErrors,wait,autoConfirm} from '../lib.mjs';
export default async function(){
  await reseed();
  // --- телефон
  const M=await device({vp:{width:390,height:844},mobile:true});await login(M.p);
  await M.p.evaluate(()=>openC('c0'));await wait(M.p,300);
  const card=await M.p.evaluate(()=>{const g=document.querySelector('.cd-grid'),side=document.querySelector('.deal-overview'),main=document.querySelector('.cd-main');
    const link=document.querySelector('#cDetail .plink');return{oneCol:getComputedStyle(g).gridTemplateColumns.split(' ').length===1,sideTop:side.getBoundingClientRect().top<main.getBoundingClientRect().top,
      schedFirst:main.firstElementChild&&main.firstElementChild.querySelector('[id^="schedb_"]')!==null,schedOpen:document.getElementById('schedb_c0').classList.contains('on'),linkColor:getComputedStyle(link).color};});
  check('карточка сделки на телефоне в одну колонку, остаток сверху',card.oneCol&&card.sideTop,card);
  check('график платежей первым и по умолчанию свёрнут',card.schedFirst&&!card.schedOpen,card);
  check('ссылки ФИО не стандартного синего цвета',card.linkColor!=='rgb(0, 0, 238)',card.linkColor);
  await M.p.evaluate(()=>goBase('reminders'));await wait(M.p,300);
  check('на телефоне «Позвонить» без номера, ссылка содержит номер',await M.p.evaluate(()=>{const a=document.querySelector('.rem-mob .rem-call a');return!!a&&a.textContent.trim()==='Позвонить'&&/^tel:\+7\d{10}$/.test(a.getAttribute('href'));}));
  await M.p.evaluate(()=>openNew());await wait(M.p,200);
  const x=await M.p.$('#mClient .m-x');check('в полноэкранной форме есть кнопка возврата',!!x&&await M.p.isVisible('#mClient .form-back'));
  if(x){await x.click();await wait(M.p,200);check('возврат закрывает форму',!(await M.p.evaluate(()=>document.getElementById('mClient').classList.contains('on'))));}
  check('в нижнем меню нет отдельного «Поиска» — поиск через фильтры',await M.p.evaluate(()=>!document.querySelector('.sidebar .gs-nb')&&!document.getElementById('mSearch')&&!document.getElementById('pplQ')&&!document.getElementById('clQ')));
  check('дашборд и окно договора на телефоне не шире экрана',await M.p.evaluate(async()=>{goTo('dashboard');await new Promise(r=>setTimeout(r,200));const a=innerWidth===390&&document.documentElement.scrollWidth<=390;openNew();await new Promise(r=>setTimeout(r,200));const b=document.querySelector('#mClient .modal').getBoundingClientRect().right<=390;closeM('mClient');return a&&b;}));
  check('Формы на телефоне занимают весь экран, кнопки закреплены снизу',await M.p.evaluate(()=>{
    const forms=[['mClient',openNew],['mPerson',openPersonForm],['mPay',()=>openPay('c0')],['mKassa',openKassaOp],['mInvForm',openInvForm],['mContract',()=>openContract('c0')]];
    return forms.every(([id,open])=>{
      open();const box=field(id).querySelector('.modal'),foot=box.querySelector('.mft');
      const ok=box.offsetWidth===innerWidth&&box.offsetHeight===innerHeight&&box.scrollWidth<=innerWidth&&
        Math.abs(foot.getBoundingClientRect().bottom-innerHeight)<=1;
      if(id==='mContract')closeContract();else closeM(id);
      return ok;
    });
  }));
  noErrors('интерфейс, телефон',M.errs);await M.ctx.close();

  // --- компьютер
  const {p,errs,ctx}=await device();await login(p);await autoConfirm(p);
  check('в плитках дашборда суммы без копеек',await p.evaluate(()=>{goTo('dashboard');return![...document.querySelectorAll('#dStats .sv')].some(e=>/\d,\d{2}\s*₽/.test(e.textContent));}));
  // график: подсказка показывает те же цифры, что ОПИУ; наведение, показатели и периоды работают
  const ch=await p.evaluate(()=>{goTo('dashboard');const mk=monthKey(new Date()),m=finDerive(finFact(mk,finCtx()));
    const tip=()=>document.querySelector('#dshTip .v').textContent;const last=tip();
    const a=document.getElementById('dshArea'),r=a.getBoundingClientRect();a.dispatchEvent(new PointerEvent('pointermove',{clientX:r.left+1,clientY:r.top+50,bubbles:true}));
    const first=document.getElementById('dshTip').textContent;setDsh('metric','sales');const sales=tip();
    const opts=document.querySelectorAll('.dsh-ch select[aria-label="Показатель"] option').length;
    // период «этот месяц» — по дням; «за всё время» — по месяцам
    S.perChart={v:'m0'};renderDash();const days=S.dsh.pts.us.length,dayOk=S.dsh.pts.us.every(u=>(u.to-u.from)<=864e5+36e5);
    S.perChart={v:'all'};renderDash();const allN=S.dsh.pts.us.length;
    S.perChart={v:'l12'};setDsh('metric','pay');
    return{ok:last===dMoney(m.pay),first:first.includes(S.dsh.pts.us[0].label),sales:sales===dMoney(m.sales),opts,days,dayOk,allN,partners:document.querySelectorAll('.dsh-pr:not(.hd)').length,av:!!document.querySelector('.dsh-av')};});
  check('график на дашборде: подсказка, наведение и показатели',ch.ok&&ch.first&&ch.sales&&ch.opts>=20,ch);
  check('график за месяц — по дням, за всё время — по месяцам',ch.days>=28&&ch.dayOk&&ch.allN>=12,ch);
  check('на дашборде есть портфель по поставщикам, без круглых иконок',ch.partners>0&&!ch.av,ch);
  // блок показателей на дашборде: период и сравнение
  const dpr=await p.evaluate(()=>{S.perDash={v:'m1'};renderDash();const t=document.querySelector('#dStats .dsh-ht:nth-of-type(1)');const hd=[...document.querySelectorAll('#dStats .dsh-ht')].map(x=>x.textContent);
    const ctx=finCtx(),pm=mkShift(monthKey(new Date()),-1),r=finDerive(finFact(pm,ctx)).received;const v=document.querySelectorAll('#dStats .dsh-g4')[1].querySelector('.sv').textContent;S.perDash={v:'m0'};renderDash();return{hd,ok:v===dMoney(r)};});
  check('показатели дашборда за выбранный период (прошлый месяц)',dpr.ok&&dpr.hd.some(h=>/Показатели · /.test(h)),dpr);
  // Обзор: любой период — суммы сходятся с ОПИУ по месяцам
  const ov=await p.evaluate(()=>{const ctx=finCtx(),n=new Date(),y=n.getFullYear();
    S.perFin={v:'custom',from:dayKey(new Date(y,n.getMonth()-2,1)),to:dayKey(new Date(y,n.getMonth()-1,0))};S.finTab='opiu';goTo('finance');
    const head=[...document.querySelectorAll('.fin-t thead th')].map(t=>t.textContent);S.finTab='sum';renderFinance();
    const exp=finDerive(finFact(mkShift(monthKey(n),-2),ctx)).received,card=document.querySelector('#finBody .report-received .sv').textContent;
    S.perFin={v:'custom',from:dayKey(new Date(y,n.getMonth()-2,1)),to:dayKey(new Date(y,n.getMonth()-2,10))};renderFinance();const half=document.querySelector('#finBody .report-received .sv').textContent;
    S.perFin={v:'all'};S.finTab='opiu';renderFinance();setReportView('all');const allCols=document.querySelectorAll('.fin-t thead th').length;
    const tabs={};for(const t of ['sum','opiu','money','deals']){S.finTab=t;renderFinance();const tx=document.getElementById('finBody').innerText;tabs[t]=/NaN|undefined|Infinity/.test(tx)?'bad':tx.length;}
    S.perFin={v:'y0'};S.finTab='sum';renderFinance();return{tabs,ntabs:document.querySelectorAll('.fin-tabs .dsh-tab').length,head,ok:card===rubText(exp),half,allCols,title:document.querySelector('#page-finance .pt').textContent};});
  check('«Обзор»: свой период считается так же, как ОПИУ за месяц',ov.ok&&ov.title==='Обзор',ov);
  check('«Обзор»: часть месяца и всё время',ov.half!==undefined&&ov.allCols>=14,ov);
  check('«Обзор»: 4 вкладки, каждая открывается без ошибок',ov.ntabs===4&&Object.values(ov.tabs).every(v=>v!=='bad'&&v>50),ov);
  // «Свой период» на компьютере: дата вводится с клавиатуры по цифрам — поле не перерисовывается посреди ввода
  await p.evaluate(()=>{goTo('finance');S.perFin={v:'m0'};perSet('perFin','custom','renderFinance');});await wait(p,300);
  const pf0=await p.evaluate(()=>S.perFin.from);
  await p.locator('#finBody .per-d input').first().click({position:{x:12,y:10}});
  const steps=[];for(const ch of '03152025'){await p.keyboard.type(ch);await wait(p,60);steps.push(await p.evaluate(()=>{const i=document.querySelector('#finBody .per-d input');return{focus:document.activeElement===i,v:i.value,from:S.perFin.from};}));}
  await p.keyboard.press('Enter');await wait(p,300);
  const pf=await p.evaluate(()=>({from:S.perFin.from,to:S.perFin.to,label:document.querySelector('.fin-per-l').textContent}));
  check('«Свой период»: дату можно ввести с клавиатуры — поле не сбрасывается на каждой цифре',steps.every(x=>x.focus&&x.from===pf0)&&/^20\d\d-\d\d-\d\d$/.test(pf.from)&&pf.from===steps[steps.length-1].v&&pf.from!==pf0,{steps:steps.slice(-3),pf});
  const pk=await p.evaluate(async()=>{const [a,b]=document.querySelectorAll('#finBody .per-d input');b.value='2025-12-31';b.dispatchEvent(new Event('change',{bubbles:true}));const waiting=S.perFin.to;b.form.requestSubmit();await new Promise(r=>setTimeout(r,200));
    const after=S.perFin.to;const a2=document.querySelector('#finBody .per-d input');a2.value='0002-01-01';a2.dispatchEvent(new Event('change',{bubbles:true}));a2.form.requestSubmit();await new Promise(r=>setTimeout(r,200));return{waiting,after,from:S.perFin.from};});
  check('«Свой период»: выбор применяется после подтверждения, год вроде 0002 не принимается',pk.waiting===pf.to&&pk.after==='2025-12-31'&&/^20/.test(pk.from),pk);
  // «За всё время»: прогноз — до последнего платежа всех договоров; в заголовке настоящая дата
  const fa=await p.evaluate(async()=>{S.finTab='sum';S.perFin={v:'all'};goTo('finance');await new Promise(r=>setTimeout(r,300));
    const rem=remRows().filter(r=>!r.over),left=Math.round(rem.reduce((a,r)=>a+r.left,0)),last=rem.reduce((a,r)=>r.eff>a?r.eff:a,new Date(0));
    const lastM=new Date(last.getFullYear(),last.getMonth()+1,0);
    const t=document.querySelector('.report-received .ux-row:nth-of-type(4) span')?.textContent||'';
    const exp=Number(document.querySelector('.report-received .ux-row b').textContent.replace(/[^0-9,]+/g,'').replace(',','.'));
    S.perFin={v:'m0'};renderFinance();await new Promise(r=>setTimeout(r,200));const t0=document.querySelector('.report-received .ux-row:nth-of-type(4) span')?.textContent||'';
    const n=new Date(),eom=fmtD(new Date(n.getFullYear(),n.getMonth()+1,0));
    return{t,left,exp,want:fmtD(lastM),t0,eom};});
  check('«За всё время»: прогноз до конца всех договоров — ожидается весь оставшийся график, в заголовке дата последнего месяца',fa.t.includes('всех договоров')&&fa.t.includes(fa.want)&&Math.abs(fa.exp-fa.left)<=1,fa);
  check('«Этот месяц»: в заголовке прогноза — последний день месяца',fa.t0==='Прогноз до '+fa.eom,fa);
  // поиск сделки — фильтром по столбцу «№»: старый номер, новый «26-42» и часть номера
  const dq=await p.evaluate(()=>{goBase('clients');const n=q=>{S.CF.id=q;renderClients();const r=document.querySelectorAll('#cList tbody tr').length;S.CF.id='';renderClients();return r;};return{old:n('00011'),part:n('0011')};});
  check('поиск сделки по номеру договора — фильтр столбца «№»',dq.old===1&&dq.part>=1,dq);
  // ОПИУ: заголовки разделов закреплены
  check('заголовки разделов ОПИУ закреплены слева',await p.evaluate(()=>{S.finTab='opiu';goTo('finance');const s=document.querySelector('.fin-hs');return!!s&&getComputedStyle(s).position==='sticky';}));
  // переименование счёта: в старых операциях — новое название
  await p.evaluate(()=>{goTo('settings');renameWallet('w2');});await wait(p,200);await p.fill('#askIn','Т-Банк');await p.click('#askOk');await wait(p,1200);
  const wn=await p.evaluate(()=>{goTo('kassa');return{list:document.getElementById('kList').innerText.includes('Т-Банк'),old:[...document.querySelectorAll('#kList td')].some(td=>td.textContent.trim()==='Сбер')};});
  check('после переименования счёта в операциях видно новое название',wn.list&&!wn.old,wn);
  // переименование поставщика: меняется во всех договорах
  await p.evaluate(async()=>{goTo('settings');document.getElementById('newPart').value='Эльдорадо';await addPart();});
  await p.evaluate(async()=>{const{db,doc,updateDoc}=window.DB;await updateDoc(doc(db,'clients','c1'),{partner:'Эльдорадо'});await updateDoc(doc(db,'clients','c2'),{partner:'Эльдорадо'});});await wait(p,800);
  await p.evaluate(()=>renamePart(S.partners.indexOf('Эльдорадо')));await wait(p,200);await p.fill('#askIn','М.Видео');await p.click('#askOk');await wait(p,1800);
  const rp=await p.evaluate(()=>({list:S.partners.includes('М.Видео')&&!S.partners.includes('Эльдорадо'),deals:S.clients.filter(c=>c.partner==='М.Видео').length}));
  check('переименование поставщика меняет его во всех договорах',rp.list&&rp.deals===2,rp);
  // удаление клиента без сделок
  const dp=await p.evaluate(async()=>{const{db,doc,setDoc}=window.DB;await setDoc(doc(db,'persons','PX'),{name:'Лишний Клиент',phones:[],addr:'',note:'',no:'К-0999'});await new Promise(r=>setTimeout(r,1000));
    openPerson('p:PX');await new Promise(r=>setTimeout(r,200));const btn=[...document.querySelectorAll('#personBody button')].some(b=>b.textContent==='Удалить');delPerson('PX');await new Promise(r=>setTimeout(r,1200));
    openPerson('p:P0');await new Promise(r=>setTimeout(r,200));const btn0=[...document.querySelectorAll('#personBody button')].some(b=>b.textContent==='Удалить');return{btn,gone:!S.persons.some(x=>x.id==='PX'),btn0};});
  check('клиента без сделок можно удалить',dp.btn&&dp.gone,dp);
  check('у клиента со сделками кнопки «Удалить» нет',!dp.btn0,dp);
  // отмена скидки — понятный текст
  const cd=await p.evaluate(async()=>{let msg='';window.showConfirm=(t,m)=>{msg=m;};const{db,collection,addDoc}=window.DB;const r=await addDoc(collection(db,'payments'),{clientId:'c5',contractId:'00006',name:'x',amount:100,type:'discount',typeLabel:'Скидка',payType:'—',date:new Date(),dateStr:fmtD(new Date())});
    await new Promise(r=>setTimeout(r,800));await cancelPay(r.id,'c5',100,'discount');window.showConfirm=(t,m,ok)=>ok&&ok();return msg;});
  check('при отмене скидки нет пугающего «операция не найдена»',/Касса не меняется/.test(cd)&&!/не найдена/.test(cd),cd);
  // история: фильтр по датам спрашивает сервер
  const jr=await p.evaluate(async()=>{await logA('Проверка истории','тест');goTo('journal');await new Promise(r=>setTimeout(r,800));S.JF.date_from=dayKey(new Date());S.JF.date_to=dayKey(new Date());await loadJournal();return _jd.length>0&&_jd.every(j=>j.dateStr===fmtD(new Date()));});
  check('фильтр истории по датам загружает нужный период',jr);
  // счёт не уходит в минус: перевод и расход больше остатка, удаление прихода, отмена платежа
  const mn=await p.evaluate(async()=>{const sl=ms=>new Promise(r=>setTimeout(r,ms));goTo('kassa');
    const W=id=>R2(S.wallets.find(x=>x.id===id).balance),ops=()=>S.kassaOps.length,shown=()=>{const t=document.querySelector('#confirmLayer .confirm-title');const ok=!!t&&t.textContent==='Недостаточно средств';document.getElementById('confirmLayer').innerHTML='';return ok;};
    const w2=S.wallets.find(x=>x.id==='w2'),b=W('w2'),b1=W('w1'),n=ops(),r={};
    await doSaveKassa('transfer',b+10000,'w2','w1','',null,w2,new Date(),null);await sl(600);r.transfer=shown()&&W('w2')===b&&W('w1')===b1&&ops()===n;
    await doSaveKassa('opex',b+1,'w2',null,'',null,w2,new Date(),null);await sl(600);r.expense=shown()&&W('w2')===b&&ops()===n;
    await doSaveKassa('transfer',b,'w2','w1','',null,w2,new Date(),null);await sl(1000);r.exact=W('w2')===0&&W('w1')===R2(b1+b);
    const pay=S.payments.find(x=>x.type==='payment'&&x.kassaOpId&&(S.kassaOps.find(o=>o.id===x.kassaOpId)||{}).wallet==='w2');
    await cancelPay(pay.id,pay.clientId,pay.amount,'payment');await sl(300);r.cancel=shown()&&S.payments.some(x=>x.id===pay.id);
    // приход на счёт, деньги потрачены — удалить приход нельзя
    const w1=S.wallets.find(x=>x.id==='w1');await doSaveKassa('transfer',100,'w1','w2','приход',null,w1,new Date(),null);await sl(1000);
    await doSaveKassa('opex',100,'w2',null,'',null,w2,new Date(),null);await sl(1000);
    const inc=S.kassaOps.find(o=>o.type==='transfer'&&o.walletTo==='w2'&&o.desc==='приход');delKassaOp(inc.id);await sl(300);r.delIn=W('w2')===0&&shown()&&S.kassaOps.some(o=>o.id===inc.id);
    const tr=S.kassaOps.find(o=>o.type==='transfer'&&o.wallet==='w2'&&R2(o.amount)===b);delKassaOp(tr.id);await sl(1200);r.undo=W('w2')===b&&W('w1')===R2(b1-100);
    return r;});
  check('перевод больше остатка не проводится',mn.transfer,mn);
  const hint=await p.evaluate(()=>{goTo('kassa');openKassaOp();const t=document.getElementById('koType');t.value='opex';kassaTypeChanged();document.getElementById('koWallet').value='w2';
    document.getElementById('koAmt').value=fmt(R2(S.wallets.find(x=>x.id==='w2').balance)+1);koAmtHint();const h=document.getElementById('koAmtHint');const r={txt:h.textContent,bad:h.classList.contains('bad')};closeM('mKassa');return r;});
  check('в форме операции видно «Недостаточно средств» до сохранения',hint.bad&&/Недостаточно средств/.test(hint.txt),hint);
  check('расход больше остатка не проводится',mn.expense,mn);
  check('счёт можно потратить ровно до нуля',mn.exact,mn);
  check('отмена платежа не уводит кассу в минус',mn.cancel,mn);
  check('удаление прихода не уводит счёт в минус',mn.delIn,mn);
  check('удаление перевода возвращает деньги на место',mn.undo,mn);
  noErrors('интерфейс, ПК',errs);await ctx.close();
}
