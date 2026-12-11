# AI Food Assistant — Phased Plan

Source: `ai-food-assistant.xlsx` (tabs: เริ่มต้น, โจทย์หลัก, รายละเอียดงาน, HTML Output, Tech Stack, สิ่งที่ต้องส่ง, เกณฑ์ตรวจ)

Goal: find and rank restaurants for a team meal (8–12 people) in one Bangkok area, using real data, and publish the result as one HTML page.

---

## The overall picture

| # | Exam step | Phase | Main output | Rubric |
|---|---|---|---|---|
| 1 | Problem Framing | Phase 1 | Short framing text | 10 |
| 2 | Data Collection (Apify / Browse AI) | Phase 2 | Raw data, 20+ shops, 2+ sources | 15 |
| 3 | Data Storage (Google Sheets) | Phase 2 | `raw_data` tab | (with above) |
| 4 | Data Cleaning (AI) | Phase 3 | `clean_data` tab + prompts | 15 |
| 5 | Scoring Model (100 points) | Phase 4 | `scoring` tab | 15 |
| 6 | AI Analysis (insight, trade-off) | Phase 5 | Insight + Top 3 reasons | 15 |
| 7 | Automation (n8n / Make) | Phase 6 | 1 working workflow + proof | 10 |
| 8 | HTML Final Output | Phase 7 | `index.html` or live link | 15 |
| — | Evidence & Reproducibility | All phases | Prompt history, links | 5 |

Fixed scoring weights (do not change):

| Category | Weight |
|---|---|
| Rating & Review Quality | 25 |
| Group Suitability | 20 |
| Price Suitability | 15 |
| Travel Convenience | 15 |
| Data Completeness | 15 |
| Uniqueness / Experience | 10 |
| **Total** | **100** |

---

## Phase 0 — Setup (about 2 hours)

Do this once. It unblocks every later phase.

- [ ] Pick **one** area: สยาม, อารีย์, ทองหล่อ, อโศก, or พร้อมพงษ์.
- [ ] Make a Google Sheet with three tabs: `raw_data`, `clean_data`, `scoring`.
- [ ] Make free accounts: Apify (or Browse AI), n8n (or Make), ChatGPT or Claude.
- [ ] Start `prompt-history.md` today. Paste every prompt and every answer summary. This file is a required deliverable.
- [ ] Make a folder `evidence/` for screenshots.

**Done when:** Sheet link works, all accounts can log in, prompt log has its first entry.

---

## Phase 1 — Frame the problem (half day)

Exam step 1 · 10 points.

Tasks:
1. Write the problem in 3–4 lines: team of 8–12, evening meal after work, one area, one decision.
2. Write the decision question: "If the team must pick 1–3 places in this area, which ones and why?"
3. Write the decision criteria in plain words and map them to the fixed 100-point model.
4. Write the hard filters: must seat 8+, must be open for dinner, must be in the chosen area, must have a public source link.

Output: a "Problem Framing" block that goes straight into the HTML page.

**Done when:** a reader can tell who the team is, where, when, and what "best" means.

---

## Phase 2 — Collect and store raw data (1 day)

Exam steps 2–3 · 15 points.

Tasks:
1. Run an Apify Google Maps scraper actor for the chosen area (search terms: the area name + `restaurant`).
2. Add a **second** source: Wongnai, Facebook page, or a second Apify dataset. Two sources minimum.
3. Export the dataset to CSV or JSON. Keep the export file in `evidence/`.
4. Paste the data into the `raw_data` tab **without edits**. Keep it dirty on purpose.
5. Screenshot the Apify run (input, status, item count).
6. Cover the required fields per shop: name, area, food type, rating, review count, price range, address, travel note, opening hours, group suitable, source URL, notes.

Target: 20+ shops, 1 row per shop per source (duplicates are fine here).

**Done when:** `raw_data` has 20+ rows, 2+ source columns filled, and the scraping proof is saved.

---

## Phase 3 — Clean the data (half to one day)

Exam step 4 · 15 points.

Tasks:
1. Prompt the AI to merge duplicates by name + address, then list what it merged.
2. Normalise price to THB per person: make a `price_min` and `price_max` number column.
3. Map free-text food types to short tags (ไทย, ญี่ปุ่น, เกาหลี, อิตาเลียน, ฟิวชัน, คาเฟ่, ฮาลาล, มังสวิรัติ, ซีฟู้ด).
4. Fill or flag missing fields as `unknown`. Never invent a number.
5. Move the result to `clean_data`. Keep one row per real shop.
6. Save the cleaning prompts and one before/after example.

