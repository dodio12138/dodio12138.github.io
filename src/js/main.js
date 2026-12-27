// 桌面外壳：公共工具、应用注册表、Service Worker 注册

const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

// ---------- 公共工具 ----------

// 桌面资源路径（index.html 位于站点根目录）
function asset(path) {
    return 'res/' + path;
}

// 图标：所有图标按原始尺寸 1:1 显示，保持像素密度一致（见 AGENTS.md）
function icon16(name) {
    return 'res/icon/16/' + name + '.png';
}

function icon32(name) {
    return 'res/icon/32/' + name + '.png';
}

// 创建元素的简写：createEl('div', 'class-name', '文字')
function createEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

// 像素风圆形头像：按显示尺寸 1:1 画在 canvas 上，硬边圆（无抗锯齿）+ 1px 灰黑描边，与图标风格一致。
// inset：先裁掉原图外圈的比例（头像图片自带黑色圆边时用），不放大照片本身。
const AVATAR_OUTLINE = '#404040';

function pixelAvatar(src, size, inset) {
    const canvas = createEl('canvas', 'pixel-avatar');
    canvas.width = size;
    canvas.height = size;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Avatar');
    const ctx = canvas.getContext('2d');
    const r = size / 2;

    // 第 y 行在半径 rad 的圆内的像素范围
    function span(y, rad) {
        const dy = y + 0.5 - r;
        if (Math.abs(dy) > rad) return null;
        const half = Math.sqrt(rad * rad - dy * dy);
        const x0 = Math.ceil(r - half - 0.5);
        const x1 = Math.floor(r + half - 0.5);
        return x1 >= x0 ? [x0, x1] : null;
    }

    function inside(x, y, rad) {
        const s = span(y, rad);
        return !!s && x >= s[0] && x <= s[1];
    }

    const img = new Image();
    img.onload = function () {
        const cut = (inset || 0) * Math.min(img.naturalWidth, img.naturalHeight);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, cut, cut, img.naturalWidth - cut * 2, img.naturalHeight - cut * 2, 0, 0, size, size);

        // 只保留内圈（硬边：由整像素的矩形拼成，不产生抗锯齿）。
        // destination-in 每次绘制都会清掉绘制区域以外的内容，所以必须把所有行合成一条路径一次填充
        ctx.globalCompositeOperation = 'destination-in';
        ctx.fillStyle = '#000';
        ctx.beginPath();
        for (let y = 0; y < size; y++) {
            const s = span(y, r - 1);
            if (s) ctx.rect(s[0], y, s[1] - s[0] + 1, 1);
        }
        ctx.fill();

        // 外圈 1px 描边：在外圆内、但不在内圆内的像素
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = AVATAR_OUTLINE;
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                if (inside(x, y, r) && !inside(x, y, r - 1)) ctx.fillRect(x, y, 1, 1);
            }
        }
    };
    img.src = src;
    return canvas;
}

