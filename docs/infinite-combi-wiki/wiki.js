const searchPanel = document.querySelector(".wiki-search");
const search = document.querySelector("#dungeon-search");
const count = document.querySelector(".wiki-count");
const empty = document.querySelector("#wiki-empty");
const normalize = text => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const groups = Array.from(document.querySelectorAll(".wiki-group"), group => ({
  group,
  shortcut: document.querySelector('.wiki-categories a[href="#' + group.id + '"]'),
  entries: Array.from(group.querySelectorAll("details"), entry => ({
    entry,
    keywords: normalize(entry.textContent),
  })),
}));

function filterDungeons() {
  const terms = normalize(search.value).trim().split(/\s+/).filter(Boolean);
  let visible = 0;
  for (const { group, shortcut, entries } of groups) {
    let matches = 0;
    for (const { entry, keywords } of entries) {
      entry.hidden = !terms.every(term => keywords.includes(term));
      if (!entry.hidden) matches++;
    }
    group.hidden = matches === 0;
    shortcut.hidden = group.hidden;
    visible += matches;
  }
  count.textContent = visible + (visible === 1 ? " dungeon" : " dungeons");
  empty.hidden = visible > 0;
}

function openDungeon() {
  const entry = document.getElementById(location.hash.slice(1));
  if (!(entry instanceof HTMLDetailsElement)) return;
  if (entry.hidden) {
    search.value = "";
    filterDungeons();
  }
  entry.open = true;
  entry.scrollIntoView({ block: "start" });
}

searchPanel.hidden = false;
search.addEventListener("input", filterDungeons);
window.addEventListener("hashchange", openDungeon);
filterDungeons();
openDungeon();
