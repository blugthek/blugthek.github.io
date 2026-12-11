const fs = require("fs");
const assert = require("node:assert/strict");
const html = fs.readFileSync(process.argv[2], "utf8");

const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) { console.error("no script found"); process.exit(1); }

const elements = Object.create(null);
global.document = {
  getElementById: id => elements[id] ??= {},
  querySelectorAll: () => []
};

const code = '"use strict";\n' + m[1] + "\n;globalThis.__foodPage = { ROWS, RANKED, readSheetShops, scoreRows, eligibleRows, renderReport };";
try {
  eval(code);
} catch (e) {
  console.error("SCRIPT ERROR:", e.message);
  process.exit(1);
}

const { ROWS: rows, RANKED: ranked, readSheetShops, scoreRows, eligibleRows, renderReport } = globalThis.__foodPage;
console.log("shops:", rows.length, "| ranked:", ranked.length);
console.log("excluded:", rows.filter(r => r.s.out).map(r => r.s.n).join(", "));
console.log("top 5:");
ranked.slice(0, 5).forEach((r, i) => {
  console.log(
    (i + 1) + ".",
    r.s.n.padEnd(28),
    "total", r.sc.total.toFixed(1).padStart(5),
    "| rating", Math.round(r.sc.rating),
    "group", r.sc.group,
    "price", r.sc.price,
    "travel", r.sc.travel,
    "complete", Math.round(r.sc.complete),
    "unique", r.sc.unique
  );
});
const bad = rows.filter(r => !isFinite(r.sc.total));
console.log("bad totals:", bad.length);
const missing = rows.filter(r => !r.s.ev || !r.s.ev.length);
console.log("rows without evidence link:", missing.length);
const titles = html.match(/<title>[\s\S]*?<\/title>/);
console.log("title:", titles && titles[0]);
console.log("sections:", (html.match(/<section /g) || []).length);

const sheetPayload = values => {
  const labels = ["Restaurant Name", "Google Rating", "Review Count", "Starting Price (THB)", "Source URL", "dinner_ok"];
  const table = { cols: labels.map(label => ({ label })), rows: values.map(row => ({ c: row.map(v => ({ v })) })) };
  return `/*O_o*/\ngoogle.visualization.Query.setResponse(${JSON.stringify({ status: "ok", table })});`;
};

const shopName = '<img src=x onerror="throw 1">';
const sheetShops = readSheetShops(sheetPayload([
  ["Lay Lao", 4.9, 3000, 180, "https://example.com/lay-lao", ""],
  [shopName, 4.7, 50, 200, "javascript:void(0)", ""],
  ["New dinner spot", 4.6, 300, 200, "https://example.com/dinner-spot", "yes"]
]));
assert.deepEqual(sheetShops.map(shop => shop.n), ["Lay Lao", shopName, "New dinner spot"]);
assert.equal(sheetShops[0].rating, 4.9);
assert.equal(sheetShops[0].startingPrice, 180);
assert.equal(sheetShops[0].price, rows.find(row => row.s.n === "Lay Lao Ari").s.price);
assert.equal(sheetShops[1].ev.length, 0);
assert.equal(sheetShops[2].price, null);
const sheetRows = scoreRows(sheetShops);
const sheetRanking = eligibleRows(sheetRows);
assert.deepEqual(sheetRanking.map(row => row.s.n), ["Lay Lao", "New dinner spot"]);
renderReport(sheetRows, sheetRanking);
assert.ok(elements.allRows.innerHTML.includes("&lt;img"));
assert.ok(!elements.allRows.innerHTML.includes("<img"));
assert.ok(!elements.allRows.innerHTML.includes("javascript:"));
assert.deepEqual(readSheetShops(sheetPayload([])), []);
console.log("live Sheet checks: current rows, refreshed ratings, price units, ranking eligibility, and escaped HTML");