// 封面图的像素缩略图（开始菜单里 itch.io 作品的图标）：居中裁成正方形，按显示尺寸 1:1 画在 canvas 上，
// 外加 1px 灰黑描边，和其他像素图标放在一起不突兀。只用于显示，不读取像素，所以跨域图片也可以。
// 图片加载失败时画 fallback 图标。
function pixelThumb(src, size, fallback) {
    const canvas = createEl('canvas', 'pixel-thumb');
    canvas.width = size;
    canvas.height = size;
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');

    function useFallback() {
        if (!fallback) return;
        const icon = new Image();
        icon.onload = function () { ctx.drawImage(icon, 0, 0, size, size); };
        icon.src = fallback;
    }

    if (!src) {
        useFallback();
        return canvas;
    }
    const img = new Image();
    img.onload = function () {
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 1, 1, size - 2, size - 2);
        ctx.fillStyle = AVATAR_OUTLINE;
        ctx.fillRect(0, 0, size, 1);
        ctx.fillRect(0, size - 1, size, 1);
        ctx.fillRect(0, 0, 1, size);
        ctx.fillRect(size - 1, 0, 1, size);
    };
    img.onerror = useFallback;
    img.src = src;
    return canvas;
}

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// 有专属应用的网址：不进浏览器，直接打开对应应用（值为 DesktopActions 的键）
const URL_APPS = [
    { pattern: /^https?:\/\/dodio12138\.github\.io\/MeTerminal\//i, action: 'meterminal' },
    { pattern: /^https?:\/\/(www\.)?github\.com\/dodio12138(\/|$)/i, action: 'github' },
    // 只有 itch.io 个人主页打开 itch.io 窗口；具体作品页在 Levy Browser 里打开（可以直接玩网页游戏）
    { pattern: /^https?:\/\/dodio12138\.itch\.io\/?([?#].*)?$/i, action: 'itch' },
    { pattern: /^https?:\/\/(space\.bilibili\.com\/12027943|(www\.)?bilibili\.com\/video\/|b23\.tv\/)/i, action: 'bilibili' }
];

function appForUrl(url) {
    const hit = URL_APPS.find(function (route) { return route.pattern.test(url); });
    return hit ? hit.action : null;
}

// 站内统一入口：属于某个应用的网址交给该应用（应用会收到这个网址，可定位到具体项目/视频），
// 其余在 Levy Browser 窗口中打开
// 不允许被嵌入、也没有对应桌面应用的网站（开始菜单 Links 里的社交账号）：
// 直接在真正的浏览器新标签页打开，省掉 Levy Browser 的“无法显示”那一页
const EXTERNAL_HOSTS = ['dribbble.com', 'deviantart.com', 'steamcommunity.com', 'chromewebstore.google.com'];

function isExternalUrl(url) {
    try {
        const host = new URL(url, location.href).hostname.replace(/^www\./, '');
        return EXTERNAL_HOSTS.indexOf(host) !== -1;
    } catch (error) {
        return false;
    }
}

// ---------- 最近打开的文档（开始菜单 Documents） ----------
// 存在访客自己的浏览器里：{ url } 是打开过的网址，{ file } 是 Notepad 打开过的文件，最新的在前
const RECENT_KEY = 'levy95-recent';
const RECENT_LIMIT = 15;

function readRecent() {
    try {
        const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
        return Array.isArray(list) ? list : [];
    } catch (error) {
        return [];
    }
}

function recordRecent(entry) {
    const key = entry.url || entry.file;
    if (!key) return;
    const list = readRecent().filter(function (old) { return (old.url || old.file) !== key; });
    list.unshift(entry.url ? { url: entry.url } : { file: entry.file });
    try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_LIMIT)));
    } catch (error) {
        // 无痕模式或存储已满：不记录
    }
}

function clearRecent() {
    try { localStorage.removeItem(RECENT_KEY); } catch (error) { /* 忽略 */ }
}

function openUrl(url) {
    recordRecent({ url: new URL(url, location.href).href });
    const app = appForUrl(url);
    if (app) {
        DesktopActions[app](url);
    } else if (isExternalUrl(url)) {
        openExternal(url);
    } else {
        browserwin(url);
    }
}

// 真正打开浏览器新标签页（仅用于无法嵌入的网站）
function openExternal(url) {
    window.open(url, '_blank', 'noopener');
}

// data/*.json：由 GitHub Action 每天自动更新（scripts/update-data.mjs），每个文件只请求一次
const dataCache = {};

function loadData(name) {
    if (!dataCache[name]) {
        dataCache[name] = fetch('data/' + name + '.json')
            .then(function (response) {
                if (!response.ok) throw new Error('data/' + name + '.json: HTTP ' + response.status);
                return response.json();
            })
            .catch(function (error) {
                delete dataCache[name];
                throw error;
            });
    }
    return dataCache[name];
}

// 状态栏的同步日期：data/status.json 里每天的检查时间；没有时退回数据文件最后一次变化的时间
function syncedText(name, data) {
    return loadData('status')
        .then(function (status) { return (status.checked && status.checked[name]) || data.updated; })
        .catch(function () { return data.updated; })
        .then(function (date) { return 'Synced ' + formatDate(date); });
}

function formatDate(iso) {
    const d = new Date(iso);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function formatCount(n) {
    return Number(n || 0).toLocaleString('en-US');
}

// ---------- 我的项目（projects.json + itch.io 数据） ----------
// 每个作品只占一项，按 category 分进文件夹（projects.json 的 categories），
// 再用 tags 标出跟什么有关（词表是 projects.json 的 tags，可以有几个）。
// projects.json 写分类、顺序、说明和各平台地址（url 网页版 / itch / github）；
// data/itch.json 里对不上任何一项的作品（新发布的）自动加到对应分类最前面。
// My Projects 窗口、开始菜单、浏览器主页和收藏夹共用这一份数据。

let catalogPromise = null;

function sameUrl(a, b) {
    const clean = function (url) { return String(url || '').toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, ''); };
    return Boolean(a && b) && clean(a) === clean(b);
}

