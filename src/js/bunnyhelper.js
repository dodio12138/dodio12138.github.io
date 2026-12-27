// 兔子助手（向 Win98 的大眼夹致敬）：在记事本或 HopMail 里写了点东西、又停笔很久，桌面右下角的兔子才问一句（气泡在 deskbunny.js 的 askBunny）。
// 每次打开网站最多出现一次；勾选“不再提示”就永远不来，在桌面兔子的右键菜单 Writing Tips 里可以叫回来。
// 只说话，不碰访客写的字。对外：bunnyTipsOn()、setBunnyTips(on)

const BUNNY_TIPS_KEY = 'levy95-bunny-tips';
const BUNNY_TIPS_SHOWN = 'levy95-bunny-tips-shown';
const BUNNY_TIPS_WAIT = 45000;  // 停笔多久算“很久”
const BUNNY_TIPS_MIN = 10;      // 至少写了这么多字

function bunnyTipsOn() {
    try { return localStorage.getItem(BUNNY_TIPS_KEY) !== 'off'; } catch (error) { return true; }
}

function setBunnyTips(on) {
    try {
        if (on) {
            localStorage.removeItem(BUNNY_TIPS_KEY);
            sessionStorage.removeItem(BUNNY_TIPS_SHOWN);
        } else {
            localStorage.setItem(BUNNY_TIPS_KEY, 'off');
        }
    } catch (error) { /* 无痕模式：只在本次生效 */ }
}

(function () {
    const TIPS = {
        mail: {
            ask: 'It looks like you\'re writing a letter. Would you like me to eat it?',
            yes: 'Then finish it and press Send. I eat them on arrival.',
            no: 'Fine. I will just smell it.'
        },
        notepad: {
            ask: 'It looks like you\'re writing something. Would you like me to eat it?',
            yes: 'Delicious margins. Your words are all still there.',
            no: 'Fine. I will just smell it.'
        }
    };
    let timer = null;
    let shown = false;

    function alreadyShown() {
        try { return shown || sessionStorage.getItem(BUNNY_TIPS_SHOWN) === '1'; } catch (error) { return shown; }
    }

    document.addEventListener('input', function (event) {
        const box = event.target;
        if (!box.matches || !box.matches('.notepad-text, .mail-text')) return;
        clearTimeout(timer);
        if (!bunnyTipsOn() || alreadyShown()) return;
        timer = setTimeout(function () {
            const win = box.closest('window');
            // 窗口关了、最小化了、正在预览、人不在这个标签页：这次就算了，下次停笔再说
            if (!win || !box.offsetParent || box.readOnly || document.hidden || box.value.trim().length < BUNNY_TIPS_MIN) return;
            appear(TIPS[box.matches('.mail-text') ? 'mail' : 'notepad']);
        }, BUNNY_TIPS_WAIT);
    });

    function appear(tip) {
        const label = createEl('label', 'checkbox');
        const never = createEl('input');
        never.type = 'checkbox';
        label.append(never, createEl('span', '', 'Don\'t show me this again'));
        // 她被窗口挡住时不算出现过，下次停笔再问
        const asked = askBunny({
            text: tip.ask,
            answers: [
                { label: 'Yes, please', reply: tip.yes, frame: 'happy' },
                { label: 'No', reply: tip.no, frame: 'nose' }
            ],
            extra: label,
            onanswer: function () { if (never.checked) setBunnyTips(false); }
        });
        if (!asked) return;
        shown = true;
        try { sessionStorage.setItem(BUNNY_TIPS_SHOWN, '1'); } catch (error) { /* 忽略 */ }
    }
})();
