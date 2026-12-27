// HopMail（兔信）：仿 Outlook Express 的写信窗口，访客在这里给 Levy 留言，由兔子 Godzilla 送信。
// 留言发给 workers/mail（Cloudflare Worker），由它转成邮件；本地预览时发给本机的 wrangler dev。
// 发送前先过一道“点出兔子”的验证，防止被脚本刷（mail-worker.js 做后台计算）。

const MAIL_ENDPOINT = location.hostname === 'localhost' ? 'http://localhost:8787/' : 'https://letters.levyflight.uk/';
const MAIL_MAX = { from: 254, subject: 150, message: 5000 }; // 与 workers/mail/index.js 的 LIMITS 一致

// 访客用自己的邮箱写信时的收件人；博客页脚已经公开了这个地址，拆开写只是少招一点抓地址的机器人
const MAIL_ADDRESS = ['dodio12138', 'gmail.com'];
// Windows 会截断太长的 mailto 链接（中文一个字占 9 个字符）
const MAILTO_MAX = /Windows/.test(navigator.userAgent) ? 2000 : 16000;

const MAIL_DRAFT = 'hopmail-draft'; // 没寄出的信存在访客自己的浏览器里
const MAIL_PAPERS = { plain: 'Plain Paper', lined: 'Lined Paper', airmail: 'Airmail', bunny: 'Bunny Tracks' }; // 键同 LETTER_PAPERS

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
    const win = createWindow('mailwin', 560, 440, 'New Message - HopMail', icon16('mail'), { minWidth: 320, minHeight: 280 });
    const content = win.querySelector('.wincontent');
    content.classList.add('app-wincontent');
    let sending = false;
    let paper = 'plain';
    let preview = false;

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
    // 预览：和收到的邮件用同一份格式（mail-format.js，内容已转义）
    const sheet = createEl('div', 'mail-sheet');
    sheet.tabIndex = 0;
    sheet.hidden = true;
    const formatbar = createEl('div', 'mail-formatbar');
    form.append(fields, trap, formatbar, text, sheet);

    // ---------- 编辑命令：作用在最后用过的输入框上 ----------
    let target = text;
    form.addEventListener('focusin', function (event) { target = event.target; });

    function edit(command) {
        target.focus();
        document.execCommand(command);
    }

    function insert(value) {
        text.focus();
        // execCommand 保留撤销记录；不支持时直接替换
        if (!document.execCommand('insertText', false, value)) text.setRangeText(value, text.selectionStart, text.selectionEnd, 'end');
        changed();
    }

    // 给选中的文字加上或去掉 ** / *；没有选中时放一段示例文字
    function wrap(mark, sample) {
        setPreview(false);
        const start = text.selectionStart;
        const chosen = text.value.slice(start, text.selectionEnd);
        const inside = chosen.length > mark.length * 2 && chosen.startsWith(mark) && chosen.endsWith(mark);
        const body = inside ? chosen.slice(mark.length, -mark.length) : (chosen.trim() || t(sample));
        insert(inside ? body : mark + body + mark);
        const from = start + (inside ? 0 : mark.length);
        text.setSelectionRange(from, from + body.length);
    }

    // 给选中的每一行加上或去掉行首的 "- " / "> "
    function prefixLines(mark) {
        setPreview(false);
        const start = text.value.lastIndexOf('\n', text.selectionStart - 1) + 1;
        const next = text.value.indexOf('\n', text.selectionEnd);
        const end = next === -1 ? text.value.length : next;
        const lines = text.value.slice(start, end).split('\n');
        const all = lines.every(function (line) { return line.startsWith(mark); });
        text.setSelectionRange(start, end);
        insert(lines.map(function (line) { return all ? line.slice(mark.length) : mark + line; }).join('\n'));
    }

    function insertLink() {
        setPreview(false);
        const start = text.selectionStart;
        const end = text.selectionEnd;
        inputDialog({ title: 'Insert Link', icon: 'mail', label: '&Address:', value: 'https://' }).then(function (url) {
            text.focus();
            url = (url || '').trim();
            if (!url || /^https?:\/\/$/i.test(url)) return;
            if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
            url = url.replace(/\s/g, '%20').replace(/\)/g, '%29');
            text.setSelectionRange(start, end);
            const label = text.value.slice(start, end).trim();
            insert(label ? '[' + label + '](' + url + ')' : url);
        });
    }

    function setPreview(on) {
        if (preview === on) return;
        preview = on;
        if (on) sheet.innerHTML = renderLetter(text.value) || '';
        text.hidden = on;
        sheet.hidden = !on;
        previewButton.classList.toggle('pressed', on);
        previewButton.setAttribute('aria-pressed', String(on));
        (on ? sheet : text).focus();
    }

    function setPaper(id) {
        paper = LETTER_PAPERS.includes(id) ? id : 'plain';
        [text, sheet].forEach(function (el) { el.dataset.paper = paper; });
        paperText.textContent = MAIL_PAPERS[paper];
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
        messageBox({ title: 'HopMail', icon: 'info', message: 'Use Ctrl+V to paste here.' });
    }

    // ---------- 菜单和工具栏 ----------
    const menubar = createMenuBar([
        { label: '&File', items: function () {
            return [
                { label: '&Send Message', shortcut: 'Ctrl+Enter', bold: true, disabled: sending, action: send },
                { label: 'Send from &My E-mail', disabled: sending, action: useOwnMail },
                '-',
                { label: '&Discard Draft', disabled: sending || !(text.value || subject.value), action: discard },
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
        { label: 'F&ormat', items: function () {
            return [
                { label: '&Bold', shortcut: 'Ctrl+B', action: function () { wrap('**', 'bold text'); } },
                { label: '&Italic', shortcut: 'Ctrl+I', action: function () { wrap('*', 'italic text'); } },
                { label: 'Bulleted &List', action: function () { prefixLines('- '); } },
                { label: '&Quote', action: function () { prefixLines('> '); } },
                { label: 'Insert Lin&k...', shortcut: 'Ctrl+K', action: insertLink },
                '-',
                { label: '&Stationery', items: paperItems() },
                { label: '&Preview', checked: preview, action: function () { setPreview(!preview); } }
            ];
        } },
        { label: '&Help', items: function () {
            return [{ label: '&About HopMail', action: function () {
                aboutDialog('mailabout', 'HopMail', icon32('mail'), [
                    'Write to Levy. Godzilla the bunny delivers.',
                    'Your letter goes straight to my inbox and is not shown on this site.'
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

    // ---------- 格式栏：格式按钮、预览、信纸 ----------
    function formatButton(icon, label, action) {
        const button = createEl('button', 'mail-format');
        button.type = 'button';
        button.title = label;
        button.setAttribute('aria-label', label);
        const img = createEl('img');
        img.src = icon16(icon);
        img.alt = '';
        button.appendChild(img);
        button.addEventListener('mousedown', function (event) { event.preventDefault(); });
        button.addEventListener('click', function () { if (!sending) action(); });
        formatbar.appendChild(button);
    }
    formatButton('format-bold', 'Bold', function () { wrap('**', 'bold text'); });
    formatButton('format-italic', 'Italic', function () { wrap('*', 'italic text'); });
    formatButton('format-list', 'Bulleted List', function () { prefixLines('- '); });
    formatButton('format-quote', 'Quote', function () { prefixLines('> '); });
    formatButton('format-link', 'Insert Link', insertLink);
    formatbar.appendChild(createEl('span', 'browser-tool-separator'));
    const previewButton = createEl('button', 'mail-format mail-preview', 'Preview Letter');
    previewButton.type = 'button';
    previewButton.setAttribute('aria-pressed', 'false');
    previewButton.addEventListener('click', function () { setPreview(!preview); });
    const paperButton = createEl('button', 'combobox mail-paper');
    paperButton.type = 'button';
    paperButton.title = 'Stationery';
    const paperText = createEl('span', 'combobox-text');
    paperButton.append(paperText, createEl('span', 'combobox-drop'));
    paperButton.addEventListener('click', function () {
        const r = paperButton.getBoundingClientRect();
        openPopupMenu(paperItems(), r.left, r.bottom);
    });
    formatbar.append(previewButton, paperButton);

    function paperItems() {
        return LETTER_PAPERS.map(function (id) {
            return { label: MAIL_PAPERS[id], checked: paper === id, radio: true, action: function () { setPaper(id); saveDraft(); } };
        });
    }

    // ---------- 状态栏：状态、字数、Levy 那边的时间 ----------
    const status = createEl('div', 'statusbar');
    const statusMain = createEl('span', 'status-main');
    const statusCount = createEl('span', 'mail-count');
    const statusTime = createEl('span', 'mail-time');
    status.append(statusMain, statusCount, statusTime, createEl('span', 'size-grip'));

    function showCount() {
        statusCount.textContent = text.value.length + ' / ' + MAIL_MAX.message;
    }

    function showTime() {
        const there = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/London' }));
        const asleep = there.getHours() < 8;
        statusTime.textContent = t(asleep ? 'Levy is probably asleep:' : 'Levy\'s time:') + ' ' + t(formatClock(there, false));
        statusTime.title = t('London time');
    }
    showTime();
    const clock = setInterval(function () {
        if (win.isConnected) showTime(); else clearInterval(clock);
    }, 10000);

    // ---------- 草稿 ----------
    let draftTimer = null;
    let draftSaved = true;

    function saveDraft() {
        clearTimeout(draftTimer);
        try {
            if (text.value.trim() || subject.value.trim()) {
                localStorage.setItem(MAIL_DRAFT, JSON.stringify({ from: from.value, subject: subject.value, message: text.value, paper: paper }));
                if (!sending) statusMain.textContent = 'Draft saved';
            } else {
                localStorage.removeItem(MAIL_DRAFT);
                if (!sending) statusMain.textContent = '';
            }
            draftSaved = true;
        } catch (error) {
            draftSaved = false; // 无痕模式或存储已满：关窗口时改为先问一句
        }
    }

    function clearDraft() {
        clearTimeout(draftTimer);
        try { localStorage.removeItem(MAIL_DRAFT); } catch (error) { /* 忽略 */ }
    }

    function changed() {
        showCount();
        setWindowTitle(win, (subject.value.trim() || t('New Message')) + ' - HopMail');
        clearTimeout(draftTimer);
        draftTimer = setTimeout(saveDraft, 800);
    }

    function discard() {
        messageBox({ title: 'HopMail', icon: 'warning', message: 'Throw this draft away?', buttons: ['Yes', 'No'] }).then(function (answer) {
            if (answer !== 'Yes') return;
            setPreview(false);
            subject.value = text.value = '';
            setPaper('plain');
            changed();
            clearDraft();
            statusMain.textContent = '';
        });
    }

    function restoreDraft() {
        let draft = null;
        try { draft = JSON.parse(localStorage.getItem(MAIL_DRAFT)); } catch (error) { /* 忽略 */ }
        setPaper(draft && draft.paper);
        if (draft && typeof draft === 'object') {
            from.value = String(draft.from || '').slice(0, MAIL_MAX.from);
            subject.value = String(draft.subject || '').slice(0, MAIL_MAX.subject);
            text.value = String(draft.message || '').slice(0, MAIL_MAX.message);
            statusMain.textContent = 'Draft restored';
            setWindowTitle(win, (subject.value.trim() || t('New Message')) + ' - HopMail');
        }
        showCount();
    }
    content.append(menubar, toolbar, form, status);

    // ---------- 发送 ----------
    function complain(message, field) {
        return messageBox({ title: 'HopMail', icon: 'warning', message: message }).then(function () { field.focus(); });
    }

    function setSending(on) {
        sending = on;
        sendButton.disabled = on;
        ownButton.disabled = on;
        [from, subject, text].forEach(function (field) { field.readOnly = on; });
        // 发送时兔子叼着信从状态栏左边跳到右边
        statusMain.replaceChildren(...(on ? [createEl('span', '', 'The bunny is on the way...'), createEl('span', 'mail-hop')] : []));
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
            return post({ from: from.value, subject: subject.value, message: text.value, paper: paper, fax: trap.value, check: check });
        }).then(function (result) {
            setSending(false);
            if (result === 'cancel') return;
            if (result === 'ok') {
                const r = win.getBoundingClientRect();
                const about = subject.value.trim();
                clearDraft();
                closeWindow(win, true);
                // 信飞到桌面右下角，被 Godzilla 吃掉（deskbunny.js），然后给一张盖了邮戳的回执（mail-postcard.js）
                feedBunny(icon32('mail'), r.left + r.width / 2, r.top + r.height / 2, 'Delivered to Levy. Yum!').then(function (shown) {
                    setTimeout(function () { postcardwin(about); }, shown ? 1500 : 0);
                });
                return;
            }
            complain(MAIL_ERRORS[result] || MAIL_ERRORS.failed, text);
        });
    }

    // 至少让兔子跳完一趟再给结果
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
            return messageBox({ title: 'HopMail', icon: 'info', message: 'This message is too long to pass on, so it has been copied. Paste it into the e-mail that opens.' });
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
        } else if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.target === text && !sending) {
            const key = event.key.toLowerCase();
            if (key === 'b') wrap('**', 'bold text');
            else if (key === 'i') wrap('*', 'italic text');
            else if (key === 'k') insertLink();
            else return;
            event.preventDefault();
        }
    });

    [from, subject, text].forEach(function (field) { field.addEventListener('input', changed); });

    // 关窗口时存草稿，下次打开还在；存不了才先问一句
    win.beforeClose = function () {
        if (sending) return false;
        saveDraft();
        if (draftSaved || !text.value.trim()) return true;
        messageBox({ title: 'HopMail', icon: 'warning', message: 'This letter has not been sent. Close it anyway?', buttons: ['Yes', 'No'] })
            .then(function (answer) { if (answer === 'Yes') closeWindow(win, true); });
        return false;
    };

    restoreDraft();
    openWindow(win);
    if (!isMobile) (text.value ? text : from).focus(); // 手机上不自动弹出键盘
    return win;
}
