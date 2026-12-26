# HopMail（兔信）的收信程序

访客在主页的 HopMail 窗口写信 → 这个 Cloudflare Worker 检查内容 → 发到 Levy 的邮箱。
收件地址是加密变量 `MAIL_TO`，不写进仓库。

## 第一次开通

1. **验证收件邮箱。** Cloudflare 控制台 → Compute → Email Service → 目标地址（Destination addresses），添加收件邮箱，再点邮件里的确认链接。
2. **开通发信。** 同一处的 Email Sending → Onboard Domain，选 `levyflight.uk`。它只在 `cf-bounce` 子域名下加记录；根域名的 MX（Google）和已有的 DMARC 记录不变。确认页如果要改根域名的 MX，说明进错了（那是 Email Routing），退出来。
3. **登录、部署、填收件地址**（在本文件夹里运行）：

   ```bash
   npx wrangler login
   ```

   ```bash
   npx wrangler deploy
   ```

   ```bash
   npx wrangler secret put MAIL_TO
   ```

   ```bash
   openssl rand -hex 32 | npx wrangler secret put CHALLENGE_KEY
   ```

## 防刷

每封信要先点出兔子（`check.js` 出题），浏览器再算一秒左右（`src/js/mail-worker.js`）。一道题只能交一次，10 分钟过期。每个访客每分钟取题和发信各 10 次、每天 10 封，全站每天 100 封（`index.js` 的 `PER_DAY`，按 UTC 日期算）。

正在被刷时，在本文件夹里运行这条暂停收信，访客会看到“信箱暂时关闭”：

```bash
npx wrangler deploy --var PAUSED:1
```

恢复：

```bash
npx wrangler deploy
```

- 想让刷的人更费电：把 `check.js` 里 `WORK.bits` 加 1，计算量翻一倍（手机上也会慢一倍）。
- 换题目图片：改 `scripts/mail-pictures.py` 再运行，然后部署。
- 收件箱里已经有垃圾留言：Gmail 搜 `subject:"[主页留言]"`，全选删除。

## 改动

- 邮件排版和信纸在 `letter.js`；正文格式在 `src/js/mail-format.js`，和主页预览共用，改了它也要重新部署这里。
- 程序在 `index.js`，字数限制在 `LIMITS`，每分钟的频率在 `wrangler.jsonc` 的 `ratelimits`。`LIMITS` 要和 `src/js/mail.js` 的 `MAIL_MAX` 一致。
- 本地测试：在这里建 `.dev.vars`（不要提交），写 `MAIL_TO=test@example.com`、`CHALLENGE_KEY=test` 和 `ALLOWED_ORIGINS=http://localhost:8000`，运行 `npx wrangler dev --local`。邮件只会写进本地文件，不会真的发出去。
