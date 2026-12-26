// HopMail 的信件格式：窗口里的预览（mail.js）和收信程序（workers/mail）用同一份，保证所见即所得。
// 支持 **粗体**、*斜体*、[文字](网址)、- 列表、> 引用，换行照原样保留。
// 先整体转义，再只生成下面几种标签，链接只认 http(s)，所以信里塞不进图片或脚本。

const LETTER_PAPERS = ['plain', 'lined', 'airmail', 'bunny'];

// options.styles：标签 → 行内样式（邮件里用）；options.showUrls：在链接文字后面写出真实网址
function renderLetter(source, options) {
    const styles = (options && options.styles) || {};
    const showUrls = Boolean(options && options.showUrls);
    const kept = [];

    function open(tag, attributes) {
        return '<' + tag + (attributes || '') + (styles[tag] ? ' style="' + styles[tag] + '"' : '') + '>';
    }

    // 链接先换成占位符，避免网址里的 * 被当成斜体
    function keep(url, label) {
        const plain = label === url;
        kept.push(open('a', ' href="' + url + '" rel="noopener noreferrer nofollow"') + label + '</a>' + (showUrls && !plain ? ' (' + url + ')' : ''));
        return '\u0001' + (kept.length - 1) + '\u0002';
    }

    function inline(text) {
        return text
            .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/gi, function (match, label, url) { return keep(url, label); })
            .replace(/https?:\/\/(?:(?!&quot;|&lt;|&gt;|&#39;)[^\s\u0001\u0002<>)\u3000-\u303f\uff00-\uffef])+/gi, function (url) { return keep(url, url); })
            .replace(/\*\*([^*\n]+)\*\*/g, open('strong') + '$1</strong>')
            .replace(/(^|[^*\w])\*([^*\s](?:[^*\n]*[^*\s])?)\*(?![*\w])/g, '$1' + open('em') + '$2</em>')
            .replace(/\u0001(\d+)\u0002/g, function (match, i) { return kept[i]; });
    }

    const lines = String(source)
        .replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f]/g, '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
        .split('\n');
    const out = [];
    let kind = '';
    let block = [];

    function flush() {
        if (kind === 'list') out.push(open('ul') + block.map(function (item) { return open('li') + inline(item) + '</li>'; }).join('') + '</ul>');
        else if (kind === 'quote') out.push(open('blockquote') + block.map(inline).join('<br>') + '</blockquote>');
        else if (kind === 'text') out.push(open('p') + block.map(inline).join('<br>') + '</p>');
        kind = '';
        block = [];
    }

    lines.forEach(function (line) {
        const item = line.match(/^\s*[-*]\s+(.*)$/);
        const quote = line.match(/^\s*&gt;\s?(.*)$/);
        const next = !line.trim() ? '' : item ? 'list' : quote ? 'quote' : 'text';
        if (next !== kind) flush();
        kind = next;
        if (next) block.push(item ? item[1] : quote ? quote[1] : line);
    });
    flush();
    return out.join('\n');
}

globalThis.renderLetter = renderLetter;
globalThis.LETTER_PAPERS = LETTER_PAPERS;
