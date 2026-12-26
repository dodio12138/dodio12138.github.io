// Mail：仿 Outlook Express 的写信窗口，访客在这里给 Levy 留言。
// 留言发给 workers/mail（Cloudflare Worker），由它转成邮件；本地预览时发给本机的 wrangler dev。

const MAIL_ENDPOINT = location.hostname === 'localhost' ? 'http://localhost:8787/' : 'https://letters.levyflight.uk/';
const MAIL_MAX = { from: 254, subject: 150, message: 5000 }; // 与 workers/mail/index.js 的 LIMITS 一致

// 访客用自己的邮箱写信时的收件人；博客页脚已经公开了这个地址，拆开写只是少招一点抓地址的机器人
const MAIL_ADDRESS = ['dodio12138', 'gmail.com'];
// Windows 会截断太长的 mailto 链接（中文一个字占 9 个字符）
const MAILTO_MAX = /Windows/.test(navigator.userAgent) ? 2000 : 16000;

let mailInstance = null;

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
        const abort = new AbortController();
        const timer = setTimeout(function () { abort.abort(); }, 20000);
        const request = fetch(MAIL_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ from: from.value, subject: subject.value, message: text.value, fax: trap.value }),
            signal: abort.signal
        });
        // 至少飞完一趟再给结果
        Promise.all([request, new Promise(function (resolve) { setTimeout(resolve, 1200); })]).then(function (results) {
            if (results[0].ok) return 'sent';
            return results[0].status === 429 ? 'busy' : 'failed';
        }).catch(function () { return 'failed'; }).then(function (result) {
            clearTimeout(timer);
            setSending(false);
            if (result === 'sent') {
                closeWindow(win, true);
                messageBox({ title: 'Mail', icon: 'info', message: 'Your message has been sent. Thank you!' });
            } else if (result === 'busy') {
                complain('Too many messages at once. Wait a minute, then try again.', text);
            } else {
                complain('The message could not be sent. Your text is still here, so you can try again.', text);
            }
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
