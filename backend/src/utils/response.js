function ok(res, data = null, status = 200) {
  return res.status(status).json({ success: true, data });
}

function paged(res, data, { page, limit, total }) {
  return res.json({
    success: true,
    data,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
}

module.exports = { ok, paged };
