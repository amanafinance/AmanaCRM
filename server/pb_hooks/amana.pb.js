/// <reference path="../pb_data/types.d.ts" />
// Amana CRM: все изменения данных — одной транзакцией через этот адрес (см. amana_lib.js)
routerAdd('POST', '/api/amana/commit', (e) => {
  return require(`${__hooks}/amana_lib.js`).commit(e, $app);
}, $apis.requireAuth('users', '_superusers'));
routerAdd('POST','/api/amana/note',e=>require(`${__hooks}/amana_audit.js`).note(e,$app),$apis.requireAuth('users','_superusers'));

routerAdd('GET','/api/amana/journal',e=>require(`${__hooks}/amana_journal.js`).search(e,$app),$apis.requireAuth('users','_superusers'));
routerAdd('GET','/api/amana/journal/types',e=>require(`${__hooks}/amana_journal.js`).listTypes(e,$app),$apis.requireAuth('users','_superusers'));
onRecordsListRequest(e=>require(`${__hooks}/amana_journal.js`).list(e),'journal');
onRecordEnrich(e=>{require(`${__hooks}/amana_journal.js`).enrich(e);e.next();},'journal');

routerAdd('GET','/api/amana/requests/{id}',e=>require(`${__hooks}/amana_requests.js`).status(e,$app,false),$apis.requireAuth('users','_superusers'));
routerAdd('POST','/api/amana/requests/{id}/cancel',e=>require(`${__hooks}/amana_requests.js`).status(e,$app,true),$apis.requireAuth('users','_superusers'));

// Кабинет покупателя. Выписка по собственным покупкам клиента и управление доступом владельцем.
routerAdd('POST','/api/amana/cabinet',e=>require(`${__hooks}/amana_cabinet.js`).read(e,$app),$apis.bodyLimit(1024));
routerAdd('POST','/api/amana/cabinet/access',e=>require(`${__hooks}/amana_cabinet.js`).access(e,$app),
  $apis.requireAuth('users','_superusers'),$apis.bodyLimit(1024));

// Если телефон изменился, возвращение старого номера не оживит выданный код.
onRecordUpdate(e => {
  require(`${__hooks}/amana_cabinet.js`).invalidateChangedProfile(e.app,e.record);
  e.next();
}, 'persons');

// Выбор счёта для оплаты доступен без чтения кассовой книги.
routerAdd('GET', '/api/amana/wallet-options', e => {
  const options = $app.findAllRecords('wallets').map(record => {
    const w = JSON.parse(record.getString('data'));
    return { id: record.id, name: w.name || '', isDefault: !!w.isDefault, archived: !!w.archived };
  });
  return e.json(200, options);
}, $apis.requireAuth('users', '_superusers'));

// Сотрудники и права (Настройки → Сотрудники): список, добавить/изменить, удалить. Нужно право staff.
routerAdd('GET', '/api/amana/staff', (e) => require(`${__hooks}/amana_lib.js`).staffList(e, $app), $apis.requireAuth('users', '_superusers'));
routerAdd('POST', '/api/amana/staff', (e) => require(`${__hooks}/amana_lib.js`).staffSave(e, $app), $apis.requireAuth('users', '_superusers'));
routerAdd('POST', '/api/amana/staff/{id}', (e) => require(`${__hooks}/amana_lib.js`).staffSave(e, $app), $apis.requireAuth('users', '_superusers'));
routerAdd('DELETE', '/api/amana/staff/{id}', (e) => require(`${__hooks}/amana_lib.js`).staffDelete(e, $app), $apis.requireAuth('users', '_superusers'));

// Вход и продление входа сотрудника: запоминаем устройство и время (ошибка записи не мешает войти)
onRecordAuthRequest((e) => { e.next(); try { require(`${__hooks}/amana_lib.js`).noteDevice(e, $app); } catch (x) { console.log('devices:', x); } }, 'users');

// Себестоимость в договорах — только тем, у кого есть право её видеть
onRecordEnrich((e) => { require(`${__hooks}/amana_lib.js`).enrichClient(e); e.next(); }, 'clients','trash');

// Только для автотестов (переменная окружения AMANA_TEST=1, на настоящем сервере её нет):
// очистить базу и записать тестовые данные напрямую, без проверок. Доступно только администратору.
if ($os.getenv('AMANA_TEST') === '1') {
  routerAdd('POST', '/api/amana/test/wipe', (e) => {
    ['cabinetProfiles', 'cabinetAccess', 'amanaRequests', 'clients', 'payments', 'kassaOps', 'wallets', 'persons', 'investors', 'invOps', 'invMonths', 'settings', 'journal', 'trash', 'deleted']
      .forEach((c) => $app.db().newQuery('DELETE FROM `' + c + '`').execute());
    return e.json(200, { ok: true });
  }, $apis.requireSuperuserAuth());
  routerAdd('POST', '/api/amana/test/seed', (e) => {
    const docs = (e.requestInfo().body || {}).docs || [];
    $app.runInTransaction((tx) => {
      docs.forEach((x) => {
        let rec; try { rec = tx.findRecordById(x.c, x.id); } catch (err) { rec = new Record(tx.findCollectionByNameOrId(x.c)); rec.set('id', x.id); }
        const dt = x.data && x.data.date && x.data.date.$date ? Date.parse(x.data.date.$date) : 0;
        rec.set('data', x.data); rec.set('u', x.u || 0); rec.set('d', isNaN(dt) ? 0 : dt);
        tx.save(rec);
      });
    });
    return e.json(200, { n: docs.length });
  }, $apis.requireSuperuserAuth());
}
