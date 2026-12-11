/* n8n Code node — mode: Run Once for All Items
   Input : the previous HTTP Request node returned the published Google Sheet as CSV text
           in items[0].json (n8n wraps a text response in { data: "...CSV..." }).
   Output: the top 3 shops, one item each, ready to post to a webhook.
   The scoring rules are the same as docs/ai-food-assistant/index.html and tools/food-rank.js. */

const first = $input.first().json;
const text = first.data || first.body || "";

/* CSV parser: handles quoted cells, commas and newlines inside quotes */
function parseCsv(t) {
  if (t.charCodeAt(0) === 0xFEFF) t = t.slice(1);
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c === '"' && t[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ""; }
    else if (c === '\n') { row.push(field.replace(/\r$/, "")); rows.push(row); row = []; field = ""; }
    else field += c;
  }
  if (field.length || row.length) { row.push(field.replace(/\r$/, "")); rows.push(row); }
  const head = rows.shift().map(h => h.trim());
  return rows.filter(r => r.length > 1).map(r => {
    const o = {};
    head.forEach((h, i) => (o[h] = r[i] === undefined ? "" : r[i]));
    return o;
  });
}

const W = { rating: 25, group: 20, price: 15, travel: 15, complete: 15, unique: 10 };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = v => (v === "" || v == null ? null : Number(v));

function ratingScore(rating, reviews) {
  if (!rating || !reviews) return 0;
  return clamp((rating - 3.5) / 1.5 * 100, 0, 100) * 0.6 + clamp(reviews / 2000, 0, 1) * 100 * 0.4;
}
function priceScore(p) {
  if (p == null) return 60;
  if (p >= 250 && p <= 650) return 100;
  if ((p >= 150 && p < 250) || (p > 650 && p <= 900)) return 85;
  return 55;
}
function travelScore(w) {
  if (w == null) return 70;
  if (w <= 3) return 100;
  if (w <= 6) return 90;
  if (w <= 10) return 80;
  return 60;
}
function completeScore(r) {
  const f = [r.food_type, r.price_thb_per_person, r.rating, r.review_count, r.hours,
             r.group_fit_note, r.soi, r.source_url, r.price_note, r.name];
  return f.filter(v => v !== "" && v != null).length / 10 * 100;
}

const scored = parseCsv(text).map(r => {
  const sc = {
    rating: ratingScore(num(r.rating), num(r.review_count)),
    group: num(r.group_score) == null ? 60 : num(r.group_score),
    price: priceScore(num(r.price_thb_per_person)),
    travel: travelScore(num(r.walk_min_from_bts)),
    complete: completeScore(r),
    unique: num(r.unique_score) == null ? 55 : num(r.unique_score)
  };
  sc.total = sc.rating * W.rating / 100 + sc.group * W.group / 100 + sc.price * W.price / 100 +
             sc.travel * W.travel / 100 + sc.complete * W.complete / 100 + sc.unique * W.unique / 100;
  return { r, sc, included: r.dinner_ok === "yes" };
});

return scored
  .filter(x => x.included)
  .sort((a, b) => b.sc.total - a.sc.total)
  .slice(0, 3)
  .map((x, i) => ({
    json: {
      rank: i + 1,
      shop_id: x.r.shop_id,
      name: x.r.name,
      food_type: x.r.food_type,
      price_thb_per_person: x.r.price_thb_per_person,
      total_100: Number(x.sc.total.toFixed(1)),
      group_note: x.r.group_fit_note,
      source_url: x.r.source_url,
      message: `${i + 1}. ${x.r.name} — ${x.sc.total.toFixed(1)}/100 · ${x.r.food_type} · ${x.r.price_thb_per_person} บาท/คน`
    }
  }));
