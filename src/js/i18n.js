// 界面语言：English / 简体中文（开始 → 设置 → 区域设置）。
// 选择保存在访客自己浏览器的 localStorage 里，和 Win98 一样“重新启动”（刷新页面）后生效。
//
// 翻译只针对界面文字，作品名、仓库说明、视频标题、记事本正文等内容保持原样：
// - t(text)：按 ZH 字典逐字匹配，再试 ZH_PATTERNS（带数字、文件名的动态文字）
// - menuLabel()（菜单、选项卡）和窗口标题在生成时调用 t()
// - 其余由 createEl 写入的界面文字，由下面的文本节点翻译在插入页面时统一处理，
//   这样各个应用不用逐个改代码；I18N_SKIP 里的区域是内容，不翻译

const LANG_KEY = 'levy95-language';
const LANGUAGES = [
    { value: 'en', name: 'English (United States)' },
    { value: 'zh', name: '中文 (简体)' }
];

const LANG = (function () {
    let value = null;
    try { value = localStorage.getItem(LANG_KEY); } catch (error) { /* 无痕模式等 */ }
    return value === 'zh' ? 'zh' : 'en';
})();

function saveLanguage(value) {
    try { localStorage.setItem(LANG_KEY, value); } catch (error) { /* 无痕模式等：只在本次生效 */ }
}

