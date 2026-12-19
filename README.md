<div align="center">

# 🎙️ 慢慢说 · 雅思口语练习站

**一款可以装在自己电脑上的雅思口语备考站**  
按真实考试节奏开口说 → 录音回放与语音转写 → AI / 本地规则复盘 → 学习数据一目了然

[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.110%2B-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![SQLite](https://img.shields.io/badge/SQLite-Local-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Vanilla JS](https://img.shields.io/badge/Frontend-Vanilla%20JS-F7DF1E?logo=javascript&logoColor=black)](#-技术架构)
[![Local First](https://img.shields.io/badge/Local--First-Offline%20Ready-7C8A66)](#-隐私与安全)
[![Tests](https://img.shields.io/badge/Tests-351%20passed-brightgreen)](#-测试与质量保障)
[![Version](https://img.shields.io/badge/Version-v2.1.0-B4795C)]()

[✨ 功能亮点](#-功能亮点) · [🚀 快速开始](#-快速开始) · [🏗️ 技术架构](#-技术架构) · [📖 接口与数据表](#-接口说明) · [🧪 测试](#-测试与质量保障) · [🗺️ 后续计划](#-优化清单与路线图)

</div>

---

## 📸 界面预览

<table>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/onboarding.png" alt="新手引导：6 步教会你怎么用" width="82%" /></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><sub>新手引导 · 动态画框依次框住每个功能区，卡片跟着画框走到旁边（不再是中间一屏堆完）</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/practice.png" alt="练习主界面：暖阳米主题、热身快问 / 话题卡独白 / 深度讨论 三大分类、45 类题库、今日一练、学习进度与 7 天趋势" /></td>
    <td width="50%"><img src="docs/screenshots/review.png" alt="复盘报告：9 分制总分、四维分项、点评与历史记录" /></td>
  </tr>
  <tr>
    <td align="center"><sub>练习主界面 · 四大主题皮肤 / 每日任务可选（默认 5 题）/ 今日一练 / 全题库示范可朗读</sub></td>
    <td align="center"><sub>复盘报告 · 分项评分 / 具体建议 / 历史回看 / 导出 txt</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/report.png" alt="学习报告：平均分、最高分、四维能力平均分、最近成绩走势、三部分平均与最该重练的题" width="66%" /></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><sub>学习报告 · 四维能力（标出最弱项与下一步建议）/ 成绩走势 / 12 周练习热力图 / 成就徽章 / 三部分平均 / 最该重练的题（点一题直接跳去重练，或点「开始专项连练」连着练完）</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/song.png" alt="每日一听英文歌：每天推荐一首适合练口语的英文歌 + 3 个值得记的表达 + 本周歌单" width="64%" /></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><sub>每日一听英文歌 · 24 首歌单按天推荐 / 为什么听 / 怎么听 / 3 个表达可朗读可收藏 / 本周歌单</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/phrases.png" alt="我的表达本：从复盘和句型收藏里收集的好句，可朗读、删除、导出 txt" width="62%" /></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><sub>我的表达本 · 复盘改写 / 示范答案 / 高分表达一键收藏，点句子用所选音色朗读，可导出 txt，随备份迁移</sub></td>
  </tr>
</table>

> 不用注册、不用上传云端。答案、录音、复盘和 API Key 都只存在你自己的电脑里。

---

## ✨ 功能亮点

### 🗣️ 像考试一样练

先记住三个名字——它们分别对应雅思口语考试的三关，所以页面不再让你猜「Part 1/2/3 是什么」：

| 练习分类 | 对应考试 | 练什么 | 节奏 | 题库规模 |
| --- | --- | --- | --- | --- |
| ☕ **热身快问** | Part 1 · 第 1 关 | 日常话题快问快答，每题先给答案再补 1–2 句 | 准备 15 秒 · 作答 45 秒 | 178 主题 / 5,654 题 |
| 🎴 **话题卡独白** | Part 2 · 第 2 关 | 抽话题卡 + 4 个提示点，独自讲一个有细节的小故事 | 准备 60 秒 · 作答 120 秒 | 192 张话题卡 |
| 💬 **深度讨论** | Part 3 · 第 3 关 | 顺着 Part 2 的话题深挖原因、对比和观点 | 准备 15 秒 · 作答 45 秒 | 168 主题 / 5,623 题 |

每个分类下面再按「**大类 → 小类**」归纳，找题不迷路：
- ☕ 热身快问：必背经典 / 生活日常 / 学习与工作 / 人与情感 / 兴趣与眼界（小类如饮食与餐饮、科技与网络、旅行与假期…）
- 🎴 话题卡独白：必背经典 / 人物与故事 / 地点与自然 / 好物与美食 / 学习与工作 / 影视与媒体
- 💬 深度讨论：必背经典 / 教育与科技 / 社会与人际 / 城市与环境 / 文化与媒体 / 经济与生活

> 左侧目录默认只展开**当前题目所在的大类**，其余先收成一行标题；点组标题可展开 / 收起，顶部三张卡片点一下即可切换练习分类。

- **超大内置题库**：**45 个类型 · 538 个主题 · 11,469 道口语题**（热身快问 178 主题 / 5,654 题；话题卡独白 192 张卡片；深度讨论 168 主题 / 5,623 题），围绕剑桥雅思口语常见话题类型原创编排，含经典高频题参考范文与答题逻辑。
- **三大分类 + 二级归类**：三个鲜明中文名对应考试三关，每个分类下再分「大类 → 小类」；下拉可按小类筛选，也能搜索话题、题目或我的答案。
- **五个入口自己起名**：左侧 5 个入口（口语要点 / 热身快问 / 话题卡独白 / 深度讨论 / 高分表达）都能在「我的设置 → 导航名字」里改名（最多 12 个字符），也可以直接点入口右侧的 ✎ 快速跳到改名输入框；改名只改显示，导航、统计卡、目录标题、筛选下拉、弹窗标题和复盘导出全部同步，按用户保存并随备份迁移，一键「恢复默认」随时还原。
- **导入题库先看归类**：在「我的题库」粘贴 JSON 会**实时预览**每个主题将归到哪个分类；没写 `part` 的题按弹窗里选的「默认分类」自动补齐，导入后直接跳到第一个新题并展开「📦 更多类别 · 我的题库」分组；列表里每行写着中文分类名，点「去练习」一键定位。
- **新手引导（6 步聚光灯导览）**：第一次进入自动弹出，用**动态画框**依次框住页面上对应的区域——左栏分类与题库 → 右栏答题 → 「开始练习」按钮 → 顶部学习统计 → 左下角设置，说明卡片跟着画框移动到旁边（带小箭头指向目标）；窄屏自动变成底部抽屉、画框仍框住目标。支持 `←` `→` 切换、`Esc` 关闭、可跳过，也能随时在「我的设置 / 菜单 → 新手引导」重看。
- **真实考试节奏**：热身快问 / 深度讨论 准备 15 秒、作答 45 秒；话题卡独白 准备 60 秒、作答 120 秒，倒计时结束自动停。
- **全题库都有示范答案**：**11,469 道题全部配好参考范文**——热身快问 / 深度讨论每题一段 2–4 句示范，话题卡独白 192 张卡片全部配约 100–150 词的口语示范；每题都能点「▶ 听示范 / ▶ 听范文」直接听，自己写过答案后还能分别「▶ 听我的」和「▶ 听范文」，复盘里的「示范答案 / 可背版本」和练习前也能一键朗读。
- **朗读音色随便挑（免费、不耗 token）**：用浏览器自带的语音合成，**不需要任何 API Key**。设置里可选 **美式 / 英式 / 澳式 / 加拿大 / 印度 / 自动** 六种口音 + 4 档语速 + 系统里具体的英文音色，旁边有「▶ 试听」；长范文按句子切块排队朗读，不会被浏览器吞掉后半段。没有 Key 也能听，愿意接大模型复盘时互不影响。
- **🎧 每日一听英文歌**：顶部「🎧 每日一听」或菜单打开——**24 首**适合练口语的英文歌按日期每天推荐一首：原创推荐语（为什么适合备考听）、「今天这样听」的具体步骤、**3 个值得记的表达**（带中文释义，可朗读、可一键收进我的表达本）、可点击切换的「本周歌单」；支持「换一首」「回到今日推荐」「去 YouTube 搜这首歌」。不内嵌任何受版权保护的音频/歌词，只做学习卡片，歌曲请到正版平台收听。
- **🎧 逐句精听（精听 + 影子跟读）**：题目面板的「🎧 精听」、复盘 / 历史复盘范文旁的「🎧 精听」，会把范文拆成一句一句：单句「▶ 听」、「▶ 连播全文」、打开「🙈 遮住原文（盲听）」后每句先盲听再点「看原文」核对（还能「再遮住」），整篇也能一键收进表达本。
- **⚡ 60 秒快问快答**：Part 1 目录顶部的「⚡ 快问快答」（菜单里也有）——60 秒倒计时内随机弹热身快问，大声用 2–3 句回答后点「下一题」，不录音、不评分、只和自己比数量；结束显示答完题数、跳过题数和**历史最佳**（本机按用户保存），破纪录会庆祝一下，适合每天开口热身。
- **倒计时提示音**：开始作答、最后 5 秒、结束时轻提示音，可在「我的设置」关闭。
- **键盘快捷键**：练习浮层内 `空格 / 回车` 开始、切换作答、结束；输入框内不误触发。
- **口语要点 & 高分表达**：答题结构、扣分点、连接词、救场句、句型收藏，支持浏览器朗读。
- **录音与回放**：浏览器直接录音；历史复盘里可回听当时的录音（按用户隔离）。
- **本地语音转写**：faster-whisper 离线转写，免费、不要 Key、录音不出本机；也支持云端 OpenAI 兼容转写。
- **语速 / 停顿分析**：本地转写顺带给出语速（词/分）、停顿次数、最长停顿。

### 🤖 真 AI 复盘，也能纯离线用
- **双引擎评分**：优先使用你自己的大模型（DeepSeek / 豆包方舟 / 通义 / OpenAI / 自定义兼容接口）；未配置或调用失败自动回退本地规则评分。
- **四维评分 + 可执行建议**：流利度 / 词汇 / 语法 / 结构，亮点 + 改写建议 + 「可背版本」；目标分自动透传给大模型。
- **失败透明**：AI 调用失败会说明原因（401 密钥无效 / 429 频率限制 / 超时 / 连接被拒绝等均已中文化）；本来没配 Key 时安静走本地规则，不弹误报。
- **历史复盘**：同一道题每次练习的分数、原文、分项、点评、改写都能点开回看；支持导出复盘 `.txt`。
- **代码块兼容**：部分服务商不支持 `response_format` 时自动降级重试。

### 📊 学习有反馈，容易坚持
- **今日一练**：今日目标条上的「▶ 今日一练」会从**当前分类里挑一道还没练过的题**直接打开计时练习（标题上写着还剩多少题待练；全练完了就随机复习）；在「口语要点 / 高分表达」页点，则从三个分类里混着抽，不用纠结今天练什么。
- **每日任务自己定**：默认每天 **5 题**，想多练想少练都行——首页「每日任务」下拉和设置面板都能随时改（1 / 2 / 3 / 5 / 8 / 10 / 15 / 20 题），选完立刻生效并显示还差几题。
- **学习报告（知道自己水平在哪、下一步练什么）**：点首页「平均分 · 报告↗」或菜单里的「学习报告」——一屏看到平均分 / 最高分 / 连续打卡 / 今日任务，**四项能力平均分**（流利度、词汇、语法、结构）自动标出最弱项并给一句针对性建议，**最近 12 次成绩走势**小柱图、**最近 12 周练习热力图**（每天按已练题数分 0–4 级）、**10 枚成就徽章**（初次开口 / 小试牛刀 / 口语达人 / 三日不辍 / 一周坚持 / 七分时刻 / 达成目标 / 三关全能 / 写下十题 / 句子收藏家，未解锁显示进度条）、**三个部分各自平均**（点一下直接切过去练），以及**最该重练的题**（按最近一次得分从低到高、低于目标分优先）；点任意一题直接跳回那道题重练。
- **今日已练清单**：点首页「今天已练 · 清单↗」能看到今天练过的每一道题（所属部分、话题、题目、今天最后一次得分、今天复盘几次、时间），点任意一条立刻跳回那道题再练；今日任务达成时今日条亮起边框并轻庆祝一次（每个目标每天只提示一次，刷新不重复打扰）。
- **专项连练**：学习报告「最该重练的题」下面有「▶ 开始专项连练」——按分数从低到高把这批题**一题接一题**练完：每道题复盘后主按钮变成「下一题（2/5）→」，标题和复盘里都有「🎯 专项连练 1/5」小徽章；全部练完弹出「专项连练完成」小结（本次平均 / 进入前平均 / 对比、每题本次得分），可一键「查看学习报告」「再连练一轮」或点某题回去重做。
- **我的表达本（收藏好句 / 句型）**：复盘报告里的「改写成可背版本」「示范答案」旁边有「＋ 收进表达本」，左侧「高分表达」每句后面也有 ＋；左下角新增「我的表达本」（窄屏菜单里也有）可随时翻看——点句子或「▶ 朗读」用你选好的音色念一遍，也能手动贴一句、两步确认删除、导出 `.txt`。在线时按账号存在后端，随备份一起迁移；离线模式存本机。
- **Part 2 草稿纸**：话题卡 1 分钟准备时可以在浮层里写**关键词提纲**（不评分、只存在本机），开始作答后草稿纸收成小窗可以边看边说；按话题自动保存，下次练同一张卡还在；开始练习前也能先展开写。
- **今日目标进度条**：今天练了几题 / 每日目标、今日复盘次数、连续打卡、平均分、上次练习时间。
- **最近 7 天趋势**：迷你柱状图一眼看出这周有没有偷懒。
- **四套主题皮肤 + 纸感界面**：设置里可在 **暖阳米（默认）/ 青竹林 / 海盐蓝 / 暮霞紫** 之间切换，点一下立即预览、保存后按用户记住并随备份迁移；整页加入淡淡的纸张颗粒底纹、分类强调色、卡片与弹层微动效、清晰的键盘聚焦态与细滚动条，侧栏英文短句按天轮换。
- **我的答案自动保存**：本地即时保存 + 防抖同步服务端；断网自动进入待同步队列，恢复后补传；删库重来旧缓存不会"复活"。
- **答案安全处理**：粘贴只收纯文本；富文本白名单过滤，过滤脚本/外链/图片；前后端英文词数口径一致。
- **重点题收藏**：题目星标收藏，筛选「★ 已收藏」，按用户隔离，随备份一起迁移。
- **记住学到哪**：按用户记住上次的 Part、主题、题号与要点标签页，下次打开直接继续。
- **搜索**：防抖 + 中文输入法友好；可搜话题、题目、我的答案内容；筛选后随机抽题不重复。

### 👥 多人共用一台电脑也互不打扰
- **多用户隔离**：答案、复盘、录音、自建题库、收藏、设置、API Key 全部按用户分开。
- **注销即清空**：登录页可新建/切换/注销；注销可删除该用户全部数据，至少保留一个用户。
- **自带题库编辑**：在线编辑自己的答案、支持高亮标记；可导入自己的 JSON 题库——导入前可选「没写 `part` 时归到哪个分类」并实时预览各类数量，导入后自动定位新题；模板下载 / 导出 / 删除自建主题。
- **导入导出**：导出当前话题（含我的答案）、导出全部答案、导出个人数据备份（答案 + 完整复盘 + 收藏 + 设置）。
- **完整备份 v3**：恢复完整复盘细节、去重不刷屏、兼容旧版轻量备份；自动剥离旧录音 id，防止串到别人。
- **每日自动备份**：每天首次启动自动热备份到 `data/backups/app_auto_YYYYMMDD.db`，保留最近 20 份。
- **内置题库增量同步**：`seed.json` 变化时自动重载内置题，同 id 的答案/复盘/录音保留，被删题目孤儿数据自动清理。
- **题库可扩展**：改 `tools/build_bank.mjs` 里的分类/主题/模板后运行 `node tools/build_bank.mjs && node tools/export_seed.mjs`，再重启服务即可自动同步；`web/data.js` 与 `server/seed.json` 均已同步为 11,469 题。

### 🛡️ 安全与省心细节
- **访问口令（可选）**：`.env` 设置 `ACCESS_TOKEN` 后，除健康检查外的接口全部校验口令，前端会弹出输入页。
- **密钥永不出后端**：页面只显示 API Key 后四位掩码，支持显示/隐藏输入；每个用户独立配置。
- **本地数据目录可切换**：`MANSHUO_DATA_DIR` 可指定独立数据目录（测试/无痕运行）。
- **离线模式**：直接打开 `web/index.html` 也能练，数据存浏览器；离线点用户头像可关掉弹窗继续写。
- **后端加固**：FastAPI lifespan、安全响应头、API 禁缓存、静态资源 GZip、本地转写放入线程池不阻塞接口。

---

## 🚀 快速开始

### 前置条件
- Windows 10/11（macOS / Linux 也可手动运行）
- Python 3.10+，安装时勾选 **Add python.exe to PATH**
- 首次安装依赖需联网（约 200MB），之后离线可用
- 本地转写模型放在 `data/models/base.en/`（约 145MB，不纳入 Git；可从发布包获取。缺失时本地转写自动停用，不会联网拉模型）

### 方式一：一键启动（推荐）
双击 **`启动网站.bat`**，脚本会自动创建 `.venv`、安装依赖、选择可用端口并打开浏览器。

> 黑窗口不要关；`Ctrl + C` 停止服务。  
> 只想纯离线使用：直接打开 `web/index.html`（或 `打开网站.bat`），不起后端也能计时、写答案、本地规则评分。

### 方式二：手动启动
```powershell
cd speaking-site
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 启动后端（默认 http://127.0.0.1:8000）
.\.venv\Scripts\python.exe -m uvicorn server.main:app --host 127.0.0.1 --port 8000

# 或自动挑端口并打开浏览器
.\.venv\Scripts\python.exe tools\launch.py
```

启动后访问 `http://127.0.0.1:8000`，接口文档在 `http://127.0.0.1:8000/docs`。

### 接大模型（可选，两分钟）
1. 打开网页左下角 **「模型与密钥」**
2. 服务商选 DeepSeek（或豆包方舟 / 通义 / OpenAI / 自定义），填自己的 API Key
3. 保存后点 **「测试连接」**，看到 `连通 ✓` 即生效（存数据库，立即生效，无需重启）

各服务商参考：

| 服务商 | Base URL | 模型示例 | 说明 |
| --- | --- | --- | --- |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` | 默认推荐，国内直连、便宜 |
| 豆包 · 火山方舟 | `https://ark.cn-beijing.volces.com/api/v3` | 接入点 ID `ep-xxxx` | 模型栏填接入点 ID |
| 通义千问 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` | 阿里云百炼兼容模式 |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` | 需要外网 |

> 云端语音转写需使用支持 `/audio/transcriptions` 的服务（硅基流动 `FunAudioLLM/SenseVoiceSmall`、Groq `whisper-large-v3`、OpenAI `whisper-1`）；DeepSeek / 豆包 / 通义没有该兼容接口。

### 配置（`.env`，可选）
日常在网页里改即可，`.env` 仅作兜底（复制 `.env.example` 为 `.env`）：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `HOST` / `PORT` | `127.0.0.1` / `8000` | 监听地址与端口 |
| `ACCESS_TOKEN` | 空 | 访问口令；留空不校验 |
| `MANSHUO_DATA_DIR` | `<项目>/data` | 数据目录（数据库 / 录音 / 模型 / 备份） |
| `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` | 示例值 | 大模型兜底配置 |
| `LLM_TIMEOUT` | `60` | 大模型超时（秒） |
| `ASR_BASE_URL` / `ASR_API_KEY` / `ASR_MODEL` | 沿用 LLM | 云端转写兜底配置 |
| `LOCAL_ASR_MODEL` | `base.en` | 本地模型名/路径 |

### 常用脚本
```powershell
# 隔离回归（临时目录 + 随机端口，不动真实数据）
.\.venv\Scripts\python.exe tools\run_tests.py

# 手动热备份数据库（自动只留最近 20 份）
.\.venv\Scripts\python.exe tools\backup.py

# 打包发布（生成上级目录的 慢慢说-雅思口语练习.zip）
.\.venv\Scripts\python.exe tools\pack.py
```

---

## 🏗️ 技术架构

```mermaid
flowchart LR
    subgraph Browser["浏览器 · web/（纯静态）"]
        UI["index.html + styles.css"]
        DataJS["data.js 题库真源"]
        AppJS["app.js 状态 / 渲染 / 计时录音 / 本地评分 / 同步队列"]
        LS["localStorage 按用户隔离缓存"]
    end

    subgraph Server["FastAPI 后端 · server/"]
        Main["main.py 路由与校验"]
        Scoring["scoring.py 规则 + 大模型评分"]
        LLM["llm.py OpenAI 兼容接口"]
        ASR["localasr.py 本地 Whisper + 语速停顿"]
        AIConf["aiconf.py 每用户模型配置"]
        DB["db.py SQLite 读写 / 迁移 / 统计 / 备份"]
        Text["textutil.py 去标签 / 词数"]
    end

    subgraph Storage["本地数据 · data/"]
        SQLite[("app.db SQLite WAL")]
        Audio["audio/ 录音文件"]
        Models["models/base.en 本地模型（不纳入 Git）"]
    end

    UI --> AppJS
    DataJS --> AppJS
    AppJS <--> LS
    AppJS -- "HTTP JSON / multipart\nX-User-Id · X-Access-Token" --> Main
    Main --> Scoring
    Main --> AIConf
    Main --> DB
    Main --> ASR
    Main --> LLM
    Scoring --> LLM
    Scoring --> Text
    LLM --> AIConf
    DB --> SQLite
    DB --> Audio
    ASR --> Models
```

**目录结构**

```
speaking-site/
├─ README.md                  ← 你正在看的文件
├─ 使用说明.md                 ← 维护者/进阶说明（部署、接口、测试、排错）
├─ 用户手册.md                 ← 面向使用者的图文操作手册
├─ 启动网站.bat / 打开网站.bat / 打包发布.bat
├─ .env.example / .gitignore / requirements.txt
├─ docs/screenshots/          ← README 截图
├─ web/
│  ├─ index.html  styles.css
│  ├─ app.js                  ← 前端逻辑（无构建步骤）
│  └─ data.js                 ← 内置题库唯一真源
├─ server/
│  ├─ main.py  db.py  scoring.py  llm.py  localasr.py  aiconf.py
│  ├─ config.py  textutil.py  seed.json  __init__.py
├─ tools/
│  ├─ bootstrap.py  launch.py  backup.py  pack.py  export_seed.mjs
│  ├─ build_bank.mjs          ← 默认大题库生成器（node tools/build_bank.mjs）
│  ├─ seed_core.json          ← 经典核心题（NOTES / EXPRESSIONS / 原 38 主题）
│  ├─ run_tests.py            ← 隔离回归入口
│  └─ test_*.py               ← 各专项自动化测试
└─ data/                      ← 运行后生成，不纳入 Git
   ├─ app.db  audio/  backups/  models/  *.log
```

**关键数据流**
- **启动**：`GET /api/health` →（有口令先输入）→ 选用户 → `GET /api/state` 灌入答案/历史/收藏/统计 → 合并本地待同步队列并补传。
- **保存答案**：本地立即写入 + 登记待同步队列 → 500ms 防抖 `PUT /api/answers/{qid}` → 成功清队列；失败每 5 秒重试；404 丢弃失效缓存。
- **练习**：`POST /api/practice` 上传录音 → 转写可用时在线程池内转写 → 存录音记录 → `POST /api/review`（带 `recording_id` 与 `band_hint`）→ 存复盘并返回报告。
- **复盘**：`scoring.review` 先尝试大模型；未配置密钥安静走规则；调用失败/字段异常回退并记录 `fallback_reason`。
- **启动维护**：lifespan 内依次 `init_db()`（建表 → 迁移 → seed 哈希增量同步 → 孤儿清理）→ 每日自动备份。

---

## 🔐 隐私与安全

- **本地优先**：`data/app.db`、`data/audio/`、`data/models/`、`.env`、备份和日志全部被 `.gitignore` 排除，不会进入 Git 仓库。
- **API Key 不泄露**：仓库代码与 Git 历史中不含任何真实密钥；本地密钥只存在 `data/app.db` 的 `ai` 表中，页面只显示后四位掩码。公开仓库前已做全量扫描。
- **公网部署建议**：`.env` 设置足够长的 `ACCESS_TOKEN`，前置 Nginx / Caddy 反向代理 + HTTPS，并做好 `data/` 备份计划。
- **单机多用户说明**：同一台电脑上的"分人记录"，不是带密码的账号体系；不要直接暴露到公网无口令使用。

---

## 🧪 测试与质量保障

`tools/run_tests.py` 会创建临时 `MANSHUO_DATA_DIR`、随机端口启动干净服务，依次运行所有脚本并在结束后清理，**不会读写真实 `data/app.db`**：

```powershell
.\.venv\Scripts\python.exe tools\run_tests.py
# 也可以只跑指定脚本
.\.venv\Scripts\python.exe tools\run_tests.py tools\test_iter5.py
```

最近一次运行：**19 个脚本 · 351 项检查 · 全部通过** ✅

| 脚本 | 覆盖内容 | 检查数 |
| --- | --- | ---: |
| `test_scoring.py` | 填充词 like 误判、目标分透传、模型字段异常回退、未配置密钥静默规则 | 13 |
| `test_llm_errors.py` | HTTP 401/429/500 与连接拒绝的中文提示、`response_format` 自动重试 | 7 |
| `test_api_all.py` | 全部接口回归（健康/状态/设置/题库/导入/答案/复盘/导出/AI/备份恢复） | 31 |
| `test_users.py` | 多用户 401、重名、隔离、注销、同名重建全新状态 | 25 |
| `test_user_keys.py` | 按用户隔离 API Key、坏 Key 只影响自己、注销连带清 Key | 15 |
| `test_iter2.py` | 改名越权、备份含历史、跨用户恢复、导出抬头、删主题清报告 | 18 |
| `test_iter3.py` | 富文本词数口径、空答案删除、导出去标签、主题导出含我的答案 | 8 |
| `test_iter4.py` | 上传空文件/非法扩展名/不存在题目、删主题/用户清录音、恢复校验 | 14 |
| `test_iter5.py` | 今日已练去重、今日复盘次数、连续打卡、平均分、最近 7 天趋势 | 14 |
| `test_iter6.py` | 历史复盘详情、跨用户 404、不带用户头 401 | 8 |
| `test_iter7.py` | 复盘关联录音、历史录音读取、跨用户/错题/不存在录音忽略与隔离 | 11 |
| `test_iter8.py` | 备份 v3 含完整转写/payload/收藏、跨用户恢复、去重、旧备份兼容、剥离 `recording_id` | 19 |
| `test_iter9.py` | 安全响应头、API 禁止缓存、静态资源 GZip、lifespan 启动与版本号 | 11 |
| `test_seed_sync.py` | seed 变更增量同步、保留同 id 数据、清理被删题孤儿与录音、自建题库不受影响 | 21 |
| `test_auto_backup.py` | 每日自动备份生成、有效 SQLite、同日不重复、保留 20 份、不影响手动备份 | 7 |
| `test_iter10.py` | 收藏接口、用户隔离、幂等、404/401、删主题/删用户清理 | 11 |
| `test_profile_custom.py` | 导航自定义名字保存/清洗/截断、页面主题校验、每日任务默认 5 与可选、朗读音色校验/清洗、用户隔离、备份恢复兼容 | 31 |
| `test_progress.py` | 学习报告 `/api/progress`（四维平均、走势、三部分、最该重练、目标分与旧备份兼容）、12 周热力图与 10 枚成就徽章（最长连续打卡、答案数、表达本数联动）、以及 `/api/stats.today_items` 今日清单 | 56 |
| `test_phrases.py` | 我的表达本 `/api/phrases`（收藏、空白清洗、截断、同句去重、删除、用户隔离、401、备份恢复兼容旧格式、注销清理） | 31 |

此外，关键前端交互已通过浏览器端到端验证：离线同步/旧缓存不复活、粘贴白名单防 XSS、编辑删空即清空、搜索防抖与中文输入法、位置记忆、随机不重复、提示音、快捷键、复盘导出、历史回看与录音回放、统计与 7 天趋势、收藏、模型密钥显示隐藏与校验、口令输入、离线弹窗关闭。

---

## 📖 接口说明

- 基础地址：`http://127.0.0.1:8000`；交互式文档：`/docs`
- 除 `/api/health` 外，业务接口都要带请求头 `X-User-Id: <用户id>`；缺失/不存在返回 `401`
- 设置了 `ACCESS_TOKEN` 时，除 `/api/health` 外全部接口都要带 `X-Access-Token: <口令>`（用户管理接口同受保护）
- 题目 ID 含 `#`，放进 URL 时编码成 `%23`（如 `p1-01%230`）
- 错误码：`400` 参数校验、`401` 未选用户/口令错、`403` 越权、`404` 不存在、`413` 录音超过 25MB、`422` 字段校验失败

<details>
<summary><b>展开查看全部接口（点击展开）</b></summary>

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查：版本、AI/ASR 状态、是否开口令、用户数、题库总量 |
| GET | `/api/users` | 用户列表（已写题数、复盘次数、最近活跃） |
| POST | `/api/users` | 新建用户 `{name}`（1–20 字，重名 400） |
| PATCH | `/api/users/{uid}` | 改自己称呼（只能改自己 403） |
| DELETE | `/api/users/{uid}` | 注销用户（连人带记录/录音/收藏/密钥清理；最后一个用户 400） |
| GET | `/api/state` | 当前用户全量状态：`user/answers/reports/favorites/phrases/stats/server` |
| GET | `/api/stats` | 各 Part 进度、`today`、`reviews_today`、`streak`、`avg_total`、`last_report_at`、`last7`，以及今日已练清单 `today_items`（每题的今日最后一次得分与复盘次数，最新在前） |
| GET | `/api/progress` | 学习报告：`reviews / graded / avg_total / best_total / target_band`、四维平均 `dims`、最弱项 `weakest_dim`、最近 12 次走势 `trend`、三部分平均 `by_part`、最该重练的题 `weak`（按最近一次得分从低到高，低于目标分优先）与 `weak_cutoff`、最近 12 周热力图 `heatmap`（周一起始，每天 `count/reviews/level`）、成就徽章 `achievements`（10 枚：`id/name/desc/icon/progress/target/unlocked/progress_text`）、`max_streak / answers_count / phrases_count` |
| GET / PUT | `/api/profile` | 当前用户设置：`exam_date / target_band / daily_goal / theme / nav_names / voice`（导航别名只收 `notes/part1/part2/part3/exp` 五个键，去空白后截断 12 字符；空字符串丢弃；非法主题 400；`voice` 为 `{lang, rate, name}`，`lang ∈ auto/en-US/en-GB/en-AU/en-CA/en-IN`，`rate` 夹在 0.6–1.3，`name` 最长 80 字符） |
| GET | `/api/topics?part=1` | 主题列表（内置 + 自己的） |
| GET | `/api/topics/{id}/questions` | 某主题题目（附 `saved/content`） |
| GET | `/api/questions/{id}` | 单题详情 + 当前用户答案 |
| GET | `/api/topics/template` | 题库导入模板 JSON |
| GET | `/api/topics/export?scope=all\|mine` | 导出全部题库 / 只导出自己导入的 |
| POST | `/api/topics/import` | 导入自定义题库 `{topics:[...]}`（最多 100 个主题） |
| DELETE | `/api/topics/{id}` | 删除自建主题（连带题目/答案/复盘/收藏/录音文件；内置 400） |
| PUT / DELETE | `/api/answers/{qid}` | 保存 / 删除答案（去标签无英文词视为清空） |
| PUT / DELETE | `/api/favorites/{qid}` | 收藏 / 取消收藏重点题（幂等） |
| GET / POST | `/api/phrases` | 我的表达本：列出收藏的好句 / 收藏一句 `{text, source?}`（压空白、去重、最长 1200 字符、每人最多 500 条；同句重复收藏返回 `existed: true`） |
| DELETE | `/api/phrases/{id}` | 删除表达本里的一条收藏（只能删自己的，不存在 / 别人的 404） |
| POST | `/api/review` | 复盘 `{question_id, transcript, band_hint?, recording_id?}` → 返回评分报告 |
| GET | `/api/reports/{report_id}` | 查看历史复盘完整详情（只能看自己的；含转写与 `recording_id`） |
| POST | `/api/practice` | multipart：`question_id` + `audio`（≤25MB，空文件 400）→ 存档 + 可选转写 |
| GET | `/api/recordings/{id}/audio` | 回听自己的历史录音（音频流；别人的或不存在 404） |
| GET | `/api/export/topic/{id}` | 导出当前主题纯文本（含参考范文与我的答案） |
| GET | `/api/export/answers` | 导出全部答案纯文本（抬头含用户名/时间/题数） |
| GET | `/api/backup` | 当前用户备份 JSON（`version: 3`：`user/profile/answers/reports/favorites/phrases`） |
| POST | `/api/restore` | 恢复备份（校验、去重、兼容旧版轻量备份、剥离旧 `recording_id`、收藏与表达本按内容去重） |
| GET | `/api/ai` | 读当前用户模型配置（密钥只回 `****后四位`）+ 可选服务商列表 |
| PUT | `/api/ai` | 保存模型/密钥/转写配置，立即生效（密钥留空表示不修改） |
| DELETE | `/api/ai/key` | 清空当前用户密钥，退回本地规则引擎 |
| POST | `/api/ai/test` | 测试当前用户模型连通性，返回耗时与模型回复 |

</details>

---

## 🗄️ 数据表（SQLite，`data/app.db`）

<details>
<summary><b>展开查看 10 张表结构（点击展开）</b></summary>

启用 WAL 模式；`_migrate()` 自动兼容旧单用户库 → 多用户库。内置题库 `user_id=0`，用户自建主题 `user_id=用户id`。

| 表 | 关键字段 | 说明 |
| --- | --- | --- |
| `users` | `id PK`, `name UNIQUE`, `profile(JSON)`, `created_at`, `last_active` | 用户；`profile` 存 `exam_date / target_band / daily_goal / theme / nav_names / voice`（导航自定义名字与朗读音色偏好；老用户 `daily_goal=3` 升级时一次性迁到新默认 5） |
| `topics` | `id TEXT PK`, `part`, `seq`, `name`, `name_en`, `cue`, `bullets(JSON)`, `sample`, `user_id` | 主题/话题卡；自建 id 形如 `u{uid}c{part}-{序号}` |
| `questions` | `id TEXT PK`（`主题id#序号`）, `topic_id`, `seq`, `q_zh`, `q_en`, `sample`, `logic` | 题目；Part 2 一卡一题 `#0` |
| `answers` | `user_id`, `question_id`, `content(富文本)`, `words`, `updated_at` | 我的答案；`words` 为去 HTML 后的英文词数 |
| `reports` | `id PK`, `user_id`, `question_id`, `transcript`, `total`, `payload(JSON)`, `created_at` | 复盘记录；新报告 `payload` 含分项/点评/改写及 `recording_id` |
| `recordings` | `id PK`, `user_id`, `question_id`, `path`(相对文件名), `bytes`, `transcript`, `created_at` | 录音存档；删除时同步清理磁盘文件 |
| `favorites` | `user_id`, `question_id`, `created_at`，PK(`user_id`,`question_id`) | 重点题收藏；按用户隔离 |
| `phrases` | `id PK`, `user_id`, `text`, `source`, `created_at`，唯一索引(`user_id`,`text`) | 我的表达本：收藏的好句 / 句型；按用户隔离，同句不重复；注销用户连带清理 |
| `ai` | `user_id PK`, `data(JSON)` | 每用户模型/密钥配置（密钥不出后端） |
| `meta` | `key PK`, `value` | 内部元信息（`seeded`、`seed_hash` 等） |

</details>

---

## 🗺️ 优化清单与路线图

### 已完成 ✅
- [x] 离线答案同步队列（不丢数据、不复活旧缓存、失败自动重试、404 清理）
- [x] 答案富文本白名单防 XSS + 纯文本粘贴 + 词数口径统一 + 编辑删空即清空
- [x] 练习浮层状态隔离、麦克风授权竞态修复、倒计时提示音、快捷键
- [x] 填充词 like 误判修复、AI 回退原因透明、目标分透传、错误提示中文化
- [x] 复盘历史回看、历史录音回听、导出复盘 txt
- [x] 学习仪表盘：今日目标、连续打卡、平均分、上次练习时间、最近 7 天趋势
- [x] 重点题收藏 + 筛选 + 备份恢复
- [x] 搜索防抖 / 中文输入法友好 / 搜我的答案 / 记忆位置 / 随机不重复
- [x] 完整备份 v3、每日自动备份、seed 增量同步、音频/缓存/孤儿数据清理
- [x] 上传与恢复校验、删除主题/用户清理磁盘文件、多用户隔离、访问口令
- [x] lifespan、安全响应头、GZip、转写线程池、隔离回归测试（17 脚本 / 264 项）
- [x] 左侧 5 个入口自定义改名、题库导入默认分类与实时归类预览、导入后自动定位
- [x] 四大主题皮肤（暖阳米 / 青竹林 / 海盐蓝 / 暮霞紫）、纸感底纹与微动效、今日一练、侧栏短句每日轮换
- [x] 全题库 11,469 题补齐参考范文（话题卡独白 192 张全部有示范）；浏览器语音合成朗读音色可选（美 / 英 / 澳 / 加 / 印 / 自动）、全站可朗读；每日任务默认 5 题、首页快选
- [x] 学习报告（四维能力 + 最弱项建议 + 成绩走势 + 三部分平均 + 最该重练的题一键跳转）、今日已练清单、达成每日任务庆祝、Part 2 草稿纸（本机保存）
- [x] 专项连练（最该重练的题一题接一题连着练，复盘页「下一题」、连练完成小结对比前后平均）、我的表达本（复盘改写 / 示范答案 / 高分表达一键收藏，支持朗读、手动添加、两步删除、导出 txt、备份恢复）
- [x] 每日一听英文歌（24 首歌单按天推荐 + 3 个可收藏表达 + 本周歌单 + 正版搜索链接）、逐句精听（盲听遮原文 / 单句与连播 / 收进表达本）、60 秒快问快答（不录音不评分，本地最佳纪录）、学习报告 12 周练习热力图 + 10 枚成就徽章

### 后续可做 🧭
- [ ] 练习设置：自定义准备/作答时长、Part 2 备注提纲
- [ ] 错题 / 薄弱项视图：按分项聚合低分题，生成考前复习清单
- [ ] 移动端体验：小屏触屏布局与录音按钮优化
- [ ] 大模型批改增强：语法纠错逐句标注、结合转写时间戳的发音/语速建议
- [ ] 可访问性：模态框焦点陷阱、键盘导航、对比度检查

---

## 📝 迭代记录（`main` 分支）

<details>
<summary><b>展开查看 v1.5.0 主要提交（点击展开）</b></summary>

- `048bd60` 隔离测试环境与 `MANSHUO_DATA_DIR`
- `46f9717` 离线答案待同步队列，避免旧缓存复活
- `792c020` 富文本白名单过滤 + 统一词数口径
- `fc68e07` 修正 like 填充词误判、AI 回退原因与目标分透传
- `70c9d27` 自建题库 Part 标签 / 筛选抽题 / 导出含我的答案
- `e65dd6d` 练习浮层不串录音 + 麦克风授权竞态
- `8742208` 上传/恢复校验 + 删除主题/用户清录音
- `1d3a2b9` 口令输入流程 + 离线弹窗可关闭
- `f0e4d7c` 今日目标进度、连续打卡、平均分
- `78b7609` 历史复盘详情 + 转写线程池
- `58e1080` 题目页历史分可点击回看
- `823b893` 文档同步
- `955b084` 历史复盘可回听录音
- `6c04c16` / `b031764` 完整备份 v3 + 文档同步
- `fe15abf` 编辑删空立即清空 + 保存状态
- `a488cfa` 搜索防抖 + 中文输入法兼容
- `a3c0211` 记住上次学习位置
- `4cf5aea` 随机抽题避开当前题
- `5e99d41` 倒计时提示音
- `5b985b4` 练习浮层快捷键
- `eb2aa02` 复盘导出 txt
- `82c9786` 进度条显示上次练习时间
- `ed4aeb7` lifespan + 安全响应头 + GZip
- `1e21acd` 大模型错误提示中文化
- `2e9f83a` seed 增量同步
- `ee74ba6` Part 2 真实平均词数
- `1beb645` 搜索答案内容
- `2915bc1` 最近 7 天趋势柱状图
- `7ef520e` 每日自动备份
- `ca3fc92` 密钥显示隐藏 + 保存校验
- `1e9f9c8` 收藏表与接口
- `754aa6b` 星标收藏与筛选
- `736b14f` 备份恢复纳入收藏
- `ce9fa87` v1.5.0 文档同步
- `8d4bd5b` README 美化 + 新界面截图 + 仓库公开安全整理
- `v1.6.0` 默认题库扩充到 45 类 / 538 主题 / 11,469 题（含无范文兜底）+ 界面美化；6 步新手引导升级为「聚光灯动态画框」导览（画框依次框住左栏 → 右栏 → 练习按钮 → 统计 → 设置，卡片跟随目标，窄屏变底部抽屉）
- `v1.6.x` 三大练习分类改名：**热身快问（Part 1）/ 话题卡独白（Part 2）/ 深度讨论（Part 3）**，每类配说明卡与计时规则；目录按「大类 → 小类」分组可折叠，顶部卡片可直接切换分类，窄屏顶栏重排
- `v1.7.0` **个性化与换肤**：左侧 5 个入口可自定义改名（`profile.nav_names` + 设置面板 + 入口 ✎ 快捷改名，全局生效）；我的题库导入支持默认分类、实时归类预览、中文分类标签与「去练习」一键定位；四套主题皮肤（暖阳米 / 青竹林 / 海盐蓝 / 暮霞紫）+ 纸感底纹、分类强调色、卡片与弹层微动效；今日条新增「今日一练」随机抽未练题；侧栏英文短句按天轮换；`/api/profile` 扩展 `theme` / `nav_names` 并纳入备份恢复白名单
- `v1.8.0` **全题库范文 + 朗读音色 + 每日任务**：11,469 题全部补齐参考范文（话题卡独白 180 张无范文卡片逐卡原创约 120 词示范，Part 1/3 扩展题按题型生成）；浏览器自带语音合成朗读（不花 token），可选美式/英式/澳式/加拿大/印度/自动口音、4 档语速与具体系统音色，支持试听与按句排队朗读，听示范/听我的/听范文、练习前、复盘与历史复盘的范文和改写都能读；每日任务默认改为 5 题，首页今日条可直接快选（1–20 题），老用户旧默认值 3 一次性迁移到 5
- `v1.9.0` **学生视角：知道练什么、练得怎样、下次练哪道**：新增 `GET /api/progress` 学习报告（平均/最高分、四项能力平均并标出最弱项与建议、最近 12 次成绩走势、三部分各自平均可点切分类、最该重练的题一键跳转）与 `GET /api/stats.today_items` 今日已练清单（点「今天已练 / 平均分」打开，点条目或待提高题直接跳回该题重练）；达成每日任务今日条亮框并轻庆祝一次；Part 2 准备阶段新增「关键词提纲草稿纸」（不评分、本机按话题保存、作答时小窗可看）；菜单与窄屏都可进入学习报告；新增 `test_progress.py`（38 项）
- `v2.0.0` **专项连练 + 我的表达本**：学习报告底部新增「▶ 开始专项连练」，把最该重练的题按分数从低到高一题接一题练完，复盘主按钮变「下一题 →」，标题带「🎯 专项连练 x/y」徽章，练完出完成小结（本次平均 / 进入前平均 / 对比、每题得分，可查看学习报告或再练一轮）；新增 `phrases` 表与 `GET/POST/DELETE /api/phrases`（我的表达本：去重、压空白、最长 1200 字、每人最多 500 条），复盘「可背版本 / 示范答案」与「高分表达」一键收进表达本，支持点句朗读、手动添加、两步删除、导出 txt、随备份恢复与注销清理；新增 `test_phrases.py`（31 项）
- `v2.1.0` **氛围与深度**：参考主流口语 / 听力学习产品新增四项——🎧「每日一听英文歌」（`web/extras.js` 24 首歌单按日期轮换，含推荐语、听法、3 个可朗读可收藏的表达、本周歌单、换一首与正版搜索链接，不内嵌版权音频）；🎧「逐句精听」（范文拆句、单句朗读、连播全文、盲听遮原文 / 看原文 / 再遮住、收进表达本）；⚡「60 秒快问快答」（Part 1 随机热身题、60 秒倒计时、下一题 / 跳过 / 提前结束、本地最佳纪录与破纪录庆祝）；学习报告新增「最近 12 周练习热力图」与「10 枚成就徽章」（`/api/progress` 增加 `heatmap / achievements / max_streak / answers_count / phrases_count`，离线模式本地同口径计算）；顶栏加「🎧 每日一听」胶囊按钮；`test_progress.py` 扩到 56 项

</details>

---

## 📚 更多文档

- [使用说明.md](使用说明.md)：维护者/进阶说明（部署、题库更新、备份迁移、接口、排错）
- [用户手册.md](用户手册.md)：面向使用者的操作手册（选人、练习、复盘、导入题库、常见问题）

## ❓ 常见问题

<details>
<summary><b>双击启动脚本一闪而过 / 卡在安装依赖？</b></summary>
多半是 Python 未安装或没勾选 PATH。重装 Python 并勾选「Add python.exe to PATH」；依赖装不上时脚本会自动换清华镜像重试。
</details>

<details>
<summary><b>浏览器显示没连上后端 / 端口被占用？</b></summary>
确认启动黑窗口没关。端口被占用时可用 <code>tools\launch.py</code> 自动选端口，或结束占用 8000 的进程后重启。
</details>

<details>
<summary><b>录音没出文字 / 转文字很慢？</b></summary>
检查 <code>data/models/base.en/</code> 是否有模型（设置面板会显示是否检测到）；首次加载模型会慢几秒。电脑较慢可在「模型与密钥」里关闭转写，说完自己打字。
</details>

<details>
<summary><b>页面还显示旧内容 / 改了前端没生效？</b></summary>
前端资源用 <code>?v=</code> 版本号清缓存，改完前端把版本号 +1 后强刷（Ctrl+F5）；数据问题可重启服务或手工热备份后删库重来（浏览器旧缓存不会再复活）。
</details>

<details>
<summary><b>数据会丢吗？API Key 会被提交到 GitHub 吗？</b></summary>
每天首次启动自动备份到 <code>data/backups/app_auto_YYYYMMDD.db</code>（保留 20 份）；<code>data/</code>、<code>.env</code>、数据库与模型全部在 <code>.gitignore</code> 中，仓库与历史中不含任何真实密钥。
</details>

---

<div align="center">

**A little practice goes a long way.** 🌱

如果这个项目对你有帮助，欢迎点个 ⭐ Star 支持一下～

</div>
