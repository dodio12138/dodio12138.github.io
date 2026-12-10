// itch.io：游戏卡片，数据来自 data/itch.json（每天自动更新）

let itchInstance = null;

function itchwin(url) {
    if (itchInstance && itchInstance.win.isConnected) {
        focusWindow(itchInstance.win);
        itchInstance.reveal(url);
        return;
    }
    itchInstance = createItch(url);
}

function createItch(initialUrl) {
    const win = createWindow('itchwin', 640, 430, 'itch.io - Levy\'s games', icon16('itch'), { minWidth: 260, minHeight: 220 });
    const content = win.querySelector('.wincontent');
    content.classList.add('app-wincontent');

    let games = [];
    let profileUrl = 'https://dodio12138.itch.io/';
    let studioUrl = 'https://levyflightstudio.itch.io/';
    let selected = null;

    const pane = createEl('div', 'app-pane');
    pane.appendChild(createEl('p', 'app-message', 'Loading games...'));
    const status = createEl('div', 'statusbar');
    const statusMain = createEl('span', 'status-main', 'Loading...');
    const statusUpdated = createEl('span', '', '');
    status.append(statusMain, statusUpdated, createEl('span', 'size-grip'));

    const menubar = createMenuBar([
        { label: '&File', items: function () {
            return [
                { label: '&Open', bold: true, disabled: !selected, action: function () { openUrl(selected.url); } },
                { label: 'Open in &New Tab', disabled: !selected, action: function () { openExternal(selected.url); } },
                '-',
                { label: 'Open &Profile on itch.io', action: function () { openExternal(profileUrl); } },
                { label: 'Open &Lévy Flight Studio on itch.io', action: function () { openExternal(studioUrl); } },
                '-',
                { label: '&Close', action: function () { closeWindow(win); } }
            ];
        } },
        { label: '&Help', items: function () {
            return [{ label: '&About itch.io', action: function () {
                aboutDialog('itchabout', 'itch.io', icon32('itch'), [
                    'Games by Levy on dodio12138.itch.io,',
                    'and by Lévy Flight Studio on levyflightstudio.itch.io.',
                    'The list updates itself every day.'
                ]);
            } }];
        } }
    ]);

    content.append(menubar, pane, status);

    function describe(game) {
        const parts = [game.title];
        if (game.studio) parts.push(game.studio);
        if (game.genre) parts.push(game.genre);
        if (game.web) parts.push('Play in browser');
        if (game.platforms.length) parts.push(game.platforms.join(' / '));
        return parts.join('  ·  ');
    }

    function select(game, card) {
        selected = game;
        pane.querySelectorAll('.card.selected').forEach(function (el) { el.classList.remove('selected'); });
        if (card) card.classList.add('selected');
        statusMain.textContent = game ? describe(game) : games.length + ' game(s)';
    }

    let catalog = null;     // My Projects：找出有 GitHub 仓库的作品
    function projectOf(game) {
        return projectForUrl(catalog, game.url);
    }

    function gameMenu(game) {
        return [
            { label: '&Open', bold: true, action: function () { openUrl(game.url); } },
            { label: 'Open in &New Tab', action: function () { openExternal(game.url); } },
            { label: 'View &Source on GitHub', icon: icon16('github'), disabled: !(projectOf(game) && projectOf(game).github), action: function () { openUrl(projectOf(game).github); } },
            { label: 'Show in My &Projects', disabled: !projectOf(game), action: function () { const p = projectOf(game); projectswin(p.category, p.name); } },
            '-',
            { label: '&Copy Link', disabled: !navigator.clipboard, action: function () { navigator.clipboard.writeText(game.url); } }
        ];
    }

    function render() {
        const grid = createEl('div', 'card-grid');
        games.forEach(function (game) {
            const card = createEl('div', 'card');
            card.dataset.url = game.url;
            card.title = game.text || game.title;

            const thumb = createEl('div', 'card-thumb');
            if (game.cover) {
                const img = createEl('img');
                img.src = game.cover;
                img.alt = '';
                img.loading = 'lazy';
                thumb.appendChild(img);
            }
            if (game.web) thumb.appendChild(createEl('span', 'card-badge', '▶ Play in browser'));

            const meta = createEl('div', 'card-meta');
            if (game.studio) meta.appendChild(createEl('span', 'card-tag', game.studio));
            if (game.genre) meta.appendChild(createEl('span', 'card-tag', game.genre));
            game.platforms.forEach(function (p) { meta.appendChild(createEl('span', 'card-tag', p)); });
            const project = projectOf(game);
            if (project && project.github) meta.appendChild(platformLink('github', 'Source on GitHub', project.github));

            card.append(thumb, createEl('div', 'card-title', game.title), createEl('div', 'card-text', game.text), meta);
            card.addEventListener('mousedown', function () { select(game, card); });
            card.addEventListener('dblclick', function () { openUrl(game.url); });
            card.addEventListener('contextmenu', function (event) {
                select(game, card);
                openPopupMenu(gameMenu(game), event.clientX, event.clientY);
            });
            grid.appendChild(card);
        });
        pane.replaceChildren(grid);
    }

    // 从网址定位到游戏（如 dodio12138.itch.io/let-the-boss-win）
    function reveal(url) {
        if (!url || !games.length) return;
        const norm = function (u) { return u.replace(/^https?:\/\//, '').replace(/\/+$/, '').toLowerCase(); };
        const game = games.find(function (g) { return norm(g.url) === norm(url); });
        if (!game) return;
        const card = pane.querySelector('[data-url="' + CSS.escape(game.url) + '"]');
        select(game, card);
        if (card) card.scrollIntoView({ block: 'nearest' });
    }

    pane.addEventListener('mousedown', function (event) {
        if (!event.target.closest('.card')) select(null);
    });

    openWindow(win);

    loadCatalog()
        .then(function (data) {
            catalog = data;
            if (games.length) render();
        })
        .catch(function () {});

    loadData('itch')
        .then(function (data) {
            games = data.items;
            if (data.profile && data.profile.url) profileUrl = data.profile.url;
            if (data.studio && data.studio.url) studioUrl = data.studio.url;
            syncedText('itch', data).then(function (text) { statusUpdated.textContent = text; });
            select(null);
            render();
            reveal(initialUrl);
        })
        .catch(function (error) {
            pane.replaceChildren(createEl('p', 'app-message', 'Could not load games. ' + error.message));
            statusMain.textContent = 'Error';
        });

    return { win: win, reveal: reveal };
}