const ZH = {
    // ---------- 菜单（Win98 中文版写法：文件(F)） ----------
    '&File': '文件(&F)', '&Edit': '编辑(&E)', '&View': '查看(&V)', '&Go': '转到(&G)',
    'F&avorites': '收藏(&A)', '&Help': '帮助(&H)',
    '&Programs': '程序(&P)', '&My Projects': '我的项目(&M)', '&Games': '游戏(&G)', '&Tools': '工具(&T)',
    '&Links': '链接(&L)', '&Settings': '设置(&S)', 'Sh&ut Down...': '关闭系统(&U)...',
    '&Open': '打开(&O)', '&Open...': '打开(&O)...', '&Close': '关闭(&C)', 'E&xit': '退出(&X)',
    '&New': '新建(&N)', '&Save': '保存(&S)', 'Save &As...': '另存为(&A)...', '&Download as .txt': '下载为 .txt(&D)',
    '&Undo': '撤消(&U)', 'Cu&t': '剪切(&T)', '&Copy': '复制(&C)', '&Paste': '粘贴(&P)', 'De&lete': '删除(&L)',
    '&Delete': '删除(&D)', 'Select &All': '全选(&A)', 'Time/&Date': '时间/日期(&D)',
    '&Find...': '查找(&F)...', 'Find &Next': '查找下一个(&N)', '&Word Wrap': '自动换行(&W)',
    '&Status Bar': '状态栏(&S)', '&Links Bar': '链接栏(&L)', '&Preview': '预览(&P)', '&Source': '源文件(&S)',
    '&Language': '语言(&L)', 'Lar&ge Icons': '大图标(&G)', '&Details': '详细资料(&D)', '&List': '列表(&L)',
    '&Grid': '网格(&G)', 'Arrange &Icons': '排列图标(&I)', 'by &Name': '按名称(&N)', 'by &Type': '按类型(&T)',
    '&Refresh': '刷新(&R)', 'P&roperties': '属性(&R)', 'R&estore': '还原(&E)', '&Restore': '还原(&R)',
    'Mi&nimize': '最小化(&N)', 'Ma&ximize': '最大化(&X)',
    '&Cascade Windows': '层叠窗口(&C)', '&Minimize All Windows': '最小化所有窗口(&M)',
    '&Restore All Windows': '还原所有窗口(&R)', '&Adjust Date/Time': '调整日期/时间(&A)',
    '&Back': '后退(&B)', '&Forward': '前进(&F)', 'Sto&p': '停止(&P)', '&Home Page': '主页(&H)',
    '&Back to List': '返回列表(&B)', '&Back to Photos': '返回照片(&B)', '&View Photo': '查看照片(&V)',
    '&Copy Link': '复制链接(&C)', '&Copy Address': '复制地址(&C)', '&Copy Shortcut': '复制快捷方式(&C)',
    'Copy &Profile Link': '复制主页链接(&P)', 'Open in &New Tab': '在新标签页中打开(&N)',
    'Open in New &Tab': '在新标签页中打开(&T)', 'Open Levy &Browser': '打开 Levy 浏览器(&B)',
    'Visit &Website': '访问网站(&W)', '&Search': '搜索(&S)', '&Play': '播放(&P)',
    '&Newest First': '最新优先(&N)', '&Most Played': '播放最多(&M)', 'Empty Recycle &Bin': '清空回收站(&B)',
    'View devices by &type': '按类型查看设备(&T)', 'View devices by &connection': '按连接查看设备(&C)',
    '&General': '常规(&G)', 'Status': '状态', 'Skills': '技能', 'Health': '体力', 'Attack': '攻击', 'Defence': '防御', 'Code': '代码', 'Camera': '摄影', 'Art': '美术', 'Ideas': '点子', 'The status could not be read.': '读不到状态。', '&Device Manager': '设备管理(&D)', '&Performance': '性能(&P)',
    '&Date/Time': '日期/时间(&D)', '&Time Zone': '时区(&T)', '&Regional Settings': '区域设置(&R)',
    '&Pet': '摸摸(&P)', '&Feed Grass': '喂草(&F)',
    'Open on &GitHub': '在 GitHub 上打开(&G)', 'Open Profile on &GitHub': '在 GitHub 上打开主页(&G)',
    'Open on &Bilibili': '在 Bilibili 上打开(&B)', 'Open &Space Page': '打开空间主页(&S)',
    '&Open on Instagram': '在 Instagram 上打开(&O)', 'Open &Profile on Instagram': '在 Instagram 上打开主页(&P)',
    'Open &Profile on itch.io': '在 itch.io 上打开主页(&P)',
    'Open &Lévy Flight Studio on itch.io': '在 itch.io 上打开列维飞行工作室(&L)',

    // ---------- 桌面、开始菜单、窗口标题 ----------
    "Levy's PC": 'Levy 的电脑', 'Recycle Bin': '回收站', 'Levy Browser': 'Levy 浏览器',
    'My Projects': '我的项目', "Dodio's Blog": 'Dodio 的博客', 'Notepad': '记事本',
    'Lévy Flight': '列维飞行', 'Lévy Flight Studio': '列维飞行工作室',
    'Start': '开始', 'Display Properties': '显示 属性', 'Date/Time': '日期/时间',
    'Date/Time Properties': '日期/时间 属性', 'System Properties': '系统 属性',
    'Regional Settings': '区域设置', 'Regional Settings Properties': '区域设置 属性',
    'Untitled - Notepad': '无标题 - 记事本', 'Untitled': '无标题', 'Save As': '另存为', 'Find': '查找',
    'All on itch.io': 'itch.io 上的全部作品', 'Open My Projects Folder': '打开“我的项目”文件夹',

    // ---------- 开始菜单：Documents / Find / Run / Sounds ----------
    '&Documents': '文档(&D)', '&Find...': '查找(&F)...', '&Run...': '运行(&R)...', 'Sounds': '声音',
    'Clear Documents': '清除文档列表', 'Programs': '程序',
    'Find: All Files': '查找: 所有文件', '&Named:': '名称(&N):', 'Find Now': '开始查找', 'New Search': '新搜索',
    '&New Search': '新搜索(&N)', 'In Folder': '所在文件夹', 'Type a name to search.': '输入名称开始搜索。',
    'Looks in Programs, My Projects, Notepad files, GitHub repositories and Bilibili videos.': '在程序、我的项目、记事本文件、GitHub 仓库和 Bilibili 视频中查找。',
    'Text Document': '文本文档', 'Video': '视频',
    'Run': '运行', '&Open:': '打开(&O):', 'Browse...': '浏览...',
    'Type the name of a program, project or file, or an Internet address, and Levy95 will open it for you.': '请输入程序、项目或文件的名称，或者网址，Levy95 将为你打开它。',
    '&Background': '背景(&B)', '&Screen Saver': '屏幕保护程序(&S)', '&Wait:': '等待(&W):', 'minutes': '分钟',
    'Pre&view': '预览(&V)', '(None)': '（无）', 'Flying Bunnies': '飞翔的兔子', 'Project Slideshow': '作品幻灯片',
    'Sounds Properties': '声音 属性', 'Play system sounds': '播放系统声音', 'Events:': '事件:', 'Preview': '试听',
    'Levy95 can play a short sound when it starts, shows a message or shuts down. Sounds are off until you turn them on here.':
        'Levy95 可以在启动、弹出提示和关机时播放一小段声音。在这里打开之前，声音一直是关闭的。',
    'Start Levy95': '启动 Levy95', 'Asterisk': '星号', 'Exclamation': '感叹号', 'Exit Levy95': '退出 Levy95',
    'Starting Levy95...': '正在启动 Levy95...', 'NEW': '新',
    'Open on &itch.io': '在 itch.io 上打开(&I)', 'View &Source on GitHub': '在 GitHub 上查看源码(&S)',
    'Show in My &Projects': '在“我的项目”中显示(&P)', 'Also on itch.io': '也发布在 itch.io', 'Source on GitHub': 'GitHub 上的源码',

    // ---------- HopMail（兔信） ----------
    'HopMail': '兔信', 'New Message': '新邮件', 'Write to me. The bunny delivers.': '给我写信，兔子负责送。', '&Send Message': '发送邮件(&S)', 'Send': '发送',
    'Send from &My E-mail': '用我的邮箱发送(&M)', 'My E-mail': '用我的邮箱',
    'Open this message in your own mail program': '在你自己的邮件程序里打开这封信',
    'Nothing opened? Use Send instead.': '没有反应？请直接点“发送”。',
    'This message is too long to pass on, so it has been copied. Paste it into the e-mail that opens.': '正文太长，已经复制好了。请粘贴到接下来打开的邮件里。',
    'This message is too long to pass on. Copy the text into your own e-mail.': '正文太长，请自己复制到你的邮件里。',
    'Are You Human?': '你是人类吗？', 'Click the bunny to send your letter.': '点出兔子，信就寄出去。', 'Other Pictures': '换一组', 'Picture': '图片',
    'Checking...': '正在检查...', 'That was not the bunny. Try again.': '那不是兔子，再试一次。',
    'That took too long. Click the bunny once more.': '等得太久了，请再点一次兔子。',
    'The mailbox is full for today. Try again tomorrow, or use the My E-mail button.': '今天的信箱满了。请明天再试，或者点“用我的邮箱”。',
    'The mailbox is closed for now. Please use the My E-mail button.': '信箱暂时关闭了，请点“用我的邮箱”。',
    'Cut': '剪切', 'Copy': '复制', 'Paste': '粘贴', 'To:': '收件人：', 'From:': '发件人：', 'Subject:': '主题：', 'Message': '正文',
    'Your e-mail, if you want a reply': '你的邮箱，想收到回信就填', 'Sending message...': '正在寄出...',
    'The e-mail address does not look right. Correct it, or leave it empty.': '邮箱地址好像不对。请改正，或者留空。',
    'The message is empty. Write something first.': '邮件还是空的，先写点什么吧。',
    'Your letter has been sent. Thank you!': '信已经寄出，谢谢！', 'Delivered to Levy. Yum!': '信送到 Levy 那儿了，真好吃！',
    'Too many messages at once. Wait a minute, then try again.': '发得太快了，请等一分钟再试。',
    'The message could not be sent. Your text is still here, so you can try again.': '邮件没有发出去。写好的内容还在，可以再试一次。',
    'This letter has not been sent. Close it anyway?': '这封信还没有寄出，确定要关闭吗？',
    'Write to Levy. Godzilla the bunny delivers.': '给 Levy 写信，由兔子 Godzilla 送达。',
    'Your letter goes straight to my inbox and is not shown on this site.': '信直接进我的收件箱，不会显示在网站上。',
    'The bunny is on the way...': '兔子出发了...', 'Draft saved': '草稿已保存', 'Draft restored': '已恢复上次的草稿',
    '&Discard Draft': '丢弃草稿(&D)', 'Throw this draft away?': '要丢掉这份草稿吗？',
    'F&ormat': '格式(&O)', '&Bold': '加粗(&B)', '&Italic': '斜体(&I)', 'Bulleted &List': '项目符号(&L)', '&Quote': '引用(&Q)',
    'Insert Lin&k...': '插入链接(&K)...', '&Stationery': '信纸(&S)', 'Bold': '加粗', 'Italic': '斜体', 'Bulleted List': '项目符号', 'Quote': '引用',
    'Insert Link': '插入链接', 'Preview Letter': '预览', 'Stationery': '信纸', '&Address:': '网址(&A)：', 'bold text': '粗体文字', 'italic text': '斜体文字',
    'Plain Paper': '白纸', 'Lined Paper': '横格纸', 'Airmail': '航空信', 'Bunny Tracks': '兔子脚印',
    'Levy\'s time:': 'Levy 那边', 'Levy is probably asleep:': 'Levy 可能睡了', 'London time': '伦敦时间',

    // ---------- 兔子的恶作剧：断网页、蓝屏、扫雷、碎片整理、助手、回执 ----------
    'The cable was delicious.': '网线真好吃。', 'She did it again.': '她又咬了一口。', 'No connection': '没有连接', 'Repair': '修好它',
    'The page cannot be reached. Godzilla the bunny has chewed through the network cable.': '连不上这个网页。兔子 Godzilla 把网线咬断了。',
    'Check your own Internet connection too. She may not have been working alone.': '也看看你自己的网络，她可能还有同伙。',
    'Repairing the cable...': '正在接网线...', 'Cable not connected': '网线没有接好',
    'A fatal carrot has occurred at 0xBUNNY in VXD GODZILLA(01) + 0000C4RR. The current snack will be terminated.': '在 VXD GODZILLA(01) + 0000C4RR 的 0xBUNNY 处发生致命胡萝卜错误。当前零食将被终止。',
    'Press any key to return to the desktop.': '按任意键回到桌面。', 'If the carrot persists, feed it to the bunny in the corner.': '如果胡萝卜仍然存在，请喂给角落里的兔子。',
    'Press any key to continue': '按任意键继续',
    'Drive C: was not formatted. The bunny ate the command first.': 'C 盘没有被格式化。命令先被兔子吃了。',
    'This is Levy95. We do not remove files here, we lose them.': '这里是 Levy95。我们不删文件，只会弄丢。',
    'You remembered the oldest crash in the book.': '这么老的死机方法你还记得。', 'You asked for it, politely.': '是你自己要看的，还挺客气。',
    'Bunnysweeper': '兔子扫雷', '&Game': '游戏(&G)', '&Beginner': '初级(&B)', '&Intermediate': '中级(&I)', '&Expert': '高级(&E)',
    'Beginner': '初级', 'Intermediate': '中级', 'Expert': '高级', 'Best &Times...': '最好成绩(&T)...', 'Best Times': '最好成绩',
    '&How to Play': '怎么玩(&H)', 'New game': '新的一局',
    'Bunnies are asleep under some of the squares. A number tells how many of its neighbours hide one. Dig up everything else without waking them, and plant a carrot where you think one sleeps.':
        '有些格子下面睡着兔子。数字表示周围有几只。把其余的格子都挖开，别吵醒它们；觉得哪里有兔子，就插一根胡萝卜。',
    'No bunnies are harmed. They are only annoyed.': '没有兔子受伤，它们只是有点烦。',
    'Click to dig, right-click for a carrot': '单击挖开，右键插胡萝卜', 'Tap to dig, hold to plant a carrot': '点一下挖开，按住插胡萝卜',
    'You woke everyone up.': '全被你吵醒了。', 'Everyone is still asleep. Shh.': '大家都还睡着，嘘。', 'Nobody woke up. Well dug!': '一只都没醒，挖得好！',
    'bunny': '兔子', 'carrot': '胡萝卜', 'covered': '未挖开', 'empty': '空',
    'Disk Defragmenter': '磁盘碎片整理', 'Defragmenting Drive C...': '正在整理 C 盘...', 'The bunny took 1% back.': '兔子叼走了 1%。',
    'Everything is where it belongs, for now.': '都放回原位了，暂时。', 'Tidy! I give it a day.': '真整齐！我看能撑一天。',
    'Point at a block to see whose it is.': '指着方块，看看是哪个作品。', 'Free space': '可用空间',
    'Pause': '暂停', 'Resume': '继续', 'Start Again': '再来一次', 'Close': '关闭',
    '&Blog News': '博客播报(&B)', 'Fresh post, still warm:': '刚出炉的文章，还热着：', 'I sat on Levy\'s new post:': '我刚在 Levy 的新文章上趴过：',
    'Levy wrote something. I only chewed the corner:': 'Levy 写了新东西，我只啃了个角：',
    'Psst. New on the blog:': '嘘，博客有新文章：', 'I can\'t read, but this one smells new:': '我不识字，但这篇闻着很新：',
    '&Writing Tips': '写作提示(&W)', 'Yes, please': '好啊', 'Don\'t show me this again': '不再提示',
    'It looks like you\'re writing a letter. Would you like me to eat it?': '你好像在写信。需要我吃掉它吗？',
    'It looks like you\'re writing something. Would you like me to eat it?': '你好像在写东西。需要我吃掉它吗？',
    'Then finish it and press Send. I eat them on arrival.': '那就写完点发送，送到了我再吃。',
    'Delicious margins. Your words are all still there.': '页边真好吃。你的字一个都没少。', 'Fine. I will just smell it.': '好吧，我就闻闻。',
    'Delivery Receipt': '送达回执', 'Save Picture': '保存图片', 'Dear visitor,': '亲爱的访客：', 'your letter reached Levy today.': '你的信今天送到 Levy 那里了。',
    'It was read by a bunny, folded once, and then eaten.': '兔子读了一遍，对折，然后吃掉了。',
    'Re:': '关于：', 'Postmaster': '邮局局长', 'To: you': '收件人：你',

    // ---------- My Projects 分类文件夹 ----------
    'Games': '游戏', 'Tools': '工具', 'Websites': '网站', 'Archive': '归档',
    'AI & Robotics': 'AI 与机器人', 'Apps': '应用', 'Generators': '生成器',
    'Things to play.': '可以玩的东西。', 'Agents, models and robots.': '智能体、模型和机器人。',
    'Full applications to install or host yourself.': '要安装或自己部署的完整应用。',
    'One click, one new thing.': '点一下，生成一个新东西。', 'Small tools that run in the browser.': '打开网页就能用的小工具。',
    'Sites to read and browse.': '可以阅读和浏览的网站。', 'Older experiments, kept for the record.': '早年的小实验，留作纪念。',
    'File Folder': '文件夹', 'Web Game': '网页游戏', 'Web App': '网页应用', 'Web Page': '网页',
    'itch.io Page': 'itch.io 页面', 'GitHub Repository': 'GitHub 仓库', 'Application': '应用程序',
    'Up': '向上', 'Up One Level': '向上一级', '&Up One Level': '向上一级(&U)', 'Open Folder': '打开文件夹',
    // 作品标签（projects.json 的 tags）
    'Ta&gs': '标签(&G)', 'Tags:': '标签：', 'Works from every folder with this tag.': '所有文件夹里带这个标签的作品。',
    'Robotics': '机器人', 'Strategy': '策略', 'Puzzle': '解谜', 'History': '历史', 'Pixel art': '像素画', 'Cards': '卡牌',
    'Design': '设计', 'Generator': '生成器', 'Browser': '浏览器', 'Self-hosted': '自托管', 'Utility': '实用工具',
    'Year': '年份', 'Available on:': '发布于：', 'Website': '网站',
    'Everything I made, sorted into folders.': '我做的所有东西，按文件夹分类。',
    'Double-click a folder to open it.': '双击文件夹即可打开。',
    'Everything I made, one entry per work, whichever platform it is on.': '我做的所有作品，不论发布在哪个平台，每个作品一项。',
    'Edit projects.json to change this list; new itch.io releases are added automatically.': '修改 projects.json 可以调整列表；itch.io 上新发布的作品会自动加入。',

    // ---------- 桌面图标提示 ----------
    'Click here to begin.': '单击这里开始。',
    'Every link opens here.': '所有链接都在这里打开。',
    'Things I made in my spare time.': '我在业余时间做的东西。',
    'Some interesting HTML stuffs.': '一些有趣的网页小玩意。',
    'I locked myself in the terminal !': '我把自己锁在终端里了！',
    'About me - links included.': '关于我——附带链接。',
    'What this desktop really runs on.': '这个桌面真正运行在什么电脑上。',
    'Files that did not make it.': '没能留下来的文件。',
    "Levy's repositories on GitHub": 'Levy 在 GitHub 上的仓库',
    "Levy's games on itch.io": 'Levy 在 itch.io 上的游戏',
    "Levy's videos on Bilibili": 'Levy 在 Bilibili 上的视频',
    'Lévy Flight Studio - my game studio': '列维飞行工作室——我的游戏工作室',

    // ---------- 对话框按钮与通用文字 ----------
    'OK': '确定', 'Cancel': '取消', 'Apply': '应用', 'Yes': '是', 'No': '否',
    'Back': '后退', 'Forward': '前进', 'Stop': '停止', 'Refresh': '刷新', 'Home': '主页',
    'Go': '转到', 'Address': '地址', 'Links': '链接', 'Favorites': '收藏夹', 'Done': '完毕',
    'Internet': 'Internet', 'Properties': '属性', 'Remove': '删除', 'Print...': '打印...',
    'Restore': '还原', 'Error': '错误', 'Loading...': '正在加载...', 'Name': '名称',
    'Description': '说明', 'Type': '类型', 'Size': '大小', 'Updated': '更新于',
    'Created': '创建于', '&Repositories': '仓库(&R)', '&Statistics': '统计(&S)',
    'Summary': '概要', 'Repositories:': '仓库：', 'Languages:': '语言：', 'Code size:': '代码量：',
    'Stars / Forks:': '星标 / 派生：', 'First repository:': '第一个仓库：', 'Newest repository:': '最新仓库：',
    'Last update:': '最近更新：', 'Repositories created per year': '每年新建的仓库',
    'Code by language': '各语言代码量', 'Repositories': '仓库', 'Code size': '代码量', 'Share': '占比',
    'Other': '其他', 'No language statistics yet.': '还没有语言统计。',
    'Original Location': '原位置', 'Date Deleted': '删除日期', 'Language': '语言',
    'Date': '日期', 'Time': '时间', 'Open in New Tab': '在新标签页中打开',
    '(Empty)': '（空）', '(Unavailable)': '（不可用）', '(Loading...)': '（正在加载...）',
    '(No recent pages)': '（没有最近访问的网页）',

    // ---------- 加载与提示 ----------
    'Loading projects...': '正在加载项目...', 'Loading repositories...': '正在加载仓库...',
    'Loading games...': '正在加载游戏...', 'Loading videos...': '正在加载视频...',
    'Projects are unavailable right now.': '暂时无法加载项目。',
    'Select an item to view its description.': '选择一项即可查看说明。',
    'Select an item to view its description. Double-click to open it.': '选择一项即可查看说明。双击可以打开。',

    // ---------- Levy 浏览器 ----------
    'Every link on this desktop opens here. Type an address above, or pick a page below.':
        '这个桌面上的所有链接都在这里打开。可以在上面输入地址，或从下面选择一个网页。',
    'This page cannot be displayed here': '无法在这里显示该网页',
    'Please try the following:': '请尝试以下操作：',
    'Click Open in New Tab to view the page in a real browser tab.': '单击“在新标签页中打开”，在真正的浏览器标签页中查看该网页。',
    'Click the Back button to return to the previous page.': '单击“后退”按钮返回上一页。',
    'Cannot find server': '找不到服务器',
    'Check the address for typing errors.': '检查地址是否输入有误。',
    'Click the Home button to see a list of pages.': '单击“主页”按钮查看网页列表。',
    'Navigation canceled': '已取消导航', 'You stopped loading this page.': '你停止了加载该网页。',
    'Play on itch.io': '在 itch.io 上玩', 'Open on itch.io': '在 itch.io 上打开',
    'Game': '游戏', 'Tool': '工具', 'Play in browser': '可在浏览器中玩',
    'itch.io pages cannot be shown inside other sites, so the game opens in a new tab.':
        'itch.io 的页面不能嵌入其他网站，所以会在新标签页中打开。',
    "A tiny browser that lives on Levy's desktop.": '住在 Levy 桌面上的一个小浏览器。',
    'Pages from dodio12138.github.io open right here. Sites that refuse to be shown inside other pages can be opened in a new tab.':
        'dodio12138.github.io 上的网页会直接在这里打开；不允许被嵌入的网站可以在新标签页中打开。',

    // ---------- 系统属性 ----------
    'Registered to': '注册到', 'Computer': '计算机', 'User': '用户', 'Account': '账号', 'Studio': '工作室',
    'System': '系统', 'Version': '版本', 'Model': '型号', 'Processor': '处理器', 'Memory': '内存',
    'Second Edition': '第二版', 'Performance status': '性能状态', 'Advanced settings': '高级设置',
    'Memory:': '内存：', 'System Resources:': '系统资源：', 'File System:': '文件系统：',
    'Virtual Memory:': '虚拟内存：', 'Disk Compression:': '磁盘压缩：', 'PC Cards (PCMCIA):': 'PC 卡 (PCMCIA)：',
    '97% free': '97% 可用', 'Not installed': '未安装', 'No PC Card sockets are installed.': '未安装 PC 卡插槽。',
    'Your system is configured for optimal performance.': '系统已配置为最佳性能。',
    'File System...': '文件系统...', 'Graphics...': '图形...', 'Virtual Memory...': '虚拟内存...',
    'Display adapters': '显示卡', 'Disk drives': '磁盘驱动器', 'Monitors': '监视器', 'Processors': '处理器',
    'System memory': '系统内存', 'Operating system': '操作系统',

    // ---------- 回收站 ----------
    'This folder contains files that did not make it.': '这个文件夹里是没能留下来的文件。',
    'The Recycle Bin is empty.': '回收站为空。',
    'Confirm File Delete': '确认文件删除', 'Confirm Multiple File Delete': '确认删除多个文件',
    'Are you sure you want to delete all of the items in the Recycle Bin?': '确实要删除“回收站”中的所有项目吗？',
    'Open v7': '打开 v7',

    // ---------- 区域设置 ----------
    'Many programs support international settings for numbers, currencies, times, and dates. Choose the language Levy95 uses for menus and dialogs.':
        '许多程序支持数字、货币、时间和日期的国际设置。请选择 Levy95 菜单和对话框使用的语言。',
    'System Settings Change': '系统设置改变',
    'You must restart your computer before the new settings will take effect.\n\nDo you want to restart your computer now?':
        '必须重新启动计算机，新的设置才能生效。\n\n现在就重新启动计算机吗？',

    // ---------- 显示 / 日期时间 / 关机 ----------
    'Automatically adjust clock for daylight saving changes': '根据夏令时自动调节时钟',
    'Background color:': '背景颜色：', '&Background color:': '背景颜色(&B)：',
    "It's now safe to turn off": '现在可以安全地关闭',
    'your computer.': '计算机了。',
    'Click anywhere to restart': '单击任意位置重新启动'
};

