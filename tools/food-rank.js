/* Read data/clean_data.csv, score every row with the 100-point model, print the ranking.
   This is the same logic as the page and the n8n Code node, so a change here must be copied there.
   Usage: node tools/food-rank.js data/clean_data.csv */
const fs = require("fs");

/* --- minimal CSV parser: handles quotes, commas and newlines inside quotes --- */
function parseCsv(text) {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field.replace(/\r$/, "")); rows.push(row); row = []; field = ""; }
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

const file = process.argv[2] || "data/clean_data.csv";
const rows = parseCsv(fs.readFileSync(file, "utf8"));

const scored = rows.map(r => {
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

const ranked = scored.filter(x => x.included).sort((a, b) => b.sc.total - a.sc.total);

console.log("rows:", scored.length, "| in ranking:", ranked.length);
console.log("");
console.log("rank  total  shop");
ranked.slice(0, 10).forEach((x, i) => {
  console.log(
    String(i + 1).padStart(2) + "    " + x.sc.total.toFixed(1).padStart(5) + "  " + x.r.name
  );
});
console.log("");
console.log("excluded:", scored.filter(x => !x.included).map(x => x.r.name).join(", ") || "none");
