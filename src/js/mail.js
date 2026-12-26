// Mail：仿 Outlook Express 的写信窗口，访客在这里给 Levy 留言。
// 留言发给 workers/mail（Cloudflare Worker），由它转成邮件；本地预览时发给本机的 wrangler dev。
// 发送前先过一道“点出兔子”的验证，防止被脚本刷（mail-worker.js 做后台计算）。

const MAIL_ENDPOINT = location.hostname === 'localhost' ? 'http://localhost:8787/' : 'https://letters.levyflight.uk/';
const MAIL_MAX = { from: 254, subject: 150, message: 5000 }; // 与 workers/mail/index.js 的 LIMITS 一致

// 访客用自己的邮箱写信时的收件人；博客页脚已经公开了这个地址，拆开写只是少招一点抓地址的机器人
const MAIL_ADDRESS = ['dodio12138', 'gmail.com'];
// Windows 会截断太长的 mailto 链接（中文一个字占 9 个字符）
const MAILTO_MAX = /Windows/.test(navigator.userAgent) ? 2000 : 16000;

let mailInstance = null;

const MAIL_ERRORS = {
    rate: 'Too many messages at once. Wait a minute, then try again.',
    today: 'The mailbox is full for today. Try again tomorrow, or use the My E-mail button.',
    paused: 'The mailbox is closed for now. Please use the My E-mail button.',
    failed: 'The message could not be sent. Your text is still here, so you can try again.'
};

// 返回服务器的 JSON；连不上、超时或出错时为 { error }
function mailRequest(options) {
    const abort = new AbortController();
    const timer = setTimeout(function () { abort.abort(); }, 20000);
    return fetch(MAIL_ENDPOINT, Object.assign({ signal: abort.signal }, options))
        .then(function (response) {
            return response.json().then(function (data) { return response.ok ? data : { error: data.error || 'failed' }; });
        })
        .catch(function () { return { error: 'failed' }; })
        .then(function (data) { clearTimeout(timer); return data; });
}

// ---------- “你是人类吗？” ----------
// 出一组图让访客点兔子，点完后台做一小段计算，再调用 deliver(check) 发信。
// 选错就换一组。返回 'ok'、'cancel' 或出错的原因。
function askHuman(deliver) {
    return new Promise(function (resolve) {
        const win = dialogWindow('Are You Human?', icon16('mail'), 336, 0);
        const content = win.querySelector('.wincontent');
        content.style.height = 'auto';
        let worker = null;
        let busy = false;

        const prompt = createEl('p', 'human-prompt');
        const grid = createEl('div', 'human-grid');
        const bar = createEl('div', 'human-bar');
        bar.setAttribute('role', 'progressbar');
        const row = createEl('div', 'dialog-buttons message-buttons');
        const other = createEl('button', 'btn', 'Other Pictures');
        other.type = 'button';
        other.addEventListener('click', function () { load('Click the bunny to send your letter.'); });
        const cancel = createEl('button', 'btn', 'Cancel');
        cancel.type = 'button';
        cancel.addEventListener('click', function () { finish('cancel'); });
        row.append(other, cancel);
        content.append(prompt, grid, bar, row);

        function finish(result) {
            if (worker) worker.terminate();
            win.beforeClose = null;
            closeWindow(win, true);
            resolve(result);
        }
        // 信已经在路上时不能取消
        win.beforeClose = function () { if (!cancel.disabled) finish('cancel'); return false; };
        win.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && !cancel.disabled) finish('cancel');
        });

        function setProgress(done, total) {
            bar.replaceChildren(...Array.from({ length: total }, function (_, i) { return createEl('span', i < done ? 'full' : ''); }));
        }

        function load(message) {
            if (busy) return;
            busy = true;
            other.disabled = true;
            prompt.textContent = message;
            grid.classList.add('waiting');
            mailRequest({ method: 'GET' }).then(function (challenge) {
                if (!win.isConnected) return;
                if (challenge.error) { finish(challenge.error); return; }
                busy = false;
                other.disabled = false;
                cancel.disabled = false;
                setProgress(0, challenge.work.rounds);
                grid.classList.remove('waiting');
                grid.replaceChildren(...challenge.tiles.map(function (tile, i) {
                    const button = createEl('button', 'human-tile');
                    button.type = 'button';
                    button.setAttribute('aria-label', t('Picture') + ' ' + (i + 1));
                    button.appendChild(drawHumanTile(challenge, tile));
                    button.addEventListener('click', function () { choose(challenge, i, button); });
                    return button;
                }));
            });
        }

        function choose(challenge, answer, button) {
            if (busy) return;
            busy = true;
            other.disabled = true;
            button.classList.add('chosen');
            grid.classList.add('waiting');
            prompt.textContent = 'Checking...';
            worker = new Worker('src/js/mail-worker.js');
            worker.addEventListener('error', function () { finish('failed'); });
            worker.addEventListener('message', function (event) {
                if (event.data.done) { setProgress(event.data.done, challenge.work.rounds); return; }
                worker.terminate();
                worker = null;
                cancel.disabled = true;
                prompt.textContent = 'Sending message...';
                deliver({
                    id: challenge.id, expires: challenge.expires, seal: challenge.seal, key: challenge.key,
                    answer: answer, proof: event.data.proof
                }).then(function (result) {
                    busy = false;
                    if (result === 'answer') load('That was not the bunny. Try again.');
                    else if (result === 'expired' || result === 'used') load('That took too long. Click the bunny once more.');
                    else finish(result);
                });
            });
            worker.postMessage({ id: challenge.id, rounds: challenge.work.rounds, bits: challenge.work.bits });
        }

        openWindow(win);
        setProgress(0, 10);
        load('Click the bunny to send your letter.');
        centerOnScreen(win);
        cancel.focus();
    });
}

