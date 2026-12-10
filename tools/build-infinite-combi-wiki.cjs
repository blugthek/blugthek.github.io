const fs = require("node:fs");
const path = require("node:path");

const vault = path.join(__dirname, "../Cabal Infinite Combo Vault");
const notes = path.join(vault, "Dungeons");
const output = path.join(__dirname, "../docs/infinite-combi-wiki");

const editions = {
  TH: { label: "Thailand", href: "./", filename: "index.html" },
  SEA: { label: "SEA", href: "./sea.html", filename: "sea.html" },
};
const categories = {
  Mission: "Mission dungeons",
  DX: "Standard DX",
  "DX Premium": "Premium DX",
  "DX Awakened": "Awakened DX",
  "DX Advanced": "Advanced DX",
  Arena: "Arenas",
  Special: "Special dungeons",
  Guild: "Guild dungeons",
};

const eventSources = {
  TH: "https://news.combocabalm.com/m-in-game-event-22-oct-2026-th",
  SEA: "https://sea-news.combocabalm.com/In-Game-Events-March-en",
};
const halloween = "https://news.combocabalm.com/In-Game-Event-10-oct-25-th";
const thailandEvents = {
  "Holia Windhill": "October 2025 Halloween · Giftbox of Hix and a 1,000,000 EXP Force Wing Elixir.",
  "Holia Keldrasil": "October 2025 Halloween · Giftbox of Hix from the Legendary Chest.",
  Pandemonium: "October 2025 Halloween · Chance at one extra Shiny Jewel of Nix from King of Hell Nix.",
};

// The source notes cover both editions. Keep mixed-region and event-only paragraphs explicit.
const regionalRewards = {
  "Glacies Inferna": {
    TH: "Divine Stone Fragments, used to craft Divine Stones.",
    SEA: "SEA community sources report farming Divine materials here.",
  },
  Labyrinth: {
    TH: "Orb of the Dragon opens the Hidden Place of Labyrinth. Sealed Soul Stone – Grade 8 can drop from the Legendary Box.",
    SEA: "Community reports include Orb of the Dragon, Orb of Ruin, Orb of Destruction, Dragon Essence of Darkness or Light, Ultimate cores, and a Grade 6 Soul Stone.",
  },
  "Hidden Place of Labyrinth": {
    TH: "Sealed Soul Stone – Grade 8 can drop from the Dragon’s Treasure Chest.",
    SEA: "Community reports include Earring of Yul, Divine Stone, Force Wing EXP potions, and Alz. PW and QW bikes and option scrolls are also reported.",
  },
  "Holia Keldrasil": {
    SEA: "A SEA run guide reports 6 DP, Highest or Ultimate Force Cores, Force Wing Elixir, and Unique Wing Essence.",
  },
  "Holia Windhill": { TH: "The Thailand publisher lists Force Wing Elixir." },
  Pandemonium: { TH: "The September 2025 patch set the clear reward to 4 Cabal Badges." },
  "Secret Base SCA-76": {},
  "Steamer Crazy (Premium)": {},
  "Lava Hellfire (Premium)": {},
};

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function slug(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function propertyList(frontmatter, key) {
  const block = frontmatter.match(new RegExp(`^${key}:\\n((?:  - [^\\n]+\\n)+)`, "m"))?.[1] || "";
  return block.trimEnd().split("\n").filter(Boolean).map(line => {
    const value = line.slice(4);
    return value.startsWith('"') ? JSON.parse(value) : value;
  });
}

function parseNote(filename) {
  const text = fs.readFileSync(path.join(notes, filename), "utf8").replace(/\r\n/g, "\n");
  const [, frontmatter, body] = text.split(/^---\n/m);
  const name = body.match(/^# (.+)$/m)[1];
  const type = JSON.parse(frontmatter.match(/^type: (.+)$/m)[1]);
  const regions = propertyList(frontmatter, "regions");
  const level = body.match(/^- Minimum level · (.+)$/m)[1];
  const entry = body.match(/^- Entry item · (.+)$/m)[1];
  const rewardSection = body.split("\n## Rewards\n\n")[1].split("\n## ")[0];
  const [summary] = rewardSection.split("\n");
  const details = Array.from(rewardSection.matchAll(/^- (.+)$/gm), ([, text]) => text);
  const clear = body.match(/^## Dated clear reward\n\n([^\n]+)/m)?.[1];
  const events = Array.from(body.matchAll(/^- (TH 7-Step Booster|SEA Nitro Overdrive).+$/gm), match => (
    match[0].slice(2).split(" [[").at(0)
  ));
  const sources = Array.from(body.matchAll(/^- \[([^\]]+)\]\((https:\/\/[^)]+)\) \(([^)]+)\)$/gm), ([, title, url, label]) => ({
    title, url, region: label.startsWith("Thailand") ? "TH" : label.startsWith("SEA") ? "SEA" : null,
  }));
  if (!categories[type] || !regions.length || regions.some(region => !editions[region])) {
    throw new Error(`Unknown type or region in ${filename}`);
  }
  return {
    name, id: slug(name), type, regions, level, entry, summary, details, clear, events, sources,
    aliases: propertyList(frontmatter, "aliases"),
  };
}

