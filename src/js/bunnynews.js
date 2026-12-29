// 兔子播报：博客有新文章时，桌面右下角的兔子隔一阵随机说一句，点气泡就打开那篇（气泡在 deskbunny.js 的 tellBunny）。
// 文章清单是博客构建时生成的 posts.json，发了新文章这边不用改。
// 只播最近 30 天的；点开过的不再播；兔子右键菜单 Blog News 可以关掉。对外：bunnyNewsOn()、setBunnyNews(on)

const BUNNY_NEWS_KEY = 'levy95-bunny-news';
const BUNNY_NEWS_READ = 'levy95-bunny-news-read';
const BUNNY_NEWS_URL = 'https://dodio12138.github.io/blog/posts.json';
const BUNNY_NEWS_DAYS = 30;     // 和 My Projects 的 NEW 标记一样长

function bunnyNewsOn() {
    try { return localStorage.getItem(BUNNY_NEWS_KEY) !== 'off'; } catch (error) { return true; }
}

function setBunnyNews(on) {
    try {
        if (on) localStorage.removeItem(BUNNY_NEWS_KEY);
        else localStorage.setItem(BUNNY_NEWS_KEY, 'off');
    } catch (error) { /* 无痕模式：只在本次生效 */ }
}

(function () {
    const LEADS = [
        'Fresh post, still warm:',
        'I sat on Levy\'s new post:',
        'Levy wrote something. I only chewed the corner:',
        'Psst. New on the blog:',
        'I can\'t read, but this one smells new:'
    ];
    const read = new Set();
    try { JSON.parse(localStorage.getItem(BUNNY_NEWS_READ) || '[]').forEach(function (url) { read.add(url); }); } catch (error) { /* 忽略 */ }

    let posts = [];
    let lastLead = -1;
    let told = false;

    // 一篇文章两种语言算一篇：地址按固定顺序取，换了界面语言也认得
    function idOf(post) {
        return (post.en || post.zh).url;
    }

    function unread() {
        return posts.filter(function (post) { return !read.has(idOf(post)); });
    }

    function markRead(post) {
        read.add(idOf(post));
        // 只留还会播的，不让记录越攒越多
        const kept = posts.map(idOf).filter(function (id) { return read.has(id); });
        try { localStorage.setItem(BUNNY_NEWS_READ, JSON.stringify(kept)); } catch (error) { /* 忽略 */ }
    }

    function tell() {
        const list = unread();
        if (!list.length) return;       // 都看过了，这次访问不再排下一句
        let shown = false;
        if (bunnyNewsOn() && !document.hidden) {
            // 第一句说最新的，之后随机
            const post = told ? list[Math.floor(Math.random() * list.length)] : list[0];
            const text = post[LANG] || post.en || post.zh;
            let n;
            do { n = Math.floor(Math.random() * LEADS.length); } while (n === lastLead);
            shown = tellBunny({
                lead: LEADS[n],
                title: text.title,
                action: function () { markRead(post); openUrl(text.url); }
            });
            if (shown) { told = true; lastLead = n; }
        }
        // 没说成（被窗口挡住、正忙）就过一会儿再试
        setTimeout(tell, shown ? 90000 + Math.random() * 150000 : 15000);
    }

    fetch(BUNNY_NEWS_URL).then(function (response) {
        return response.ok ? response.json() : [];
    }).then(function (all) {
        const since = Date.now() - BUNNY_NEWS_DAYS * 86400000;
        posts = all.filter(function (post) { return Date.parse(post.date) >= since; });
        setTimeout(tell, 6000 + Math.random() * 8000);
    }).catch(function () { /* 离线或博客打不开：她就不提这事 */ });
})();
