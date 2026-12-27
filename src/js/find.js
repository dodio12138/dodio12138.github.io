// 开始菜单的 Find 和 Run：
// - findwin(text)：Win98 “查找”窗口，在桌面应用、我的项目、GitHub 仓库、Bilibili 视频、Notepad 文件里搜索
// - runDialog()：Win98 “运行”对话框，输入应用名、作品名、文件名或网址直接打开（Browse... 打开查找窗口）

// 开始菜单 Programs 里的应用和几个系统窗口；aliases 是“运行”里也认的别名（含 Windows 的老命令名）
const FIND_PROGRAMS = [
    { name: 'Levy Browser', action: 'browser', icon: 'browser', aliases: ['browser', 'iexplore', 'internet explorer'] },
    { name: 'Notepad', action: 'notepad', icon: 'notepad', aliases: ['notepad.exe', 'write'] },
    { name: 'HopMail', action: 'mail', icon: 'mail', aliases: ['mail', 'email', 'hotmail', '兔信', 'e-mail', 'outlook', 'msimn', 'contact'] },
    { name: 'MeTerminal', action: 'meterminal', icon: 'console', aliases: ['cmd', 'command', 'terminal'] },
    { name: 'My Projects', action: 'projects', icon: 'folder', aliases: ['explorer', 'projects'] },
    { name: 'Bunnysweeper', action: 'bunnysweeper', icon: 'bunnysweeper', aliases: ['winmine', 'minesweeper', '扫雷', '兔子扫雷'] },
    { name: 'Disk Defragmenter', action: 'defrag', icon: 'defrag', aliases: ['defrag', 'dfrg.msc', '碎片整理', '磁盘碎片整理'] },
    { name: 'GitHub', action: 'github', icon: 'github', aliases: [] },
    { name: 'itch.io', action: 'itch', icon: 'itch', aliases: ['itch'] },
    { name: 'Bilibili', action: 'bilibili', icon: 'bilibili', aliases: [] },
    { name: 'Instagram', action: 'instagram', icon: 'instagram', aliases: [] },
    { name: "Levy's PC", action: 'mypc', icon: 'computer', aliases: ['my computer', 'mypc', 'sysdm.cpl'] },
    { name: 'Recycle Bin', action: 'recyclebin', icon: 'recycle-bin', aliases: [] },
    { name: 'Display Properties', action: 'display', icon: 'computer', aliases: ['control', 'desk.cpl', 'display'] },
    { name: 'Date/Time', action: 'datetime', icon: 'clock', aliases: ['timedate.cpl', 'clock'] },
    { name: 'Regional Settings', action: 'regional', icon: 'globe', aliases: ['intl.cpl'] },
    { name: 'Find', action: 'find', icon: 'find', aliases: [] }
];

