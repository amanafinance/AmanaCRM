// Восстанавливаем только подтверждённое время создания. Поле u до
// миграции могло быть временем правки, а не первичного ввода.
migrate(app=>{
  const created=new Map();
  for(const entry of app.findRecordsByFilter('journal','','d,id',0,0)){
    const row=JSON.parse(entry.getString('data')||'null');
    if(!Array.isArray(row?.changes))continue;
    const time=Date.parse(row.date?.$date);
    if(!Number.isFinite(time))continue;
    for(const c of row.changes){
      if(c?.collection==='kassaOps'&&c.action==='create'&&!created.has(c.id))created.set(c.id,time);
    }
  }
  const now=Date.now();
  for(const rec of app.findRecordsByFilter('kassaOps','','',0,0)){
    if(!created.has(rec.id))continue;
    const data=JSON.parse(rec.getString('data')||'null');
    if(!data||data.cashRecordedAt)continue;
    data.cashRecordedAt=created.get(rec.id);
    rec.set('data',data);
    rec.set('u',now);
    app.save(rec);
  }
},()=>{
  // Предыдущая версия игнорирует дополнительное поле. Сохраняем историю.
});
