# Prompt history — AI Food Assistant (Ari)

This file records the real prompts and the AI actions for this project. Keep it up to date; the brief requires the full history.

---

## Session 1 — read the brief and plan

**Prompt**
> Read the overall and make it in phase.

**What the AI did**
1. Read the whole `ai-food-assistant.xlsx` workbook (7 tabs: เริ่มต้น, โจทย์หลัก, รายละเอียดงาน, HTML Output, Tech Stack, สิ่งที่ต้องส่ง, เกณฑ์ตรวจ).
2. Wrote `AI-FOOD-ASSISTANT-PLAN.md`: 8 exam steps → phases 0–8, with tasks, evidence, rubric points, "done when" tests and a 3-day budget.

**Result:** plan file. Nothing was built in this step.

---

## Session 2 — build the HTML page

**Prompt**
> Do it.

**What the AI did**
1. Chose the area: **อารีย์ (Ari)**, because it has many restaurants and sits on BTS Ari.
2. Web searches (real queries):
   - `best restaurants Ari Bangkok list`
   - `ร้านอาหาร อารีย์ ทั้งหมด`
   - `Ari Bangkok restaurants good for groups`
   - `ร้านอาหาร อารีย์ ราคาต่อคน บรรยากาศ`
   - `Wongnai ร้านอาหาร อารีย์`
   - `Ari restaurants Bangkok rating review count`
3. Read two source pages in full:
   - Bangkok Foodie — Ari restaurant guide (Google ratings, review counts, price band, soi, hours, parking): <https://bangkokfoodie.com/en/ari-restaurants/>
   - Wongnai — 30 ร้านอาหารอารีย์ (Wongnai rating, review count, price symbols, food category): <https://www.wongnai.com/listings/good-restaurants-at-aree>
4. Built a 28-shop dataset, one row per shop, with the platform name kept for every rating.
5. Wrote the 100-point rules as code (same weights as the brief: 25/20/15/15/15/10).
6. Built `docs/ai-food-assistant/index.html` with all 10 required sections.
7. Checked the page with Node and in the browser preview (no console errors).

**Where the AI was wrong, and the fix**
- **First ranking had two cafes in the top 5** (Nana Coffee Roasters, Porcupine). The model scored them high on rating and price although a cafe cannot host a team dinner. Fix: applied the hard filter from Phase 1 (open for dinner, seats 8+). 5 shops are now excluded from the ranking and kept in the full table with a written reason.
- **Three foreign words leaked into the Thai text** ("problema", "между", "柜台"). Fix: found them with a search and replaced them.

---

## Session 3 — data files and automation

**Prompt**
> Continue if you need anything list it for me.

**What the AI did**
1. `tools/export-food-data.js` → wrote `data/raw_data.csv`, `data/clean_data.csv`, `data/scoring.csv` straight from the page data, so the sheet and the page cannot drift apart.
2. `tools/food-rank.js` → reads `clean_data.csv`, scores it, prints the Top 10. Output matched the page exactly (Kopihub 93.5, Lay Lao 91.5, Lucky's 85.3).
3. `automation/score-csv.node.js` → the n8n Code node (same rules), and `tools/build-n8n-workflow.js` → `automation/n8n-food-ranking.json` for import.
4. Wrote this prompt history and `data/README.md`.

**Not done:** Apify run and its export, the Google Sheets link, and a live n8n run. These need account access. See the list in the final reply.

---

## Standing rules used in this project

1. Log every prompt when it happens, not from memory later.
2. Never invent a value. A missing field stays empty and costs points in Data Completeness.
3. One rating source per shop, named in the table. No averaging of Google and Wongnai.
4. Estimates (walk time from a soi) are labelled as estimates.
