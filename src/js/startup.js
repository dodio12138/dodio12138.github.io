// 开机画面和系统声音。
// - 开机画面：每次打开浏览器标签页时显示一次（sessionStorage），约 2 秒；点击或按任意键跳过；减少动态效果时缩短
// - 系统声音：默认关闭，在 Start → Settings → Sounds 里打开（存在访客的浏览器里）。
//   声音全部用 Web Audio 现场合成（原创的小旋律），不加载音频文件。
//   浏览器要求先有一次点击或按键才能发声，所以开机音乐在访客第一次操作时播放。
// 对外：playSound(name)、soundsEnabled()、soundsProperties()

const SOUNDS_KEY = 'levy95-sounds';

function soundsEnabled() {
    try { return localStorage.getItem(SOUNDS_KEY) === 'on'; } catch (error) { return false; }
}

function setSoundsEnabled(on) {
    try { localStorage.setItem(SOUNDS_KEY, on ? 'on' : 'off'); } catch (error) { /* 只在本次生效 */ }
}

// 每个声音是一串音符：[频率 Hz, 开始秒, 长度秒, 音色, 音量]
const SOUND_EVENTS = {
    startup: { name: 'Start Levy95', notes: [
        [523.25, 0.00, 0.30, 'triangle', 0.25], [659.25, 0.12, 0.30, 'triangle', 0.25],
        [783.99, 0.24, 0.30, 'triangle', 0.25], [1046.5, 0.36, 0.90, 'triangle', 0.22],
        [392.00, 0.36, 0.90, 'sine', 0.18], [659.25, 0.36, 0.90, 'sine', 0.12]
    ] },
    asterisk: { name: 'Asterisk', notes: [[1318.5, 0, 0.60, 'sine', 0.25], [2637.0, 0, 0.30, 'sine', 0.05]] },
    exclamation: { name: 'Exclamation', notes: [[880.00, 0, 0.18, 'triangle', 0.3], [659.25, 0.14, 0.40, 'triangle', 0.3]] },
    shutdown: { name: 'Exit Levy95', notes: [
        [783.99, 0.00, 0.30, 'triangle', 0.22], [659.25, 0.16, 0.30, 'triangle', 0.22],
        [523.25, 0.32, 0.30, 'triangle', 0.22], [392.00, 0.48, 0.90, 'sine', 0.22]
    ] }
};

let audioContext = null;

// force：Sounds Properties 里的试听按钮，关着声音也播放
function playSound(name, force) {
    if (!force && !soundsEnabled()) return;
    const sound = SOUND_EVENTS[name];
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!sound || !AudioCtx) return;
    try {
        if (!audioContext) audioContext = new AudioCtx();
        if (audioContext.state === 'suspended') audioContext.resume();
        const now = audioContext.currentTime + 0.02;
        sound.notes.forEach(function (note) {
            const osc = audioContext.createOscillator();
            const gain = audioContext.createGain();
            osc.type = note[3];
            osc.frequency.value = note[0];
            const start = now + note[1];
            const end = start + note[2];
            // 快速起音、指数衰减，像小铃铛
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.exponentialRampToValueAtTime(note[4], start + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, end);
            osc.connect(gain).connect(audioContext.destination);
            osc.start(start);
            osc.stop(end + 0.05);
        });
    } catch (error) {
        // 浏览器不允许发声时静默
    }
}

// ---------- Sounds Properties（Start → Settings → Sounds） ----------

function soundsProperties() {
    const existing = document.getElementById('soundswin');
    if (existing) {
        focusWindow(existing);
        return;
    }
    let enabled = soundsEnabled();
    const win = createWindow('soundswin', 320, 300, 'Sounds Properties', icon16('speaker'), { resizable: false });
    const content = win.querySelector('.wincontent');
    content.classList.add('dialog-wincontent');

    const header = createEl('div', 'dialog-header');
    const img = createEl('img');
    img.src = icon32('speaker');
    img.alt = '';
    header.append(img, createEl('p', '', 'Levy95 can play a short sound when it starts, shows a message or shuts down. Sounds are off until you turn them on here.'));

    const toggle = createEl('label', 'checkbox');
    const box = createEl('input');
    box.type = 'checkbox';
    box.checked = enabled;
    box.addEventListener('change', function () { enabled = box.checked; });
    toggle.append(box, createEl('span', '', 'Play system sounds'));

    const label = createEl('p', 'dialog-label', 'Events:');
    const list = createEl('div', 'display-list sounds-list');
    Object.keys(SOUND_EVENTS).forEach(function (key) {
        const row = createEl('div', 'display-option sounds-option');
        const icon = createEl('img');
        icon.src = icon16('speaker');
        icon.alt = '';
        const test = createEl('button', 'btn sounds-test', '▶');
        test.type = 'button';
        test.title = 'Preview';
        test.addEventListener('click', function () { playSound(key, true); });
        row.append(icon, createEl('span', '', SOUND_EVENTS[key].name), test);
        list.appendChild(row);
    });

    const panel = createEl('div', 'dialog-panel');
    panel.append(header, toggle, label, list);

    const buttons = createEl('div', 'dialog-buttons');
    const ok = createEl('button', 'btn btn-default', 'OK');
    ok.type = 'button';
    const cancel = createEl('button', 'btn', 'Cancel');
    cancel.type = 'button';
    ok.addEventListener('click', function () {
        setSoundsEnabled(enabled);
        closeWindow(win);
    });
    cancel.addEventListener('click', function () { closeWindow(win); });
    buttons.append(ok, cancel);
    content.append(panel, buttons);
    openWindow(win);
}

DesktopActions.sounds = soundsProperties;

// ---------- 开机画面 ----------

(function () {
    const BOOTED_KEY = 'levy95-booted';
    let booted = false;
    try { booted = sessionStorage.getItem(BOOTED_KEY) === '1'; } catch (error) { booted = true; }

    // 开机音乐：本次会话里访客第一次点击或按键时播放（浏览器不允许没有操作就发声）
    function queueStartupSound() {
        if (!soundsEnabled()) return;
        const play = function () {
            document.removeEventListener('pointerdown', play, true);
            document.removeEventListener('keydown', play, true);
            playSound('startup');
        };
        document.addEventListener('pointerdown', play, true);
        document.addEventListener('keydown', play, true);
    }

    if (booted) return;
    try { sessionStorage.setItem(BOOTED_KEY, '1'); } catch (error) { /* 忽略 */ }
    queueStartupSound();

    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const screen = createEl('div', 'boot-screen');
    screen.setAttribute('role', 'presentation');
    const logo = createEl('div', 'boot-logo');
    const bunny = createEl('span', 'boot-bunny');
    const title = createEl('div', 'boot-title');
    title.append(createEl('b', '', 'Levy'), createEl('span', '', '95'));
    logo.append(bunny, title);
    const sub = createEl('div', 'boot-sub', 'Lévy Flight Studio');
    const bar = createEl('div', 'boot-bar');
    bar.appendChild(createEl('span', 'boot-bar-fill'));
    const hint = createEl('div', 'boot-hint', 'Starting Levy95...');
    screen.append(logo, sub, bar, hint);
    document.body.appendChild(screen);

    let closed = false;
    function close() {
        if (closed) return;
        closed = true;
        screen.classList.add('done');
        document.removeEventListener('keydown', close, true);
        setTimeout(function () { screen.remove(); }, 300);
    }
    screen.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close, true);
    setTimeout(close, reduced ? 600 : 2200);
})();
