// 把访客的信排成 HTML 邮件：正文用和主页预览同一份格式，信纸用邮箱都认得的行内样式近似
import '../../src/js/mail-format.js';

const PAPERS = {
    plain: { background: '#ffffff', border: '1px solid #c0c0c0', name: '白纸' },
    lined: { background: '#fbfdff', border: '1px solid #b8d0e8', left: '3px double #e08080', name: '横格纸' },
    airmail: { background: '#fffdf5', border: '1px solid #c0c0c0', stripes: true, name: '航空信' },
    bunny: { background: '#fff6f2', border: '1px solid #f0c8c0', name: '兔子脚印' }
};
const STYLES = {
    p: 'margin:0 0 14px',
    ul: 'margin:0 0 14px;padding-left:22px',
    li: 'margin:0 0 4px',
    blockquote: 'margin:0 0 14px;padding:2px 12px;border-left:3px solid #000080;color:#555555',
    a: 'color:#0000ee'
};

function escape(text) {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// 航空信封的红白蓝斜纹边，用一排色块代替
function stripes() {
    const cells = Array.from({ length: 24 }, function (_, i) {
        return '<td height="6" style="height:6px;line-height:6px;font-size:0;background:' + ['#cc3333', '#ffffff', '#336699', '#ffffff'][i % 4] + '">&nbsp;</td>';
    }).join('');
    return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>' + cells + '</tr></table>';
}

export function paperId(value) {
    return globalThis.LETTER_PAPERS.includes(value) ? value : 'plain';
}

export function letterHtml(letter) {
    const paper = PAPERS[paperId(letter.paper)];
    const edge = paper.stripes ? stripes() : '';
    return '<!doctype html><html><head><meta charset="utf-8"></head><body><div style="padding:16px;background:#ffffff">'
        + '<div style="max-width:600px;margin:0 auto;border:' + paper.border + ';background:' + paper.background + '">' + edge
        + '<div style="padding:22px 26px 10px;font:15px/1.6 Georgia,serif;color:#222222' + (paper.left ? ';margin-left:22px;border-left:' + paper.left : '') + '">'
        + globalThis.renderLetter(letter.message, { styles: STYLES, showUrls: true }) + '</div>' + edge + '</div>'
        + '<p style="max-width:600px;margin:10px auto 0;font:12px/1.6 sans-serif;color:#888888">'
        + escape(letter.from ? '来自 ' + letter.from + '，直接回复就能回信' : '对方没有留邮箱，无法回复') + ' · ' + paper.name + ' · HopMail 🐇</p></div></body></html>';
}
