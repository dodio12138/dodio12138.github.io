// Bunnysweeper（兔子扫雷）：格子下面睡着兔子，旗子是胡萝卜。踩到一只，全场都被吵醒。
// 左键挖开，右键或长按插胡萝卜，点数字且旁边胡萝卜够数时一次挖开周围；方向键 + 空格 / F 也能玩。
// 第一下和它周围一圈一定没有兔子。最好成绩存在访客自己的浏览器里。

const SWEEPER_LEVELS = {
    beginner: { name: 'Beginner', label: '&Beginner', columns: 9, rows: 9, bunnies: 10 },
    intermediate: { name: 'Intermediate', label: '&Intermediate', columns: 16, rows: 16, bunnies: 40 },
    expert: { name: 'Expert', label: '&Expert', columns: 30, rows: 16, bunnies: 99 }
};
const SWEEPER_KEY = 'levy95-bunnysweeper'; // { level, best: { beginner: 秒 } }

let sweeperInstance = null;

function readSweeper() {
    try {
        const saved = JSON.parse(localStorage.getItem(SWEEPER_KEY)) || {};
        return { level: SWEEPER_LEVELS[saved.level] ? saved.level : 'beginner', best: saved.best || {} };
    } catch (error) {
        return { level: 'beginner', best: {} };
    }
}

function saveSweeper(data) {
    try { localStorage.setItem(SWEEPER_KEY, JSON.stringify(data)); } catch (error) { /* 只在本次生效 */ }
}

