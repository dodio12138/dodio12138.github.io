// 蓝屏：在“运行”里输入 format c:、con\con 之类的老命令才会出现，按任意键或点一下就回到桌面。
// 什么都不会真的坏。对外：blueScreenFor(text) → 类型或 null，blueScreen(kind)

const BLUE_SCREENS = [
    { kind: 'format', pattern: /^(format|fdisk|deltree|del|erase|rd|rmdir)(\.com|\.exe)?(\s|$)/i,
        note: 'Drive C: was not formatted. The bunny ate the command first.' },
    { kind: 'unix', pattern: /^(sudo\s+)?rm\s+-/i,
        note: 'This is Levy95. We do not remove files here, we lose them.' },
    { kind: 'con', pattern: /^([a-z]:)?[\\/]?(con|nul|aux|prn)[\\/](con|nul|aux|prn)$/i,
        note: 'You remembered the oldest crash in the book.' },
    { kind: 'plain', pattern: /^(bsod|blue ?screen|crash|蓝屏)$/i,
        note: 'You asked for it, politely.' }
];

function blueScreenFor(text) {
    const hit = BLUE_SCREENS.find(function (item) { return item.pattern.test(String(text).trim()); });
    return hit ? hit.kind : null;
}

function blueScreen(kind) {
    if (document.querySelector('.bluescreen')) return;
    const item = BLUE_SCREENS.find(function (screen) { return screen.kind === kind; }) || BLUE_SCREENS[3];
    const before = document.activeElement;

    const screen = createEl('div', 'bluescreen');
    screen.setAttribute('role', 'alertdialog');
    screen.setAttribute('aria-label', 'Levy95');
    screen.tabIndex = -1;
    const text = createEl('div', 'bluescreen-text');
    const title = createEl('p', 'bluescreen-title');
    title.appendChild(createEl('span', '', 'Levy95'));
    const list = createEl('ul');
    ['Press any key to return to the desktop.', 'If the carrot persists, feed it to the bunny in the corner.'].forEach(function (line) {
        list.appendChild(createEl('li', '', line));
    });
    const prompt = createEl('p', 'bluescreen-prompt');
    prompt.append(createEl('span', '', 'Press any key to continue'), createEl('span', 'bluescreen-cursor', '_'));
    text.append(
        title,
        createEl('p', '', 'A fatal carrot has occurred at 0xBUNNY in VXD GODZILLA(01) + 0000C4RR. The current snack will be terminated.'),
        createEl('p', '', item.note),
        list,
        prompt
    );
    screen.appendChild(text);
    document.body.appendChild(screen);
    screen.focus();

    // 按住的 Enter 会连续触发 keydown，不能算“任意键”
    const shown = Date.now();
    function close(event) {
        if (event.repeat || Date.now() - shown < 400) { event.preventDefault(); return; }
        event.preventDefault();
        event.stopPropagation();
        document.removeEventListener('keydown', close, true);
        screen.remove();
        if (before && before.isConnected) before.focus();
    }
    document.addEventListener('keydown', close, true);
    screen.addEventListener('click', close);
}
