# 主页 Mail 窗口的收信程序

访客在主页的 Mail 窗口写信 → 这个 Cloudflare Worker 检查内容 → 发到 Levy 的邮箱。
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

## 改动

- 程序在 `index.js`，字数和频率限制在 `index.js` 的 `LIMITS` 和 `wrangler.jsonc` 的 `ratelimits`。`LIMITS` 要和 `src/js/mail.js` 的 `MAIL_MAX` 一致。
- 本地测试：在这里建 `.dev.vars`（不要提交），写 `MAIL_TO=test@example.com` 和 `ALLOWED_ORIGINS=http://localhost:8000`，运行 `npx wrangler dev --local`。邮件只会写进本地文件，不会真的发出去。
