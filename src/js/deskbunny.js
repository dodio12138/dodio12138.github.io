// 桌面宠物：右下角从任务栏后探出半个身子的像素兔子（Godzilla，原型是一只狮子兔）。
// 悬停：竖耳朵探头、说话、冒爱心；点击：缩一下再弹出来；右键：Win98 菜单。
// 精灵图 res/img/desk-bunny.png 由她的照片生成：6 帧 × 80px，按 1:1 显示；帧由 data-frame 切换（样式见 index.css）。

// 让桌面上的兔子吃掉一样东西：图片从 (x, y) 飞到她嘴边，被一点点吃进去，再说一句 text。
// 返回 Promise<boolean>：没有演（兔子不在或访客要求减少动画）时为 false，由调用方另行提示。
let feedBunny = function () { return Promise.resolve(false); };

// 让她高兴一下并说一句 text（扫雷赢了、碎片整理完了）
let cheerBunny = function () {};

// 让她问一句，气泡里带按钮：{ text, answers: [{ label, reply, frame, action }], extra: 元素 }
// 她被窗口挡住、正忙或已经在问时返回 false，什么也不发生
let askBunny = function () { return false; };

// 让她播报一条，点气泡执行 action：{ lead: 开场白, title: 标题, action }
// 她或气泡被窗口挡住、正忙时返回 false，什么也不发生
let tellBunny = function () { return false; };

