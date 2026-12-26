/** Dự báo: hồi quy tuyến tính + hệ số mùa vụ theo thứ trong tuần, khoảng tin cậy 80% */
function forecastSeries(history, days = 7, key = 'revenue') {
  const n = history.length;
  if (!n) return [];
  const ys = history.map((h) => Number(h[key]) || 0);
  const xs = ys.map((_, i) => i);
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  xs.forEach((x, i) => {
    num += (x - mx) * (ys[i] - my);
    den += (x - mx) ** 2;
  });
  const slope = den ? num / den : 0;
  const intercept = my - slope * mx;
  const dow = (d) => new Date(`${d}T00:00:00`).getDay();

  const dowSum = Array(7).fill(0);
  const dowCnt = Array(7).fill(0);
  history.forEach((h, i) => {
    const base = intercept + slope * i || 1;
    dowSum[dow(h.date)] += ys[i] / base;
    dowCnt[dow(h.date)] += 1;
  });
  const season = dowSum.map((s, i) => (dowCnt[i] ? s / dowCnt[i] : 1));
  const residuals = ys.map((y, i) => y - (intercept + slope * i) * season[dow(history[i].date)]);
  const sd = Math.sqrt(residuals.reduce((a, r) => a + r * r, 0) / Math.max(1, n - 2));

  const last = new Date(`${history[n - 1].date}T00:00:00`);
  return Array.from({ length: days }, (_, k) => {
    const d = new Date(last);
    d.setDate(d.getDate() + k + 1);
    const v = Math.max(0, (intercept + slope * (n + k)) * season[d.getDay()]);
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { date, [key]: Math.round(v), low: Math.max(0, Math.round(v - 1.28 * sd)), high: Math.round(v + 1.28 * sd) };
  });
}

module.exports = { forecastSeries };