function bunnysweeperwin() {
    if (sweeperInstance && sweeperInstance.isConnected) {
        focusWindow(sweeperInstance);
        return;
    }
    const win = createWindow('sweeperwin', 240, 330, 'Bunnysweeper', icon16('bunnysweeper'), { resizable: false });
    sweeperInstance = win;
    const content = win.querySelector('.wincontent');
    content.classList.add('app-wincontent', 'sweeper-wincontent');
    // 大小由棋盘决定
    content.style.width = 'auto';
    content.style.height = 'auto';

    const record = readSweeper();
    const touch = window.matchMedia('(pointer: coarse)').matches;
    let level;
    let cells;      // { bunny, open, carrot, near, button }
    let state;      // ready / playing / won / lost
    let left;       // 还没挖开的安全格
    let carrots;
    let seconds = 0;
    let clock = null;
    let focusAt = 0;

    // ---------- 界面 ----------
    const menubar = createMenuBar([
        { label: '&Game', items: function () {
            return [
                { label: '&New', shortcut: 'F2', action: start },
                '-'
            ].concat(Object.keys(SWEEPER_LEVELS).map(function (id) {
                return { label: SWEEPER_LEVELS[id].label, checked: record.level === id, radio: true, action: function () { setLevel(id); } };
            }), [
                '-',
                { label: 'Best &Times...', action: bestTimes },
                '-',
                { label: 'E&xit', action: function () { closeWindow(win); } }
            ]);
        } },
        { label: '&Help', items: function () {
            return [
                { label: '&How to Play', action: function () {
                    messageBox({ title: 'Bunnysweeper', icon: 'info', message: 'Bunnies are asleep under some of the squares. A number tells how many of its neighbours hide one. Dig up everything else without waking them, and plant a carrot where you think one sleeps.' });
                } },
                { label: '&About Bunnysweeper', action: function () {
                    aboutDialog('sweeperabout', 'Bunnysweeper', icon32('bunnysweeper'), ['No bunnies are harmed. They are only annoyed.']);
                } }
            ];
        } }
    ]);

    const panel = createEl('div', 'sweeper-panel');
    const counter = createEl('canvas', 'sweeper-led');
    const timer = createEl('canvas', 'sweeper-led');
    const face = createEl('button', 'sweeper-face');
    face.type = 'button';
    face.title = 'New game';
    face.setAttribute('aria-label', 'New game');
    face.appendChild(createEl('span', 'sweeper-face-sprite'));
    face.addEventListener('click', start);
    const head = createEl('div', 'sweeper-head');
    head.append(counter, face, timer);
    const scroller = createEl('div', 'sweeper-scroller');
    const board = createEl('div', 'sweeper-board');
    board.setAttribute('role', 'group');
    board.setAttribute('aria-label', 'Bunnysweeper');
    scroller.appendChild(board);
    panel.append(head, scroller);

    const status = createEl('div', 'statusbar');
    const statusMain = createEl('span', 'status-main');
    status.appendChild(statusMain);
    content.append(menubar, panel, status);

    function setFace(name) {
        face.dataset.face = name;
    }

    // ---------- 开局 ----------
    function setLevel(id) {
        record.level = id;
        saveSweeper(record);
        start();
        keepOnScreen(win);
    }

    function start() {
        level = SWEEPER_LEVELS[record.level];
        clearInterval(clock);
        seconds = 0;
        carrots = 0;
        focusAt = 0;
        state = 'ready';
        left = level.columns * level.rows - level.bunnies;
        board.className = 'sweeper-board';
        board.style.gridTemplateColumns = 'repeat(' + level.columns + ', var(--sweeper-cell))';
        cells = [];
        const buttons = document.createDocumentFragment();
        for (let i = 0; i < level.columns * level.rows; i++) {
            const button = createEl('button', 'sweeper-cell');
            button.type = 'button';
            button.dataset.index = i;
            button.tabIndex = i === 0 ? 0 : -1;
            cells.push({ bunny: false, open: false, carrot: false, near: 0, button: button });
            describe(i);
            buttons.appendChild(button);
        }
        board.replaceChildren(buttons);
        setFace('idle');
        statusMain.textContent = touch ? 'Tap to dig, hold to plant a carrot' : 'Click to dig, right-click for a carrot';
        drawLed(counter, level.bunnies);
        drawLed(timer, 0);
    }

    function neighbours(i) {
        const x = i % level.columns;
        const y = Math.floor(i / level.columns);
        const list = [];
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const nx = x + dx;
                const ny = y + dy;
                if ((dx || dy) && nx >= 0 && ny >= 0 && nx < level.columns && ny < level.rows) list.push(ny * level.columns + nx);
            }
        }
        return list;
    }

    // 第一下之后才放兔子，避开点的那格和周围一圈
    function hideBunnies(first) {
        const safe = neighbours(first).concat(first);
        const spots = cells.map(function (cell, i) { return i; }).filter(function (i) { return safe.indexOf(i) === -1; });
        for (let n = 0; n < level.bunnies; n++) {
            const pick = n + Math.floor(Math.random() * (spots.length - n));
            const at = spots[pick];
            spots[pick] = spots[n];
            cells[at].bunny = true;
            neighbours(at).forEach(function (k) { cells[k].near++; });
        }
        state = 'playing';
        const started = Date.now();
        clock = setInterval(function () {
            if (!win.isConnected) { clearInterval(clock); return; }
            seconds = Math.min(999, Math.floor((Date.now() - started) / 1000));
            drawLed(timer, seconds);
        }, 200);
    }

    // ---------- 操作 ----------
    function over() {
        return state === 'won' || state === 'lost';
    }

    function dig(i) {
        if (over()) return;
        const cell = cells[i];
        if (cell.carrot) return;
        if (cell.open) { digAround(i); return; }
        if (state === 'ready') hideBunnies(i);
        if (cell.bunny) { wake([i]); return; }
        open(i);
        if (left === 0) victory();
    }

    // 旁边的胡萝卜和数字一样多：挖开其余的
    function digAround(i) {
        const around = neighbours(i);
        const planted = around.filter(function (k) { return cells[k].carrot; }).length;
        if (!cells[i].near || planted !== cells[i].near) return;
        const rest = around.filter(function (k) { return !cells[k].carrot && !cells[k].open; });
        const hit = rest.filter(function (k) { return cells[k].bunny; });
        if (hit.length) { wake(hit); return; }
        rest.forEach(open);
        if (left === 0) victory();
    }

    function open(first) {
        const queue = [first];
        while (queue.length) {
            const i = queue.pop();
            const cell = cells[i];
            if (cell.open || cell.carrot) continue;
            cell.open = true;
            left--;
            cell.button.classList.add('open');
            if (cell.near) {
                cell.button.textContent = cell.near;
                cell.button.dataset.near = cell.near;
            } else {
                neighbours(i).forEach(function (k) { if (!cells[k].open) queue.push(k); });
            }
            describe(i);
        }
    }

    function plant(i) {
        const cell = cells[i];
        if (over() || cell.open) return;
        cell.carrot = !cell.carrot;
        carrots += cell.carrot ? 1 : -1;
        cell.button.classList.toggle('carrot', cell.carrot);
        describe(i);
        drawLed(counter, level.bunnies - carrots);
    }

    // 踩到了：从那一格开始，由近到远一只只跳起来
    function wake(hit) {
        state = 'lost';
        clearInterval(clock);
        setFace('lose');
        board.classList.add('over');
        const x = hit[0] % level.columns;
        const y = Math.floor(hit[0] / level.columns);
        cells.forEach(function (cell, i) {
            if (cell.bunny && !cell.carrot) {
                const far = Math.hypot(i % level.columns - x, Math.floor(i / level.columns) - y);
                cell.button.style.setProperty('--wake', Math.round(far * 45) + 'ms');
                cell.button.classList.add('open', 'awake');
            } else if (!cell.bunny && cell.carrot) {
                cell.button.classList.add('wrong');
            }
            if (hit.indexOf(i) !== -1) cell.button.classList.add('hit');
            describe(i);
        });
        statusMain.textContent = 'You woke everyone up.';
        if (typeof playSound === 'function') playSound('exclamation');
    }

    function victory() {
        state = 'won';
        clearInterval(clock);
        setFace('win');
        board.classList.add('over');
        cells.forEach(function (cell, i) {
            if (!cell.bunny) return;
            cell.carrot = true;
            cell.button.classList.add('carrot');
            describe(i);
        });
        drawLed(counter, 0);
        const best = record.best[record.level];
        const time = Math.max(1, seconds);
        const isBest = !best || time < best;
        if (isBest) {
            record.best[record.level] = time;
            saveSweeper(record);
        }
        statusMain.textContent = isBest ? 'New best time: ' + time + ' s. Shh.' : 'Everyone is still asleep. Shh.';
        if (typeof playSound === 'function') playSound('asterisk');
        cheerBunny(t('Nobody woke up. Well dug!'));
    }

    function bestTimes() {
        messageBox({
            title: 'Best Times', icon: 'info',
            message: Object.keys(SWEEPER_LEVELS).map(function (id) {
                return t(SWEEPER_LEVELS[id].name) + ': ' + (record.best[id] ? record.best[id] + ' s' : '-');
            }).join('\n')
        });
    }

    // 读屏软件听到的内容
    function describe(i) {
        const cell = cells[i];
        const what = state === 'lost' && cell.bunny && !cell.carrot ? 'bunny' : cell.carrot ? 'carrot' : !cell.open ? 'covered' : cell.near ? String(cell.near) : 'empty';
        cell.button.setAttribute('aria-label', (Math.floor(i / level.columns) + 1) + ', ' + (i % level.columns + 1) + ': ' + t(what));
    }

    // ---------- 输入 ----------
    function indexOf(event) {
        const button = event.target.closest('.sweeper-cell');
        return button ? Number(button.dataset.index) : -1;
    }

    let holdTimer = null;
    let held = false;       // 这次按住已经当作插胡萝卜了，松手时的点击不算
    let byTouch = false;
    let from = null;

    board.addEventListener('pointerdown', function (event) {
        const i = indexOf(event);
        if (i === -1 || over()) return;
        byTouch = event.pointerType === 'touch';
        held = false;
        if (event.button === 0) setFace('worried');
        clearTimeout(holdTimer);
        if (!byTouch) return;
        from = { x: event.clientX, y: event.clientY };
        holdTimer = setTimeout(function () {
            held = true;
            plant(i);
            if (navigator.vibrate) navigator.vibrate(15);
        }, 350);
    });
    board.addEventListener('pointermove', function (event) {
        // 手指划动是在滚动棋盘
        if (byTouch && from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > 8) clearTimeout(holdTimer);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (type) {
        board.addEventListener(type, function () {
            clearTimeout(holdTimer);
            if (!over()) setFace('idle');
        });
    });
    board.addEventListener('click', function (event) {
        const i = indexOf(event);
        if (i === -1) return;
        if (held) { held = false; return; }
        moveFocus(i, false);
        dig(i);
    });
    board.addEventListener('contextmenu', function (event) {
        event.preventDefault();
        event.stopPropagation();
        const i = indexOf(event);
        if (i !== -1 && !byTouch) plant(i); // 触屏的长按上面已经处理过
    });

    function moveFocus(i, focus) {
        cells[focusAt].button.tabIndex = -1;
        focusAt = i;
        cells[i].button.tabIndex = 0;
        if (focus) cells[i].button.focus();
    }

    board.addEventListener('keydown', function (event) {
        const i = indexOf(event);
        if (i === -1) return;
        const x = i % level.columns;
        const step = { ArrowLeft: x > 0 ? -1 : 0, ArrowRight: x < level.columns - 1 ? 1 : 0, ArrowUp: -level.columns, ArrowDown: level.columns }[event.key];
        if (step !== undefined) {
            event.preventDefault();
            if (cells[i + step]) moveFocus(i + step, true);
        } else if (event.key.toLowerCase() === 'f' && !event.ctrlKey && !event.metaKey) {
            event.preventDefault();
            plant(i);
        }
    });
    win.addEventListener('keydown', function (event) {
        if (event.key === 'F2') { event.preventDefault(); start(); }
    });

    start();
    openWindow(win);
    centerOnScreen(win);
}

