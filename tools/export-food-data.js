/* Export the page dataset to CSV files for Google Sheets.
   Usage: node tools/export-food-data.js docs/ai-food-assistant/index.html data
   Reads the SHOPS array from the page, so the CSV and the page never drift apart. */
const fs = require("fs");
const path = require("path");

const htmlPath = process.argv[2] || "docs/ai-food-assistant/index.html";
const outDir = process.argv[3] || "data";

const html = fs.readFileSync(htmlPath, "utf8");
const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) { console.error("no <script> in page"); process.exit(1); }

global.document = {
  getElementById: () => ({ set innerHTML(v) {} }),
  querySelectorAll: () => []
};
const code = m[1] + "\n;globalThis.__S = SHOPS; globalThis.__R = ROWS; globalThis.__K = RANKED;";
eval(code);

const SHOPS = globalThis.__S;
const ROWS = globalThis.__R;

const cell = v => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const toCsv = rows => "\uFEFF" + rows.map(r => r.map(cell).join(",")).join("\r\n") + "\r\n";
const band = p => p == null ? "" : p <= 150 ? "฿" : p <= 350 ? "฿฿" : p <= 750 ? "฿฿฿" : "฿฿฿฿";
const ids = new Map(SHOPS.map((s, i) => [s.n, "ARI-" + String(i + 1).padStart(2, "0")]));
const COLLECTED = "2026-12-11";

/* raw_data: fields exactly as read from the source pages, one row per shop */
const raw = [
  ["collected_at", "source", "source_url", "name", "name_th", "area", "soi", "food_type",
   "rating", "review_count", "rating_platform", "price_band", "price_note", "price_thb_per_person",
   "hours", "walk_min_from_bts", "group_note", "unique_note"],
  ...SHOPS.map(s => [
    COLLECTED,
    s.ev[0][0],
    s.ev[0][1],
    s.n, s.th, "อารีย์", s.soi, s.type,
    s.rating, s.reviews, s.src,
    band(s.price), s.priceNote, s.price,
    s.hours, s.walk, s.groupNote, s.uniqueNote
  ])
];

/* clean_data: merged to one row per shop, fixed columns, blanks kept blank */
const clean = [
  ["shop_id", "name", "name_th", "area", "soi", "food_type", "price_thb_per_person", "price_note",
   "rating", "review_count", "rating_platform", "hours", "walk_min_from_bts",
   "group_score", "group_fit_note", "unique_score", "unique_note", "source_url",
   "dinner_ok", "filter_reason"],
  ...SHOPS.map(s => [
    ids.get(s.n), s.n, s.th, "อารีย์", s.soi, s.type, s.price, s.priceNote,
    s.rating, s.reviews, s.src, s.hours, s.walk,
    s.group, s.groupNote, s.unique, s.uniqueNote, s.ev.map(e => e[1]).join(" | "),
    s.out ? "no" : "yes", s.out || ""
  ])
];

/* scoring: sub-score 0-100, weighted points, total, and whether it entered the Top 10 */
const scoring = [
  ["rank", "shop_id", "name", "rating_score", "group_score", "price_score", "travel_score",
   "complete_score", "unique_score", "rating_pts_25", "group_pts_20", "price_pts_15",
   "travel_pts_15", "complete_pts_15", "unique_pts_10", "total_100", "in_ranking"],
  ...ROWS.map((r, i) => {
    const s = r.s, sc = r.sc;
    return [
      s.out ? "" : i + 1, ids.get(s.n), s.n,
      Math.round(sc.rating), sc.group, sc.price, sc.travel, Math.round(sc.complete), sc.unique,
      (sc.rating * 0.25), (sc.group * 0.20), (sc.price * 0.15),
      (sc.travel * 0.15), (sc.complete * 0.15), (sc.unique * 0.10),
      sc.total.toFixed(1), s.out ? "no" : "yes"
    ].map((v, k) => (k >= 9 && k <= 14 && typeof v === "number") ? v.toFixed(2) : v);
  })
];

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "raw_data.csv"), toCsv(raw), "utf8");
fs.writeFileSync(path.join(outDir, "clean_data.csv"), toCsv(clean), "utf8");
fs.writeFileSync(path.join(outDir, "scoring.csv"), toCsv(scoring), "utf8");

console.log("shops:", SHOPS.length);
console.log("wrote", path.join(outDir, "raw_data.csv"), raw.length - 1, "rows");
console.log("wrote", path.join(outDir, "clean_data.csv"), clean.length - 1, "rows");
console.log("wrote", path.join(outDir, "scoring.csv"), scoring.length - 1, "rows");
const top = ROWS.filter(r => !r.s.out).slice(0, 3).map((r, i) => (i + 1) + ". " + r.s.n + " " + r.sc.total.toFixed(1));
console.log("top 3:\n" + top.join("\n"));