// 一张小图：每个字符一个像素，画在 1:1 的画布上，CSS 放大到整数 2 倍
function drawHumanTile(challenge, tile) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const canvas = createEl('canvas');
    canvas.width = canvas.height = challenge.size;
    const context = canvas.getContext('2d');
    for (let i = 0; i < tile.length; i++) {
        if (tile[i] === '.') continue;
        context.fillStyle = challenge.palette[chars.indexOf(tile[i])];
        context.fillRect(i % challenge.size, Math.floor(i / challenge.size), 1, 1);
    }
    return canvas;
}

function mailwin() {
    if (mailInstance && mailInstance.isConnected) {
        focusWindow(mailInstance);
        return;
    }
    mailInstance = createMail();
}

function createMail() {
    const win = createWindow('mailwin', 540, 400, 'New Message', icon16('mail'), { minWidth: 300, minHeight: 260 });
    const content = win.querySelector('.wincontent');
    content.classList.add('app-wincontent');
    let sending = false;

    // ---------- 收件人、发件人、主题、正文 ----------
    const form = createEl('form', 'mail-form');
    form.noValidate = true; // 出错时用自己的消息框说明
    const fields = createEl('div', 'mail-fields');

    function addField(id, label, input) {
        const el = createEl('label', '', label);
        el.htmlFor = input.id = 'mail-' + id;
        fields.append(el, input);
        return input;
    }

    function textField(type, name, placeholder) {
        const input = createEl('input', 'field');
        input.type = type;
        input.maxLength = MAIL_MAX[name];
        input.placeholder = placeholder || '';
        return input;
    }

    const to = addField('to', 'To:', textField('text', 'subject'));
    to.value = 'Levy';
    to.readOnly = true;
    const from = addField('from', 'From:', textField('email', 'from', 'Your e-mail, if you want a reply'));
    from.autocomplete = 'email';
    const subject = addField('subject', 'Subject:', textField('text', 'subject'));
    subject.autocomplete = 'off';

    // 陷阱字段：人看不到，自动填表的机器人会填（服务器据此丢弃）
    const trap = createEl('input', 'mail-trap');
    trap.type = 'text';
    trap.name = 'fax';
    trap.tabIndex = -1;
    trap.autocomplete = 'off';
    trap.setAttribute('aria-hidden', 'true');

    const text = createEl('textarea', 'mail-text');
    text.maxLength = MAIL_MAX.message;
    text.setAttribute('aria-label', 'Message');
    form.append(fields, trap, text);

    // ---------- 编辑命令：作用在最后用过的输入框上 ----------
    let target = text;
    form.addEventListener('focusin', function (event) { target = event.target; });

    function edit(command) {
        target.focus();
        document.execCommand(command);
    }

    function paste() {
        const box = target;
        if (!(navigator.clipboard && navigator.clipboard.readText)) return pasteHint();
        navigator.clipboard.readText().then(function (value) {
            box.focus();
            document.execCommand('insertText', false, value);
        }).catch(pasteHint);
    }

    function pasteHint() {
        messageBox({ title: 'Mail', icon: 'info', message: 'Use Ctrl+V to paste here.' });
    }

    // ---------- 菜单和工具栏 ----------
    const menubar = createMenuBar([
        { label: '&File', items: function () {
            return [
                { label: '&Send Message', shortcut: 'Ctrl+Enter', bold: true, disabled: sending, action: send },
                { label: 'Send from &My E-mail', disabled: sending, action: useOwnMail },
                '-',
                { label: '&Close', action: function () { closeWindow(win); } }
            ];
        } },
        { label: '&Edit', items: function () {
            return [
                { label: '&Undo', shortcut: 'Ctrl+Z', action: function () { edit('undo'); } },
                '-',
                { label: 'Cu&t', shortcut: 'Ctrl+X', action: function () { edit('cut'); } },
                { label: '&Copy', shortcut: 'Ctrl+C', action: function () { edit('copy'); } },
                { label: '&Paste', shortcut: 'Ctrl+V', action: paste },
                '-',
                { label: 'Select &All', shortcut: 'Ctrl+A', action: function () { target.focus(); target.select(); } }
            ];
        } },
        { label: '&Help', items: function () {
            return [{ label: '&About Mail', action: function () {
                aboutDialog('mailabout', 'Mail', icon32('mail'), [
                    'Write to Levy from this desktop.',
                    'Your message goes straight to my inbox and is not shown on this site.'
                ]);
            } }];
        } }
    ]);

    const toolbar = createEl('div', 'mail-toolbar');
    function tool(icon, label, action) {
        const button = createEl('button', 'browser-tool');
        button.type = 'button';
        button.title = label;
        const img = createEl('img');
        img.src = asset('icon/20/' + icon + '.png');
        img.alt = '';
        button.append(img, createEl('span', 'text', label));
        button.addEventListener('mousedown', function (event) { event.preventDefault(); }); // 不抢输入框的焦点和选区
        button.addEventListener('click', action);
        toolbar.appendChild(button);
        return button;
    }
    const sendButton = tool('mail-send', 'Send', send);
    const ownButton = tool('mail-own', 'My E-mail', useOwnMail);
    ownButton.title = 'Open this message in your own mail program';
    toolbar.appendChild(createEl('span', 'browser-tool-separator'));
    tool('cut', 'Cut', function () { edit('cut'); });
    tool('copy', 'Copy', function () { edit('copy'); });
    tool('paste', 'Paste', paste);

    const status = createEl('div', 'statusbar');
    const statusMain = createEl('span', 'status-main');
    status.append(statusMain, createEl('span', 'size-grip'));
    content.append(menubar, toolbar, form, status);

    // ---------- 发送 ----------
    function complain(message, field) {
        return messageBox({ title: 'Mail', icon: 'warning', message: message }).then(function () { field.focus(); });
    }

    function setSending(on) {
        sending = on;
        sendButton.disabled = on;
        ownButton.disabled = on;
        [from, subject, text].forEach(function (field) { field.readOnly = on; });
        // 发送时一个小信封从状态栏左边飞到右边
        const flight = createEl('img', 'mail-flight');
        flight.src = icon16('mail');
        flight.alt = '';
        statusMain.replaceChildren(...(on ? [flight, createEl('span', '', 'Sending message...')] : []));
    }

    function send() {
        if (sending) return;
        from.value = from.value.trim();
        if (from.value && !from.checkValidity()) {
            complain('The e-mail address does not look right. Correct it, or leave it empty.', from);
            return;
        }
        if (!text.value.trim()) {
            complain('The message is empty. Write something first.', text);
            return;
        }
        setSending(true);
        statusMain.replaceChildren();
        askHuman(function (check) {
            setSending(true);
            return post({ from: from.value, subject: subject.value, message: text.value, fax: trap.value, check: check });
        }).then(function (result) {
            setSending(false);
            if (result === 'cancel') return;
            if (result === 'ok') {
                closeWindow(win, true);
                messageBox({ title: 'Mail', icon: 'info', message: 'Your message has been sent. Thank you!' });
                return;
            }
            complain(MAIL_ERRORS[result] || MAIL_ERRORS.failed, text);
        });
    }

    // 至少让小信封飞完一趟再给结果
    function post(letter) {
        return Promise.all([
            mailRequest({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(letter) }),
            new Promise(function (resolve) { setTimeout(resolve, 1200); })
        ]).then(function (results) {
            statusMain.replaceChildren();
            return results[0].error || 'ok';
        });
    }

    // 在访客自己的邮件程序里打开，收件人、主题和正文都填好
    function useOwnMail() {
        const body = text.value.trim();
        const start = 'mailto:' + MAIL_ADDRESS.join('@') + '?subject=' + encodeURIComponent(subject.value.trim() || 'Hello from your website');
        const full = start + '&body=' + encodeURIComponent(body.replace(/\r?\n/g, '\r\n'));
        if (full.length <= MAILTO_MAX) {
            openMailto(full);
            return;
        }
        // 太长：正文放进剪贴板，请访客自己粘贴
        Promise.resolve(navigator.clipboard ? navigator.clipboard.writeText(body) : Promise.reject()).then(function () {
            return messageBox({ title: 'Mail', icon: 'info', message: 'This message is too long to pass on, so it has been copied. Paste it into the e-mail that opens.' });
        }).then(function () { openMailto(start); }).catch(function () {
            complain('This message is too long to pass on. Copy the text into your own e-mail.', text);
        });
    }

    function openMailto(url) {
        const link = createEl('a');
        link.href = url;
        link.hidden = true;
        document.body.appendChild(link);
        link.click();
        link.remove();
        // 没装邮件程序时浏览器没有任何反应，也不会告诉网页
        statusMain.textContent = 'Nothing opened? Use Send instead.';
    }

    form.addEventListener('submit', function (event) { event.preventDefault(); }); // 在输入框里按 Enter 不发送
    win.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            send();
        }
    });

    subject.addEventListener('input', function () {
        setWindowTitle(win, subject.value.trim() || 'New Message');
    });

    // 写了内容还没发就关窗口时先问一句
    win.beforeClose = function () {
        if (!text.value.trim()) return true;
        messageBox({ title: 'Mail', icon: 'warning', message: 'This message has not been sent. Close it anyway?', buttons: ['Yes', 'No'] })
            .then(function (answer) { if (answer === 'Yes') closeWindow(win, true); });
        return false;
    };

    openWindow(win);
    if (!isMobile) from.focus(); // 手机上不自动弹出键盘
    return win;
}
