// My Projects 窗口：Win98 文件夹“Web 视图”——左侧标题与选中项的说明，右侧大图标 / 详细信息视图。
// 顶层是分类文件夹，双击进入；Backspace 或工具栏 Up 返回上一级。
// 点左侧的标签（或 Go → Tags）列出所有分类里带这个标签的作品。
// 数据来自 loadCatalog()（projects.json + itch.io），作品双击用 openUrl 打开
// （网页进浏览器，应用和仓库交给对应应用）。

let projectsInstance = null;

// folder：要直接打开的分类 id（开始菜单的 "Open Folder" 传入）；name：打开后选中的作品
function projectswin(folder, name) {
    if (projectsInstance && projectsInstance.isConnected) {
        focusWindow(projectsInstance);
        if (folder) projectsInstance.openFolder(folder, name);
        return;
    }
    projectsInstance = createProjects(folder, name);
}

function createProjects(startFolder, startName) {
    const win = createWindow('projectswin', 600, 400, 'My Projects', icon16('folder'), { minWidth: 360, minHeight: 220 });
    const content = win.querySelector('.wincontent');
    content.classList.add('app-wincontent');

    let catalog = null;
    let folder = null;      // 当前分类；null 为顶层
    let tag = null;         // 正在按标签浏览时的标签名（此时 folder 为 null）
    let view = 'icons';
    let selected = null;    // 选中的项：{ folder: category } 或 { project: project }

    // ---------- 工具栏：Up + 地址 ----------
    const toolbar = createEl('div', 'folder-toolbar');
    const upButton = createEl('button', 'btn folder-up');
    upButton.type = 'button';
    upButton.title = 'Up One Level';
    const upIcon = createEl('img');
    upIcon.src = icon16('folder-up');
    upIcon.alt = '';
    upButton.append(upIcon, createEl('span', '', 'Up'));
    upButton.addEventListener('click', function () { goUp(); });
    const addressLabel = createEl('span', 'folder-address-label', 'Address');
    const address = createEl('div', 'folder-address');
    const addressIcon = createEl('img');
    addressIcon.alt = '';
    const addressText = createEl('span', 'folder-address-text');
    address.append(addressIcon, addressText);
    toolbar.append(upButton, addressLabel, address);

    // ---------- 左侧 Web 视图面板 ----------
    const side = createEl('div', 'folder-side');
    const sideIcon = createEl('img', 'folder-side-icon');
    sideIcon.alt = '';
    const sideTitle = createEl('h2', 'folder-side-title');
    const sideRule = createEl('div', 'folder-side-rule');
    const sideBody = createEl('div', 'folder-side-body');
    side.append(sideIcon, sideTitle, sideRule, sideBody);

    const pane = createEl('div', 'app-pane white');
    pane.tabIndex = 0;
    pane.appendChild(createEl('p', 'app-message', 'Loading projects...'));

    const body = createEl('div', 'folder-body');
    body.append(side, pane);

    const status = createEl('div', 'statusbar');
    const statusMain = createEl('span', 'status-main', 'Loading...');
    status.append(statusMain, createEl('span', 'size-grip'));

    const menubar = createMenuBar([
        { label: '&File', items: function () {
            return [
                { label: '&Open', bold: true, disabled: !selected, action: function () { openItem(selected); } },
                { label: 'Open in New &Tab', disabled: !(selected && selected.project), action: function () { openExternal(selected.project.url); } },
                '-',
                { label: '&Close', action: function () { closeWindow(win); } }
            ];
        } },
        { label: '&View', items: function () {
            return [
                { label: 'Lar&ge Icons', checked: view === 'icons', radio: true, action: function () { setView('icons'); } },
                { label: '&Details', checked: view === 'details', radio: true, action: function () { setView('details'); } }
            ];
        } },
        { label: '&Go', items: function () {
            const folders = catalog ? catalog.categories.map(function (category) {
                return { label: t(category.name), icon: icon16(category.icon), checked: folder === category, radio: true, action: function () { openFolder(category.id); } };
            }) : [];
            const tags = catalog ? catalog.tags.map(function (name) {
                return { label: t(name), checked: tag === name, radio: true, action: function () { openTag(name); } };
            }) : [];
            return [
                { label: '&Up One Level', shortcut: 'Backspace', disabled: !folder && !tag, action: goUp },
                { label: '&My Projects', icon: icon16('folder'), checked: !folder && !tag, radio: true, action: function () { openFolder(null); } },
                '-'
            ].concat(folders, ['-', { label: 'Ta&gs', disabled: !tags.length, items: tags }]);
        } },
        { label: '&Help', items: function () {
            return [{ label: '&About My Projects', action: function () {
                aboutDialog('projectsabout', 'My Projects', icon32('folder'), [
                    'Everything I made, one entry per work, whichever platform it is on.',
                    'Edit projects.json to change this list; new itch.io releases are added automatically.'
                ]);
            } }];
        } }
    ]);

    content.append(menubar, toolbar, body, status);

    // ---------- 数据 ----------
    function categoryById(id) {
        return catalog.categories.find(function (category) { return category.id === id; }) || null;
    }

    function itemsHere() {
        if (tag) return projectsTagged(catalog, tag).map(function (project) { return { project: project }; });
        if (!folder) return catalog.categories.map(function (category) { return { folder: category }; });
        return projectsIn(catalog, folder.id).map(function (project) { return { project: project }; });
    }

    function countText(n) {
        return n + ' object(s)';
    }

    // 分类名、说明和类型是界面文字，作品内容不翻译；列表和图标区在 I18N_SKIP 里，所以这里显式 t()
    function itemName(item) {
        return item.folder ? t(item.folder.name) : item.project.name;
    }

    function itemDescription(item) {
        if (item.folder) return t(item.folder.description || '');
        return item.project.description;
    }

    function itemType(item) {
        return t(item.folder ? 'File Folder' : projectKind(item.project).type);
    }

    function itemIcon(item, size) {
        if (item.folder) return size === 32 ? icon32(item.folder.icon) : icon16(item.folder.icon);
        return projectIcon(item.project, size);
    }

    // ---------- 导航 ----------
    function openFolder(id, name) {
        if (!catalog) {
            startFolder = id;
            startName = name;
            return;
        }
        folder = id ? categoryById(id) : null;
        tag = null;
        showPlace(folder ? t(folder.name) : 'My Projects', folder ? folder.icon : 'folder');
        if (name) reveal(name);
    }

    function openTag(name) {
        folder = null;
        tag = name;
        showPlace(t(name), 'find');
    }

    // 换到一个位置（顶层、分类或标签）后刷新标题、地址栏、左侧面板和列表
    function showPlace(title, icon) {
        selected = null;
        setWindowTitle(win, title, icon16(icon));
        addressIcon.src = icon16(icon);
        addressText.textContent = folder || tag ? t('My Projects') + '\\' + title : 'My Projects';
        sideIcon.src = icon32(icon);
        sideTitle.textContent = title;
        upButton.disabled = !folder && !tag;
        render();
        renderSide();
        statusMain.textContent = countText(itemsHere().length);
    }

    // 选中某个作品并滚动到它（GitHub / itch.io 窗口的 "Show in My Projects"）
    function reveal(name) {
        const items = itemsHere();
        const index = items.findIndex(function (item) { return item.project && item.project.name === name; });
        if (index === -1) return;
        const el = pane.querySelectorAll('.iconview-item, tbody tr')[index];
        select(items[index], el);
        if (el) el.scrollIntoView({ block: 'nearest' });
    }
    win.openFolder = openFolder;

    function goUp() {
        if (folder || tag) openFolder(null);
    }

    function openItem(item) {
        if (!item) return;
        if (item.folder) openFolder(item.folder.id);
        else openUrl(item.project.url);
    }

    // ---------- 左侧面板 ----------
    function sideLink(link) {
        const a = createEl('a', 'folder-side-link');
        a.href = link.url;
        const img = createEl('img');
        img.src = icon16(link.icon);
        img.alt = '';
        a.append(img, createEl('span', '', link.label));
        return a;
    }

    function tagButton(name) {
        const button = createEl('button', 'folder-side-tag', name);
        button.type = 'button';
        button.disabled = name === tag;
        button.addEventListener('click', function () { openTag(name); });
        return button;
    }

    function renderSide() {
        if (!selected) {
            const hint = tag ? 'Works from every folder with this tag.'
                : folder ? t(folder.description || '') : 'Everything I made, sorted into folders.';
            sideBody.replaceChildren(
                createEl('p', '', hint || ''),
                createEl('p', 'folder-side-hint', folder || tag
                    ? 'Select an item to view its description. Double-click to open it.'
                    : 'Double-click a folder to open it.')
            );
            return;
        }
        if (selected.folder) {
            sideBody.replaceChildren(
                createEl('strong', 'folder-side-name', t(selected.folder.name)),
                createEl('p', 'folder-side-type', 'File Folder'),
                createEl('p', '', t(selected.folder.description || '')),
                createEl('p', 'folder-side-hint', countText(projectsIn(catalog, selected.folder.id).length))
            );
            return;
        }
        const project = selected.project;
        const parts = [
            createEl('strong', 'folder-side-name', project.name),
            createEl('p', 'folder-side-type', t(projectKind(project).type) + (project.year ? ' · ' + project.year : ''))
        ];
        if (project.tags.length) {
            const row = createEl('div', 'folder-side-tags');
            row.appendChild(createEl('span', 'folder-side-hint', 'Tags:'));
            project.tags.forEach(function (name) { row.appendChild(tagButton(name)); });
            parts.push(row);
        }
        // Win98 Web 视图里选中图片时显示的预览
        if (project.cover) {
            const preview = createEl('img', 'folder-side-preview');
            preview.src = project.cover;
            preview.alt = '';
            preview.addEventListener('error', function () { preview.remove(); });
            parts.push(preview);
        }
        if (project.released) parts.push(createEl('p', 'folder-side-hint', 'Released ' + project.released));
        if (project.description) parts.push(createEl('p', 'folder-side-desc', project.description));
        if (project.studio) parts.push(createEl('p', 'folder-side-hint', project.studio));
        const links = projectLinks(project);
        if (links.length) {
            const list = createEl('div', 'folder-side-links');
            list.append(createEl('p', 'folder-side-hint', 'Available on:'));
            links.forEach(function (link) { list.appendChild(sideLink(link)); });
            parts.push(list);
        }
        sideBody.replaceChildren(...parts);
    }

    // ---------- 选择与右键 ----------
    function select(item, el) {
        selected = item;
        pane.querySelectorAll('.selected').forEach(function (node) { node.classList.remove('selected'); });
        if (el) el.classList.add('selected');
        statusMain.textContent = item ? (itemDescription(item) || itemName(item)) : countText(itemsHere().length);
        renderSide();
    }

    function itemMenu(item) {
        if (item.folder) {
            return [{ label: '&Open', bold: true, action: function () { openFolder(item.folder.id); } }];
        }
        const project = item.project;
        const items = [{ label: '&Open', bold: true, action: function () { openUrl(project.url); } }];
        projectLinks(project).forEach(function (link) {
            if (link.url !== project.url) {
                items.push({ label: 'Open on ' + link.label, icon: icon16(link.icon), action: function () { openUrl(link.url); } });
            }
        });
        items.push(
            { label: 'Open in New &Tab', action: function () { openExternal(project.url); } },
            '-',
            { label: '&Copy Link', disabled: !navigator.clipboard, action: function () { navigator.clipboard.writeText(project.url); } }
        );
        return items;
    }

    function bind(el, item) {
        el.addEventListener('mousedown', function () { select(item, el); });
        el.addEventListener('dblclick', function () { openItem(item); });
        el.addEventListener('contextmenu', function (event) {
            select(item, el);
            openPopupMenu(itemMenu(item), event.clientX, event.clientY);
        });
    }

    // ---------- 视图 ----------
    function renderIcons() {
        const grid = createEl('div', 'iconview');
        itemsHere().forEach(function (item) {
            const el = createEl('div', 'iconview-item');
            // 有封面（itch.io 封面或网页截图）的作品用像素缩略图，其余用图标
            let img;
            if (item.project && item.project.cover && !item.project.icon) {
                img = pixelThumb(item.project.cover, 32, itemIcon(item, 32));
            } else {
                img = createEl('img');
                img.src = itemIcon(item, 32);
                img.alt = '';
            }
            // 只在驼峰处换行，避免把单词从中间截断
            const label = createEl('span', '', itemName(item).replace(/([a-z])([A-Z])/g, '$1​$2'));
            if (item.project && isNewProject(item.project)) label.appendChild(newBadge());
            el.append(img, label);
            el.title = itemDescription(item);
            bind(el, item);
            grid.appendChild(el);
        });
        pane.replaceChildren(grid);
    }

    function renderDetails() {
        const columns = folder || tag
            ? [['name', 'Name'], ['description', 'Description'], ['year', 'Year'], ['type', 'Type']]
            : [['name', 'Name'], ['description', 'Description'], ['type', 'Type']];
        const table = createEl('table', 'listview');
        const colgroup = createEl('colgroup');
        const head = createEl('tr');
        columns.forEach(function (column) {
            colgroup.appendChild(createEl('col', 'projects-col-' + column[0]));
            const th = createEl('th');
            const button = createEl('button', '', column[1]);
            button.type = 'button';
            th.appendChild(button);
            head.appendChild(th);
        });
        const thead = createEl('thead');
        thead.appendChild(head);
        const tbody = createEl('tbody');
        itemsHere().forEach(function (item) {
            const tr = createEl('tr');
            const nameCell = createEl('td');
            const name = createEl('div', 'cell-name');
            const img = createEl('img');
            img.src = itemIcon(item, 16);
            img.alt = '';
            name.append(img, createEl('span', '', itemName(item)));
            if (item.project && isNewProject(item.project)) name.appendChild(newBadge());
            nameCell.appendChild(name);
            tr.append(nameCell, createEl('td', 'muted', item.folder ? countText(projectsIn(catalog, item.folder.id).length) : itemDescription(item)));
            if (folder || tag) tr.appendChild(createEl('td', '', item.project.year ? String(item.project.year) : ''));
            tr.appendChild(createEl('td', '', itemType(item)));
            tr.title = itemDescription(item);
            bind(tr, item);
            tbody.appendChild(tr);
        });
        table.append(colgroup, thead, tbody);
        pane.replaceChildren(table);
    }

    function render() {
        if (view === 'details') renderDetails(); else renderIcons();
    }

    function setView(next) {
        view = next;
        if (catalog) {
            render();
            select(null);
        }
    }

    pane.addEventListener('mousedown', function (event) {
        if (!event.target.closest('.iconview-item, tbody tr')) select(null);
    });

    // Backspace 返回上一级，Enter 打开选中项（与 Windows 资源管理器一致）
    win.addEventListener('keydown', function (event) {
        if (event.target.closest('input, textarea')) return;
        if (event.key === 'Backspace' && (folder || tag)) {
            event.preventDefault();
            goUp();
        } else if (event.key === 'Enter' && selected) {
            event.preventDefault();
            openItem(selected);
        }
    });

    openWindow(win);
    sideIcon.src = icon32('folder');
    sideTitle.textContent = 'My Projects';
    upButton.disabled = true;

    loadCatalog()
        .then(function (data) {
            catalog = data;
            openFolder(startFolder || null, startName);
        })
        .catch(function (error) {
            pane.replaceChildren(createEl('p', 'app-message', 'Could not load projects. ' + error.message));
            statusMain.textContent = 'Error';
        });

    return win;
}
