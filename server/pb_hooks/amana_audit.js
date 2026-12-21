// Серверная история для управления сотрудниками и ручного скачивания копии.
function audit(app, e, type, description = type) {
  const now = new Date();
  const local = new Date(now.getTime() + 10800000).toISOString();
  const record = new Record(app.findCollectionByNameOrId('journal'));
  record.set('data', {
    type, description,
    user: e && e.auth ? e.auth.email() : 'сервер',
    userId: e && e.auth ? e.auth.id : '',
    date: { $date: now.toISOString() },
    dateStr: local.slice(0, 10).split('-').reverse().join('.'),
    time: local.slice(11, 16)
  });
  record.set('u', now.getTime());
  record.set('d', now.getTime());
  app.save(record);
}

function note(e, app) {
  const body = e.requestInfo().body || {};
  const perms = e.auth.collection().name === '_superusers' ? '*' : e.auth.getString('perms');
  if (perms !== '*' && !perms.includes(',backup,')) throw new ForbiddenError('Нет права на копию');
  // Старый браузер сообщал о скачивании уже на этапе подготовки.
  const event = body.type === 'Скачана резервная копия' ? 'Подготовлена резервная копия' : body.type;
  if (!['Подготовлена резервная копия','Запрошено скачивание копии'].includes(event)) throw new BadRequestError('Неизвестное действие');
  const result=require(`${__hooks}/amana_requests.js`).run(app,e,body,'note',tx=>{audit(tx,e,event);return{ok:true};});
  return e.json(200, result);
}

module.exports = { audit, note };
