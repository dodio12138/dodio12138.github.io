// 屏幕保护程序：桌面闲置一段时间后全屏播放，动一下鼠标或按任意键就退出。
// 在 Display Properties → Screen Saver 里选择和设置等待时间（存在访客的浏览器里）；手机上不启用。
// - Flying Bunnies：Godzilla 和作品图标从星空深处飞出来（像素图按整数倍放大，不做平滑）
// - Disk Defragmenter：和碎片整理程序同一套方块（defrag.js），兔子也会来捣乱
// - Project Slideshow：作品封面在屏幕上弹来弹去，每撞一次墙换一个作品
// 对外：SCREENSAVERS、readScreenSaver()、saveScreenSaver(config)、startScreenSaver(name)、runScreenSaver(name, canvas)

const SCREENSAVERS = [
    { id: 'none', name: '(None)' },
    { id: 'bunnies', name: 'Flying Bunnies' },
    { id: 'defrag', name: 'Disk Defragmenter' },
    { id: 'slideshow', name: 'Project Slideshow' }
];
const SCREENSAVER_KEY = 'levy95-screensaver';
const SCREENSAVER_DEFAULT = { id: 'bunnies', wait: 5 };

function readScreenSaver() {
    try {
        const saved = JSON.parse(localStorage.getItem(SCREENSAVER_KEY) || 'null');
        if (saved && SCREENSAVERS.some(function (s) { return s.id === saved.id; })) {
            return { id: saved.id, wait: Math.min(60, Math.max(1, Number(saved.wait) || SCREENSAVER_DEFAULT.wait)) };
        }
    } catch (error) { /* 用默认值 */ }
    return Object.assign({}, SCREENSAVER_DEFAULT);
}

function saveScreenSaver(config) {
    try { localStorage.setItem(SCREENSAVER_KEY, JSON.stringify(config)); } catch (error) { /* 只在本次生效 */ }
}

function loadSprite(src) {
    const img = new Image();
    img.src = src;
    return img;
}

