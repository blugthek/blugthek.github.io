/* Build automation/n8n-food-ranking.json from automation/score-csv.node.js.
   Run: node tools/build-n8n-workflow.js
   The workflow reads a published Google Sheet as CSV, scores it, and ends in a green run.
   Two nodes stay configurable in the n8n UI: the sheet URL comes from an env var,
   and the optional webhook post is disabled by default. */
const fs = require("fs");

const code = fs.readFileSync("automation/score-csv.node.js", "utf8");

const workflow = {
  name: "AI Food Assistant — Ari top 3",
  nodes: [
    {
      parameters: {
        rule: { interval: [{ field: "days", daysInterval: 1, triggerAtHour: 9, triggerAtMinute: 0 }] }
      },
      id: "schedule-1",
      name: "Every day 09:00",
      type: "n8n-nodes-base.scheduleTrigger",
      typeVersion: 1.2,
      position: [0, 0]
    },
    {
      parameters: {
        url: "={{ $env.N8N_SHEET_CSV_URL }}",
        options: { response: { response: { responseFormat: "text" } } }
      },
      id: "http-sheet-1",
      name: "Read clean_data as CSV",
      type: "n8n-nodes-base.httpRequest",
      typeVersion: 4.2,
      position: [220, 0]
    },
    {
      parameters: { mode: "runOnceForAllItems", jsCode: code },
      id: "code-score-1",
      name: "Score shops (100 points)",
      type: "n8n-nodes-base.code",
      typeVersion: 2,
      position: [440, 0]
    },
    {
      parameters: {
        method: "POST",
        url: "={{ $env.N8N_RESULT_WEBHOOK }}",
        sendBody: true,
        specifyBody: "json",
        jsonBody: "={{ $json }}",
        options: {}
      },
      id: "http-post-1",
      name: "Post top 3 to webhook (optional)",
      type: "n8n-nodes-base.httpRequest",
      typeVersion: 4.2,
      position: [660, 0],
      disabled: true
    },
    {
      parameters: {},
      id: "done-1",
      name: "Done",
      type: "n8n-nodes-base.noOp",
      typeVersion: 1,
      position: [880, 0]
    }
  ],
  connections: {
    "Every day 09:00": { main: [[{ node: "Read clean_data as CSV", type: "main", index: 0 }]] },
    "Read clean_data as CSV": { main: [[{ node: "Score shops (100 points)", type: "main", index: 0 }]] },
    "Score shops (100 points)": { main: [[{ node: "Post top 3 to webhook (optional)", type: "main", index: 0 }]] },
    "Post top 3 to webhook (optional)": { main: [[{ node: "Done", type: "main", index: 0 }]] }
  },
  settings: { executionOrder: "v1" },
  pinData: {}
};

fs.writeFileSync("automation/n8n-food-ranking.json", JSON.stringify(workflow, null, 2) + "\n", "utf8");
console.log("wrote automation/n8n-food-ranking.json");
console.log("nodes:", workflow.nodes.map(n => n.name).join(" → "));
console.log("code node bytes:", code.length);
