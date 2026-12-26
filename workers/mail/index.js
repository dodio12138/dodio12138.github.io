// 主页 Mail 窗口（src/js/mail.js）的收信程序：检查留言，再发到 Levy 的邮箱。
// 收件地址不写在仓库里，用 `wrangler secret put MAIL_TO` 设置；部署步骤见 README.md。

const LIMITS = { from: 254, subject: 150, message: 5000, body: 32 * 1024 };
const EMAIL = /^[^\s@<>"',;:\\()[\]]+@[^\s@<>"',;:\\()[\]]+\.[^\s@<>"',;:\\()[\]]+$/;

function reply(status, data, origin) {
    const headers = { 'Content-Type': 'application/json', 'Vary': 'Origin' };
    if (origin) headers['Access-Control-Allow-Origin'] = origin;
    return new Response(JSON.stringify(data), { status: status, headers: headers });
}

// 单行字段去掉换行和控制字符，避免混进邮件头
function oneLine(value) {
    return String(value || '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim();
}

export default {
    async fetch(request, env) {
        const origin = request.headers.get('Origin');
        if (!origin || !env.ALLOWED_ORIGINS.split(',').includes(origin)) return reply(403, { error: 'origin' });

        if (request.method === 'OPTIONS') {
            return new Response(null, { status: 204, headers: {
                'Access-Control-Allow-Origin': origin,
                'Access-Control-Allow-Methods': 'POST',
                'Access-Control-Allow-Headers': 'Content-Type',
                'Access-Control-Max-Age': '86400',
                'Vary': 'Origin'
            } });
        }
        if (request.method !== 'POST') return reply(405, { error: 'method' }, origin);

        // 每个访客每分钟 3 封，全站每分钟 20 封
        const visitor = request.headers.get('CF-Connecting-IP') || 'unknown';
        const allowed = (await env.PER_VISITOR.limit({ key: visitor })).success && (await env.EVERYONE.limit({ key: 'all' })).success;
        if (!allowed) return reply(429, { error: 'rate' }, origin);

        const raw = await request.text();
        if (raw.length > LIMITS.body) return reply(413, { error: 'size' }, origin);
        let data;
        try { data = JSON.parse(raw); } catch (error) { data = null; }
        if (!data || typeof data !== 'object') return reply(400, { error: 'format' }, origin);

        // 隐藏的陷阱字段：人看不到，填了的是机器人；假装成功，不告诉它被识破
        if (data.fax) return reply(200, { ok: true }, origin);

        const from = oneLine(data.from);
        const subject = oneLine(data.subject);
        const message = String(data.message || '').replace(/\u0000/g, '').trim();
        if (from && (from.length > LIMITS.from || !EMAIL.test(from))) return reply(400, { error: 'from' }, origin);
        if (!message) return reply(400, { error: 'empty' }, origin);
        if (subject.length > LIMITS.subject || message.length > LIMITS.message) return reply(413, { error: 'size' }, origin);

        const mail = {
            to: env.MAIL_TO,
            from: { email: env.MAIL_FROM, name: "Levy's Desktop" },
            subject: '[主页留言] ' + (subject || '（无主题）'),
            text: message + '\n\n--\n来自：' + (from || '没有留邮箱，无法回复') + '\n发自：' + origin
        };
        if (from) mail.replyTo = from; // 在邮箱里直接点“回复”就能回给访客

        try {
            await env.EMAIL.send(mail);
        } catch (error) {
            console.error('send failed', error.code || '', error.message);
            return reply(502, { error: 'send' }, origin);
        }
        return reply(200, { ok: true }, origin);
    }
};