// 比较用的名字：小写，去掉空格和标点（中文保留）
function findKey(text) {
    return String(text || '').toLowerCase().replace(/[\s\-_.·'’:：()（）]+/g, '');
}

// 可搜索的全部条目：{ name, folder, type, icon, text, url | action + arg }
function findIndex() {
    const programs = FIND_PROGRAMS.map(function (program) {
        return { name: program.name, folder: 'Programs', type: 'Application', icon: program.icon, text: program.aliases.join(' '), action: program.action };
    });
    const files = notepadFileList().map(function (name) {
        return { name: name, folder: 'Notepad', type: 'Text Document', icon: 'text-file', text: '', action: 'notepadfile', arg: name };
    });
    const projects = loadCatalog().then(function (catalog) {
        return catalog.projects.map(function (project) {
            const category = catalog.categories.find(function (c) { return c.id === project.category; });
            return {
                name: project.name,
                folder: 'My Projects\\' + (category ? category.name : ''),
                type: projectKind(project).type,
                icon: projectKind(project).icon,
                text: project.description,
                tags: project.tags.concat(project.tags.map(t)).join(' '),
                url: project.url
            };
        });
    }).catch(function () { return []; });
    const repos = loadData('github').then(function (data) {
        return (data.items || []).map(function (repo) {
            return { name: repo.name, folder: 'GitHub', type: 'GitHub Repository', icon: 'github', text: repo.description || '', url: repo.url };
        });
    }).catch(function () { return []; });
    const videos = loadData('bilibili').then(function (data) {
        return (data.items || []).map(function (video) {
            return { name: video.title, folder: 'Bilibili', type: 'Video', icon: 'bilibili', text: video.description || '', url: video.url };
        });
    }).catch(function () { return []; });
    return Promise.all([projects, repos, videos]).then(function (lists) {
        return programs.concat(lists[0], files, lists[1], lists[2]);
    });
}

function openFindItem(item) {
    if (item.url) openUrl(item.url);
    else if (item.action && DesktopActions[item.action]) DesktopActions[item.action](item.arg);
}

// ---------- 查找窗口 ----------

let findInstance = null;

function findwin(text) {
    if (findInstance && findInstance.isConnected) {
        focusWindow(findInstance);
        if (text) findInstance.search(text);
        return;
    }
    findInstance = createFind(text || '');
}

function createFind(initialText) {
    const win = createWindow('findwin', 480, 320, 'Find: All Files', icon16('find'), { minWidth: 320, minHeight: 200 });
    const content = win.querySelector('.wincontent');
    content.classList.add('app-wincontent');

    let index = [];
    let results = [];
    let selected = null;

    const form = createEl('form', 'find-form');
    const label = createEl('label');
    label.appendChild(menuLabel('&Named:'));
    const input = createEl('input', 'field');
    input.type = 'text';
    input.spellcheck = false;
    input.id = 'find-named';
    label.htmlFor = input.id;
    const hint = createEl('p', 'find-hint', 'Looks in Programs, My Projects, Notepad files, GitHub repositories and Bilibili videos.');
    const fields = createEl('div', 'find-fields');
    fields.append(label, input, hint);
    const buttons = createEl('div', 'find-buttons');
    const findNow = createEl('button', 'btn btn-default', 'Find Now');
    findNow.type = 'submit';
    const newSearch = createEl('button', 'btn', 'New Search');
    newSearch.type = 'button';
    const anim = createEl('img', 'find-anim');
    anim.src = icon32('find');
    anim.alt = '';
    buttons.append(findNow, newSearch, anim);
    form.append(fields, buttons);

    const pane = createEl('div', 'app-pane white');
    const status = createEl('div', 'statusbar');
    const statusMain = createEl('span', 'status-main', 'Loading...');
    status.append(statusMain, createEl('span', 'size-grip'));

    const menubar = createMenuBar([
        { label: '&File', items: function () {
            return [
                { label: '&Open', bold: true, disabled: !selected, action: function () { openFindItem(selected); } },
                '-',
                { label: '&Close', action: function () { closeWindow(win); } }
            ];
        } },
        { label: '&Edit', items: function () {
            return [{ label: '&New Search', action: clear }];
        } }
    ]);

    content.append(menubar, form, pane, status);

    function matches(item, words) {
        const haystack = (item.name + ' ' + item.text + ' ' + (item.tags || '') + ' ' + item.folder).toLowerCase();
        return words.every(function (word) { return haystack.indexOf(word) !== -1; });
    }

    function search(text) {
        if (typeof text === 'string') input.value = text;
        const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
        selected = null;
        if (!words.length) {
            results = [];
            pane.replaceChildren();
            statusMain.textContent = index.length ? 'Type a name to search.' : 'Loading...';
            return;
        }
        // 名字里出现的排在前面
        results = index.filter(function (item) { return matches(item, words); });
        results.sort(function (a, b) {
            const an = a.name.toLowerCase().indexOf(words[0]) === -1 ? 1 : 0;
            const bn = b.name.toLowerCase().indexOf(words[0]) === -1 ? 1 : 0;
            return an - bn;
        });
        render();
        statusMain.textContent = results.length + ' file(s) found';
    }
    win.search = search;

    function clear() {
        search('');
        input.focus();
    }

    function render() {
        const table = createEl('table', 'listview');
        const colgroup = createEl('colgroup');
        const head = createEl('tr');
        [['name', 'Name'], ['folder', 'In Folder'], ['type', 'Type']].forEach(function (column) {
            colgroup.appendChild(createEl('col', 'find-col-' + column[0]));
            const th = createEl('th');
            const button = createEl('button', '', column[1]);
            button.type = 'button';
            th.appendChild(button);
            head.appendChild(th);
        });
        const thead = createEl('thead');
        thead.appendChild(head);
        const tbody = createEl('tbody');
        results.forEach(function (item) {
            const tr = createEl('tr');
            const nameCell = createEl('td');
            const name = createEl('div', 'cell-name');
            const img = createEl('img');
            img.src = icon16(item.icon);
            img.alt = '';
            name.append(img, createEl('span', '', item.name));
            nameCell.appendChild(name);
            tr.append(nameCell, createEl('td', 'muted', t(item.folder.replace(/\\.*/, '')) + item.folder.replace(/^[^\\]*/, '')), createEl('td', '', t(item.type)));
            tr.title = item.text || item.name;
            tr.addEventListener('mousedown', function () {
                selected = item;
                tbody.querySelectorAll('.selected').forEach(function (el) { el.classList.remove('selected'); });
                tr.classList.add('selected');
                statusMain.textContent = item.text || item.name;
            });
            tr.addEventListener('dblclick', function () { openFindItem(item); });
            tr.addEventListener('contextmenu', function (event) {
                selected = item;
                openPopupMenu([{ label: '&Open', bold: true, action: function () { openFindItem(item); } }], event.clientX, event.clientY);
            });
            tbody.appendChild(tr);
        });
        table.append(colgroup, thead, tbody);
        pane.replaceChildren(table);
    }

    form.addEventListener('submit', function (event) {
        event.preventDefault();
        search();
    });
    input.addEventListener('input', function () { search(); });
    newSearch.addEventListener('click', clear);
    win.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && selected && event.target !== input) {
            event.preventDefault();
            openFindItem(selected);
        }
    });

    openWindow(win);
    input.value = initialText;
    input.focus();

    findIndex().then(function (list) {
        index = list;
        search();
    });

    return win;
}

