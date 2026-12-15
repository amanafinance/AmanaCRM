// У старого кода договора нет права открывать весь профиль. Старые записи
// остаются изолированными и не переносятся в новый список разрешений.
migrate(app => {
  app.save(new Collection({
    name:'cabinetProfiles', type:'base',
    listRule:null, viewRule:null, createRule:null, updateRule:null, deleteRule:null,
    fields:[
      {name:'person',type:'relation',collectionId:app.findCollectionByNameOrId('persons').id,
        required:true,cascadeDelete:true,maxSelect:1},
      {name:'digest',type:'text',required:true,max:64},
      {name:'binding',type:'text',required:true,max:64},
      {name:'sealed',type:'text',required:true,max:256}
    ],
    indexes:[
      'CREATE UNIQUE INDEX idx_cabinet_person ON cabinetProfiles (person)',
      'CREATE UNIQUE INDEX idx_cabinet_profile_digest ON cabinetProfiles (digest)'
    ]
  }));
}, app => app.delete(app.findCollectionByNameOrId('cabinetProfiles')));
