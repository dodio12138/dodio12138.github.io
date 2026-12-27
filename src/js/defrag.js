// 磁盘碎片整理：C 盘上的每个文件是一个作品，颜色是它的分类，打乱后一格格搬回分类的顺序。
// 兔子偶尔跳进来叼走几格，进度倒退 1%。同一套方块也用作屏保（screensaver.js）。
// 对外：defragwin()、createDefrag(catalog, capacity)

let defragInstance = null;

// capacity 个格子的磁盘。step() 搬一格，draw() 画一帧（顺带走兔子的动画）
function createDefrag(catalog, capacity) {
    const style = getComputedStyle(document.documentElement);
    const color = function (name) { return style.getPropertyValue('--' + name).trim(); };
    const colors = catalog.categories.map(function (category, i) { return color('Defrag' + (i % 7 + 1)); });
    const hot = color('LogoGold');
    const files = catalog.projects.map(function (project) {
        return {
            project: project,
            color: colors[catalog.categories.findIndex(function (c) { return c.id === project.category; })] || color('ButtonShadow'),
            // 大小没有含义，只是让每个文件不一样长；同一个作品每次都一样
            weight: 2 + Array.from(project.name).reduce(function (sum, ch) { return sum + ch.codePointAt(0); }, 0) % 5
        };
    });
    const total = files.reduce(function (sum, file) { return sum + file.weight; }, 0) || 1;

    // owner[n]：整理好之后第 n 格属于哪个文件。disk[位置] = n，-1 为空
    const owner = [];
    files.forEach(function (file, f) {
        const count = Math.max(1, Math.floor(capacity * 0.72 * file.weight / total));
        for (let k = 0; k < count && owner.length < capacity * 0.9; k++) owner.push(f);
    });
    const used = owner.length;
    const disk = [];
    for (let i = 0; i < capacity; i++) disk.push(i < used ? i : -1);
    for (let i = capacity - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const swap = disk[i];
        disk[i] = disk[j];
        disk[j] = swap;
    }
    const where = [];
    disk.forEach(function (n, i) { if (n !== -1) where[n] = i; });

    const bunny = loadSprite(asset('img/hop-bunny.png'));
    let head = 0;
    let moved = [];            // 刚读、刚写的位置，画成高亮
    let current = null;        // 正在搬的文件
    let thief = null;          // { at, frame, loot }
    let raids = 0;
    let nextRaid = 0.25 + Math.random() * 0.15;
    let said = 0;              // 兔子得手后的提示显示到什么时候

    function inPlace() {
        let n = 0;
        for (let i = 0; i < used; i++) if (disk[i] === i) n++;
        return n;
    }
    let placed = inPlace();

    function move(from, to) {
        const a = disk[from];
        const b = disk[to];
        [from, to].forEach(function (i) { if (disk[i] === i) placed--; });
        disk[to] = a;
        disk[from] = b;
        if (a !== -1) where[a] = to;
        if (b !== -1) where[b] = from;
        [from, to].forEach(function (i) { if (disk[i] === i) placed++; });
    }

    function percent() {
        return used ? Math.floor(placed / used * 100) : 100;
    }

    function step() {
        moved = [];
        if (!thief && raids < 3 && placed < used && placed / used > nextRaid) {
            raids++;
            nextRaid = placed / used + 0.15 + Math.random() * 0.15;
            thief = { at: Math.floor(Math.random() * Math.max(1, head)), frame: 0, born: performance.now(), loot: null };
        }
        while (head < used && disk[head] === head) head++;
        if (head >= used) return;
        const from = where[head];
        current = files[owner[head]];
        move(from, head);
        moved = [from, head];
        head++;
    }

    // 叼走正好 1%：这几格挪到后面的空位去
    function steal() {
        const loot = disk[thief.at] === -1 ? null : files[owner[disk[thief.at]]];
        const count = Math.max(1, Math.round(used / 100));
        const free = [];
        disk.forEach(function (n, i) { if (n === -1 && i >= used) free.push(i); });
        for (let k = 0; k < count && free.length; k++) {
            const at = (thief.at + k) % Math.max(1, head);
            if (disk[at] === -1) continue;
            move(at, free.splice(Math.floor(Math.random() * free.length), 1)[0]);
        }
        head = 0;
        said = performance.now() + 3000;
        return loot;
    }

    const HOP_IN = 45;
    const CHEW = 14;

    function drawThief(ctx, x, y, columns, cell, scale) {
        const w = 28 * scale;
        const h = 18 * scale;
        const tx = x + (thief.at % columns) * cell + cell / 2;
        const ty = y + Math.floor(thief.at / columns) * cell + cell / 2;
        const edge = x - w - cell;                  // 从左边跳进来，嘴在右边
        const exit = x + columns * cell + w;
        const stop = tx - w * 0.75;
        let bx;
        if (thief.frame < HOP_IN) bx = edge + (stop - edge) * thief.frame / HOP_IN;
        else if (thief.frame < HOP_IN + CHEW) bx = stop;
        else bx = stop + (thief.frame - HOP_IN - CHEW) * Math.max(3, columns * cell / 70);
        if (thief.frame >= HOP_IN + CHEW && !thief.stole) {
            thief.stole = true;
            thief.loot = steal();
        }
        const chewing = thief.frame >= HOP_IN && thief.frame < HOP_IN + CHEW;
        const hop = chewing ? 0 : Math.abs(Math.sin(thief.frame / 3.5)) * 7 * scale;
        const by = ty - h * 0.7 - hop;
        if (bunny.complete && bunny.naturalWidth) {
            ctx.drawImage(bunny, !chewing && hop > 3 * scale ? 28 : 0, 0, 28, 18, Math.round(bx), Math.round(by), w, h);
        }
        if (thief.loot) block(ctx, Math.round(bx + 20 * scale), Math.round(by + 9 * scale), Math.max(cell, 6 * scale), thief.loot.color);
        thief.frame = Math.floor((performance.now() - thief.born) / 33);
        if (bx > exit) thief = null;
    }

    function block(ctx, x, y, size, fill) {
        ctx.fillStyle = '#000';
        ctx.fillRect(x, y, size, size);
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, size - 1, size - 1);
        ctx.fillStyle = '#fff';
        ctx.fillRect(x, y, size - 1, 1);
        ctx.fillRect(x, y, 1, size - 1);
    }

    return {
        colors: colors,
        step: step,
        percent: percent,
        done: function () { return placed >= used && !thief; },
        fileAt: function (i) { return disk[i] >= 0 ? files[owner[disk[i]]].project : null; },
        message: function () {
            if (placed >= used && !thief) return t('Everything is where it belongs, for now.');
            if (performance.now() < said) return t('The bunny took 1% back.');
            return t('Defragmenting Drive C...') + ' ' + percent() + '%' + (current ? '   ' + current.project.name : '');
        },
        // rows 比 capacity 多出来的格子也画成空位，不留白边
        draw: function (ctx, x, y, columns, cell, scale, rows) {
            const shown = Math.max(capacity, columns * (rows || 0));
            ctx.save();
            ctx.beginPath();
            ctx.rect(x, y, columns * cell, Math.ceil(shown / columns) * cell);
            ctx.clip();
            ctx.fillStyle = '#fff';
            ctx.fillRect(x, y, columns * cell, Math.ceil(shown / columns) * cell);
            for (let i = 0; i < shown; i++) {
                const n = i < capacity ? disk[i] : -1;
                const cx = x + (i % columns) * cell;
                const cy = y + Math.floor(i / columns) * cell;
                if (n !== -1) {
                    block(ctx, cx, cy, cell, moved.indexOf(i) !== -1 ? hot : files[owner[n]].color);
                } else {
                    ctx.fillStyle = '#c0c0c0';
                    ctx.fillRect(cx + cell - 1, cy, 1, cell);
                    ctx.fillRect(cx, cy + cell - 1, cell, 1);
                }
            }
            if (thief) drawThief(ctx, x, y, columns, cell, scale);
            ctx.restore();
        }
    };
}