// 带数字、名字的动态文字
const ZH_PATTERNS = [
    [/^New best time: (\d+) s\. Shh\.$/, function (m, n) { return '新纪录：' + n + ' 秒，嘘。'; }],
    [/^(\d+) object\(s\)$/, function (m, n) { return n + ' 个对象'; }],
    [/^Open on (.+)$/, function (m, place) { return '在 ' + place + ' 上打开'; }],
    [/^(\d+) file\(s\) found$/, function (m, n) { return '找到 ' + n + ' 个文件'; }],
    [/^Cannot find '(.+)'\. Make sure you typed the name correctly, and then try again\. To search for it, click Browse\.$/,
        function (m, name) { return '找不到“' + name + '”。请确认名称输入正确，然后重试。要搜索它，请单击“浏览”。'; }],
    [/^Released (\d{4}-\d\d-\d\d)$/, function (m, date) { return '发布于 ' + date; }],
    [/^Synced (.+)$/, function (m, date) { return '同步于 ' + date; }],
    [/^Updated (\d{4}-\d\d-\d\d)$/, function (m, date) { return '更新于 ' + date; }],
    [/^(\d+) language\(s\)$/, function (m, n) { return n + ' 种语言'; }],
    [/^(.+): (\d+) repositories, (.+)$/, function (m, name, n, size) { return name + '：' + n + ' 个仓库，' + size; }],
    [/^(\d+) game\(s\)$/, function (m, n) { return n + ' 个作品'; }],
    [/^(\d+) photo\(s\)$/, function (m, n) { return n + ' 张照片'; }],
    [/^(\d{1,2}):(\d\d) (AM|PM)$/, function (m, h, min, ap) { return (ap === 'AM' ? '上午 ' : '下午 ') + h + ':' + min; }],
    [/^(.+) - Levy Browser$/, function (m, page) { return t(page) + ' - Levy 浏览器'; }],
    [/^(.+) - HopMail$/, function (m, title) { return t(title) + ' - 兔信'; }],
    [/^(.+) - Notepad$/, function (m, file) { return t(file) + ' - 记事本'; }],
    [/^&About (.+)$/, function (m, name) { return '关于 ' + t(name) + '(&A)'; }],
    [/^About (.+)$/, function (m, name) { return '关于 ' + t(name); }],
    [/^(.+) Properties$/, function (m, name) { return t(name) + ' 属性'; }],
    [/^Are you sure you want to delete '(.+)'\?$/, function (m, name) { return '确实要删除“' + name + '”吗？'; }],
    [/^Cannot restore (.+?)\. (.*)$/, function (m, name, rest) { return '无法还原 ' + name + '。' + rest; }],
    [/^Original location: (.+)$/, function (m, place) { return '原位置：' + place; }],
    [/^Date deleted: (.+)$/, function (m, date) { return '删除日期：' + date; }],
    [/^Shortcut to (.+)$/, function (m, name) { return name + ' 的快捷方式'; }]
];

