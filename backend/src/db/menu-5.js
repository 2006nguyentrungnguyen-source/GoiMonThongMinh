/**
 * Thu gọn thực đơn: giữ nguyên các danh mục, mỗi danh mục chỉ còn 5 món theo danh sách trong seeds/03_demo_data.js.
 * - Món không có trong danh sách bị xóa (đơn cũ vẫn giữ tên và giá món đã gọi).
 * - Món trong danh sách mà chưa có thì được thêm.
 * - Danh mục khác (do quản lý tự tạo) không bị đụng tới.
 * Chạy: npm run db:menu-5
 */
const db = require('./knex');
const { MENU, CATEGORY_INFO } = require('./seeds/03_demo_data');

(async () => {
  try {
    const tags = Object.fromEntries((await db('tags')).map((t) => [t.code, t.id]));
    for (const [index, group] of MENU.entries()) {
      let cat = await db('categories').where({ name: group.category }).first();
      if (!cat) {
        const [id] = await db('categories').insert({ name: group.category, description: CATEGORY_INFO[group.category] || null, sort_order: index + 1 });
        cat = { id };
      }
      const keep = group.dishes.map(([name]) => name);
      const removed = await db('dishes').where({ category_id: cat.id }).whereNotIn('name', keep).del();
      let added = 0;
      for (const [name, price, tagCodes = []] of group.dishes) {
        if (await db('dishes').where({ category_id: cat.id, name }).first()) continue;
        const [dishId] = await db('dishes').insert({ category_id: cat.id, name, price });
        if (tagCodes.length) await db('dish_tags').insert(tagCodes.map((code) => ({ dish_id: dishId, tag_id: tags[code] })));
        added += 1;
      }
      console.log(`- ${group.category}: xóa ${removed} món, thêm ${added} món, còn ${await db('dishes').where({ category_id: cat.id }).count({ n: '*' }).then((r) => r[0].n)} món`);
    }
    console.log('Xong: mỗi danh mục còn 5 món.');
  } catch (e) {
    console.error('Lỗi:', e.message);
    process.exitCode = 1;
  } finally {
    await db.destroy();
  }
})();