function defragwin() {
    if (defragInstance && defragInstance.isConnected) {
        focusWindow(defragInstance);
        return;
    }
    const win = createWindow('defragwin', Math.min(500, window.innerWidth - 14), 400, 'Disk Defragmenter', icon16('defrag'), { minWidth: 300, minHeight: 260 });
    defragInstance = win;
    const content = win.querySelector('.wincontent');
    content.classList.add('dialog-wincontent', 'defrag-wincontent');

    const message = createEl('p', 'defrag-message', 'Loading...');
    message.setAttribute('role', 'status');
    const bar = createEl('div', 'defrag-bar');
    const fill = createEl('span', 'defrag-bar-fill');
    bar.appendChild(fill);
    const pane = createEl('div', 'defrag-pane');
    const canvas = createEl('canvas', 'defrag-canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Map of the disk. Each colour is a kind of project.');
    pane.appendChild(canvas);
    const legend = createEl('div', 'defrag-legend');
    const buttons = createEl('div', 'dialog-buttons');
    const hint = createEl('span', 'defrag-hint', 'Point at a block to see whose it is.');
    const pause = createEl('button', 'btn', 'Pause');
    pause.type = 'button';
    pause.disabled = true;
    const close = createEl('button', 'btn', 'Close');
    close.type = 'button';
    close.addEventListener('click', function () { closeWindow(win); });
    buttons.append(hint, pause, close);
    content.append(message, bar, pane, legend, buttons);
    openWindow(win);

    const CAPACITY = 900;
    const ctx = canvas.getContext('2d');
    let run = null;
    let catalog = null;
    let paused = false;
    let finished = false;
    let grid = { columns: 1, rows: 1, cell: 1 };

    // 窗口大小变了：选能放下全部格子的最大尺寸
    function layout() {
        const w = pane.clientWidth;
        const h = pane.clientHeight;
        if (!w || !h) return;
        canvas.width = w;
        canvas.height = h;
        ctx.imageSmoothingEnabled = false;
        let cell = 30;
        while (cell > 4 && Math.floor(w / cell) * Math.floor(h / cell) < CAPACITY) cell--;
        grid = { columns: Math.floor(w / cell), rows: Math.floor(h / cell), cell: cell };
        if (run) paint();
    }

    function paint() {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        run.draw(ctx, 0, 0, grid.columns, grid.cell, 1, grid.rows);
        const percent = run.percent();
        fill.style.width = percent + '%';
        const text = run.message();
        if (message.textContent !== text) message.textContent = text;
    }

    function begin() {
        run = createDefrag(catalog, CAPACITY);
        paused = finished = false;
        pause.textContent = 'Pause';
        layout();
    }

    let last = 0;
    let owed = 0;    // 该搬而还没搬的步数
    function loop(now) {
        if (!win.isConnected) { watcher.disconnect(); return; }
        requestAnimationFrame(loop);
        if (now - last < 30) return;
        // 每秒搬 15 格，和刷新率无关；画面卡了会补上，但一次最多补一秒
        const passed = Math.min(1000, now - last);
        last = now;
        if (paused || finished || win.style.display === 'none') return;
        for (owed += passed * 0.015; owed >= 1; owed--) run.step();
        paint();
        if (run.done()) {
            finished = true;
            paint();
            pause.textContent = 'Start Again';
            cheerBunny(t('Tidy! I give it a day.'));
        }
    }

    const watcher = new ResizeObserver(layout);
    watcher.observe(pane);

    pause.addEventListener('click', function () {
        if (finished) { begin(); return; }
        paused = !paused;
        pause.textContent = paused ? 'Resume' : 'Pause';
    });

    function projectAt(event) {
        const r = canvas.getBoundingClientRect();
        const x = Math.floor((event.clientX - r.left) / grid.cell);
        const y = Math.floor((event.clientY - r.top) / grid.cell);
        return run && x >= 0 && x < grid.columns && y >= 0 ? run.fileAt(y * grid.columns + x) : null;
    }
    ['pointermove', 'pointerdown'].forEach(function (type) {
        canvas.addEventListener(type, function (event) {
            const project = projectAt(event);
            hint.toggleAttribute('data-file', Boolean(project)); // 作品名不翻译
            hint.textContent = project ? project.name : run ? 'Free space' : '';
        });
    });
    canvas.addEventListener('dblclick', function (event) {
        const project = projectAt(event);
        if (project) openUrl(project.url);
    });

    loadCatalog().then(function (data) {
        catalog = data;
        begin();
        legend.replaceChildren(...data.categories.map(function (category, i) {
            const item = createEl('span', 'defrag-key');
            const swatch = createEl('span', 'defrag-swatch');
            swatch.style.background = run.colors[i];
            item.append(swatch, createEl('span', '', category.name));
            return item;
        }));
        layout();
        pause.disabled = false;
        requestAnimationFrame(loop);
    }).catch(function () {
        message.textContent = 'Projects are unavailable right now.';
    });
}