**Done when:** `clean_data` compares shops side by side, price and rating are numbers, and no shop is duplicated.

---

## Phase 4 — Score the shops (half day)

Exam step 5 · 15 points.

Tasks:
1. Build the `scoring` tab with one column per category and the exact weights above.
2. Write a 0–100 rule per category (example: Group Suitability = 100 if the shop has a table for 8+, 60 if only by pushing tables, 20 if not suitable).
3. Score each sub-category, multiply by the weight, and sum to `total_score`.
4. Sort by `total_score` and keep the top 10.
5. Put the same table on the HTML page so a reader can see how the score was made.

**Done when:** every shop has 6 sub-scores, the totals add up to 100 max, and the top 10 is stable.

---

## Phase 5 — Analyse and write reasons (half day)

Exam step 6 · 15 points.

Tasks:
1. Prompt the AI for: ranking logic, 3–5 insights, and the trade-off for each top shop.
2. Force honest trade-offs — noise, queue, price, parking, no split bill, small tables.
3. Write the Top 3: why it wins, who it fits, what to watch, booking tip.
4. Check every AI claim against the sheet. Delete anything the data cannot support.
5. Save the prompt and the AI summary.

**Done when:** the Top 3 answers "which, why, and what is the downside" in one screen.

---

## Phase 6 — Build the automation (half day)

Exam step 7 · 10 points.

One working point is enough. Pick the easiest that really runs:

- **Option A:** Google Sheets → n8n → new shop row → AI scores it → write the score back and post to a chat channel.
- **Option B:** n8n schedule → read `clean_data` → send a daily "top 3 today" message.
- **Option C:** n8n webhook → Google Maps lookup for one shop → append the row to the sheet.

Tasks: build it, run it once with real data, screenshot the run log with the timestamp, export the workflow JSON.

**Done when:** the log shows a green run on real data, not a mockup.

---

## Phase 7 — Build the HTML page (1 day)

Exam step 8 · 15 points.

One file, no build step. Required sections in this order:

1. Header — project name, area, date, your name.
2. Objective — goal + the decision question.
3. Workflow Overview — scraping → Sheets → AI → automation → HTML, as a step list or diagram.
4. Tools Used — only tools you really used.
5. Data Sources — 2+ sources with URLs.
6. Scoring Criteria — the 100-point table.
7. Top 10 Ranking — total score, main sub-scores, one-line reason, evidence link per row.
8. Top 3 Recommendation — card layout, not long plain text.
9. Restaurant Comparison — strength vs. risk for the top shops.
10. Reflection — what worked, what broke, what AI got wrong, what to change next time.

Rules: responsive on mobile, readable tables, evidence links must open.

**Done when:** the file opens in a browser with no console errors and every section is filled.

---

## Phase 8 — Check and submit (half day)

- [ ] HTML file or live link (Vercel / Netlify / GitHub Pages)
- [ ] Google Sheets link — `raw_data`, `clean_data`, `scoring`
- [ ] Scraping proof — screenshot, dataset link, or export file
- [ ] Full prompt history
- [ ] Automation proof — screenshot or workflow link
- [ ] Top 3 with short reasons, as text
- [ ] Short reflection
- [ ] Optional: GitHub repo

Self-check against the rubric: 20+ shops, 2+ sources, 100-point model unweighted-change-free, Top 10 + Top 3 + reasoning + evidence links, one real automation.

---

## Time budget (2–3 days)

| Day | Phases |
|---|---|
| Day 1 morning | Phase 0 + Phase 1 |
| Day 1 afternoon | Phase 2 (scrape, store) |
| Day 2 morning | Phase 3 + Phase 4 |
| Day 2 afternoon | Phase 5 + Phase 6 |
| Day 3 | Phase 7 + Phase 8 |

## Two rules that cost points if you skip them

1. **Log every prompt as you go.** Rebuilding the log from memory at the end does not work.
2. **Link, do not describe.** Every claim on the page needs a source URL, a sheet row, or a screenshot.

---

Note: the brief shows the deadline as 8 June 2026, which is earlier than today (11 December 2026). Confirm the real deadline with the organiser before you plan the days.
