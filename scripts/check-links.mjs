// 检查网站上手写的外部链接还能不能打开：projects.json、index.html（桌面图标、开始菜单）、
// res/text/AboutMe.md、Levy Browser 的收藏（browser.js）。
//
// 用法：node scripts/check-links.mjs        （Node 20+，无第三方依赖）
// 由 .github/workflows/update-data.yml 在每天更新数据之后运行；只报告，不改任何文件。
//
// 规则：
// - 每个网址每次只请求一次，按顺序请求，如实标明身份
// - 404 / 410 / 域名解析失败才算“坏链接”，在 Actions 里显示黄色警告
// - 403 / 429 / 5xx 多半是网站拦截机器人或临时故障，只记为“无法确认”，不报警
// - 有些网站对不存在的页面也返回 200（例如 Steam 个人资料），用 NOT_FOUND_TEXT 识别

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UA = 'dodio12138.github.io-link-checker (+https://github.com/dodio12138/dodio12138.github.io)';
const TIMEOUT = 20000;

// 页面不存在却返回 200 的网站：按页面文字判断
const NOT_FOUND_TEXT = [
    { host: 'steamcommunity.com', text: 'The specified profile could not be found' }
];

function read(file) {
    return fs.readFileSync(path.join(ROOT, file), 'utf8');
}

function collect() {
    const links = new Map();   // url → 出现的位置
    const add = function (url, where) {
        if (!/^https?:\/\//i.test(url)) return;
        url = url.replace(/&amp;/g, '&');
        if (!links.has(url)) links.set(url, new Set());
        links.get(url).add(where);
    };

    const projects = JSON.parse(read('projects.json')).projects || [];
    projects.forEach(function (project) {
        ['url', 'itch', 'github'].forEach(function (key) {
            if (project[key]) add(project[key], 'projects.json: ' + project.name);
        });
    });

    // index.html：只看 <body> 里的链接（<head> 里是网站自己的元数据）
    const body = read('index.html').split(/<body[^>]*>/i)[1] || '';
    for (const match of body.matchAll(/(?:href|data-href)="([^"]+)"/g)) add(match[1], 'index.html');

    for (const match of read('res/text/AboutMe.md').matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)) add(match[1], 'AboutMe.md');

    for (const match of read('src/js/browser.js').matchAll(/url: '(https?:\/\/[^']+)'/g)) add(match[1], 'browser.js');

    return links;
}

async function check(url) {
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, TIMEOUT);
    try {
        const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: controller.signal });
        const host = new URL(res.url || url).hostname.replace(/^www\./, '');
        const rule = NOT_FOUND_TEXT.find(function (r) { return r.host === host; });
        if (rule && res.ok) {
            const text = await res.text();
            if (text.includes(rule.text)) return { state: 'broken', detail: 'page says not found' };
        } else {
            res.body?.cancel();
        }
        if (res.status === 404 || res.status === 410) return { state: 'broken', detail: 'HTTP ' + res.status };
        if (!res.ok) return { state: 'unknown', detail: 'HTTP ' + res.status };
        return { state: 'ok', detail: 'HTTP ' + res.status };
    } catch (error) {
        const code = error.cause?.code || '';
        if (code === 'ENOTFOUND') return { state: 'broken', detail: 'domain not found' };
        return { state: 'unknown', detail: error.name === 'AbortError' ? 'timeout' : (code || error.message) };
    } finally {
        clearTimeout(timer);
    }
}

const links = collect();
const results = [];
for (const [url, places] of links) {
    const result = await check(url);
    results.push({ url, places: [...places].join(', '), ...result });
}

const broken = results.filter(function (r) { return r.state === 'broken'; });
const unknown = results.filter(function (r) { return r.state === 'unknown'; });

broken.forEach(function (r) {
    const message = `Broken link ${r.url} (${r.detail}) in ${r.places}`;
    console.log(process.env.GITHUB_ACTIONS ? `::warning::${message}` : `BROKEN ${message}`);
});
unknown.forEach(function (r) { console.log(`could not verify ${r.url} (${r.detail})`); });
console.log(`[links] ${results.length} checked, ${broken.length} broken, ${unknown.length} could not be verified`);

// Actions 运行页面上的小结
if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = broken.concat(unknown).map(function (r) {
        return `| ${r.state === 'broken' ? '❌ broken' : '⚠️ unverified'} | ${r.url} | ${r.detail} | ${r.places} |`;
    });
    const summary = ['### Link check', '', `${results.length} links checked: ${broken.length} broken, ${unknown.length} could not be verified.`, '']
        .concat(rows.length ? ['| State | Link | Result | Found in |', '|---|---|---|---|'].concat(rows) : ['All links work.'])
        .join('\n');
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
}
