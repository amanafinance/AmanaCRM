import {reseed,device,login,check,noErrors,PB_URL,pbAdmin,authToken} from '../lib.mjs';
import fs from 'node:fs';
const api=async(method,path,body,token)=>{const r=await fetch(PB_URL+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:token}:{})},...(body?{body:JSON.stringify(body)}:{})});let data;try{data=await r.json();}catch{data={};}return {status:r.status,data};};
export default async function(){
 await reseed();const admin=await pbAdmin();
 const first=await api('POST','/api/collections/users/auth-with-password',{identity:'a@test.ru',password:'test12345'});
 check('для входа достаточно почты и правильного пароля',first.status===200&&!!first.data.token&&!first.data.mfaId,first.status);
 const wrong=await api('POST','/api/collections/users/auth-with-password',{identity:'a@test.ru',password:'incorrect-password'});
 check('неверный пароль не даёт вход',wrong.status>=400&&!wrong.data.token);
 const otp=await api('POST','/api/collections/users/request-otp',{email:'a@test.ru'});
 check('вход с кодом отключён на сервере',otp.status>=400&&!otp.data.otpId);
 const token=await authToken('a@test.ru','test12345'),post=b=>api('POST','/api/amana/commit',b,token),get=(c,id)=>api('GET','/api/collections/'+c+'/records/'+id,null,token);
 const journal=async()=> (await api('GET','/api/collections/journal/records?perPage=1',null,token)).data.totalItems;
 check('почтовая рассылка отсутствует на сервере',(await api('GET','/api/amana/backup-mail')).status===404&&(await api('POST','/api/amana/backup-mail/send',{},token)).status===404);
 check('коллекция почтовой рассылки не создаётся',(await api('GET','/api/collections/amanaBackup',null,admin)).status===404);
 const before=await journal();
 check('цена без согласованного графика отклоняется',(await post({ops:[{t:'update',c:'clients',id:'c3',d:{price:100}}]})).status>=400);
 check('отклонённая операция не меняет историю',(await journal())===before);
 check('остаток нельзя увеличить без кассовой проводки',(await post({ops:[{t:'update',c:'wallets',id:'w1',d:{balance:12345}}]})).status>=400);
 check('счёт с деньгами нельзя удалить',(await post({ops:[{t:'delete',c:'wallets',id:'w1'}]})).status>=400);
 check('свой текст истории нельзя выдать за серверный',(await post({ops:[{t:'set',c:'journal',id:'fake',d:{user:'Владелец',type:'Всё хорошо'}}]})).status===403);
 check('договор с долгом нельзя отправить в архив',(await post({ops:[{t:'update',c:'clients',id:'c3',d:{archived:true}}]})).status>=400);
 const w=(await get('wallets','w1')).data.data.balance;
 const withdraw=(id,depId='dep1',invId='INV1')=>post({ops:[{t:'set',c:'invOps',id:'out'+id,d:{invId,invName:'Инвестор',type:'withdraw',amount:700000,depId,date:{$date:new Date().toISOString()},wallet:'w1',kassaOpId:'ko'+id}},{t:'set',c:'kassaOps',id:'ko'+id,d:{type:'inv_out',amount:700000,wallet:'w1',auto:true,refType:'investor',refId:invId,invOpId:'out'+id,date:{$date:new Date().toISOString()}}},{t:'update',c:'wallets',id:'w1',d:{balance:{$op:'inc',v:-700000}}}]});
 const outs=await Promise.all([withdraw('A'),withdraw('B')]);
 check('два вывода сверх вклада: проходит только один',outs.filter(r=>r.status===200).length===1,outs);
 check('касса списана только один раз',(await get('wallets','w1')).data.data.balance===w-700000);
 check('успешный вывод и история сохранены вместе',(await journal())===before+1);
 check('превышение вклада блокируется и без указания номера вклада',(await withdraw('NoDeposit','')).status>=400);
 check('вывод несуществующему участнику отклоняется',(await withdraw('Unknown','','missing')).status>=400);
 check('инвестора с остатком нельзя скрыть в архиве',(await post({ops:[{t:'update',c:'investors',id:'INV1',d:{archived:true}}]})).status>=400);
 const cashOp=(await api('GET','/api/collections/kassaOps/records?perPage=1&filter='+encodeURIComponent('data.type="payment_in"'),null,token)).data.items[0];
 check('связанную оплату нельзя превратить в обычный расход',(await post({ops:[{t:'update',c:'kassaOps',id:cashOp.id,d:{type:'opex'}}]})).status>=400);
 check('отдельная операция возврата удалена с сервера',(await post({return:{clientId:'c3',amount:1}})).status===400);
 const viewer=await api('POST','/api/amana/staff',{name:'Проверка скрытых данных',email:'restricted@test.ru',password:'restricted-123',perms:['v_journal','deal_edit','pay_cancel']},token);
 check('владелец может создать сотрудника с ограниченными правами',viewer.status===200,viewer);
 const limited=await authToken('restricted@test.ru','restricted-123');
 check('сотрудник без права на копию не может записать её скачивание в историю',(await api('POST','/api/amana/note',{type:'Скачана резервная копия'},limited)).status===403);
 const hiddenDeal=await api('GET','/api/collections/clients/records/c3',null,limited);
 check('себестоимость договора скрыта без права на неё',hiddenDeal.status===200&&!('cost' in hiddenDeal.data.data));
 const edited=await api('POST','/api/amana/commit',{ops:[{t:'update',c:'clients',id:'c3',d:{comment:'Проверка скрытых данных'}}]},limited);
 check('ответ записи тоже не раскрывает себестоимость',edited.status===200&&edited.data.docs.every(d=>!d.data||!('cost' in d.data)),edited.status);
 await api('POST','/api/amana/test/seed',{docs:[{c:'trash',id:'hidden_cost',data:{coll:'clients',data:{cost:12345}}},{c:'trash',id:'hidden_investor',data:{coll:'invOps',data:{amount:12345}}}]},admin);
 const trash=(await api('GET','/api/collections/trash/records',null,limited)).data.items;
 check('корзина соблюдает права на инвесторов и себестоимость',trash.some(r=>r.id==='hidden_cost'&&!('cost' in r.data.data))&&!trash.some(r=>r.id==='hidden_investor'));
 check('без права на создание нельзя менять счётчик договоров',(await api('POST','/api/amana/commit',{ops:[{t:'counter',c:'settings',id:'counter-26'}]},limited)).status===403);
 await api('POST','/api/amana/staff/'+viewer.data.id,{perms:['v_journal','deal_edit','pay_cancel','inv_ops']},token);
 const opsOnly=await authToken('restricted@test.ru','restricted-123');
 check('права инвесторов не позволяют выдать обычный расход за операцию инвестора',(await api('POST','/api/amana/commit',{ops:[{t:'set',c:'kassaOps',id:'fake_investor_expense',d:{type:'opex',amount:1,wallet:'w1',refType:'investor',refId:'INV1',date:{$date:new Date().toISOString()}}},{t:'update',c:'wallets',id:'w1',d:{balance:{$op:'inc',v:-1}}}]},opsOnly)).status===403);
 const D=await device();await login(D.p);await D.p.waitForTimeout(800);
 check('в интерфейсе нет запроса кода',await D.p.evaluate(()=>!document.getElementById('loginCodeFields')&&typeof window.VERIFY_CODE==='undefined'));
 const unnamed=await D.p.evaluate(()=>window.AmanaModel.build({kassaOps:[{type:'opex',amount:1,date:{$date:new Date().toISOString()}}]}).events);
 check('расход без описания не нарушает общий расчёт прибыли',unnamed.length===1&&unnamed[0].amount===-1&&!!unnamed[0].ref,unnamed);
 await D.p.evaluate(()=>{openC('c3');});
 check('в карточке и интерфейсе нет оформления возврата',await D.p.evaluate(()=>!document.querySelector('#cDetail').textContent.includes('Возврат товара / денег')&&typeof window.openReturn==='undefined'&&!window.DB.returnDeal));
 await D.p.evaluate(()=>{goTo('security');field('page-security').querySelector('.security-links .perm-bk').click();document.getElementById('bkPw').value='';});
 await D.p.click('#bkDl');
 const [plainDownload]=await Promise.all([D.p.waitForEvent('download'),D.p.click('#bkDownload')]);
 const plainManual=JSON.parse(fs.readFileSync(await plainDownload.path(),'utf8'));
 check('ручная выгрузка без пароля создаёт обычную копию',plainManual.format==='amana-crm-backup'&&plainManual.counts.clients===200);
 check('копия без пароля подходит для восстановления',await D.p.evaluate(b=>window.DB.bkCheck(b)==='',plainManual));
 await D.p.evaluate(()=>{goTo('settings');jumpDirectory('walletList');});
 check('в настройках нет почтовой рассылки',await D.p.evaluate(()=>!document.getElementById('mailSettingsCard')&&!window.DB.mail&&typeof window.renderMailSettings==='undefined'));

 const walletId='closingwallet',name='Тестовый счёт для закрытия';
 const walletOp=(id,d)=>({t:'update',c:'wallets',id,d});
 const move=(id,from,to)=>post({ops:[
   {t:'set',c:'kassaOps',id,d:{type:'transfer',amount:100,wallet:from,walletTo:to,date:{$date:new Date().toISOString()}}},
   walletOp(from,{balance:{$op:'inc',v:-100}}),walletOp(to,{balance:{$op:'inc',v:100}})
 ]});
 const created=await post({ops:[{t:'set',c:'wallets',id:walletId,d:{name,type:'card',balance:0}}]});
 const inbound=await move('closetestin','w1',walletId);
 const withBalance=await post({ops:[walletOp(walletId,{archived:true})]});
 check('счёт можно закрыть только после перевода остатка',created.status===200&&inbound.status===200&&withBalance.status>=400,withBalance);
 const outbound=await move('closetestout',walletId,'w1');
 const deleted=await post({ops:[{t:'delete',c:'wallets',id:walletId}]});
 check('нулевой счёт с двумя переводами сохраняет историю',outbound.status===200&&deleted.status>=400,deleted);
 const deal=await post({ops:[{t:'update',c:'clients',id:'c0',d:{prepayWallet:walletId}}]});
 if(deal.status!==200)throw new Error(deal.data.message);
 const activeRow=D.p.locator('#walletList .sit').filter({hasText:name});
 await activeRow.getByRole('button',{name:'Закрыть',exact:true}).click();
 await D.p.locator('#cfOk').click();
 await D.p.waitForFunction(id=>S.wallets.some(w=>w.id===id&&w.archived),walletId);
 const blocked=await move('closetestblocked','w1',walletId);
 const beforeReopen=await get('wallets',walletId);
 const journalClose=await api('GET','/api/amana/journal?type='+encodeURIComponent('Счёт · закрыт'),null,token);
 check('закрытие записано в истории и новые переводы на закрытый счёт отклоняются',
   blocked.status>=400&&beforeReopen.data.data.balance===0&&journalClose.data.rows?.some(row=>row.description===name),
   {blocked,journalClose:journalClose.status});
 const options=await api('GET','/api/amana/wallet-options',null,opsOnly);
 check('закрытый счёт из списка для оплаты передаётся без остатка',
   options.data.some(w=>w.id===walletId&&w.archived&&!('balance' in w)));
 const selection=await D.p.evaluate(id=>{
   openKassaOp();
   const excluded=['koWallet','koWalletTo'].every(key=>![...document.getElementById(key).options].some(o=>o.value===id));
   closeM('mKassa');
   openEdit('c0');
   const previous=document.getElementById('f_prepayPt').selectedOptions[0];
   const history=S.kassaOps.filter(o=>o.wallet===id||o.walletTo===id).length;
   closeM('mClient');
   return {excluded,previous:previous?.value,disabled:previous?.disabled,history,balanced:walletCalc()[id]===0};
 },walletId);
 check('старые переводы и счёт предоплаты видны, закрытый счёт исключён из новых операций',
   selection.excluded&&selection.previous===walletId&&selection.disabled&&selection.history===2&&selection.balanced,selection);
 await D.p.locator('#walletArchiveTitle').click();
 await D.p.locator('#walletArchiveList .sit').filter({hasText:name}).getByRole('button',{name:'Открыть снова'}).click();
 await D.p.locator('#cfOk').click();
 await D.p.waitForFunction(id=>S.wallets.some(w=>w.id===id&&!w.archived),walletId);
 check('счёт можно открыть снова и принять перевод',(await move('closetestreopened','w1',walletId)).status===200);
 noErrors('денежные проверки и доступ',D.errs);await D.ctx.close();
}
