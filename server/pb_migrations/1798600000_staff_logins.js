// Старые строки — последняя активность устройства, а не отдельные авторизации.
migrate(app=>{
  const c=app.findCollectionByNameOrId('devices');
  c.indexes=['CREATE INDEX idx_staff_recent ON devices (user, last DESC)'];
  c.fields.add(new TextField({name:'eventKind',max:16}));
  app.save(c);
  const counts={};
  for(const d of app.findRecordsByFilter('devices','', '-last,-id',0,0)){
    const id=d.getString('user');
    counts[id]=(counts[id]||0)+1;
    if(counts[id]>5){app.delete(d);continue;}
    d.set('ua','');d.set('ip','');d.set('first',0);d.set('count',0);
    app.save(d);
  }
},app=>{
  const seen=new Set();
  for(const d of app.findRecordsByFilter('devices','','-last,-id',0,0)){
    const key=d.getString('user')+'/'+d.getString('key');
    if(seen.has(key)){app.delete(d);continue;}
    seen.add(key);d.set('first',d.getInt('last'));d.set('count',1);app.save(d);
  }
  const c=app.findCollectionByNameOrId('devices');
  c.fields.removeByName('eventKind');
  c.indexes=['CREATE UNIQUE INDEX idx_devices_user_key ON devices (user, key)'];
  app.save(c);
});
