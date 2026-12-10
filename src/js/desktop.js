// 桌面：图标选择（单击 / Ctrl 多选 / 框选）、打开（双击 / 回车）、右键菜单、排列图标、属性对话框

(function () {
    const desktop = document.getElementById('DeskBackground');
    const DRAG_THRESHOLD = 4;
    const DESKTOP_COLORS = [
        { name: 'Teal', value: '#008080' },
        { name: 'Blue Gray', value: '#3a6ea5' },
        { name: 'Navy', value: '#000080' },
        { name: 'Pine', value: '#2f5f4f' },
        { name: 'Plum', value: '#6a3d6a' },
        { name: 'Brick', value: '#7a3a2a' },
        { name: 'Slate', value: '#5a6070' },
        { name: 'Black', value: '#000000' }
    ];
    const COLOR_KEY = 'desktop-color';

    function icons() {
        return Array.from(desktop.querySelectorAll('.app-box:not([hidden]) .app'));
    }

    function selected() {
        return icons().filter(function (icon) { return icon.classList.contains('selected'); });
    }

    function select(list, additive) {
        if (!additive) icons().forEach(function (icon) { icon.classList.remove('selected'); });
        list.forEach(function (icon) { icon.classList.add('selected'); });
    }

    function iconName(icon) {
        return icon.querySelector('.app-title').textContent;
    }

    function openIcons(list) {
        list.forEach(runDesktopItem);
    }

    // ---------- 单击选择 / 双击打开 ----------

    desktop.addEventListener('click', function (event) {
        const icon = event.target.closest('.app');
        if (!icon) return;
        event.preventDefault();
        if (isMobile) {
            runDesktopItem(icon);
            return;
        }
        if (event.ctrlKey || event.metaKey) {
            icon.classList.toggle('selected');
        } else {
            select([icon]);
        }
        icon.focus();
    });

    desktop.addEventListener('dblclick', function (event) {
        const icon = event.target.closest('.app');
        if (icon && !isMobile) runDesktopItem(icon);
    });

    desktop.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && event.target.closest('.app')) {
            event.preventDefault();
            openIcons(selected().length ? selected() : [event.target.closest('.app')]);
        } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
            event.preventDefault();
            select(icons());
        }
    });

    // ---------- 框选 ----------

    let marquee = null;

    desktop.addEventListener('mousedown', function (event) {
        if (event.button !== 0 || event.target.closest('.app, .desk-bunny')) return;
        event.preventDefault();
        document.activeElement && document.activeElement.blur && document.activeElement.blur();
        const additive = event.ctrlKey || event.metaKey;
        marquee = {
            x: event.clientX,
            y: event.clientY,
            additive: additive,
            base: additive ? selected() : [],
            box: null
        };
        if (!additive) select([]);
    });

    document.addEventListener('mousemove', function (event) {
        if (!marquee) return;
        const dx = event.clientX - marquee.x;
        const dy = event.clientY - marquee.y;
        if (!marquee.box) {
            if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return;
            marquee.box = createEl('div', 'desktop-marquee');
            document.body.appendChild(marquee.box);
        }
        const left = Math.min(event.clientX, marquee.x);
        const top = Math.min(event.clientY, marquee.y);
        const right = Math.max(event.clientX, marquee.x);
        const bottom = Math.max(event.clientY, marquee.y);
        Object.assign(marquee.box.style, {
            left: left + 'px',
            top: top + 'px',
            width: (right - left) + 'px',
            height: (bottom - top) + 'px'
        });

        // 与框相交的图标被选中；Ctrl 框选时与原选择叠加
        icons().forEach(function (icon) {
            const r = icon.getBoundingClientRect();
            const hit = r.left < right && r.right > left && r.top < bottom && r.bottom > top;
            const keep = marquee.base.indexOf(icon) !== -1;
            icon.classList.toggle('selected', marquee.additive ? keep !== hit : hit);
        });
    });

    document.addEventListener('mouseup', function () {
        if (!marquee) return;
        if (marquee.box) marquee.box.remove();
        marquee = null;
    });

    // ---------- 排列图标 ----------

    // 在左右两组内各自排序（平台应用始终留在右侧）
    function arrangeBy(getKey) {
        desktop.querySelectorAll('.desktop-icons').forEach(function (group) {
            const boxes = Array.from(group.querySelectorAll('.app-box'));
            boxes.sort(function (a, b) {
                const ka = getKey(a.querySelector('.app'));
                const kb = getKey(b.querySelector('.app'));
                return ka < kb ? -1 : ka > kb ? 1 : 0;
            });
            boxes.forEach(function (box) { group.appendChild(box); });
        });
    }

    function iconType(icon) {
        if (icon.dataset.type) return icon.dataset.type;
        if (icon.tagName === 'A') return 'Internet Shortcut';
        if (icon.getAttribute('data-action')) return 'Application';
        return 'System Folder';
    }

    function refreshDesktop() {
        desktop.classList.add('refreshing');
        setTimeout(function () { desktop.classList.remove('refreshing'); }, 120);
    }

    // ---------- 右键菜单 ----------

    function desktopMenu() {
        return [
            {
                label: 'Arrange &Icons',
                items: [
                    { label: 'by &Name', action: function () { arrangeBy(function (i) { return iconName(i).toLowerCase(); }); } },
                    { label: 'by &Type', action: function () { arrangeBy(function (i) { return iconType(i) + iconName(i).toLowerCase(); }); } }
                ]
            },
            { label: '&Refresh', action: refreshDesktop },
            '-',
            { label: 'Select &All', shortcut: 'Ctrl+A', action: function () { select(icons()); } },
            '-',
            { label: 'Open Levy &Browser', icon: icon16('browser'), action: function () { browserwin(); } },
            '-',
            { label: 'P&roperties', action: displayProperties }
        ];
    }

    function iconMenu(icon) {
        const list = selected();
        const isLink = icon.tagName === 'A';
        const canOpen = !!(icon.getAttribute('data-action') || isLink);
        return [
            { label: '&Open', bold: true, disabled: !canOpen, action: function () { openIcons(list); } },
            { label: 'Open in &New Tab', disabled: !isLink || list.length > 1, action: function () { openExternal(icon.href); } },
            '-',
            { label: '&Copy Shortcut', disabled: !isLink || !navigator.clipboard, action: function () { navigator.clipboard.writeText(icon.href); } },
            '-',
            { label: 'P&roperties', disabled: list.length > 1, action: function () { iconProperties(icon); } }
        ];
    }

    desktop.addEventListener('contextmenu', function (event) {
        const icon = event.target.closest('.app');
        if (icon) {
            if (!icon.classList.contains('selected')) select([icon]);
            icon.focus();
            openPopupMenu(iconMenu(icon), event.clientX, event.clientY);
        } else {
            openPopupMenu(desktopMenu(), event.clientX, event.clientY);
        }
    });

    // ---------- 对话框 ----------

    function dialogButtons(buttons) {
        const row = createEl('div', 'dialog-buttons');
        buttons.forEach(function (spec) {
            const button = createEl('button', 'btn' + (spec.primary ? ' btn-default' : ''), spec.label);
            button.type = 'button';
            button.addEventListener('click', spec.action);
            row.appendChild(button);
        });
        return row;
    }

    function iconProperties(icon) {
        const name = iconName(icon);
        // 标题栏用 16px 版本，对话框里用 32px 版本
        const smallIcon = icon.querySelector('img').src.replace('/icon/32/', '/icon/16/');
        const win = createWindow('propswin', 320, 230, name + ' Properties', smallIcon, { resizable: false });
        const content = win.querySelector('.wincontent');
        content.classList.add('dialog-wincontent');

        const header = createEl('div', 'dialog-header');
        const img = createEl('img');
        img.src = icon.querySelector('img').src;
        img.alt = '';
        header.append(img, createEl('strong', '', name));

        const rows = [
            ['Type:', iconType(icon)],
            ['Target:', icon.tagName === 'A' ? icon.href : (icon.getAttribute('data-action') ? '(built-in)' : '(none)')],
            ['Location:', 'Desktop']
        ];
        const table = createEl('dl', 'dialog-fields');
        rows.forEach(function (row) {
            table.append(createEl('dt', '', row[0]), createEl('dd', '', row[1]));
        });

        const panel = createEl('div', 'dialog-panel');
        panel.append(header, createEl('div', 'dialog-rule'), table);
        content.append(panel, dialogButtons([{ label: 'OK', primary: true, action: function () { closeWindow(win); } }]));
        openWindow(win);
    }

    // 只接受预设颜色，防止存储里出现意外值
    function readColor() {
        let value = null;
        try { value = localStorage.getItem(COLOR_KEY); } catch (error) { return null; }
        return DESKTOP_COLORS.some(function (c) { return c.value === value; }) ? value : null;
    }

    function applyColor(value) {
        document.documentElement.style.setProperty('--Desktop', value);
    }

    function displayProperties() {
        const saved = readColor() || DESKTOP_COLORS[0].value;
        let choice = saved;
        const saver = readScreenSaver();
        let stopPreview = null;

        const win = createWindow('displaywin', 340, 360, 'Display Properties', icon16('computer'), { resizable: false });
        const content = win.querySelector('.wincontent');
        content.classList.add('dialog-wincontent');

        // ---------- Background ----------
        const monitor = createEl('div', 'display-monitor');
        const screen = createEl('div', 'display-screen');
        monitor.appendChild(screen);

        const label = createEl('p', 'dialog-label');
        label.appendChild(menuLabel('&Background color:'));
        const list = createEl('div', 'display-list');
        list.setAttribute('role', 'listbox');
        list.tabIndex = 0;

        function update() {
            screen.style.background = choice;
            list.querySelectorAll('.display-option').forEach(function (option) {
                option.classList.toggle('active', option.dataset.value === choice);
            });
        }

        DESKTOP_COLORS.forEach(function (color) {
            const option = createEl('div', 'display-option');
            option.dataset.value = color.value;
            option.setAttribute('role', 'option');
            const swatch = createEl('span', 'display-swatch');
            swatch.style.background = color.value;
            option.append(swatch, createEl('span', '', color.name));
            option.addEventListener('click', function () { choice = color.value; update(); });
            list.appendChild(option);
        });

        const backgroundPanel = createEl('div', 'display-page');
        backgroundPanel.append(monitor, label, list);

        // ---------- Screen Saver（screensaver.js） ----------
        const saverMonitor = createEl('div', 'display-monitor');
        const saverScreen = createEl('canvas', 'display-screen display-saver');
        saverMonitor.appendChild(saverScreen);
        const saverLabel = createEl('p', 'dialog-label');
        saverLabel.appendChild(menuLabel('&Screen Saver'));
        const saverList = createEl('div', 'display-list display-saver-list');
        saverList.setAttribute('role', 'listbox');
        saverList.tabIndex = 0;
        SCREENSAVERS.forEach(function (item) {
            const option = createEl('div', 'display-option');
            option.dataset.value = item.id;
            option.setAttribute('role', 'option');
            option.appendChild(createEl('span', '', item.name));
            option.addEventListener('click', function () { saver.id = item.id; updateSaver(); });
            saverList.appendChild(option);
        });
        const waitRow = createEl('div', 'display-wait');
        const waitLabel = createEl('label');
        waitLabel.appendChild(menuLabel('&Wait:'));
        const wait = createEl('input', 'field display-wait-input');
        wait.type = 'number';
        wait.min = '1';
        wait.max = '60';
        wait.value = String(saver.wait);
        wait.id = 'display-wait';
        waitLabel.htmlFor = wait.id;
        wait.addEventListener('change', function () {
            saver.wait = Math.min(60, Math.max(1, Math.round(Number(wait.value)) || 5));
            wait.value = String(saver.wait);
        });
        const preview = createEl('button', 'btn');
        preview.type = 'button';
        preview.appendChild(menuLabel('Pre&view'));
        preview.addEventListener('click', function () {
            if (saver.id !== 'none') startScreenSaver(saver.id);
        });
        waitRow.append(waitLabel, wait, createEl('span', '', 'minutes'), preview);

        function updateSaver() {
            saverList.querySelectorAll('.display-option').forEach(function (option) {
                option.classList.toggle('active', option.dataset.value === saver.id);
            });
            preview.disabled = saver.id === 'none';
            wait.disabled = saver.id === 'none';
            if (stopPreview) stopPreview();
            stopPreview = null;
            const ctx = saverScreen.getContext('2d');
            ctx.fillStyle = saver.id === 'none' ? choice : '#000';
            ctx.fillRect(0, 0, saverScreen.width, saverScreen.height);
            // 只在这一页显示时播放小预览
            if (saver.id !== 'none' && !saverPanel.hidden) stopPreview = runScreenSaver(saver.id, saverScreen);
        }

        const saverPanel = createEl('div', 'display-page');
        saverPanel.append(saverMonitor, saverLabel, saverList, waitRow);

        // ---------- 标签页 ----------
        const tabs = createEl('div', 'tabs display-tabs');
        const strip = createEl('div', 'tab-strip');
        const panel = createEl('div', 'tab-panel');
        const pages = { background: backgroundPanel, saver: saverPanel };
        const tabButtons = {};
        [['background', '&Background'], ['saver', '&Screen Saver']].forEach(function (spec) {
            const button = createEl('button', 'tab');
            button.type = 'button';
            button.appendChild(menuLabel(spec[1]));
            button.addEventListener('click', function () { showTab(spec[0]); });
            tabButtons[spec[0]] = button;
            strip.appendChild(button);
        });
        panel.append(backgroundPanel, saverPanel);
        tabs.append(strip, panel);

        function showTab(key) {
            Object.keys(pages).forEach(function (k) {
                pages[k].hidden = k !== key;
                tabButtons[k].classList.toggle('active', k === key);
            });
            updateSaver();
        }

        function apply() {
            applyColor(choice);
            try { localStorage.setItem(COLOR_KEY, choice); } catch (error) { /* 无痕模式等：只在本次生效 */ }
            saveScreenSaver({ id: saver.id, wait: saver.wait });
            document.dispatchEvent(new Event('screensaverchange'));
        }

        win.beforeClose = function () {
            if (stopPreview) stopPreview();
            return true;
        };
        content.append(tabs, dialogButtons([
            { label: 'OK', primary: true, action: function () { apply(); closeWindow(win); } },
            { label: 'Cancel', action: function () { closeWindow(win); } },
            { label: 'Apply', action: apply }
        ]));
        update();
        openWindow(win);
        showTab('background');
    }

    // 开始菜单 Settings → Display Properties
    DesktopActions.display = displayProperties;

    // ---------- 区域设置：界面语言（i18n.js） ----------
    // 和 Win98 一样，改了之后要“重新启动”：确认后刷新页面，按新语言重新生成界面
    function regionalSettings() {
        let choice = LANG;
        const win = createWindow('regionalwin', 360, 215, 'Regional Settings Properties', icon16('globe'), { resizable: false });
        const content = win.querySelector('.wincontent');
        content.classList.add('dialog-wincontent');

        const header = createEl('div', 'dialog-header');
        const globe = createEl('img');
        globe.src = icon32('globe');
        globe.alt = '';
        header.append(globe, createEl('p', '', 'Many programs support international settings for numbers, currencies, times, and dates. Choose the language Levy95 uses for menus and dialogs.'));

        const label = createEl('p', 'dialog-label');
        label.appendChild(menuLabel('&Language'));
        const combo = createEl('button', 'combobox');
        combo.type = 'button';
        const comboText = createEl('span', 'combobox-text');
        combo.append(comboText, createEl('span', 'combobox-drop'));

        function update() {
            comboText.textContent = LANGUAGES.find(function (lang) { return lang.value === choice; }).name;
        }

        combo.addEventListener('mousedown', function (event) {
            event.preventDefault();
            if (isMenuOpen()) { closePopupMenu(); return; }
            const rect = combo.getBoundingClientRect();
            openPopupMenu(LANGUAGES.map(function (lang) {
                return { label: lang.name, checked: lang.value === choice, radio: true, action: function () { choice = lang.value; update(); } };
            }), rect.left, rect.bottom, { owner: combo, className: 'listbox', width: rect.width });
        });

        function apply(close) {
            if (choice === LANG) {
                if (close) closeWindow(win);
                return;
            }
            saveLanguage(choice);
            if (close) closeWindow(win);
            messageBox({
                title: 'System Settings Change',
                icon: 'info',
                message: 'You must restart your computer before the new settings will take effect.\n\nDo you want to restart your computer now?',
                buttons: ['Yes', 'No']
            }).then(function (answer) {
                if (answer === 'Yes') location.reload();
            });
        }

        const panel = createEl('div', 'dialog-panel regional-panel');
        panel.append(header, createEl('div', 'dialog-rule'), label, combo);
        content.append(panel, dialogButtons([
            { label: 'OK', primary: true, action: function () { apply(true); } },
            { label: 'Cancel', action: function () { closeWindow(win); } },
            { label: 'Apply', action: function () { apply(false); } }
        ]));
        update();
        openWindow(win);
    }

    DesktopActions.regional = regionalSettings;

    // 启动时恢复上次选的桌面颜色
    const savedColor = readColor();
    if (savedColor) applyColor(savedColor);
})();