// 在 canvas 上播放某个屏保，返回停止函数。全屏和 Display Properties 里的小预览共用。
function runScreenSaver(id, canvas) {
    const ctx = canvas.getContext('2d');
    let frame = 0;
    let stopped = false;
    let w = 0;
    let h = 0;

    function resize() {
        const rect = canvas.getBoundingClientRect();
        const nw = Math.max(1, Math.round(rect.width));
        const nh = Math.max(1, Math.round(rect.height));
        if (nw !== w || nh !== h) {
            w = canvas.width = nw;
            h = canvas.height = nh;
        }
        ctx.imageSmoothingEnabled = false;
    }

    // 预览窗口很小，动画按屏幕大小缩放
    function unit() {
        return Math.max(0.15, Math.min(1, Math.min(w, h) / 600));
    }

    let draw = function () {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, w, h);
    };

    if (id === 'bunnies') {
        const bunny = loadSprite(asset('img/desk-bunny.png'));
        const icons = ['naiwa-tarot', 'levyflight', 'folder-games', 'console', 'itch', 'github', 'bilibili'].map(function (name) {
            return loadSprite(icon32(name));
        });
        const stars = [];
        const flyers = [];
        const spawn = function (item, far) {
            item.x = (Math.random() - 0.5) * 2;
            item.y = (Math.random() - 0.5) * 2;
            item.z = far ? 1 : Math.random();
            return item;
        };
        for (let i = 0; i < 140; i++) stars.push(spawn({}, false));
        for (let i = 0; i < 18; i++) flyers.push(spawn({ sprite: i % 3 === 0 ? -1 : i % icons.length }, false));

        draw = function () {
            ctx.fillStyle = '#000';
            ctx.fillRect(0, 0, w, h);
            const cx = w / 2;
            const cy = h / 2;
            const speed = 0.004;
            ctx.fillStyle = '#fff';
            stars.forEach(function (star) {
                star.z -= speed * 1.5;
                if (star.z <= 0.02) spawn(star, true);
                const sx = cx + (star.x / star.z) * cx * 0.5;
                const sy = cy + (star.y / star.z) * cy * 0.5;
                const size = star.z < 0.3 ? 2 : 1;
                ctx.fillRect(Math.round(sx), Math.round(sy), size, size);
            });
            // 远的先画，近的盖在上面
            flyers.sort(function (a, b) { return b.z - a.z; });
            flyers.forEach(function (flyer) {
                flyer.z -= speed;
                if (flyer.z <= 0.05) spawn(flyer, true);
                const sx = cx + (flyer.x / flyer.z) * cx * 0.5;
                const sy = cy + (flyer.y / flyer.z) * cy * 0.5;
                // 整数倍放大，像素保持方正；太远的不画
                const scale = Math.floor((0.7 / flyer.z) * unit() * 2) / 2;
                if (scale < 0.5) return;
                if (flyer.sprite === -1) {
                    if (!bunny.complete || !bunny.naturalWidth) return;
                    const bw = 80 * scale * 0.5;
                    const bh = 94 * scale * 0.5;
                    ctx.drawImage(bunny, 0, 0, 80, 94, Math.round(sx - bw / 2), Math.round(sy - bh / 2), Math.round(bw), Math.round(bh));
                } else {
                    const icon = icons[flyer.sprite];
                    if (!icon.complete || !icon.naturalWidth) return;
                    const size = Math.round(32 * scale);
                    ctx.drawImage(icon, Math.round(sx - size / 2), Math.round(sy - size / 2), size, size);
                }
            });
        };
    } else if (id === 'defrag') {
        let catalog = null;
        let run = null;
        let area = '';
        let rest = 0;
        loadCatalog().then(function (data) { catalog = data; }).catch(function () {});
        draw = function () {
            ctx.fillStyle = '#000';
            ctx.fillRect(0, 0, w, h);
            if (!catalog) return;
            const cell = Math.max(5, Math.round(18 * unit()));
            const foot = Math.round(28 * unit());
            const columns = Math.floor((w - cell) / cell);
            const rows = Math.floor((h - foot - cell) / cell);
            if (columns < 1 || rows < 1) return;
            // 尺寸变了，或整理完歇了几秒：重新弄乱
            if (!run || area !== columns + 'x' + rows || rest > 150) {
                run = createDefrag(catalog, columns * rows);
                area = columns + 'x' + rows;
                rest = 0;
            }
            if (run.done()) rest++;
            for (let i = 0; i < Math.ceil(columns * rows / 1500); i++) run.step();
            const left = Math.floor((w - columns * cell) / 2);
            run.draw(ctx, left, Math.floor(cell / 2), columns, cell, Math.max(1, Math.round(2 * unit())));
            ctx.fillStyle = '#c0c0c0';
            ctx.font = Math.max(9, Math.round(14 * unit())) + 'px W95FA, "Fusion Pixel ZH", sans-serif';
            ctx.textBaseline = 'middle';
            ctx.fillText(run.message(), left, h - foot / 2, w - left * 2);
        };
    } else if (id === 'slideshow') {
        let slides = [];
        let index = 0;
        let image = null;
        const card = { x: 40, y: 40, vx: 1.6, vy: 1.2 };
        loadCatalog().then(function (catalog) {
            slides = catalog.projects.filter(function (p) { return p.cover; });
            slides.sort(function () { return Math.random() - 0.5; });
            show(0);
        }).catch(function () {});
        const show = function (i) {
            if (!slides.length) return;
            index = (i + slides.length) % slides.length;
            image = loadSprite(slides[index].cover);
        };
        draw = function () {
            ctx.fillStyle = '#000';
            ctx.fillRect(0, 0, w, h);
            if (!slides.length) return;
            const k = unit();
            const cw = Math.round(240 * k);
            const ch = Math.round(180 * k);
            const label = Math.round(24 * k);
            card.x += card.vx * k;
            card.y += card.vy * k;
            let bounced = false;
            if (card.x < 0 || card.x + cw > w) { card.vx = -card.vx; card.x = Math.max(0, Math.min(w - cw, card.x)); bounced = true; }
            if (card.y < 0 || card.y + ch + label > h) { card.vy = -card.vy; card.y = Math.max(0, Math.min(h - ch - label, card.y)); bounced = true; }
            if (bounced) show(index + 1);
            const x = Math.round(card.x);
            const y = Math.round(card.y);
            // Win98 风格的凸起边框
            ctx.fillStyle = '#c0c0c0';
            ctx.fillRect(x - 3, y - 3, cw + 6, ch + label + 6);
            ctx.fillStyle = '#fff';
            ctx.fillRect(x - 3, y - 3, cw + 6, 1);
            ctx.fillRect(x - 3, y - 3, 1, ch + label + 6);
            ctx.fillStyle = '#000';
            ctx.fillRect(x - 3, y + ch + label + 2, cw + 6, 1);
            ctx.fillRect(x + cw + 2, y - 3, 1, ch + label + 6);
            if (image && image.complete && image.naturalWidth) {
                ctx.imageSmoothingEnabled = true;
                ctx.drawImage(image, x, y, cw, ch);
                ctx.imageSmoothingEnabled = false;
            }
            ctx.fillStyle = '#000';
            ctx.font = Math.max(9, Math.round(14 * k)) + 'px W95FA, "Fusion Pixel ZH", sans-serif';
            ctx.textBaseline = 'middle';
            ctx.fillText(slides[index].name, x + 4, y + ch + label / 2, cw - 8);
        };
    }

    function loop() {
        if (stopped) return;
        resize();
        // 60Hz 屏幕上隔帧画一次，动作慢一点，也省电
        if (frame++ % 2 === 0) draw();
        requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);

    return function stop() { stopped = true; };
}

