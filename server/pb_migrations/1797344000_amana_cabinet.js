// Отдельный закрытый список. При удалении сделки удаляется и разрешение.
// В выгрузки CRM коды и их хеши не входят.
migrate(app => {
  app.save(new Collection({
    name: 'cabinetAccess', type: 'base',
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    fields: [
      {name:'deal',type:'relation',collectionId:app.findCollectionByNameOrId('clients').id,
        required:true,cascadeDelete:true,maxSelect:1},
      {name:'digest',type:'text',required:true,max:64},
      {name:'binding',type:'text',required:true,max:64}
    ],
    indexes: [
      'CREATE UNIQUE INDEX idx_cabinet_deal ON cabinetAccess (deal)',
      'CREATE UNIQUE INDEX idx_cabinet_digest ON cabinetAccess (digest)'
    ]
  }));
}, app => app.delete(app.findCollectionByNameOrId('cabinetAccess')));
