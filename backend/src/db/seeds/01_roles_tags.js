exports.seed = async function seed(knex) {
  await knex('roles')
    .insert([
      { id: 1, code: 'WAITER', name: 'Nhân viên phục vụ' },
      { id: 2, code: 'KITCHEN', name: 'Bếp' },
      { id: 3, code: 'CASHIER', name: 'Thu ngân' },
      { id: 4, code: 'MANAGER', name: 'Quản lý' },
    ])
    .onConflict('id')
    .merge();

  await knex('tags')
    .insert([
      { id: 1, code: 'VEGETARIAN', name: 'Chay' },
      { id: 2, code: 'SPICY', name: 'Cay' },
    ])
    .onConflict('id')
    .merge();
};