// ---------- 运行对话框 ----------

const RUN_HISTORY_KEY = 'levy95-run-history';

function readRunHistory() {
    try {
        const list = JSON.parse(localStorage.getItem(RUN_HISTORY_KEY) || '[]');
        return Array.isArray(list) ? list : [];
    } catch (error) {
        return [];
    }
}

function saveRunHistory(text) {
    const list = readRunHistory().filter(function (old) { return old !== text; });
    list.unshift(text);
    try { localStorage.setItem(RUN_HISTORY_KEY, JSON.stringify(list.slice(0, 10))); } catch (error) { /* 忽略 */ }
}

// 输入的文字 → 要打开的东西；找不到时为 null
function resolveRun(text) {
    const key = findKey(text);
    if (!key) return Promise.resolve(null);
    // 会弄坏电脑的老命令：蓝屏给你看（bluescreen.js）
    const crash = blueScreenFor(text);
    if (crash) return Promise.resolve({ action: 'bluescreen', arg: crash });
    if (/^about:/i.test(text) && normalizeBrowserUrl(text)) return Promise.resolve({ url: normalizeBrowserUrl(text) });
    // 网址：带协议，或者像 example.com/path 这样的地址
    if (/^https?:\/\//i.test(text)) return Promise.resolve({ url: text });
    if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(text) && !/\.(md|txt|cpl|exe)$/i.test(text)) return Promise.resolve({ url: 'https://' + text });

    const program = FIND_PROGRAMS.find(function (p) {
        return findKey(p.name) === key || findKey(p.action) === key || p.aliases.some(function (a) { return findKey(a) === key; });
    });
    if (program) return Promise.resolve({ action: program.action });
    if (DesktopActions[key] && key !== 'shutdown' && key !== 'cleardocuments') return Promise.resolve({ action: key });

    const file = notepadFileList().find(function (name) { return findKey(name) === key || findKey(name.replace(/\.\w+$/, '')) === key; });
    if (file) return Promise.resolve({ action: 'notepadfile', arg: file });

    // 作品：名字完全一致 > 网址里的名字一致 > 名字开头一致 > 名字包含
    return loadCatalog().then(function (catalog) {
        const projects = catalog.projects;
        // 网址最后一段（网页、itch.io、GitHub 各一个），例如 sanguo-cli、sanguo
        const slugs = function (p) {
            return [p.url, p.itch, p.github].filter(Boolean).map(function (u) {
                return findKey(String(u).replace(/\/+$/, '').replace(/\/(src\/)?index\.html$/, '').split('/').pop());
            });
        };
        const hit = projects.find(function (p) { return findKey(p.name) === key; }) ||
            projects.find(function (p) { return slugs(p).indexOf(key) !== -1; }) ||
            projects.find(function (p) { return findKey(p.name).indexOf(key) === 0 || slugs(p).some(function (s) { return s.indexOf(key) === 0; }); }) ||
            projects.find(function (p) { return findKey(p.name).indexOf(key) !== -1; });
        return hit ? { url: hit.url } : null;
    }).catch(function () { return null; });
}

