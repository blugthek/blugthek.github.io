/* Run the n8n Code node offline against data/clean_data.csv, and check the workflow JSON.
   Usage: node tools/check-automation.js */
const fs = require("fs");

const csv = fs.readFileSync("data/clean_data.csv", "utf8");
const code = fs.readFileSync("automation/score-csv.node.js", "utf8");
const wfRaw = fs.readFileSync("automation/n8n-food-ranking.json", "utf8");

let wf;
try {
  wf = JSON.parse(wfRaw);
} catch (e) {
  console.error("workflow JSON does not parse:", e.message);
  process.exit(1);
}

const codeNode = wf.nodes.find(n => n.type === "n8n-nodes-base.code");
if (!codeNode) { console.error("no Code node in workflow"); process.exit(1); }
if (codeNode.parameters.jsCode !== code) { console.error("workflow code differs from automation/score-csv.node.js"); process.exit(1); }

const $input = { first: () => ({ json: { data: csv } }), all: () => [{ json: { data: csv } }] };
let items;
try {
  items = new Function("$input", code)($input);
} catch (e) {
  console.error("code node failed:", e.message);
  process.exit(1);
}

console.log("workflow nodes:", wf.nodes.map(n => n.name).join(" → "));
console.log("code node output:", items.length, "items");
items.forEach(i => console.log(" ", i.json.rank + ".", i.json.name, i.json.total_100));
const good = items.length === 3 && items[0].json.name === "Kopihub Prime Ari" && items[1].json.name === "Lay Lao Ari";
console.log(good ? "OK: top 3 matches the page" : "MISMATCH: check the scoring rules");
process.exit(good ? 0 : 1);
