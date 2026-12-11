# data/ — three CSV files for Google Sheets

These files come from the page dataset. To rebuild them after a change, run:

```bash
node tools/export-food-data.js docs/ai-food-assistant/index.html data
```

| File | Sheet tab | Rows | Use |
|---|---|---|---|
| `raw_data.csv` | `raw_data` | 28 | What the source pages gave, before merge and normalisation |
| `clean_data.csv` | `clean_data` | 28 | One row per shop, fixed columns, blanks kept blank |
| `scoring.csv` | `scoring` | 28 | Sub-scores 0–100, weighted points, total, rank |

## How to load them

1. Open <https://sheets.new> and name it `AI Food Assistant — Ari`.
2. For each file: **File → Import → Upload → Replace current sheet**, and rename the tab to the name in the table.
3. Check that Thai text shows correctly. The files start with a UTF-8 BOM so Excel and Sheets read them right.

## Columns

`clean_data.csv`

| Column | Meaning |
|---|---|
| `shop_id` | `ARI-01` … `ARI-28`, stable key |
| `price_thb_per_person` | Number in baht, from the source price band or a listed price. Empty when the source has no price |
| `rating`, `review_count`, `rating_platform` | Rating and count from **one** platform per shop, platform named |
| `hours` | As published. Empty when the source gives none |
| `walk_min_from_bts` | Estimate from the soi number, using the walking times the source states (Soi Ari 1 ≈ 3 min, Soi Ari 5 ≈ 10 min) |
| `group_score` | 0–100, judged from published facts (private room, big room, buffet time limit) |
| `unique_score` | 0–100, judged from awards and signature experience |
| `dinner_ok` | `yes` / `no` — passes the hard filter (open for dinner, seats 8+) |
| `filter_reason` | Why the row is out of the ranking |

## Check the numbers

```bash
node tools/food-rank.js data/clean_data.csv
```

It must print the same order as the page Top 10 and `scoring.csv`.

## Limits, stated plainly

- **No Apify export yet.** These rows were read from two public guides, not scraped. The brief asks for Apify or Browse AI; add that run and its export file before you submit.
- Ratings move every week. The page shows the value read on 11 December 2026.
- Google and Wongnai give different ratings for the same shop. The page keeps one platform per shop instead of an unverifiable average.
- Opening hours conflict between sources for a few shops (Sasori Chu, Lucky's Hungry). The page flags it instead of picking one.
- `group_score` and `unique_score` are judgements from published facts, not measured values.
