const { copyFileSync, mkdirSync } = require('node:fs');
const { resolve } = require('node:path');

const root = resolve(__dirname, '..');
const output = resolve(process.argv[2] ?? 'dist/chrome-reward-qa');
mkdirSync(resolve(output, 'shared'), { recursive: true });

for (const file of ['manifest.json', 'content.js', 'content.css', 'sheet-audit.js']) {
  copyFileSync(resolve(root, 'extension', file), resolve(output, file));
}
for (const file of ['itemkind.js', 'bulk-rewards.js', 'catalog.js']) {
  copyFileSync(resolve(root, 'docs/item-checker', file), resolve(output, 'shared', file));
}
console.log('Chrome extension folder: ' + output);
