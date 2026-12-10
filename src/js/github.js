// GitHub：仓库列表（详细信息 / 大图标视图，可排序）+ 统计选项卡（语言代码量、每年新建仓库），
// 数据来自 data/github.json（每天自动更新）

let githubInstance = null;

// 仓库有 GitHub Pages 网站时在 Levy Browser 打开网站，否则在新标签页打开 GitHub 仓库页
function openRepo(repo) {
    if (repo.homepage && /^https?:\/\/dodio12138\.github\.io\//i.test(repo.homepage)) {
        openUrl(repo.homepage);
    } else {
        openExternal(repo.url);
    }
}

function githubwin(url) {
    if (githubInstance && githubInstance.win.isConnected) {
        focusWindow(githubInstance.win);
        githubInstance.reveal(url);
        return;
    }
    githubInstance = createGithub(url);
}

function createGithub(initialUrl) {
    const win = createWindow('githubwin', 720, 460, 'GitHub - dodio12138', icon16('github'), { minWidth: 360, minHeight: 220 });
    const content = win.querySelector('.wincontent');
    content.classList.add('app-wincontent');

    const COLUMNS = [
        { key: 'name', label: 'Name' },
        { key: 'description', label: 'Description' },
        { key: 'language', label: 'Language' },
        { key: 'stars', label: '★', num: true },
        { key: 'created', label: 'Created' },
        { key: 'pushed', label: 'Updated' }
    ];

    let repos = [];
    let profile = null;
    let sortKey = 'pushed';
    let sortDir = 'desc';
    let view = 'details';
    let selected = null;
    let tab = 'repos';
    let lastData = null;
    let catalog = null;     // My Projects：找出同时发在 itch.io 上的仓库

    const header = createEl('div', 'app-header');
    const pane = createEl('div', 'app-pane white');
    pane.appendChild(createEl('p', 'app-message', 'Loading repositories...'));
    const stats = createEl('div', 'github-stats');
    stats.hidden = true;

    // ---------- 选项卡：仓库 / 统计 ----------
    const tabs = createEl('div', 'tabs github-tabs');
    const strip = createEl('div', 'tab-strip');
    const panel = createEl('div', 'tab-panel');
    const tabButtons = {};
    [['repos', '&Repositories'], ['stats', '&Statistics']].forEach(function (spec) {
        const button = createEl('button', 'tab');
        button.type = 'button';
        button.appendChild(menuLabel(spec[1]));
        button.addEventListener('click', function () { showTab(spec[0]); });
        tabButtons[spec[0]] = button;
        strip.appendChild(button);
    });
    panel.append(pane, stats);
    tabs.append(strip, panel);

    function showTab(key) {
        tab = key;
        pane.hidden = key !== 'repos';
        stats.hidden = key !== 'stats';
        Object.keys(tabButtons).forEach(function (k) { tabButtons[k].classList.toggle('active', k === key); });
        if (key === 'stats' && repos.length && !stats.firstChild) renderStats();
        select(key === 'repos' ? selected : null);
    }
    const status = createEl('div', 'statusbar');
    const statusMain = createEl('span', 'status-main', 'Loading...');
    const statusUpdated = createEl('span', '', '');
    status.append(statusMain, statusUpdated, createEl('span', 'size-grip'));

    const menubar = createMenuBar([
        { label: '&File', items: function () {
            return [
                { label: '&Open', bold: true, disabled: !selected, action: function () { openRepo(selected); } },
                { label: 'Open Profile on &GitHub', action: function () { openExternal(profile ? profile.url : 'https://github.com/dodio12138'); } },
                '-',
                { label: '&Close', action: function () { closeWindow(win); } }
            ];
        } },
        { label: '&View', items: function () {
            return [
                { label: '&Repositories', checked: tab === 'repos', radio: true, action: function () { showTab('repos'); } },
                { label: '&Statistics', checked: tab === 'stats', radio: true, action: function () { showTab('stats'); } },
                '-',
                { label: 'Lar&ge Icons', checked: view === 'icons', radio: true, disabled: tab !== 'repos', action: function () { view = 'icons'; render(); } },
                { label: '&Details', checked: view === 'details', radio: true, disabled: tab !== 'repos', action: function () { view = 'details'; render(); } },
                '-',
                { label: 'Arrange &Icons', disabled: tab !== 'repos', items: COLUMNS.map(function (col) {
                    return { label: 'by ' + (col.key === 'stars' ? 'Stars' : col.label), checked: sortKey === col.key, radio: true, action: function () { sortBy(col.key); } };
                }) }
            ];
        } },
        { label: '&Help', items: function () {
            return [{ label: '&About GitHub', action: function () {
                aboutDialog('githubabout', 'GitHub', icon32('github'), [
                    'Repositories of github.com/dodio12138.',
                    'The list updates itself every day.'
                ]);
            } }];
        } }
    ]);

    content.append(menubar, header, tabs, status);

    function sorted() {
        const dir = sortDir === 'asc' ? 1 : -1;
        return repos.slice().sort(function (a, b) {
            const va = a[sortKey];
            const vb = b[sortKey];
            if (typeof va === 'number') return (va - vb) * dir;
            return String(va).toLowerCase().localeCompare(String(vb).toLowerCase()) * dir;
        });
    }

    function sortBy(key) {
        if (sortKey === key) {
            sortDir = sortDir === 'asc' ? 'desc' : 'asc';
        } else {
            sortKey = key;
            sortDir = key === 'name' || key === 'language' || key === 'description' ? 'asc' : 'desc';
        }
        render();
    }

    function select(repo, element) {
        selected = repo;
        pane.querySelectorAll('.selected').forEach(function (el) { el.classList.remove('selected'); });
        if (element) element.classList.add('selected');
        if (tab === 'stats') {
            statusMain.textContent = languageTotals().names.length + ' language(s)';
            return;
        }
        statusMain.textContent = repo
            ? (repo.description || repo.name) + (repo.homepage ? '  —  ' + repo.homepage : '')
            : repos.length + ' object(s)';
    }

    function repoMenu(repo) {
        const hasSite = repo.homepage && /^https?:\/\/dodio12138\.github\.io\//i.test(repo.homepage);
        return [
            { label: '&Open', bold: true, action: function () { openRepo(repo); } },
            '-',
            { label: 'Visit &Website', disabled: !hasSite, action: function () { openUrl(repo.homepage); } },
            { label: 'Open on &GitHub', action: function () { openExternal(repo.url); } },
            { label: 'Open on &itch.io', icon: icon16('itch'), disabled: !(projectOf(repo) && projectOf(repo).itch), action: function () { openUrl(projectOf(repo).itch); } },
            { label: 'Show in My &Projects', disabled: !projectOf(repo), action: function () { const p = projectOf(repo); projectswin(p.category, p.name); } },
            '-',
            { label: '&Copy Link', disabled: !navigator.clipboard, action: function () { navigator.clipboard.writeText(repo.url); } }
        ];
    }

    function bindItem(element, repo) {
        element.addEventListener('mousedown', function () { select(repo, element); });
        element.addEventListener('dblclick', function () { openRepo(repo); });
        element.addEventListener('contextmenu', function (event) {
            select(repo, element);
            openPopupMenu(repoMenu(repo), event.clientX, event.clientY);
        });
    }

    function projectOf(repo) {
        return projectForUrl(catalog, repo.url);
    }

    // 名称后面的小图标：这个仓库也发在 itch.io 上
    function crossLinks(repo) {
        const project = projectOf(repo);
        return project && project.itch ? [platformLink('itch', 'Also on itch.io', project.itch)] : [];
    }

    function repoIcon(repo, size) {
        const hasSite = repo.homepage && /^https?:\/\/dodio12138\.github\.io\//i.test(repo.homepage);
        return size === 16 ? icon16(hasSite ? 'web-file' : 'folder') : icon32(hasSite ? 'web-file' : 'folder');
    }

    function renderDetails() {
        const table = createEl('table', 'listview');
        const colgroup = createEl('colgroup');
        const head = createEl('tr');
        COLUMNS.forEach(function (col) {
            colgroup.appendChild(createEl('col', 'github-col-' + col.key));
            const th = createEl('th');
            const button = createEl('button', '', col.label);
            button.type = 'button';
            if (col.key === sortKey) button.dataset.sort = sortDir;
            button.addEventListener('click', function () { sortBy(col.key); });
            th.appendChild(button);
            head.appendChild(th);
        });
        const thead = createEl('thead');
        thead.appendChild(head);
        const tbody = createEl('tbody');
        sorted().forEach(function (repo) {
            const tr = createEl('tr');
            tr.dataset.name = repo.name;
            const nameCell = createEl('td');
            const name = createEl('div', 'cell-name');
            const img = createEl('img');
            img.src = repoIcon(repo, 16);
            img.alt = '';
            name.append(img, createEl('span', '', repo.name), ...crossLinks(repo));
            nameCell.appendChild(name);
            tr.append(
                nameCell,
                createEl('td', 'muted', repo.description),
                createEl('td', '', repo.language),
                createEl('td', 'num', String(repo.stars)),
                createEl('td', '', repo.created ? formatDate(repo.created) : ''),
                createEl('td', '', formatDate(repo.pushed))
            );
            tr.title = repo.description || repo.name;
            if (selected && selected.name === repo.name) tr.classList.add('selected');
            bindItem(tr, repo);
            tbody.appendChild(tr);
        });
        table.append(colgroup, thead, tbody);
        pane.replaceChildren(table);
    }

    function renderIcons() {
        const grid = createEl('div', 'iconview');
        sorted().forEach(function (repo) {
            const item = createEl('div', 'iconview-item');
            item.dataset.name = repo.name;
            const img = createEl('img');
            img.src = repoIcon(repo, 32);
            img.alt = '';
            item.append(img, createEl('span', '', repo.name.replace(/([a-z])([A-Z-])/g, '$1​$2')));
            item.title = (repo.description || repo.name) +
                (repo.created ? '\nCreated: ' + formatDate(repo.created) : '') + '\nUpdated: ' + formatDate(repo.pushed);
            if (selected && selected.name === repo.name) item.classList.add('selected');
            bindItem(item, repo);
            grid.appendChild(item);
        });
        pane.replaceChildren(grid);
    }

    function render() {
        if (view === 'details') renderDetails(); else renderIcons();
    }

    // ---------- 统计 ----------

    function languageTotals() {
        const bytes = {};
        const count = {};
        repos.forEach(function (repo) {
            Object.keys(repo.languages || {}).forEach(function (lang) {
                bytes[lang] = (bytes[lang] || 0) + repo.languages[lang];
                count[lang] = (count[lang] || 0) + 1;
            });
        });
        const names = Object.keys(bytes).sort(function (a, b) { return bytes[b] - bytes[a]; });
        const total = names.reduce(function (sum, lang) { return sum + bytes[lang]; }, 0);
        return { bytes: bytes, count: count, names: names, total: total };
    }

    function groupbox(title, className) {
        const box = createEl('fieldset', 'groupbox ' + className);
        box.appendChild(createEl('legend', '', title));
        return box;
    }

    function swatch(rgb) {
        const el = createEl('span', 'github-swatch');
        el.style.background = 'rgb(' + rgb.join(',') + ')';
        return el;
    }

    function renderStats() {
        const lang = languageTotals();
        const colors = (lastData && lastData.languageColors) || {};
        const colorOf = function (name) { return webSafe(colors[name] || '#999999'); };
        const byCreated = repos.filter(function (r) { return r.created; })
            .sort(function (a, b) { return a.created.localeCompare(b.created); });
        const byPushed = repos.slice().sort(function (a, b) { return b.pushed.localeCompare(a.pushed); });
        const sum = function (key) { return repos.reduce(function (n, r) { return n + (r[key] || 0); }, 0); };

        // 概要
        const summary = groupbox('Summary', 'github-summary');
        const facts = createEl('dl', 'github-facts');
        const rows = [
            ['Repositories:', String(repos.length)],
            ['Languages:', String(lang.names.length)],
            ['Code size:', formatBytes(lang.total)],
            ['Stars / Forks:', sum('stars') + ' / ' + sum('forks')]
        ];
        if (byCreated.length) {
            const first = byCreated[0];
            const newest = byCreated[byCreated.length - 1];
            rows.push(['First repository:', first.name + ', ' + formatDate(first.created)]);
            rows.push(['Newest repository:', newest.name + ', ' + formatDate(newest.created)]);
        }
        if (byPushed.length) rows.push(['Last update:', byPushed[0].name + ', ' + formatDate(byPushed[0].pushed)]);
        rows.forEach(function (row) { facts.append(createEl('dt', '', row[0]), createEl('dd', '', row[1])); });
        summary.appendChild(facts);

        // 每年新建的仓库（Win98 风格的柱状图）
        const yearsBox = groupbox('Repositories created per year', 'github-years-box');
        const counts = {};
        byCreated.forEach(function (r) { const y = r.created.slice(0, 4); counts[y] = (counts[y] || 0) + 1; });
        const years = Object.keys(counts).sort();
        const maxYear = Math.max.apply(null, years.map(function (y) { return counts[y]; }).concat(1));
        const chart = createEl('div', 'github-years');
        if (years.length) {
            for (let y = Number(years[0]); y <= Number(years[years.length - 1]); y++) {
                const n = counts[y] || 0;
                const col = createEl('div', 'github-year');
                const bar = createEl('div', 'github-year-bar');
                bar.style.height = Math.round(n / maxYear * 64) + 'px';
                col.title = y + ': ' + n;
                col.append(createEl('span', 'github-year-count', String(n)), bar, createEl('span', 'github-year-label', String(y)));
                chart.appendChild(col);
            }
        }
        yearsBox.appendChild(chart);

        const top = createEl('div', 'github-stats-row');
        top.append(summary, yearsBox);

        // 各语言代码量：像素饼图 + 列表
        const codeBox = groupbox('Code by language', 'github-code-box');
        if (!lang.total) {
            codeBox.appendChild(createEl('p', 'app-message', 'No language statistics yet.'));
            stats.replaceChildren(top, codeBox);
            return;
        }
        const slices = lang.names.slice(0, 7).map(function (name) {
            return { name: name, value: lang.bytes[name], color: colorOf(name) };
        });
        const rest = lang.names.slice(7).reduce(function (n, name) { return n + lang.bytes[name]; }, 0);
        if (rest) slices.push({ name: 'Other', value: rest, color: [204, 204, 204] });

        const chartRow = createEl('div', 'github-code');
        const legend = createEl('ul', 'github-legend');
        slices.forEach(function (slice) {
            const li = createEl('li');
            li.append(swatch(slice.color), createEl('span', 'github-legend-name', slice.name === 'Other' ? t('Other') : slice.name),
                createEl('span', 'github-legend-pct', percent(slice.value / lang.total)));
            legend.appendChild(li);
        });
        chartRow.append(pixelPie(slices, lang.total), legend);

        const list = createEl('table', 'listview github-langs');
        const colgroup = createEl('colgroup');
        const head = createEl('tr');
        [['name', 'Language'], ['repos', 'Repositories'], ['size', 'Code size'], ['share', 'Share']].forEach(function (col) {
            colgroup.appendChild(createEl('col', 'github-langs-' + col[0]));
            const th = createEl('th');
            const button = createEl('button', '', col[1]);
            button.type = 'button';
            th.appendChild(button);
            head.appendChild(th);
        });
        const thead = createEl('thead');
        thead.appendChild(head);
        const tbody = createEl('tbody');
        lang.names.forEach(function (name) {
            const tr = createEl('tr');
            const nameCell = createEl('td');
            const label = createEl('div', 'cell-name');
            label.append(swatch(colorOf(name)), createEl('span', '', name));
            nameCell.appendChild(label);
            const share = createEl('td');
            const meter = createEl('div', 'github-share');
            const bar = createEl('span', 'github-share-bar');
            const fill = createEl('span', 'github-share-fill');
            fill.style.width = Math.max(2, lang.bytes[name] / lang.bytes[lang.names[0]] * 100) + '%';
            bar.appendChild(fill);
            meter.append(bar, createEl('span', 'github-share-pct', percent(lang.bytes[name] / lang.total)));
            share.appendChild(meter);
            tr.append(nameCell, createEl('td', 'num', String(lang.count[name])),
                createEl('td', 'num', formatBytes(lang.bytes[name])), share);
            tr.addEventListener('mousedown', function () {
                tbody.querySelectorAll('.selected').forEach(function (el) { el.classList.remove('selected'); });
                tr.classList.add('selected');
                statusMain.textContent = name + ': ' + lang.count[name] + ' repositories, ' + formatBytes(lang.bytes[name]);
            });
            tbody.appendChild(tr);
        });
        list.append(colgroup, thead, tbody);
        const listPane = createEl('div', 'app-pane white github-langs-pane');
        listPane.appendChild(list);
        codeBox.append(chartRow, listPane);

        stats.replaceChildren(top, codeBox);
    }

    // 从网址定位到仓库（如 github.com/dodio12138/MeTerminal）
    function reveal(url) {
        const match = url && url.match(/github\.com\/dodio12138\/([^/?#]+)/i);
        if (!match || !repos.length) return;
        const repo = repos.find(function (r) { return r.name.toLowerCase() === match[1].toLowerCase(); });
        if (!repo) return;
        const el = pane.querySelector('[data-name="' + CSS.escape(repo.name) + '"]');
        select(repo, el);
        if (el) el.scrollIntoView({ block: 'nearest' });
    }

    pane.addEventListener('mousedown', function (event) {
        if (event.target === pane || event.target.classList.contains('iconview')) select(null);
    });

    openWindow(win);
    showTab('repos');

    loadCatalog()
        .then(function (data) {
            catalog = data;
            if (repos.length && tab === 'repos') render();
        })
        .catch(function () {});

    loadData('github')
        .then(function (data) {
            lastData = data;
            repos = data.items;
            profile = data.profile;
            const avatar = pixelAvatar(profile.avatar + (profile.avatar.indexOf('?') === -1 ? '?' : '&') + 's=64', 32, 0.03);
            const text = createEl('div', 'app-header-text');
            text.append(
                createEl('strong', '', profile.name + ' (@' + profile.login + ')'),
                createEl('span', '', (profile.bio ? profile.bio + '  ·  ' : '') + profile.publicRepos + ' repositories  ·  ' + profile.followers + ' followers')
            );
            header.replaceChildren(avatar, text);
            syncedText('github', data).then(function (text) { statusUpdated.textContent = text; });
            select(null);
            render();
            if (tab === 'stats') renderStats();
            reveal(initialUrl);
        })
        .catch(function (error) {
            pane.replaceChildren(createEl('p', 'app-message', 'Could not load repositories. ' + error.message));
            statusMain.textContent = 'Error';
        });

    return { win: win, reveal: reveal };
}

function formatBytes(n) {
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' bytes';
}

function percent(x) {
    return (x >= 0.1 ? Math.round(x * 100) : (x * 100).toFixed(1)) + '%';
}

// GitHub 的语言颜色收进 216 色 web-safe 色板，和桌面图标的 Win98 256 色风格一致
function webSafe(hex) {
    const n = parseInt(hex.replace('#', ''), 16);
    return [n >> 16, (n >> 8) & 255, n & 255].map(function (c) { return Math.round(c / 51) * 51; });
}

// Win98“磁盘属性”式的 3D 饼图：逐像素 1:1 画在 canvas 上，无抗锯齿，黑色描边，侧面用暗一档的颜色
function pixelPie(slices, total) {
    const rx = 62;
    const ry = 34;
    const depth = 12;
    const w = rx * 2 + 4;
    const h = ry * 2 + depth + 4;
    const cx = w / 2;
    const cy = ry + 2;
    const canvas = createEl('canvas', 'github-pie');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(w, h);
    const filled = new Uint8Array(w * h);

    // 扇区从 12 点钟方向顺时针排列
    const ends = [];
    let acc = 0;
    slices.forEach(function (slice) { acc += slice.value / total; ends.push(acc); });
    function sliceAt(x, y) {
        let a = Math.atan2((x + 0.5 - cx) / rx, -(y + 0.5 - cy) / ry) / (2 * Math.PI);
        if (a < 0) a += 1;
        for (let i = 0; i < ends.length; i++) if (a <= ends[i]) return i;
        return ends.length - 1;
    }
    function top(x, y) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        return dx * dx + dy * dy <= 1;
    }
    function put(x, y, rgb) {
        const i = (y * w + x) * 4;
        img.data[i] = rgb[0];
        img.data[i + 1] = rgb[1];
        img.data[i + 2] = rgb[2];
        img.data[i + 3] = 255;
        filled[y * w + x] = 1;
    }
    const dark = function (rgb) { return rgb.map(function (c) { return Math.max(0, c - 51); }); };

    // 顶面
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (top(x, y)) put(x, y, slices[sliceAt(x, y)].color);
        }
    }
    // 侧面：每一列从顶面下边缘往下 depth 像素，颜色取该列边缘所在扇区的暗色
    for (let x = 0; x < w; x++) {
        const dx = (x + 0.5 - cx) / rx;
        if (Math.abs(dx) > 1) continue;
        let edgeY = -1;
        for (let y = h - 1; y >= 0; y--) if (top(x, y)) { edgeY = y; break; }
        if (edgeY < cy) continue;
        const color = dark(slices[sliceAt(x, edgeY)].color);
        for (let y = edgeY + 1; y <= edgeY + depth && y < h; y++) put(x, y, color);
    }
    // 1px 黑色描边 + 顶面与侧面的分界线
    const edge = [];
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (!filled[y * w + x]) continue;
            const out = x === 0 || y === 0 || x === w - 1 || y === h - 1 ||
                !filled[y * w + x - 1] || !filled[y * w + x + 1] || !filled[(y - 1) * w + x] || !filled[(y + 1) * w + x];
            const rim = y > cy && top(x, y) && !top(x, y + 1);
            if (out || rim) edge.push([x, y]);
        }
    }
    edge.forEach(function (p) { put(p[0], p[1], [0, 0, 0]); });
    ctx.putImageData(img, 0, 0);
    return canvas;
}
