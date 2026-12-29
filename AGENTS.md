# Repository Guidelines

## Project Structure & Module Organization

This repository is a static personal website served from the repository root. Entry pages live at `index.html` and `404.html`. Feature pages are under `src/page/`, JavaScript under `src/js/`, and styles under `src/css/`. Static assets are in `res/`, grouped by `fonts/`, `icon/`, and `img/`. Site metadata and PWA files live at the root: `manifest.json`, `sw.js`, `robots.txt`, `sitemap.xml`, and `projects.json` (the hand-maintained My Projects catalog, see below). Generated app data lives in `data/` (see Automation below).

The home page (`index.html`) is a Windows 95-style desktop built from these layers, loaded in this order:

| Layer | CSS | JS |
|---|---|---|
| Design tokens, fonts, reset, shared bevels | `base.css` | — |
| Interface language (English / 简体中文): `t()`, `ZH` dictionary, text-node translation | — | `i18n.js` |
| Desktop shell: taskbar, clock, shared actions/helpers | `index.css` | `main.js` |
| Popup menus, menu bars, right-click menus | `menu.css` | `menu.js` |
| Window manager: create/focus/min/max/close, drag, snap, window/taskbar menus, dialogs | `windows.css` | `window.js` |
| Desktop icons: selection, rubber-band select, right-click, Arrange Icons, Properties | `index.css` | `desktop.js` |
| Bunny gags' styles: cable page, blue screen, Bunnysweeper, defragmenter, the bunny's question, postcard | `fun.css` | — |
| Desktop pet: Godzilla the lionhead bunny peeking up in the bottom-right corner (sprite `res/img/desk-bunny.png`, made from her photo) | `index.css` | `deskbunny.js` |
| Apps that open inside windows | `instagram.css`, `browser.css`, `apps.css` | `projects.js`, `notepad.js`, `meterminal.js`, `instagram.js`, `browser.js`, `github.js`, `itch.js`, `bilibili.js`, `mypc.js` (Levy's PC: System Properties with the real machine specs in `LEVY_PC`), `recyclebin.js` (Recycle Bin: `RECYCLE_ITEMS`), `mail.js` (HopMail: visitors write to Levy; `mail-format.js` is its letter format; `mail-postcard.js` draws the receipt after sending), `bunnysweeper.js` (Bunnysweeper: `bunnysweeperwin()`), `defrag.js` (Disk Defragmenter: `defragwin()`; its `createDefrag()` is also a screen saver) |
| Bunny helper: the desktop bunny asks a question (`askBunny()` in `deskbunny.js`) after a long pause in Notepad or HopMail, at most once per visit; Writing Tips in the desktop bunny's right-click menu turns it off | `fun.css` | `bunnyhelper.js` |
| Blog news: the desktop bunny now and then announces a blog post from the last 30 days (`tellBunny()` in `deskbunny.js`); clicking the balloon opens it, and Blog News in her right-click menu turns it off. The list is `posts.json`, written by the blog repository's `hooks/bilingual.py` at every build | `index.css` | `bunnynews.js` |
| Blue screen: only from Run (`format c:`, `con\con`, `rm -rf /`, `bsod`), any key returns | `fun.css` | `bluescreen.js` |
| Find and Run dialogs (`findwin()`, `runDialog()`) | `apps.css` | `find.js` |
| Screen saver (idle timer, `runScreenSaver()`; settings in Display Properties → Screen Saver) | `index.css` | `screensaver.js` |
| Boot screen (once per tab session) and opt-in system sounds (`playSound()`, Start → Settings → Sounds; synthesized with Web Audio, no audio files) | `index.css`, `apps.css` | `startup.js` |
| Start menu (Programs, My Projects, Documents = recent items from `readRecent()`, Links, Settings, Find, Run) | `startmenu.css` | `startmenu.js` |
| Taskbar clock and Date/Time Properties | `apps.css` | `clock.js` |

Pages in `src/page/` and `404.html` are standalone mini pages with their own CSS/JS; they do not load the desktop layers.

## Build, Test, and Development Commands

There is no package manager or build step. Edit HTML, CSS, and JS directly.

- `python3 -m http.server 8000`: serve the site locally from the repo root.
- `open http://localhost:8000`: view the local site in a browser.
- `git status`: confirm changed files before committing.

Avoid opening files through `file://` when testing service worker behavior; use the local server instead.

## Coding Style & Naming Conventions

Keep everything plain HTML/CSS/JavaScript, dependency-free, with 4-space indentation (spaces, not tabs) in every file. Use descriptive names for page-specific files, such as `BunnyGame.html`, `BunnyGame.js`, and `BunnyGame.css`, and keep matching feature assets in `res/img/` or `res/icon/`.

### CSS rules

- **Tokens first.** Colors, fonts, cursors and z-index layers are defined once as custom properties in `src/css/base.css` (`--ButtonFace`, `--font-ui`, `--cursor-pointer`, `--z-menu`, …). Desktop CSS must use these variables instead of raw values; add a new token rather than repeating a literal in two places.
- **Reuse the bevels.** Win95 3D edges are `box-shadow` tokens in `base.css`: `--bevel-raised` (buttons), `--bevel-pressed`, `--bevel-window` (window/menu frames), `--bevel-sunken` (content/fields), `--bevel-shallow` (tray, status areas); `--etch-h` / `--etch-v` for divider lines and `--dither` for the checked/active pattern. Use `box-shadow: var(--bevel-…)` with `border: none` instead of hand-writing `border-color` quadruples.
- **One owner per selector.** Global element rules (`html`, `body`, `*`, `a`) live only in `base.css`. Component styles are scoped by a class prefix matching the feature (`.task-…`, `.start-menu-…`, `.instagram-…`).
- **Asset paths** in CSS are relative to the CSS file (`../../res/...`). Never use extra `../` segments that only work because the site is served at the domain root.
- **No inline styles from JS** for static looks; add a class in CSS. JS may set inline styles only for dynamic geometry (position, size, z-index).
- **Fonts:** UI text uses `--font-ui` (W95FA for Latin, then `Fusion Pixel ZH` for Chinese), monospace uses `--font-mono`. `res/fonts/fusion-pixel-zh.woff2` is Fusion Pixel Font 12px (SIL OFL, licence in `res/fonts/fusion-pixel-license/`) subset to GB2312 plus the site's Chinese; Chinese glyphs are crisp at 14px font size (`size-adjust`). If new content shows a rare character that falls back to a system font, regenerate the subset from the original release with fontTools.
- **Avatars** use `pixelAvatar(src, size, inset)` from `main.js`: a hard-edged pixel circle with a 1px gray-black outline, drawn 1:1 on a canvas (no CSS rounding or scaling).
- **Icons are pixel art shown at exactly 1:1.** Every icon has a native-size file and is displayed at that size: `res/icon/32/` for desktop, Start menu and dialog icons, `res/icon/16/` for title bars, taskbar, menus and links, `res/icon/20/` for browser toolbar buttons. Reference them with `icon16(name)` / `icon32(name)` in JS. Never scale an icon in CSS (no 48px→32px or 32px→16px); if a size is missing, draw or generate a native one, snapping colors to the icon's own palette so it stays crisp. New pixel icons follow the Win98 look: black outline, 1px highlight top-left, 1px shadow bottom-right, no anti-aliasing, muted colors (saturation about 70%) and Win98 256-color style ordered dithering (4×4 Bayer to the 216-color web-safe cube) for mid-tones and gradients; Win98 system grays, black and white stay solid.
- Avoid `!important`; it is acceptable only inside a media query that must beat geometry JS wrote inline.
- Z-index layers: windows use small increasing numbers from the window manager, `--z-taskbar` < `--z-menu` < `--z-overlay`.

### JavaScript rules

- Use `const`/`let`, never implicit globals, never string arguments to `setTimeout`/`setInterval`. Do not name variables `window` or `document`.
- Each file exposes a small set of named globals (desktop apps are functions like `instagramwin()`); everything else stays inside a function or IIFE.
- **Shared helpers live in `main.js`**: `asset(path)` for desktop asset URLs, `loadCatalog()` / `loadProjects()` / `projectsIn()` (the My Projects catalog), `projectKind()` / `projectIcon()` / `projectLinks()` (type, icon and platform links of a project), `openUrl(url)`, `openExternal(url)`, `isMobile`, and the `DesktopActions` registry. Desktop icons and Start menu items both trigger apps through `DesktopActions` via `data-action` / `data-href` attributes — do not add inline `onclick`/`ondblclick` handlers in HTML or JS.
- **All links open in Levy Browser.** Navigate with `openUrl(url)`, never `window.open` or `target="_blank"`; plain `<a href>` inside `#windows` is routed there automatically. `openExternal(url)` (a real new tab) is reserved for sites that refuse to be framed: the browser's fallback page and explicit menu items such as "Open on GitHub" or "Open in New Tab". To let another site of yours display inside the browser, add its host to `EMBEDDABLE_HOSTS` in `browser.js`. Sites that refuse to be framed and have no desktop app (Dribbble, DeviantArt, Steam, Chrome Web Store) are listed in `EXTERNAL_HOSTS` in `main.js`; `openUrl` opens them in a real new tab directly. URLs that belong to a desktop app (MeTerminal, GitHub, itch.io, Bilibili) are listed in `URL_APPS` in `main.js`; `openUrl` and the browser open that app's window instead, passing the URL so the app can select the matching item.
- When a page cannot be reached, Levy Browser shows the chewed-cable page (`about:cable`, `cablePage()` in `browser.js`); its images are in `CACHE_FILES` so it works offline.
- The sprites of Bunnysweeper, the cable page and the defragmenter are drawn by `scripts/bunny-sprites.py` (needs Pillow); change the script and rerun it instead of editing the PNGs.
- Desktop icons open on double-click on desktop and on single tap on mobile.
- **Menus** (right-click, menu bars, drop-down lists) always go through `menu.js`: `openPopupMenu(items, x, y)` and `createMenuBar(menus)`. Items are `'-'` or `{ label: '&Open', action, shortcut, disabled, checked, bold, icon, items }`; build them in a function at open time so disabled/checked state is current. Right-click handlers call `openPopupMenu` from a `contextmenu` listener; the browser's own context menu is suppressed globally except in text inputs.
- Dialog windows use `.dialog-wincontent` > `.dialog-panel` + `.dialog-buttons` with `.btn` / `.btn-default` push buttons.
- For questions and prompts use `messageBox({ title, message, icon, buttons })` and `inputDialog({ title, label, value })` from `window.js` (both return Promises); never `alert`/`confirm`/`prompt`. A window can set `win.beforeClose` (return `false` to stay open, e.g. to ask about unsaved changes); `closeWindow(win, true)` skips it.
- Notepad's built-in files are listed in `NOTEPAD_BUILTIN` (`notepad.js`) and live in `res/text/` (`AboutMe.md` uses light Markdown: headings, bold/italic, links, lists, quotes, `---`; `.md` files open in Notepad's Preview, which renders only that subset; a file can hold several languages separated by `<!-- lang:en -->` / `<!-- lang:zh -->` lines, and Preview then shows one language with a Translate button, defaulting to English); visitors' saved files stay in their own browser's `localStorage`.
- Register `document`/`window` level listeners once at load, never per window or per click; use event delegation for lists.
- Put data into the DOM with `textContent` / `createElement`. Use `innerHTML` only for static templates, and pass any data through `escapeHtml()`.
- Windows are always created with `createWindow(id, width, height, title, icon)` and appended with `openWindow(windowElement)`; app content goes into `.wincontent`, which CSS caps to the screen, so contents must also work at phone width (about 370px). Change a title later with `setWindowTitle(windowElement, title)`.
- **Interface language** lives in `i18n.js` (Start → Settings → Regional Settings; saved in the visitor's `localStorage`, applied after a reload). Write UI text in English; when you add a menu item, button, dialog or label, add its Chinese to `ZH` (menu labels keep the mnemonic as `文件(&F)`; strings with numbers or names go in `ZH_PATTERNS`). Content (project names, repo descriptions, Notepad text) is never translated; mark new content areas in `I18N_SKIP`.
- Comments may be Chinese or English; keep them short and explain *why*.

### Where things go: Programs, My Projects, Links

- **Programs** (Start menu) holds only the apps built into this desktop, the ones that open a window here: Levy Browser, Notepad, HopMail, MeTerminal, Bunnysweeper, Disk Defragmenter, GitHub, itch.io, Bilibili, Instagram.
- **My Projects** holds every work Levy made, one entry per work whichever platform it is on, in category folders (`categories` in `projects.json`: Games; AI & Robotics; Apps = full applications to install or host yourself; Generators = one click makes a new thing; Tools = small browser tools; Websites; Archive). The My Projects window, the Start menu's My Projects submenus, and Levy Browser's home page and Favorites all show this same catalog.
- **Links** holds places that are not works: the studio site, the blog, the FunPages collection, and Levy's social accounts (GitHub, itch.io, Bilibili and Instagram open the matching app; Dribbble, DeviantArt and Steam open in a new tab).
- Each project in `projects.json` has `name`, `category`, optional `year`, `description`, `icon` (its own 16/32 icon name; without one it gets the icon of the place it opens), and its addresses: `url` (its own web page), `itch`, `github`. Double-click opens `url`, else `itch`, else `github`; the others show as "Available on". Do not link private repositories.
- Optional `tags` say what a work is about (a category says what it is). Use only words from the `tags` list at the top of `projects.json`, 1–3 per work, and leave it out when none fits; a new word also needs its Chinese in `ZH`. Tags show in the My Projects side panel, in Go → Tags, and are searched by Find; keep them out of icon labels and the Start menu.
- Optional `cover` is a screenshot in `res/img/projects/` (240×180 JPEG); itch.io works get their itch cover automatically. Covers show as a preview when a work is selected, and as pixel thumbnails in the Large Icons view for works without an `icon` of their own.
- A work is marked NEW for 30 days after its release date: `released` in `projects.json`, else its itch.io publish date, else its GitHub repository's creation date.
- `loadCatalog()` merges `data/itch.json` in: an itch.io work whose URL matches a project's `itch` fills in its missing description and cover; one that matches nothing (a new release) is added at the top of Games or Tools by its itch.io classification. GitHub repositories are never added automatically.

### HTML rules

- Every page has `lang`, `<meta charset>`, `<meta name="viewport">`, and a meaningful `<title>`.
- Images get an `alt` (empty `alt=""` for decorative icons). Interactive desktop items carry `data-action` or `data-href`.

### When adding or removing files

- Add new desktop CSS/JS to `index.html` in layer order and to `CACHE_FILES` in `sw.js`, then bump `CACHE_VERSION`. Replacing an image or font under the same filename needs no bump: the service worker serves the cached copy and refreshes it in the background.
- Add new public pages to `sitemap.xml`.

## Automation

`.github/workflows/update-data.yml` runs `scripts/update-data.mjs` every day (and on demand from the Actions tab). The script fetches GitHub repositories (with per-language code sizes for the GitHub window's Statistics tab, from one GraphQL request that needs `GITHUB_TOKEN`; without it the previous statistics are kept), itch.io games and Bilibili videos for the accounts in its `ACCOUNTS` constant, plus Instagram posts when the `INSTAGRAM_TOKEN` secret is set (setup: `scripts/INSTAGRAM_SETUP.md`). It writes `data/github.json`, `data/itch.json`, `data/bilibili.json` and `data/instagram.json`, downloads Instagram images to `res/img/instagram/ig-<id>.jpg` (latest 12 only; stale `ig-*.jpg` files are deleted), and appends any new GitHub Pages project sites to `sitemap.xml`. The workflow commits only when something changed and then asks GitHub Pages to rebuild.

- Do not edit `data/*.json` by hand; change the script instead and run `node scripts/update-data.mjs` locally (Node 20+, no dependencies).
- The script identifies itself honestly, makes one request per source per run, and keeps the previous data when a source refuses or fails. Never add tricks to get around a site's bot protection.
- Play counts, stars and similar numbers alone only trigger a rewrite once a week; new videos, games or repositories are written immediately.
- `scripts/check-links.mjs` runs after the data update and checks the hand-written external links (`projects.json`, `index.html`, `AboutMe.md`, Levy Browser's favorites). 404 / 410 / unknown domains show as warnings in the Actions run, with a summary table; 403 / 429 / 5xx count only as "could not verify". It never changes files.
- `data/status.json` records when each source was last checked successfully and is rewritten every run (so there is one small bot commit a day); the GitHub, itch.io and Bilibili windows show that date as "Synced …" in the status bar, falling back to the data file's own `updated`.
- Apps read the files with `loadData(name)` from `main.js`. The Instagram window falls back to the built-in `INSTAGRAM_POSTS` when `data/instagram.json` does not exist.
- itch.io blocks page requests from GitHub's runners, so the workflow needs the `ITCH_API_KEY` secret (official API `https://api.itch.io/profile/games`, setup: `scripts/ITCH_SETUP.md`); without it the script parses the profile page, which only works locally.
- Secrets: `INSTAGRAM_TOKEN` (Instagram long-lived token, refreshed every run) and optional `GH_PAT` (fine-grained token with this repo's "Secrets: Read and write", used to save the refreshed token). Never print or commit tokens; all Instagram requests go through `instagramGet`, which strips the token from error messages.
- GitHub disables scheduled workflows after 60 days without repository activity; re-enable it from the Actions tab if that happens.

### HopMail

HopMail (兔信, a Hotmail joke: the bunny delivers) posts to the Cloudflare Worker in `workers/mail/` (`https://letters.levyflight.uk/`), which checks the message and e-mails it to Levy. Before sending, the visitor clicks the bunny among six pictures and the browser does about a second of hashing (`mail-worker.js`); the Worker accepts each challenge once and caps mails per visitor and per day. `src/js/mail-format.js` (bold, italic, links, lists, quotes) is imported by the Worker too, so the preview and the delivered e-mail match: after changing it, redeploy the Worker. Drafts stay in the visitor's `localStorage`. After sending, `feedBunny()` in `deskbunny.js` makes the desktop bunny eat the letter. It is deployed separately with `npx wrangler deploy`; pushing this repository does not update it. The address it delivers to is the Worker secret `MAIL_TO`: never write it in the repository or the page. The My E-mail button opens a filled-in `mailto:` in the visitor's own mail program, addressed to the public address in `MAIL_ADDRESS`. Setup and local testing: `workers/mail/README.md`.

### My status

`my-status.json` holds the levels shown on the itch.io profile and in Levy's PC → General. `.github/workflows/my-status.yml` ("Set my status", a form in the Actions tab; Studio Hub triggers the same one) runs `scripts/my-status.mjs`, which changes the numbers and draws `res/img/status/<id>.svg`. The itch.io profile links to those files and to `res/img/itch-icons.png`, `res/img/desk-bunny.png`, `res/fonts/w95fa.woff2` and several `res/icon/16/` icons: don't rename them.

## Testing Guidelines

No automated test framework is configured. For each change, run the local server and manually verify the affected pages in a desktop browser. Check the console for errors, confirm links and double-click window actions still work, and test responsive behavior when editing layout. If you change `sw.js`, `manifest.json`, or cached assets, test in a fresh/incognito session or clear site data to avoid stale cache results.

## Commit & Pull Request Guidelines

Recent commits use short, imperative summaries, for example `Update index.html`, `fix url`, or Chinese summaries such as `更新 sitemap.xml，添加多个页面链接`. Keep commit subjects concise and focused on the visible change. Pull requests should include a short description, list touched pages or features, note manual browser checks performed, and include screenshots or screen recordings for UI changes.

## Security & Configuration Tips

Do not commit secrets, private keys, or analytics credentials. Keep external links intentional and update `sitemap.xml` when adding public pages. When adding new static assets, prefer compressed formats and verify relative paths from the page that consumes them.