function t(text) {
    if (LANG !== 'zh' || typeof text !== 'string') return text;
    if (Object.prototype.hasOwnProperty.call(ZH, text)) return ZH[text];
    for (let i = 0; i < ZH_PATTERNS.length; i++) {
        if (ZH_PATTERNS[i][0].test(text)) return text.replace(ZH_PATTERNS[i][0], ZH_PATTERNS[i][1]);
    }
    return text;
}

// ---------- 页面上的界面文字 ----------
// 内容区域（项目说明、仓库、视频、记事本正文、作品页等）不翻译
const I18N_SKIP = '.desk-bunny-news-title, .notepad-preview, .notepad-text, .mail-sheet, .defrag-hint[data-file], .listview tbody, .iconview-item, .card-title, .card-text, ' +
    '.folder-side-name, .github-facts dd, .github-legend-name, .browser-game h1, .browser-game-info > p:not(.browser-detail), .mypc-leaf, .start-menu-band, textarea, script, style';

function translateTextNode(node) {
    const raw = node.nodeValue;
    const text = raw.trim();
    if (!text || !/[A-Za-z]/.test(text)) return;
    const parent = node.parentElement;
    if (!parent || parent.closest(I18N_SKIP)) return;
    const out = t(text);
    if (out !== text) node.nodeValue = raw.replace(text, out);
}

function translateAttributes(el) {
    if (el.closest(I18N_SKIP)) return;
    ['title', 'placeholder', 'aria-label'].forEach(function (name) {
        const value = el.getAttribute(name);
        if (value) {
            const out = t(value);
            if (out !== value) el.setAttribute(name, out);
        }
    });
}

function translateTree(root) {
    if (root.nodeType === Node.TEXT_NODE) {
        translateTextNode(root);
        return;
    }
    if (root.nodeType !== Node.ELEMENT_NODE) return;
    translateAttributes(root);
    root.querySelectorAll('[title], [placeholder], [aria-label]').forEach(translateAttributes);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) translateTextNode(node);
}

if (LANG === 'zh') {
    document.documentElement.lang = 'zh-CN';
    translateTree(document.body);
    // 之后由各应用插入或改写的文字（窗口、菜单、状态栏、对话框……）
    new MutationObserver(function (records) {
        records.forEach(function (record) {
            if (record.type === 'characterData') translateTextNode(record.target);
            else if (record.type === 'attributes') translateAttributes(record.target);
            else record.addedNodes.forEach(translateTree);
        });
    }).observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['title', 'placeholder', 'aria-label']
    });
}
