// 开始菜单：点击 Start 打开/关闭，悬停或点击展开子菜单，菜单项通过 DesktopActions 执行

(function () {
    const startButton = document.querySelector('.start-button');
    const menu = document.getElementById('start-menu');
    const shutdownScreen = document.getElementById('shutdown-screen');
    const projectsMenu = document.getElementById('start-projects');
    if (!startButton || !menu) return;

    // 静态写在 index.html 里的菜单名（<u>P</u>rograms）改用 menuLabel 生成，以便跟随界面语言
    menu.querySelectorAll('.start-menu-item > .label').forEach(function (label) {
        if (!label.querySelector('u')) return;
        const raw = label.innerHTML.replace(/<u>(.)<\/u>/g, '&$1').replace(/&amp;/g, '&');
        label.replaceChildren(menuLabel(raw));
    });

    DesktopActions.shutdown = function () {
        shutdownScreen.classList.add('show');
        if (typeof playSound === 'function') playSound('shutdown');
    };

    function isOpen() {
        return menu.classList.contains('open');
    }

    function setOpen(open) {
        if (open) {
            loadThumbs();
            fillDocuments();
        }
        menu.classList.toggle('open', open);
        startButton.classList.toggle('pressed', open);
        startButton.setAttribute('aria-expanded', String(open));
        if (!open) {
            menu.querySelectorAll('.start-menu-item.active').forEach(function (item) {
                item.classList.remove('active');
            });
        }
    }

    // 同一层级只高亮一个菜单项（子菜单随之展开/收起）
    function setActive(item) {
        Array.from(item.parentNode.children).forEach(function (sibling) {
            sibling.classList.toggle('active', sibling === item);
        });
        fitSubmenu(item);
    }

    // 子菜单默认与父项顶部对齐；超出任务栏上沿时整体上移（与 Windows 一致）
    function fitSubmenu(item) {
        const submenu = item.querySelector(':scope > .start-submenu');
        if (!submenu) return;
        submenu.style.top = '';
        const rect = submenu.getBoundingClientRect();
        const limit = window.innerHeight - taskbarHeight();
        if (rect.bottom > limit) {
            const shift = Math.min(rect.bottom - limit, rect.top);
            submenu.style.top = (parseFloat(getComputedStyle(submenu).top) - shift) + 'px';
        }
    }

    startButton.addEventListener('click', function () {
        setOpen(!isOpen());
    });

    menu.addEventListener('mouseover', function (event) {
        const item = event.target.closest('.start-menu-item');
        if (item) setActive(item);
    });

    menu.addEventListener('click', function (event) {
        const item = event.target.closest('.start-menu-item');
        if (!item) return;

        // 有子菜单的项：点击只展开（方便触屏）
        if (item.classList.contains('has-submenu')) {
            setActive(item);
            return;
        }
        setOpen(false);
        runDesktopItem(item);
    });

    document.addEventListener('mousedown', function (event) {
        if (isOpen() && !menu.contains(event.target) && !startButton.contains(event.target)) {
            setOpen(false);
        }
    });

    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') {
            setOpen(false);
            shutdownScreen.classList.remove('show');
        }
    });

    shutdownScreen.addEventListener('click', function () {
        shutdownScreen.classList.remove('show');
    });

    // 子菜单里的一项：data-href 打开链接，data-action 调用 DesktopActions（点击时由 runDesktopItem 处理）
    function submenuItem(label, iconSrc, options) {
        const item = createEl('li', 'start-menu-item');
        item.setAttribute('role', 'menuitem');
        if (options.href) item.dataset.href = options.href;
        if (options.action) item.dataset.action = options.action;
        if (options.arg) item.dataset.arg = options.arg;
        if (options.title) item.title = options.title;
        const icon = createEl('img');
        icon.src = iconSrc;
        icon.alt = '';
        item.append(icon, createEl('span', 'label', label));
        return item;
    }

    function separator() {
        const line = createEl('li', 'start-menu-separator');
        line.setAttribute('role', 'separator');
        return line;
    }

    function showMessage(list, text) {
        list.replaceChildren(createEl('li', 'start-menu-empty', text));
    }

    // Documents 子菜单：每次打开开始菜单时按 readRecent() 重建；名字和图标尽量用作品、仓库、视频的
    const documentsMenu = document.getElementById('start-documents');
    let documentNames = null;   // url → { name, icon }

    function loadDocumentNames() {
        if (documentNames) return Promise.resolve(documentNames);
        const names = new Map();
        const add = function (url, name, icon) { if (url) names.set(new URL(url, location.href).href.replace(/\/+$/, ''), { name: name, icon: icon }); };
        return Promise.all([
            loadCatalog().then(function (catalog) {
                catalog.projects.forEach(function (p) {
                    add(p.url, p.name, projectKind(p).icon);
                    if (p.itch) add(p.itch, p.name, 'itch');
                    if (p.github) add(p.github, p.name, 'github');
                });
            }).catch(function () {}),
            loadData('github').then(function (data) {
                (data.items || []).forEach(function (repo) { if (!names.has(repo.url)) add(repo.url, repo.name, 'github'); });
            }).catch(function () {}),
            loadData('bilibili').then(function (data) {
                (data.items || []).forEach(function (video) { add(video.url, video.title, 'bilibili'); });
            }).catch(function () {})
        ]).then(function () {
            documentNames = names;
            return names;
        });
    }

    function documentLabel(url) {
        const known = documentNames && documentNames.get(url.replace(/\/+$/, ''));
        if (known) return known;
        try {
            const parsed = new URL(url);
            const app = appForUrl(url);
            const path = parsed.pathname.replace(/\/+$/, '');
            return { name: parsed.hostname.replace(/^www\./, '') + (path ? path : ''), icon: app && app !== 'meterminal' ? app : 'web-file' };
        } catch (error) {
            return { name: url, icon: 'web-file' };
        }
    }

    function fillDocuments() {
        if (!documentsMenu) return;
        const render = function () {
            const recent = readRecent();
            documentsMenu.replaceChildren();
            if (!recent.length) {
                documentsMenu.appendChild(createEl('li', 'start-menu-empty', '(Empty)'));
                return;
            }
            recent.forEach(function (entry) {
                if (entry.file) {
                    documentsMenu.appendChild(submenuItem(entry.file, icon16('text-file'), { action: 'notepadfile', arg: entry.file }));
                    return;
                }
                const label = documentLabel(entry.url);
                documentsMenu.appendChild(submenuItem(label.name, icon16(label.icon), { href: entry.url, title: entry.url }));
            });
            documentsMenu.append(separator(), submenuItem('Clear Documents', icon16('recycle-bin'), { action: 'cleardocuments' }));
        };
        render();
        if (!documentNames) loadDocumentNames().then(render);
    }

    // 作品图标用封面缩略图（itch.io 作品）；第一次打开开始菜单时才下载封面（先显示普通图标）
    let thumbsWanted = false;
    function loadThumbs() {
        thumbsWanted = true;
        menu.querySelectorAll('.start-menu-item[data-cover]').forEach(function (item) {
            const icon = item.querySelector('img');
            if (icon) icon.replaceWith(pixelThumb(item.dataset.cover, 16, icon.src));
            delete item.dataset.cover;
        });
    }

    // My Projects 子菜单：每个分类一个子菜单（与 My Projects 窗口的文件夹一致），
    // 每个分类最后一项在窗口里打开这个文件夹
    function folderItem(category, projects) {
        const item = createEl('li', 'start-menu-item has-submenu');
        item.setAttribute('role', 'menuitem');
        const icon = createEl('img');
        icon.src = icon16(category.icon);
        icon.alt = '';
        const list = createEl('ul', 'start-submenu');
        list.setAttribute('role', 'menu');
        projects.forEach(function (project) {
            const label = project.studio ? project.name + ' (' + project.studio + ')' : project.name;
            const entry = submenuItem(label, projectIcon(project, 16), { href: project.url, title: project.description });
            if (project.cover) entry.dataset.cover = project.cover;
            if (isNewProject(project)) entry.appendChild(newBadge());
            list.appendChild(entry);
        });
        if (!projects.length) list.appendChild(createEl('li', 'start-menu-empty', '(Empty)'));
        list.append(separator(), submenuItem('Open Folder', icon16(category.icon), { action: 'projects', arg: category.id }));
        item.append(icon, createEl('span', 'label', category.name));
        if (projects.some(isNewProject)) item.appendChild(newBadge());
        item.appendChild(list);
        return item;
    }

    loadCatalog()
        .then(function (catalog) {
            projectsMenu.replaceChildren();
            catalog.categories.forEach(function (category) {
                projectsMenu.appendChild(folderItem(category, projectsIn(catalog, category.id)));
            });
            projectsMenu.append(separator(), submenuItem('Open My Projects Folder', icon16('folder'), { action: 'projects' }));
            if (thumbsWanted) loadThumbs();
        })
        .catch(function (error) {
            showMessage(projectsMenu, '(Unavailable)');
            console.error('Error loading projects:', error);
        });
})();
