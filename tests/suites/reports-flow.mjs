// Итоги отчётов и просрочки сверяем с расчётами. Переходы проверяем с клавиатуры.
import {reseed,device,login,check,noErrors} from '../lib.mjs';
export default async function(){
  await reseed();
  const {p,errs,ctx}=await device({mobile:false,vp:{width:1366,height:858}});
  try{
    await login(p);
    p.setDefaultTimeout(5000);
    const funding=await p.evaluate(()=>{
      const sample={deals:[{c:{cost:1000000,prepay:500000,date:'05.02.2025'}},{c:{cost:100,prepay:200,date:'10.02.2025'}},{c:{prepay:50,date:'11.02.2025'}}],
        pays:[{type:'prepay',date:new Date(2025,1,6),amount:200}],plan:[],due:[],ev:[],kassa:[],rem:[]};
      const ctx={bk:{'2025-02':sample},cache:{}};
      const month=finFactF('2025-02',ctx,new Date(2025,1,1),new Date(2025,2,1));
      const part=finFactF('2025-02',ctx,new Date(2025,1,4),new Date(2025,1,6));
      return {month,part};
    });
    check('Финансирование по договорам, без взаимозачёта и смешения с поступлениями',funding.month.financed===500000&&funding.month.dealAdvances===500250&&funding.month.missingCosts===1&&funding.month.prepay===200&&funding.part.financed===500000&&funding.part.prepay===0);
    const due=await p.evaluate(()=>{
      const sample=[
        {c:{id:'d1',clientPid:'a'},left:10000,origOver:true,over:true,days:90},
        {c:{id:'d2',clientPid:'a'},left:7000,origOver:true,over:true,days:91},
        {c:{id:'d3',clientPid:'b'},left:10000,origOver:true,df:{},over:true,days:1},
        {c:{id:'d4',clientPid:'c'},left:14000,origOver:true,df:{},over:false,days:-2}
      ];
      const totals=dueSummary(sample);
      const html=reportMoney({rem:sample,byId:{},active:[],M:{}});
      const template=document.createElement('template');template.innerHTML=html;
      return {...totals,ages:[...template.content.querySelectorAll('.dsh-age')].map(e=>e.textContent.replace(/\s/g,''))};
    });
    check('12. Перенос с истёкшим сроком вернулся к взысканию, действующая отсрочка не прибавлена',due.late===27000&&due.scheduled===41000&&due.held===14000,due);
    check('56. Число клиентов без повторов и граница между 90 и 91 днём',due.payments===3&&due.contracts===3&&due.clients===2&&due.ages[2].startsWith('61–90дней10000')&&due.ages[3].startsWith('91деньиболее7000'),due);
    const expected=await p.evaluate(()=>{
      goTo('dashboard');
      field('remFind').value='был поиск';remFilters={days:{from:5,to:null}};_remTab='partial';
      return fmt(dueSummary(remRows()).late);
    });
    await p.click('#dStats .due-card button');
    check('12. Кнопка приводит к правильной сумме даже при старых фильтрах',await p.evaluate(v=>pageOn('reminders')&&field('remCount').textContent.includes(v)&&_remTab==='overdue'&&!field('remFind').value,expected));
    await p.click('#returnRemFilters');
    check('12. Прежние условия и вкладка восстанавливаются',await p.evaluate(()=>field('remFind').value==='был поиск'&&remFilters.days.from===5&&_remTab==='partial'));
    for(const key of ['perDash','perChart','perFin']){
      const saved=await p.evaluate(key=>{
        goTo(key==='perFin'?'finance':'dashboard');
        return JSON.stringify(S[key]);
      },key);
      await p.selectOption('#'+key+'Select','custom');
      const form=p.locator('form.per-d[data-k="'+key+'"]');
      await form.locator('[name=from]').fill('2025-12-10');
      await form.locator('[name=to]').fill('2025-12-05');
      await p.evaluate(()=>refreshAll());
      check('37. '+key+' — прежний отчёт, ошибочные даты сохранены, применение недоступно',
        saved===await p.evaluate(key=>JSON.stringify(S[key]),key)&&await form.locator('[name=to]').inputValue()==='2025-12-05'&&
        await form.locator('[role=alert]').isVisible()&&await form.locator('[type=submit]').isDisabled());
      await form.locator('.per-swap').click();
      check('37. '+key+' — обмен не применяет период до подтверждения',saved===await p.evaluate(key=>JSON.stringify(S[key]),key));
      await form.locator('[type=submit]').click();
      check('37. '+key+' — период с 5 по 10 декабря',await p.evaluate(key=>S[key].from==='2025-12-05'&&S[key].to==='2025-12-10',key));
      await form.locator('[name=from]').fill('2025-12-10');
      await form.locator('[type=submit]').click();
      check('37. '+key+' — можно выбрать день явно',await p.evaluate(key=>S[key].from===S[key].to,key));
      await p.selectOption('#'+key+'Select','l24');
    }
    await p.evaluate(()=>goTo('dashboard'));
    const plot=p.locator('#dshArea');
    await plot.focus();
    await plot.press('Home');await plot.press('ArrowRight');
    const chart=await plot.evaluate(e=>[e.getAttribute('aria-valuenow'),e.getAttribute('aria-valuetext'),e.getAttribute('aria-valuemax')]);
    await plot.press('End');
    check('55. График доступен по стрелкам, объявляет план и отклонение',chart[0]==='2'&&/по графику.+отклонение/.test(chart[1])&&chart[2]==='24'&&await plot.getAttribute('aria-valuenow')==='24',chart);
    await plot.press('Escape');
    check('55. Escape убирает подсказку',await p.locator('#dshTip').isHidden());
    // Ползунок и прокрутка должны показывать один диапазон, в том числе в точке 0.
    // При смене ширины matchMedia заново рисует отчёт. Замеряем уже новый график.
    const resizeChart=async(width,height)=>{
      await p.setViewportSize({width,height});
      await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    };
    const checkTimeline=async(selector,width)=>{
      await resizeChart(width,810);
      await p.waitForFunction(sel=>document.querySelector(sel+' .period-strip input')?.hidden===false,selector,{timeout:3500});
      const result=await p.evaluate(async sel=>{
        const el=document.querySelector(sel),track=el.querySelector('.period-scroll'),range=el.querySelector('.period-strip input');
        const axis=el.querySelector('.chx-y,.dsh-y'),start=axis.getBoundingClientRect().left;
        const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        function move(n){range.value=n;range.dispatchEvent(new Event('input',{bubbles:true}));}
        move(0);await frame();
        const labels=[...track.querySelectorAll('.chx-x span,.dsh-x span')].map(e=>{
          const r=document.createRange();r.selectNodeContents(e);return r.getBoundingClientRect();
        });
        const left=track.scrollLeft;
        const distinct=labels.every((l,i)=>l.width>0&&(!i||labels[i-1].right+2<l.left));
        track.scrollLeft=track.scrollWidth/2;await frame();
        const synced=Math.abs(track.scrollLeft-Number(range.value))<2;
        move(range.max);await frame();
        return {left,distinct,synced,n:labels.length,max:Number(range.max),fixed:start===axis.getBoundingClientRect().left,
          right:Math.abs(track.scrollWidth-track.clientWidth-track.scrollLeft)<2,fit:document.documentElement.scrollWidth<=innerWidth+1};
      },selector);
      check(selector+' · '+width+' px, 24 месяца без наложений и отката ползунка',result.n===24&&result.max>0&&result.left===0&&
        result.fixed&&result.distinct&&result.synced&&result.right&&result.fit,result);
    };
    for(const width of [1366,390,320])await checkTimeline('#dStats',width);
    await p.evaluate(()=>{S.perFin={v:'l24'};S.finTab='sum';goTo('finance');});
    for(const width of [320,390,1366])await checkTimeline('#finBody',width);
    check('После обновления отчёта первый месяц остаётся на месте',await p.evaluate(()=>{
      const track=()=>field('finBody').querySelector('.period-scroll');
      track().scrollLeft=0;track().dispatchEvent(new Event('scroll'));renderFinance();
      return track().scrollLeft===0;
    }));
    await resizeChart(390,844);
    await p.evaluate(()=>{
      const sample=document.createElement('div');sample.id='examplePool';
      const months=Array.from({length:24},(_,i)=>({mk:mkShift('2026-12',i-23),closed:true,base:10000,total:125,rent:0.0125}));
      sample.innerHTML=invChartHtml(invModel(),{months},true,{all:true});
      field('finBody').append(sample);bindPeriodStrip(sample);
    });
    await checkTimeline('#examplePool',390);
    await p.setViewportSize({width:1366,height:858});
    await p.evaluate(()=>{S.perFin={v:'m0'};renderFinance();});
    check('Короткий период без лишнего ползунка',await p.locator('#finBody .period-strip input').isHidden());
    const calc=await p.evaluate(()=>{
      S.perFin={v:'all'};S.finTab='sum';goTo('finance');
      const box=document.querySelector('.report-received');
      const value=el=>Number(el.textContent.replace(/[^0-9,]+/g,'').replace(',','.'));
      const [expected,total]=[...box.querySelectorAll(':scope>.ux-row b')].map(value);
      const received=value(box.querySelector('.sv'));
      const regular=reportProjection(perRange(S.perFin),finCtx()).cols.map(c=>c.kind==='fut'?null:dMoney(c.d.pay));
      const first=box.querySelector('.sv').textContent;
      field('regularOnly').click();
      const columns=Array.from(field('finBody').querySelectorAll('.chx-col'),e=>e.dataset.tip);
      return {received,expected,total,shown:regular.every((v,i)=>!v||columns[i].includes('Платежи без первых взносов: '+v)),same:first===document.querySelector('.report-received .sv').textContent};
    });
    check('36. Факт плюс остаток равны прогнозу за всё время',calc.expected>0&&Math.abs(calc.total-calc.expected-calc.received)<0.01,calc);
    check('58. График по регулярным оплатам не меняет общие итоги',calc.same&&calc.shown,calc);
    const metric=await p.evaluate(()=>{
      const demo=basisRows(finDerive({planPaid:83000,planDue:149000,pay:83000,plan:186000}));
      const empty=basisRows(finDerive({planPaid:0,planDue:0,pay:0,plan:0}));
      const next=new Date().getFullYear()+1;
      S.perFin={v:'custom',from:next+'-01-01',to:next+'-01-31'};renderFinance();
      const future=field('finBody').innerText;
      S.perFin={v:'y1'};renderFinance();
      return {demo,empty,future:future.includes('Будущий период'),past:field('finBody').innerText.includes('Завершённый период')};
    });
    check('36, 38. Будущий и завершённый периоды, обе базы сравнения и нулевой план',metric.future&&metric.past&&metric.demo.includes('55,7%')&&metric.demo.includes('44,6%')&&!/NaN|Infinity|0%/.test(metric.empty),metric);
    await p.evaluate(()=>{S.perFin={v:'l24'};setFinanceTab('opiu');});
    const slice=()=>p.evaluate(()=>({names:[...document.querySelectorAll('#finTable thead th.n:not(.fin-tot)')].map(e=>e.textContent.trim()),total:document.querySelector('#finTable .fin-b .fin-tot').textContent}));
    check('Финансирование показано в итогах',await p.locator('#finTable tr').filter({hasText:'Сумма финансирования'}).locator('.fin-tot').first().isVisible());
    const last=await slice();
    await p.selectOption('#finChoose','0');
    const first=await slice();
    await p.evaluate(()=>refreshAll());
    const refreshed=await slice();
    check('53. В первом и последнем блоке по четыре месяца, итог тот же, обновление не сдвигает окно',last.names.length===4&&first.names.length===4&&first.total===last.total&&first.names[0]!==last.names[0]&&JSON.stringify(first)===JSON.stringify(refreshed),{first,last,refreshed});
    await p.click('#finMode-all');
    await p.evaluate(()=>{field('finTable').scrollLeft=0;refreshAll();});
    check('53, 86. Вся таблица содержит 24 месяца, подписи и подсказку, позиция в начале сохранена',await p.evaluate(()=>field('finTable').scrollLeft===0&&field('finTable').tabIndex===0&&!field('finScrollHint').hidden&&field('finTable').querySelectorAll('thead th.n:not(.fin-tot)').length===24&&!!field('finTable').querySelector('th[scope=row]')));
    await p.locator('#finTable').focus();await p.keyboard.press('ArrowRight');
    await p.waitForFunction(()=>field('finTable').scrollLeft>0);
    check('86. Область отчёта прокручивается стрелкой',await p.evaluate(()=>document.activeElement===field('finTable')));
    await p.evaluate(()=>goTo('clients'));
    check('86. Таблица сделок подписана и получает фокус',await p.evaluate(()=>field('dealTable').tabIndex===0&&!!field('dealTable').getAttribute('aria-label')&&!field('dealScrollHint')));
    await p.setViewportSize({width:320,height:740});
    await p.evaluate(()=>{goTo('finance');setReportView('pages');});
    const mobile=await p.evaluate(()=>[!!document.querySelector('.report-single'),!!field('finTable'),document.documentElement.scrollWidth]);
    await p.click('#finNext');
    check('38. На телефоне показан один месяц, есть переходы и обе строки наценки',mobile[0]&&!mobile[1]&&mobile[2]===320&&await p.evaluate(()=>S.finView.month===1&&/Наценка без первых взносов/.test(field('finBody').innerText)&&/Наценка с первыми взносами/.test(field('finBody').innerText)),mobile);
    await p.click('#finMode-all');
    check('38. С телефона доступна полная таблица',await p.locator('#finTable').isVisible());
    await p.evaluate(()=>setFinanceTab('deals'));
    const econ=await p.evaluate(()=>{
      const all=()=>document.querySelector('#finBody details').textContent;
      const before=all(),v=document.querySelector('#finBody .ux-grid').textContent;
      S.perFin={v:'m0'};renderFinance();
      return {all:before===all(),changed:v!==document.querySelector('#finBody .ux-grid').textContent,explained:/25% от закупки и 20% от продажи/.test(field('finBody').textContent)};
    });
    check('39. Средняя сделка меняется с периодом, общие итоги постоянны, формулы объяснены',econ.all&&econ.changed&&econ.explained,econ);
    noErrors('Главная и отчёты',errs);
  }finally{await ctx.close();}
}
