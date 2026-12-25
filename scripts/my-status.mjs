// Levy 的状态：my-status.json 是唯一的一份，这里按它画出 res/img/status/<id>.svg（itch.io 主页显示的就是这些图）。
//   node scripts/my-status.mjs                 只重画
//   SET_HEALTH=6 node scripts/my-status.mjs    先改数值再画；0–10，留空或 "-" 表示不改
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const file = new URL('my-status.json', root);
const data = JSON.parse(readFileSync(file, 'utf8'));
const items = data.groups.flatMap(function (group) { return group.items; });

let changed = false;
for (const item of items) {
    const wanted = (process.env['SET_' + item.id.toUpperCase()] || '-').trim();
    if (wanted === '-') continue;
    if (!/^(10|\d)$/.test(wanted)) throw new Error(item.id + ': expected 0-10, got ' + JSON.stringify(wanted));
    if (Number(wanted) !== item.value) {
        item.value = Number(wanted);
        changed = true;
    }
}
if (changed) {
    data.updated = new Date().toISOString().slice(0, 10);
    // 一项一行，和手写的格式一样
    const text = JSON.stringify(data, null, 4).replace(/\{\s+("id": [^\n]+)\s+("name": [^\n]+)\s+("value": \d+)\s+\}/g, '{ $1 $2 $3 }');
    writeFileSync(file, text + '\n');
}

// Win98 的进度条：凹下去的白槽，10 格
mkdirSync(new URL('res/img/status/', root), { recursive: true });
for (const { id, value } of items) {
    const blocks = Array.from({ length: value }, function (_, i) { return 'M' + (2 + i * 12) + ' 2h10v14h-10z'; }).join('');
    writeFileSync(new URL('res/img/status/' + id + '.svg', root),
        '<svg xmlns="http://www.w3.org/2000/svg" width="124" height="18" shape-rendering="crispEdges">'
        + '<path fill="#808080" d="M0 0h124v18H0z"/><path fill="#fff" d="M1 1h123v17H1z"/>'
        + (blocks && '<path fill="#000080" d="' + blocks + '"/>') + '</svg>\n');
}
console.log(items.map(function (item) { return item.id + ' ' + item.value; }).join(', '));