function runDialog() {
    const existing = document.getElementById('runwin');
    if (existing) {
        focusWindow(existing);
        return;
    }
    const win = createWindow('runwin', 360, 0, 'Run', icon16('run'), { resizable: false });
    const content = win.querySelector('.wincontent');
    content.classList.add('dialog-wincontent');
    content.style.height = 'auto';

    const body = createEl('div', 'message-body run-body');
    const img = createEl('img');
    img.src = icon32('run');
    img.alt = '';
    body.append(img, createEl('p', '', 'Type the name of a program, project or file, or an Internet address, and Levy95 will open it for you.'));

    const form = createEl('form', 'run-form');
    const label = createEl('label');
    label.appendChild(menuLabel('&Open:'));
    const input = createEl('input', 'field');
    input.type = 'text';
    input.spellcheck = false;
    input.id = 'run-open';
    input.setAttribute('list', 'run-history');
    label.htmlFor = input.id;
    const history = createEl('datalist');
    history.id = 'run-history';
    readRunHistory().forEach(function (entry) {
        const option = createEl('option');
        option.value = entry;
        history.appendChild(option);
    });
    input.value = readRunHistory()[0] || '';
    const row = createEl('div', 'run-field');
    row.append(label, input, history);

    const buttons = createEl('div', 'dialog-buttons');
    const ok = createEl('button', 'btn btn-default', 'OK');
    ok.type = 'submit';
    const cancel = createEl('button', 'btn', 'Cancel');
    cancel.type = 'button';
    const browse = createEl('button', 'btn', 'Browse...');
    browse.type = 'button';
    buttons.append(ok, cancel, browse);
    form.append(row, buttons);
    content.append(body, form);

    cancel.addEventListener('click', function () { closeWindow(win); });
    browse.addEventListener('click', function () {
        closeWindow(win);
        findwin(input.value.trim());
    });
    form.addEventListener('submit', function (event) {
        event.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        resolveRun(text).then(function (target) {
            if (!target) {
                messageBox({
                    title: text,
                    icon: 'warning',
                    message: "Cannot find '" + text + "'. Make sure you typed the name correctly, and then try again. To search for it, click Browse."
                }).then(function () { input.focus(); input.select(); });
                return;
            }
            saveRunHistory(text);
            closeWindow(win);
            openFindItem(target);
        });
    });
    win.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') closeWindow(win);
    });

    openWindow(win);
    centerOnScreen(win);
    input.focus();
    input.select();
}
