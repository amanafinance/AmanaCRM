/// <reference path="../pb_data/types.d.ts" />

// Функция убрана из CRM. Уже сохранённые карточки остаются в базе.
migrate((app) => {
  const plans = app.findCollectionByNameOrId('dealPlans');
  plans.listRule = null;
  plans.viewRule = null;
  app.save(plans);
}, (app) => {
  const plans = app.findCollectionByNameOrId('dealPlans');
  plans.listRule = "@request.auth.collectionName = 'users'";
  plans.viewRule = plans.listRule;
  app.save(plans);
});