// 三位红色数码管，1:1 画在 canvas 上；负数显示 -1
function drawLed(canvas, value) {
    const LIT = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
    const text = value < 0 ? '-' + String(Math.min(99, -value)).padStart(2, '0') : String(Math.min(999, value)).padStart(3, '0');
    if (canvas.dataset.value === text) return;
    canvas.dataset.value = text;
    canvas.width = 41;
    canvas.height = 23;
    const ctx = canvas.getContext('2d');
    const style = getComputedStyle(document.documentElement);
    const on = style.getPropertyValue('--LedOn').trim();
    const off = style.getPropertyValue('--LedOff').trim();
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 41, 23);
    Array.from(text).forEach(function (digit, k) {
        const x = 2 + k * 13;
        const lit = digit === '-' ? 'g' : LIT[Number(digit)];
        const across = function (name, y, inset) {
            ctx.fillStyle = lit.indexOf(name) === -1 ? off : on;
            for (let n = 0; n < 2; n++) {
                const cut = inset === 'top' ? n : inset === 'bottom' ? 1 - n : 0;
                ctx.fillRect(x + 2 + cut, y + n, 7 - cut * 2, 1);
            }
        };
        const down = function (name, px, y, right) {
            ctx.fillStyle = lit.indexOf(name) === -1 ? off : on;
            for (let n = 0; n < 2; n++) {
                const cut = right ? 1 - n : n;
                ctx.fillRect(px + n, y + cut, 1, 8 - cut * 2);
            }
        };
        across('a', 1, 'top');
        across('g', 11, 'middle');
        across('d', 20, 'bottom');
        down('f', x, 2, false);
        down('b', x + 9, 2, true);
        down('e', x, 13, false);
        down('c', x + 9, 13, true);
    });
}
