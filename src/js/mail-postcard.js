// HopMail 回执：寄信成功后给访客的一张明信片，盖着兔子邮戳，右下角被咬了一口。
// 全部画在 canvas 上，按 1:1 显示；Save Picture 存成放大 3 倍的 PNG（像素仍然方正）。

const POSTCARD = { width: 336, height: 216, scale: 3 };

function postcardwin(subject) {
    const win = createWindow('postcardwin', POSTCARD.width + 16, 0, 'Delivery Receipt', icon16('mail'), { resizable: false });
    const content = win.querySelector('.wincontent');
    content.classList.add('dialog-wincontent');
    content.style.height = 'auto';

    const canvas = createEl('canvas', 'postcard');
    canvas.width = POSTCARD.width;
    canvas.height = POSTCARD.height;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'A postcard with a bunny stamp and a bite taken out of one corner');

    const buttons = createEl('div', 'dialog-buttons');
    const save = createEl('button', 'btn', 'Save Picture');
    save.type = 'button';
    save.disabled = true;
    const close = createEl('button', 'btn btn-default', 'Close');
    close.type = 'button';
    close.addEventListener('click', function () { closeWindow(win); });
    buttons.append(save, close);
    content.append(createEl('p', '', 'Your letter has been sent. Thank you!'), canvas, buttons);
    win.addEventListener('keydown', function (event) { if (event.key === 'Escape') closeWindow(win); });

    openWindow(win);
    centerOnScreen(win);
    close.focus();

    const now = new Date();
    drawPostcard(canvas, subject, now).then(function () { save.disabled = false; });
    save.addEventListener('click', function () {
        const big = createEl('canvas');
        big.width = POSTCARD.width * POSTCARD.scale;
        big.height = POSTCARD.height * POSTCARD.scale;
        const ctx = big.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(canvas, 0, 0, big.width, big.height);
        big.toBlob(function (blob) {
            const link = createEl('a');
            link.href = URL.createObjectURL(blob);
            link.download = 'hopmail-' + formatDate(now) + '.png';
            link.click();
            setTimeout(function () { URL.revokeObjectURL(link.href); }, 10000);
        });
    });
}

