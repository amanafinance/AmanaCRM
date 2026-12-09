/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const staff = "@request.auth.collectionName = 'users'";
  app.save(new Collection({
    type: 'base',
    name: 'dealPlans',
    listRule: staff,
    viewRule: staff,
    createRule: null,
    updateRule: null,
    deleteRule: null,
    fields: [
      { name: 'id', type: 'text', system: true, primaryKey: true, required: true, min: 1, max: 100, pattern: '^[A-Za-z0-9_-]+$', autogeneratePattern: '[a-zA-Z0-9]{20}' },
      { name: 'data', type: 'json', maxSize: 16384 },
      { name: 'u', type: 'number', onlyInt: true },
      { name: 'd', type: 'number', onlyInt: true },
    ],
    indexes: ['CREATE INDEX `idx_dealPlans_u` ON `dealPlans` (`u`)'],
  }));
}, (app) => {
  app.delete(app.findCollectionByNameOrId('dealPlans'));
});
