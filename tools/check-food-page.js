const fs = require("fs");
const html = fs.readFileSync(process.argv[2], "utf8");

const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) { console.error("no script found"); process.exit(1); }

global.document = {
  getElementById: () => ({ set innerHTML(v) {} }),
  querySelectorAll: () => []
};

const code = m[1] + "\n;globalThis.__ROWS = ROWS; globalThis.__RANKED = RANKED;";
try {
  eval(code);
} catch (e) {
  console.error("SCRIPT ERROR:", e.message);
  process.exit(1);
}

const rows = globalThis.__ROWS;
const ranked = globalThis.__RANKED;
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