function drawPostcard(canvas, subject, date) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const style = getComputedStyle(document.documentElement);
    const color = function (name) { return style.getPropertyValue('--' + name).trim(); };
    const font = '14px W95FA, "Fusion Pixel ZH", sans-serif';
    const load = function (src) {
        return new Promise(function (resolve) {
            const img = new Image();
            img.onload = function () { resolve(img); };
            img.onerror = function () { resolve(null); };
            img.src = src;
        });
    };

    const lines = [
        t('Dear visitor,'),
        t('your letter reached Levy today.'),
        t('It was read by a bunny, folded once, and then eaten.')
    ];
    const about = subject ? t('Re:') + ' ' + subject : '';
    return Promise.all([
        load(asset('img/desk-bunny.png')),
        load(asset('img/bunny-tracks.png')),
        document.fonts ? document.fonts.load(font, lines.join('') + about + 'Aa').catch(function () {}) : null
    ]).then(function (parts) {
        const bunny = parts[0];
        const tracks = parts[1];
        ctx.imageSmoothingEnabled = false;
        ctx.textBaseline = 'top';
        ctx.font = font;

        // 纸和航空信边
        ctx.fillStyle = color('PaperCream');
        ctx.fillRect(0, 0, w, h);
        ['AirmailRed', 'AirmailBlue'].forEach(function (name, k) {
            ctx.fillStyle = color(name);
            for (let y = 0; y < h; y++) {
                for (let x = -h + k * 12; x < w + h; x += 24) {
                    if (y < 6 || y >= h - 6) ctx.fillRect(x + (y % 12), y, 7, 1);
                }
            }
        });
        ctx.fillStyle = color('ButtonShadow');
        ctx.fillRect(0, 0, w, 1);
        ctx.fillRect(0, h - 1, w, 1);
        ctx.fillRect(0, 0, 1, h);
        ctx.fillRect(w - 1, 0, 1, h);
        ctx.fillStyle = color('PaperRule');
        ctx.fillRect(200, 20, 1, h - 40);

        // 左边：正文
        if (tracks) ctx.drawImage(tracks, 96, h - 92);
        ctx.fillStyle = color('ButtonText');
        let y = 20;
        lines.forEach(function (line, i) {
            wrapText(ctx, line, 174).forEach(function (part) { ctx.fillText(part, 14, y); y += 18; });
            y += i === 0 ? 4 : 0;
        });
        if (about) {
            y += 6;
            ctx.fillStyle = color('AirmailBlue');
            ctx.fillText(fitText(ctx, about, 174), 14, y);
        }
        ctx.fillStyle = color('ButtonText');
        ctx.fillText('Godzilla', 14, h - 38);
        ctx.fillStyle = color('GrayText');
        ctx.fillText(t('Postmaster'), 14 + ctx.measureText('Godzilla ').width, h - 38);

        // 右边：地址线
        ctx.fillStyle = color('ButtonText');
        ctx.fillText(t('To: you'), 212, 132);
        ctx.fillStyle = color('PaperRule');
        ctx.fillRect(212, 150, 104, 1);
        ctx.fillRect(212, 172, 104, 1);

        // 邮票：四边打孔
        const sx = 250;
        const sy = 18;
        const sw = 68;
        const sh = 82;
        ctx.fillStyle = color('ButtonHilight');
        ctx.fillRect(sx, sy, sw, sh);
        ctx.fillStyle = color('PaperRule');
        ctx.fillRect(sx + 5, sy + 5, sw - 10, sh - 10);
        if (bunny) ctx.drawImage(bunny, 10, 2, sw - 10, 72, sx + 5, sy + 5, sw - 10, 72);
        ctx.fillStyle = color('ButtonShadow');
        for (let x = 0; x < sw; x += 6) {
            ctx.fillRect(sx + x + 3, sy - 1, 3, 1);
            ctx.fillRect(sx + x + 3, sy + sh, 3, 1);
        }
        for (let k = 0; k < sh; k += 6) {
            ctx.fillRect(sx - 1, sy + k + 2, 1, 3);
            ctx.fillRect(sx + sw, sy + k + 2, 1, 3);
        }
        ctx.fillStyle = color('PaperCream');
        for (let x = 0; x < sw; x += 6) {
            ctx.fillRect(sx + x, sy, 3, 2);
            ctx.fillRect(sx + x, sy + sh - 2, 3, 2);
        }
        for (let k = 0; k < sh; k += 6) {
            ctx.fillRect(sx, sy + k - 1, 2, 3);
            ctx.fillRect(sx + sw - 2, sy + k - 1, 2, 3);
        }

        // 邮戳：两圈 + 波浪线，压住邮票一角
        ctx.fillStyle = color('AirmailBlue');
        ring(ctx, 240, 86, 34);
        ring(ctx, 240, 86, 31);
        ctx.textAlign = 'center';
        ctx.fillText('HOPMAIL', 240, 66);
        ctx.fillText(pad2(date.getDate()) + '.' + pad2(date.getMonth() + 1) + '.' + String(date.getFullYear()).slice(2), 240, 80);
        ctx.fillText('LONDON', 240, 94);
        ctx.textAlign = 'left';
        for (let line = 0; line < 4; line++) {
            for (let x = 276; x < 326; x++) {
                ctx.fillRect(x, 72 + line * 8 + Math.round(Math.sin((x - 276) / 4) * 2), 1, 1);
            }
        }

        // 右下角的牙印：几个圆缺口连成一口，边上留一圈纸的断面
        const bites = [[w - 2, h - 34, 13], [w - 17, h - 24, 12], [w - 30, h - 8, 13], [w - 4, h - 6, 24]];
        ctx.fillStyle = color('ButtonShadow');
        bites.forEach(function (bite) { disc(ctx, bite[0], bite[1], bite[2] + 1); });
        ctx.globalCompositeOperation = 'destination-out';
        bites.forEach(function (bite) { disc(ctx, bite[0], bite[1], bite[2]); });
        ctx.globalCompositeOperation = 'source-over';
    });
}

// 硬边的圆环和圆（整像素，不抗锯齿）
function ring(ctx, cx, cy, r) {
    for (let y = -r; y <= r; y++) {
        for (let x = -r; x <= r; x++) {
            const d = Math.sqrt(x * x + y * y);
            if (d <= r && d > r - 1) ctx.fillRect(cx + x, cy + y, 1, 1);
        }
    }
}

function disc(ctx, cx, cy, r) {
    for (let y = -r; y <= r; y++) {
        const half = Math.round(Math.sqrt(r * r - y * y));
        ctx.fillRect(cx - half, cy + y, half * 2 + 1, 1);
    }
}

// 英文按词换行，中文按字换行
function wrapText(ctx, text, width) {
    const lines = [];
    let line = '';
    (text.match(/[\u2E80-\uFFEF]|[^\s\u2E80-\uFFEF]+\s*|\s+/g) || []).forEach(function (word) {
        const closing = /^[，。！？、：；）”]$/.test(word); // 标点不放在行首
        if (line && !closing && ctx.measureText((line + word).trimEnd()).width > width) {
            lines.push(line.trimEnd());
            line = '';
        }
        line += word;
    });
    if (line) lines.push(line.trimEnd());
    return lines;
}

function fitText(ctx, text, width) {
    if (ctx.measureText(text).width <= width) return text;
    let cut = Array.from(text);
    while (cut.length && ctx.measureText(cut.join('') + '...').width > width) cut.pop();
    return cut.join('') + '...';
}