function loadCatalog() {
    if (!catalogPromise) {
        const projectsFile = fetch('projects.json').then(function (response) {
            if (!response.ok) throw new Error('projects.json: HTTP ' + response.status);
            return response.json();
        });
        // itch.io 和 GitHub 数据只是补充（描述、封面、发布日期）：读不到时照样显示 projects.json
        const itchFile = loadData('itch').catch(function () { return { items: [] }; });
        const githubFile = loadData('github').catch(function () { return { items: [] }; });
        catalogPromise = Promise.all([projectsFile, itchFile, githubFile])
            .then(function (files) { return buildCatalog(files[0], files[1].items || [], files[2].items || []); })
            .catch(function (error) {
                catalogPromise = null; // 失败后允许重试
                throw error;
            });
    }
    return catalogPromise;
}

function buildCatalog(data, itchItems, repos) {
    const categories = data.categories || [];
    const projects = (data.projects || []).map(function (project) { return Object.assign({}, project); });
    const added = [];
    itchItems.forEach(function (game) {
        const match = projects.find(function (project) { return sameUrl(project.itch, game.url); });
        if (match) {
            if (!match.description) match.description = game.text || '';
            if (!match.cover) match.cover = game.cover;
            if (!match.released && game.published) match.released = game.published;
            if (game.studio) match.studio = game.studio;
            return;
        }
        added.push({
            name: game.title,
            category: game.kind === 'tool' ? 'tools' : 'games',
            description: game.text || '',
            itch: game.url,
            cover: game.cover,
            released: game.published,
            studio: game.studio
        });
    });
    // 发布日期：projects.json 的 released > itch.io 发布日期 > GitHub 仓库创建日期
    (repos || []).forEach(function (repo) {
        projects.forEach(function (project) {
            if (!project.released && sameUrl(project.github, repo.url) && repo.created) project.released = repo.created.slice(0, 10);
        });
    });
    // 新发布的作品排在所属分类最前面
    const all = added.concat(projects).map(function (project) {
        project.url = project.url || project.itch || project.github;
        project.description = project.description || '';
        project.tags = project.tags || [];
        if (!project.year && project.released) project.year = Number(project.released.slice(0, 4));
        if (!categories.some(function (c) { return c.id === project.category; })) project.category = categories.length ? categories[0].id : '';
        return project;
    });
    return {
        categories: categories,
        tags: data.tags || [],
        projects: categories.reduce(function (list, category) {
            return list.concat(all.filter(function (project) { return project.category === category.id; }));
        }, [])
    };
}

function loadProjects() {
    return loadCatalog().then(function (catalog) { return catalog.projects; });
}

// 最近 30 天发布的作品显示 NEW 标记
const PROJECT_NEW_DAYS = 30;

function isNewProject(project) {
    if (!project.released) return false;
    const age = Date.now() - new Date(project.released + 'T00:00:00Z').getTime();
    return age >= 0 && age < PROJECT_NEW_DAYS * 24 * 3600 * 1000;
}

// NEW 小标签（My Projects 窗口和开始菜单共用）：19×10 的像素图，1:1 显示
function newBadge() {
    const img = createEl('img', 'new-badge');
    img.src = 'res/icon/badge-new.png';
    img.alt = t('NEW');
    img.title = t('NEW');
    return img;
}

function projectsTagged(catalog, tag) {
    return catalog.projects.filter(function (project) { return project.tags.indexOf(tag) !== -1; });
}

function projectsIn(catalog, categoryId) {
    return catalog.projects.filter(function (project) { return project.category === categoryId; });
}

// 项目类型和图标由主链接决定：桌面应用的网址 → 应用；自己的网页 → 网页；itch.io → itch；GitHub → 仓库
const PROJECT_WEB_TYPES = { games: 'Web Game', ai: 'Web App', apps: 'Web App', generators: 'Web App', tools: 'Web App' };