let screenSaverStop = null;

function startScreenSaver(id) {
    if (screenSaverStop || id === 'none') return;
    const overlay = createEl('div', 'screensaver');
    const canvas = createEl('canvas', 'screensaver-canvas');
    canvas.setAttribute('aria-hidden', 'true');
    overlay.appendChild(canvas);
    document.body.appendChild(overlay);
    const stopDrawing = runScreenSaver(id, canvas);
    const started = Date.now();
    let lastMove = null;

    function end() {
        stopDrawing();
        overlay.remove();
        screenSaverStop = null;
        ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart'].forEach(function (type) {
            document.removeEventListener(type, onInput, true);
        });
    }
    // 刚启动时的一点抖动不算；鼠标要真的移动几个像素才退出
    function onInput(event) {
        if (Date.now() - started < 500) return;
        if (event.type === 'mousemove') {
            if (!lastMove) { lastMove = { x: event.clientX, y: event.clientY }; return; }
            if (Math.abs(event.clientX - lastMove.x) + Math.abs(event.clientY - lastMove.y) < 6) return;
        }
        if (event.type === 'keydown' || event.type === 'mousedown') {
            event.preventDefault();
            event.stopPropagation();
        }
        end();
    }
    ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart'].forEach(function (type) {
        document.addEventListener(type, onInput, true);
    });
    screenSaverStop = end;
}

// 闲置计时：任何输入都重新计时；正在看框架里的视频或网页时（焦点在 iframe 里）不启动
(function () {
    if (isMobile) return;
    let timer = null;
    function reset() {
        clearTimeout(timer);
        const config = readScreenSaver();
        if (config.id === 'none') return;
        timer = setTimeout(function () {
            if (document.hidden || (document.activeElement && document.activeElement.tagName === 'IFRAME')) {
                reset();
                return;
            }
            startScreenSaver(config.id);
        }, config.wait * 60 * 1000);
    }
    ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart'].forEach(function (type) {
        document.addEventListener(type, function () { if (!screenSaverStop) reset(); }, { passive: true });
    });
    document.addEventListener('screensaverchange', reset);
    reset();
})();