function rewardsFor(note, region) {
  if (Object.hasOwn(regionalRewards, note.name)) return regionalRewards[note.name][region];
  if (note.regions.length === 1) return note.summary;
  const mentionedEditions = note.summary.match(/\b(?:TH|SEA)\b/g) || [];
  if (mentionedEditions.length && !mentionedEditions.includes(region)) return undefined;
  if (new Set(mentionedEditions).size > 1) {
    throw new Error(`Set separate rewards for both editions of ${note.name}`);
  }
  return note.summary;
}

function fieldForEdition(value, region) {
  const entries = value.split(", ").filter(part => {
    const regions = part.match(/\b(?:TH|SEA)\b/g);
    return !regions || regions.includes(region);
  });
  return entries.map(part => part.replace(/ TH and SEA\b| (?:TH|SEA)\b/g, "")).join(", ") || "Unverified";
}

function renderNoteDetail(detail) {
  const parts = detail.split(/(\[\[[^\]]+\]\]|\[[^\]]+\]\(https:\/\/[^)]+\))/);
  return parts.map(part => {
    const wikiLink = part.match(/^\[\[([^\]]+)\]\]$/);
    if (wikiLink) return `<a href="#${slug(wikiLink[1])}">${escapeHtml(wikiLink[1])}</a>`;
    const external = part.match(/^\[([^\]]+)\]\((https:\/\/[^)]+)\)$/);
    if (external) return `<a href="${escapeHtml(external[2])}">${escapeHtml(external[1])}</a>`;
    return escapeHtml(part);
  }).join("");
}

function renderDungeon(note, region) {
  const level = fieldForEdition(note.level, region);
  const entry = fieldForEdition(note.entry, region);
  const rewards = rewardsFor(note, region);
  const sources = note.sources.filter(source => source.region === region);
  const details = note.details.filter(detail => {
    if (/\b(?:TH|Thailand)\b/i.test(detail)) return region === "TH";
    if (/\bSEA\b/.test(detail)) return region === "SEA";
    return Boolean(rewards);
  });
  const events = note.events.filter(event => event.startsWith(region)).map(event => (
    `<li>${escapeHtml(event)} <a href="${eventSources[region]}">Event source</a></li>`
  ));
  if (region === "TH" && Object.hasOwn(thailandEvents, note.name)) {
    events.push(`<li>${escapeHtml(thailandEvents[note.name])} <a href="${halloween}">Event source</a></li>`);
  }
  const clear = region === "TH" && note.clear && !rewards?.includes("Cabal Badge")
    ? note.clear.split(" [[").at(0)
    : "";

  return `          <details class="wiki-entry" id="${note.id}">
            <summary><span class="wiki-title">${escapeHtml(note.name)}</span>${level === "Unverified" ? "" : `<span class="wiki-level">Lv. ${escapeHtml(level)}</span>`}</summary>
            <div class="wiki-entry-body">
              ${note.aliases.length ? `<p class="wiki-muted">Also called ${escapeHtml(note.aliases.join(" · "))}</p>` : ""}
              ${entry !== "Unknown" && entry !== "Unverified" ? `<p class="wiki-muted">Entry item · ${escapeHtml(entry)}</p>` : ""}
              <h3>Rewards</h3>
              <p>${escapeHtml(rewards || "Base rewards for this edition await verification.")}</p>
              ${details.length ? `<ul>${details.map(detail => `<li>${renderNoteDetail(detail)}</li>`).join("")}</ul>` : ""}
              ${clear ? `<p class="wiki-muted">${escapeHtml(clear)}</p>` : ""}
              ${events.length ? `<h3>Past event drops</h3><ul>${events.join("")}</ul>` : ""}
              ${sources.length ? `<h3>Sources</h3><ul>${sources.map(({ title, url }) => `<li><a href="${escapeHtml(url)}">${escapeHtml(title)}</a></li>`).join("")}</ul>` : ""}
              <a class="wiki-permalink" href="#${note.id}">Link to this dungeon</a>
            </div>
          </details>`.replace(/^[ \t]+\n/gm, "");
}