function projectKind(project) {
    const app = appForUrl(project.url);
    if (app && app !== 'github') return { type: 'Application', icon: app === 'meterminal' ? 'console' : app };
    if (/github\.com\//i.test(project.url)) return { type: 'GitHub Repository', icon: project.icon || 'github' };
    if (/\.itch\.io\//i.test(project.url)) return { type: 'itch.io Page', icon: project.icon || 'itch' };
    return { type: PROJECT_WEB_TYPES[project.category] || 'Web Page', icon: project.icon || 'web-file' };
}

function projectIcon(project, size) {
    const name = projectKind(project).icon;
    return size === 32 ? icon32(name) : icon16(name);
}

// 按 GitHub 仓库或 itch.io 页面地址找到对应的作品（GitHub / itch.io 窗口里的互相跳转）
function projectForUrl(catalog, url) {
    if (!catalog || !url) return null;
    return catalog.projects.find(function (project) {
        return sameUrl(project.github, url) || sameUrl(project.itch, url);
    }) || null;
}

// 平台小图标按钮：点击打开 url，不触发所在行的选中和双击
function platformLink(icon, title, url) {
    const button = createEl('button', 'platform-link');
    button.type = 'button';
    button.title = title;
    const img = createEl('img');
    img.src = icon16(icon);
    img.alt = title;
    button.appendChild(img);
    button.addEventListener('mousedown', function (event) { event.stopPropagation(); });
    button.addEventListener('dblclick', function (event) { event.stopPropagation(); });
    button.addEventListener('click', function (event) {
        event.stopPropagation();
        openUrl(url);
    });
    return button;
}

// 作品在其他平台的地址（详情面板的 "Also on"、右键菜单）
function projectLinks(project) {
    const links = [];
    if (project.url !== project.itch && project.url !== project.github && project.url) links.push({ label: 'Website', url: project.url, icon: 'web-file' });
    if (project.itch) links.push({ label: 'itch.io', url: project.itch, icon: 'itch' });
    if (project.github) links.push({ label: 'GitHub', url: project.github, icon: 'github' });
    return links;
}

// ---------- 应用注册表 ----------
// 桌面图标、开始菜单通过 data-action 调用；新应用在这里登记

const DesktopActions = {
    browser: function () { browserwin(); },
    github: function (url) { githubwin(url); },
    itch: function (url) { itchwin(url); },
    bilibili: function (url) { bilibiliwin(url); },
    projects: function (folder) { projectswin(folder); },
    notepad: function () { notepadwin(); },
    mail: function () { mailwin(); },
    aboutme: function () { notepadwin('AboutMe.md'); },
    meterminal: function () { meterminalwin(); },
    instagram: function () { instagramwin(); },
    mypc: function () { mypcwin(); },
    recyclebin: function () { recyclebinwin(); },
    notepadfile: function (name) { notepadwin(name); },
    bunnysweeper: function () { bunnysweeperwin(); },
    defrag: function () { defragwin(); },
    bluescreen: function (kind) { blueScreen(kind); },
    find: function (text) { findwin(text); },
    run: function () { runDialog(); },
    cleardocuments: function () { clearRecent(); }
};

// 执行带 data-action 或 href / data-href 的元素
function runDesktopItem(element) {
    const href = element.getAttribute('data-href') || (element.tagName === 'A' ? element.href : null);
    const action = element.getAttribute('data-action');
    if (href) {
        openUrl(href);
    } else if (action && DesktopActions[action]) {
        // data-arg：传给应用的参数（例如开始菜单让 My Projects 直接打开某个分类）
        DesktopActions[action](element.getAttribute('data-arg') || undefined);
    }
}

// ---------- 全局：链接与右键 ----------
// 桌面图标的选择、框选、右键菜单见 desktop.js

(function () {
    // 窗口里的普通链接（Instagram、浏览器主页等）也交给 Levy Browser
    document.getElementById('windows').addEventListener('click', function (event) {
        const link = event.target.closest('a[href]');
        if (!link || event.defaultPrevented) return;
        event.preventDefault();
        openUrl(link.href);
    });

    // 屏蔽浏览器自带右键菜单（输入框除外，保留复制粘贴）；各处的右键菜单由 openPopupMenu 提供
    document.addEventListener('contextmenu', function (event) {
        if (!event.target.closest('input, textarea')) event.preventDefault();
    });
})();

// ---------- 公共：两位数补零（时钟见 clock.js） ----------

function pad2(n) {
    return n < 10 ? '0' + n : String(n);
}

// ---------- Service Worker ----------

if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
        navigator.serviceWorker.register('/sw.js', { scope: '/' })
            .catch(function (error) {
                console.log('ServiceWorker registration failed:', error);
            });
    });
}