(function () {
    const desk = document.getElementById('DeskBackground');
    if (!desk) return;

    const LINES = [
        "Hi, I'm Godzilla!",
        '今天也毛茸茸的',
        '粉粉的小鼻子',
        'Got any grass?',
        '我爱吃草草',
        'Ears up. Listening.'
    ];

    const pet = createEl('button', 'desk-bunny');
    pet.type = 'button';
    pet.setAttribute('aria-label', 'Godzilla the bunny');
    const sprite = createEl('span', 'desk-bunny-sprite');
    const balloon = createEl('span', 'desk-bunny-balloon');
    balloon.hidden = true;
    pet.append(balloon, sprite);
    desk.appendChild(pet);

    let hovered = false;
    let busy = false;          // 点击动画进行中，空闲小动作和悬停都先让路
    let idleTimer = null;
    let balloonTimer = null;
    let lastLine = -1;
    let news = null;           // 正在播报的气泡

    function show(frame) {
        sprite.dataset.frame = frame;
    }

    function rest() {
        show(hovered ? 'alert' : 'idle');
    }

    // 按顺序播放 [帧, 毫秒] 列表，结束后回到静止帧
    function play(steps, done) {
        let i = 0;
        (function next() {
            if (i >= steps.length) {
                if (done) done(); else rest();
                return;
            }
            show(steps[i][0]);
            setTimeout(next, steps[i][1]);
            i++;
        })();
    }

    function say(text, duration) {
        // 播报时悬停不插话；有正事要说（点击、吃信）就把播报收起来
        if (news && !text) return;
        endNews();
        if (!text) {
            let n;
            do { n = Math.floor(Math.random() * LINES.length); } while (n === lastLine && LINES.length > 1);
            lastLine = n;
            text = LINES[n];
        }
        balloon.textContent = text;
        balloon.hidden = false;
        clearTimeout(balloonTimer);
        balloonTimer = setTimeout(function () { balloon.hidden = true; }, duration || 2600);
    }

    function heart(delay) {
        setTimeout(function () {
            const img = createEl('img', 'desk-bunny-heart');
            img.src = asset('img/desk-bunny-heart.png');
            img.alt = '';
            // 横向位置随机，落在头顶附近（动态位置，允许内联）
            img.style.left = (24 + Math.floor(Math.random() * 32)) + 'px';
            img.addEventListener('animationend', function () { img.remove(); });
            pet.appendChild(img);
        }, delay || 0);
    }

    // 空闲时偶尔眨眼、动鼻子、抖耳朵
    function scheduleIdle() {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(function () {
            if (!busy) {
                const roll = Math.random();
                if (roll < 0.45) {
                    play([['blink', 140]]);
                } else if (roll < 0.8) {
                    play([['nose', 120], [hovered ? 'alert' : 'idle', 120], ['nose', 120]]);
                } else if (!hovered) {
                    play([['twitch', 180], ['idle', 120], ['twitch', 180]]);
                }
            }
            scheduleIdle();
        }, 2200 + Math.random() * 3800);
    }

    function cheer(text) {
        if (busy) return;
        busy = true;
        play([['duck', 160], ['happy', 900]], function () {
            busy = false;
            rest();
        });
        setTimeout(function () {
            say(text || '我爱吃草草');
            heart(0); heart(180); heart(360);
        }, 160);
    }

    cheerBunny = cheer;

    // ---------- 播报（bunnynews.js） ----------
    const NEWS_TIME = 9000;
    let newsTimer = null;

    function endNews() {
        if (!news) return;
        clearTimeout(newsTimer);
        news.remove();
        news = null;
    }

    tellBunny = function (options) {
        if (busy || news || question || !balloon.hidden || !visible()) return false;
        news = createEl('div', 'desk-bunny-balloon desk-bunny-news');
        news.setAttribute('role', 'status');
        const button = createEl('button', 'desk-bunny-news-link');
        button.type = 'button';
        button.append(createEl('span', '', options.lead), createEl('span', 'desk-bunny-news-title', options.title));
        button.addEventListener('click', function () {
            endNews();
            options.action();
        });
        news.appendChild(button);
        // 放在桌面上而不是最上层：窗口开着时不会盖住窗口
        desk.appendChild(news);
        const r = news.getBoundingClientRect();
        if (!news.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) {
            endNews();
            return false;
        }
        // 指着气泡读的时候不收
        news.addEventListener('mouseenter', function () { clearTimeout(newsTimer); });
        news.addEventListener('mouseleave', function () { newsTimer = setTimeout(endNews, 2000); });
        newsTimer = setTimeout(endNews, NEWS_TIME);
        play([['twitch', 180], ['idle', 120], ['twitch', 180], ['alert', 1200]]);
        return true;
    };

    // ---------- 提问（bunnyhelper.js） ----------
    const ASK_TIME = 25000;    // 没人理就自己收起来
    let question = null;
    let askTimer = null;

    function endQuestion() {
        if (!question) return;
        clearTimeout(askTimer);
        question.remove();
        question = null;
        busy = false;
        rest();
    }

    function visible() {
        const r = pet.getBoundingClientRect();
        return r.width > 0 && pet.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    }

    askBunny = function (options) {
        if (busy || question || !visible()) return false;
        busy = true;           // 问话时不插别的话
        endNews();
        balloon.hidden = true;
        show('alert');
        question = createEl('div', 'desk-bunny-balloon desk-bunny-question');
        question.setAttribute('role', 'status');
        const answers = createEl('div', 'desk-bunny-answers');
        options.answers.forEach(function (item) {
            const button = createEl('button', 'btn', item.label);
            button.type = 'button';
            button.addEventListener('click', function () {
                if (options.onanswer) options.onanswer();
                endQuestion();
                say(item.reply, 3600);
                busy = true;
                play([[item.frame, 1400]], function () { busy = false; rest(); });
            });
            answers.appendChild(button);
        });
        question.append(createEl('p', '', options.text), answers);
        if (options.extra) question.appendChild(options.extra);
        // 回答时不抢正在写的输入框的焦点
        question.addEventListener('mousedown', function (event) {
            if (!event.target.closest('.checkbox')) event.preventDefault();
        });
        document.body.appendChild(question);
        askTimer = setTimeout(endQuestion, ASK_TIME);
        return true;
    };

    // 嘴在精灵图里的位置（像素）
    const MOUTH = { x: 45, y: 50 };

    feedBunny = function (src, x, y, text) {
        const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (calm || !document.body.animate || !pet.offsetWidth) return Promise.resolve(false);
        endQuestion();
        endNews();
        busy = true;
        show('alert');
        const food = createEl('img', 'desk-bunny-food');
        food.src = src;
        food.alt = '';
        document.body.appendChild(food);

        function mouth() {
            const r = pet.getBoundingClientRect();
            return { x: r.left + MOUTH.x, y: r.top + MOUTH.y };
        }

        // 飞：沿抛物线从窗口飞到嘴的正上方，起落都放慢
        const FLY = 1100;
        const EAT = 1300;
        const SIZE = 32;
        let start = null;
        let crumbs = 0;
        return new Promise(function (resolve) {
            requestAnimationFrame(function frame(now) {
                if (start === null) start = now;
                const time = now - start;
                const m = mouth();
                const end = { x: m.x - SIZE / 2, y: m.y - SIZE + 4 };
                if (time < FLY) {
                    const p = time / FLY;
                    const s = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
                    const from = { x: x - SIZE / 2, y: y - SIZE / 2 };
                    const top = Math.max(8, Math.min(from.y, end.y) - 130);
                    const left = 1 - s;
                    food.style.transform = 'translate('
                        + (left * left * from.x + 2 * left * s * (from.x + end.x) / 2 + s * s * end.x) + 'px,'
                        + (left * left * from.y + 2 * left * s * top + s * s * end.y) + 'px)';
                } else if (time < FLY + EAT) {
                    // 吃：信匀速往下送，低于嘴的部分裁掉；鼻子一动一动，掉点纸屑
                    const p = (time - FLY) / EAT;
                    const down = p * SIZE;
                    show(Math.floor((time - FLY) / 110) % 2 ? 'nose' : 'idle');
                    food.style.transform = 'translate(' + (end.x + Math.sin(time / 45) * 1.2) + 'px,' + (end.y + down) + 'px)';
                    food.style.clipPath = 'inset(0 0 ' + down + 'px 0)';
                    if (p * 9 > crumbs) { crumbs++; crumb(m); }
                } else {
                    food.remove();
                    play([['happy', 1400]], function () { busy = false; rest(); });
                    say(text, 5000);
                    heart(0); heart(180); heart(360);
                    resolve(true);
                    return;
                }
                requestAnimationFrame(frame);
            });
        });
    };

    function crumb(m) {
        const el = createEl('span', 'desk-bunny-crumb');
        el.style.left = m.x + 'px';
        el.style.top = m.y + 'px';
        document.body.appendChild(el);
        const side = (Math.random() - 0.5) * 44;
        el.animate([
            { transform: 'translate(0, 0)', opacity: 1 },
            { transform: 'translate(' + side * 0.6 + 'px, -8px)', opacity: 1, offset: 0.35 },
            { transform: 'translate(' + side + 'px, 34px)', opacity: 0 }
        ], { duration: 620, easing: 'ease-in' }).onfinish = function () { el.remove(); };
    }

    pet.addEventListener('mouseenter', function () {
        hovered = true;
        if (busy) return;
        show('alert');
        say();
        heart(120);
    });

    pet.addEventListener('mouseleave', function () {
        hovered = false;
        if (!busy) show('idle');
    });

    pet.addEventListener('click', function () { cheer(); });

    pet.addEventListener('contextmenu', function (event) {
        event.preventDefault();
        event.stopPropagation();
        openPopupMenu([
            { label: '&Pet', bold: true, action: function () { cheer('Purr... wait, rabbits don\'t purr.'); } },
            { label: '&Feed Grass', action: function () { cheer('Nom nom nom'); } },
            '-',
            { label: '&Writing Tips', checked: bunnyTipsOn(), action: function () { setBunnyTips(!bunnyTipsOn()); } },
            { label: '&Blog News', checked: bunnyNewsOn(), action: function () { setBunnyNews(!bunnyNewsOn()); if (!bunnyNewsOn()) endNews(); } },
            { label: '&About Godzilla', action: function () { openUrl(new URL('src/page/Godzilla.html', location.href).href); } }
        ], event.clientX, event.clientY);
    });

    show('idle');
    scheduleIdle();
})();