function renderEdition(dungeons, region) {
  const { label } = editions[region];
  const regional = dungeons.filter(note => note.regions.includes(region));
  const groups = Object.entries(categories).map(([type, name]) => ({
    id: `group-${slug(type)}`,
    name,
    entries: regional.filter(note => note.type === type),
  })).filter(group => group.entries.length);
  const switches = Object.entries(editions).map(([code, edition]) => (
    `<a class="button${code === region ? " primary" : ""}"${code === region ? ' aria-current="page"' : ""} href="${edition.href}">${edition.label}</a>`
  ));
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Infinite Combi Wiki | ${label} Dungeons</title>
  <meta name="description" content="Browse Cabal Mobile Infinite Combo dungeons and rewards for ${label}.">
  <link rel="stylesheet" href="../styles.css">
  <link rel="stylesheet" href="./wiki.css">
  <script src="./wiki.js" defer></script>
</head>
<body class="wiki-home">
  <header class="site-header">
    <div class="wrap topbar">
      <a class="brand" href="../../"><span class="brand-mark" aria-hidden="true"></span>Cabal Mobile Tools</a>
      <span class="current-page">Dungeon wiki</span>
    </div>
  </header>
  <main class="wrap">
    <header class="wiki-header">
      <div>
        <h1>Infinite Combi Wiki</h1>
        <p class="lead">Browse dungeon entry requirements, rewards, and past event drops.</p>
      </div>
      <nav class="wiki-regions" aria-label="Region">${switches.join("")}</nav>
    </header>
    <div class="wiki-layout">
      <aside class="wiki-sidebar">
        <div class="wiki-search" hidden>
          <label for="dungeon-search">Search ${label} dungeons</label>
          <input id="dungeon-search" type="search" placeholder="Name, alias, or item">
        </div>
        <p class="wiki-count" role="status">${regional.length} dungeons</p>
        <nav class="wiki-categories" aria-label="Dungeon categories">
          ${groups.map(({ id, name }) => `<a href="#${id}">${name}</a>`).join("\n          ")}
        </nav>
      </aside>
      <div>
        <p class="panel" id="wiki-empty" hidden>No dungeons match your search.</p>
${groups.map(({ id, name, entries }) => `        <section class="wiki-group" id="${id}" aria-labelledby="${id}-title">
          <h2 id="${id}-title">${name}</h2>
          <div class="wiki-entries">
${entries.map(note => renderDungeon(note, region)).join("\n")}
          </div>
        </section>`).join("\n")}
      </div>
    </div>
  </main>
  <footer class="wrap site-footer">Public-source snapshot · 10 December 2026. Live drops may vary by patch.</footer>
</body>
</html>
`;
}

const dungeons = fs.readdirSync(notes).filter(file => file.endsWith(".md")).map(parseNote)
  .sort((a, b) => a.name.localeCompare(b.name, "en"));
if (new Set(dungeons.map(note => note.id)).size !== dungeons.length) {
  throw new Error("Dungeon anchors must be unique.");
}
for (const [region, { filename }] of Object.entries(editions)) {
  const target = path.join(output, filename);
  const html = renderEdition(dungeons, region);
  if (process.argv.includes("--check")) {
    if (fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") !== html) {
      throw new Error(`Outdated ${filename}. Run node tools/build-infinite-combi-wiki.cjs.`);
    }
  } else {
    fs.writeFileSync(target, html);
  }
  console.log(`${region}: ${dungeons.filter(note => note.regions.includes(region)).length} dungeons.`);
}
