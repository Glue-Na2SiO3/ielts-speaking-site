# 慢慢说 · 雅思口语练习站（本地版）

一个装在自己电脑上的雅思口语练习网站：按真实考试节奏计时说口语、录音回放、本地/云端语音转写、规则或大模型复盘，并把每个人的答案、复盘、自建题库和设置分开保存。**数据只存在本机**，不联网也能用（本地规则评分 + 本地 Whisper 转写）。

当前版本：`v1.4.0`（FastAPI + SQLite + 原生 JS，无需 Node 构建）

---

## 一、功能列表

### 练习与题库
- **Part 1 / 2 / 3 题库**：内置 38 个主题 / 89 道题，含参考范文与答题逻辑提示；Part 2 话题卡（cue + bullets）。
- **口语要点 & 高分表达**：Part 1/2/3 答题结构、扣分点、句型收藏，支持浏览器朗读。
- **真实考试节奏**：准备时间（Part 1/3 15s，Part 2 60s）→ 作答计时（45s / 120s），倒计时结束自动停；准备阶段不录音。
- **录音与回放**：浏览器录音（WebM/M4A 等），当次可回放、重录；麦克风未授权也能照常计时手写。
- **语音转写**：本地 faster-whisper（默认，离线、免费、录音不出本机），也可切云端 OpenAI 兼容 `/audio/transcriptions`；本地模式附带语速（词/分）、停顿次数、最长停顿。
- **练习浮层状态隔离**：每次重新开始/跳过录音/重录都会清空上一次录音与转写；麦克风授权返回前结束练习会立即释放麦克风。

### 复盘与评分
- **双引擎评分**：优先使用用户自己的大模型配置（DeepSeek / 豆包方舟 / 通义 / OpenAI / 自定义 OpenAI 兼容），失败或未配置时自动回退本地规则引擎，并在报告里说明回退原因；未配置密钥时不弹"AI 失败"警告。
- **四维评分**：流利度、词汇、语法、结构，9 分制总分 + 亮点 + 可执行改进建议 + 大模型"改写成可背版本"；目标分透传给大模型。
- **填充词识别修正**：`I like coding` / `would like to` 中的实义动词 like 不再被误判为填充词，只统计 `, like,` 等口头禅用法。
- **历史复盘回看**：题目页「上次 x.x 分 · 共练 n 次 · 回看」以及复盘弹窗里的每次分数按钮，可打开完整历史复盘（当时转写、分项、点评、改写）；接口按用户隔离。
- **历史录音回听**：新版复盘会自动关联当次录音；打开历史复盘可直接播放当时的录音（`GET /api/recordings/{id}/audio`，按用户隔离，录音文件缺失会友好提示）。
- **存为我的答案 / 复制复盘**：一键把本次说的版本存成题目答案。

### 学习数据与多用户
- **多用户隔离**：同一台电脑可建多个用户；答案、复盘、录音、自建题库、设置、模型密钥全部按 `user_id` 隔离；注销用户会连人带记录、录音、密钥一起清理（至少保留一个用户）。
- **学习仪表盘**：今日目标进度条（同一题多次复盘只算 1 题）、今日复盘次数、连续打卡天数、平均分。
- **我的设置**：称呼、考试日期倒计时、目标分、每日目标；考试已过会显示已过天数。
- **我的答案自动保存**：本地即时保存 + 500ms 防抖同步服务端；断网/服务端失败进入本地待同步队列，恢复后自动补传；**删库重来后旧浏览器缓存不会再偷偷把答案灌回去**。
- **答案安全**：粘贴只接受纯文本；保存/渲染走富文本白名单（仅 `p/br/div/span/mark/b/strong/em/i/u/ul/ol/li/blockquote`，仅保留高亮 class），过滤脚本、图片、外链样式；前后端英文词数口径一致。
- **导出**：导出当前话题（含我的答案与参考范文）、导出全部答案（服务端去标签纯文本）、导出我的数据备份（答案 + **完整复盘转写/点评/改写** + 设置，版本 3；录音文件不包含）、我的题库导入/导出/模板。
- **备份恢复**：恢复完整复盘细节、按 `question_id + 总分 + 时间` 去重不刷屏、兼容旧版只有总分的备份；自动剥离备份里的 `recording_id`，防止录音串到别人；题目已被删除的复盘跳过。

### 其它
- **离线模式**：直接打开 `web/index.html` 也能练，数据存浏览器 localStorage；离线点用户头像会有「继续离线使用」可关闭弹窗。
- **访问口令**：`.env` 设置 `ACCESS_TOKEN` 后，除 `/api/health` 外的接口都会校验 `X-Access-Token`；前端会弹出输入口令页面，错误会提示重新输入。
- **可配置数据目录**：`MANSHUO_DATA_DIR` 可指定独立数据目录（隔离测试 / 无痕运行），默认 `data/`。
- **接口文档**：启动后访问 `http://127.0.0.1:8000/docs`。

---

## 二、架构

```
┌──────────────────────────── 浏览器（web/，纯静态）────────────────────────────┐
│ index.html + styles.css                                                     │
│ data.js  ：题库（NOTES / EXPRESSIONS / PART1 / PART2 / PART3）              │
│ app.js   ：状态管理、渲染、练习计时与录音、本地规则评分、同步队列、导入导出     │
│ localStorage：按用户隔离缓存（答案 / 待同步队列 / 设置 / 考试日期 / 口令）   │
└───────────────────────────────┬─────────────────────────────────────────────┘
                                │ HTTP JSON / multipart（X-User-Id, X-Access-Token）
┌───────────────────────────────▼─────────────────────────────────────────────┐
│ FastAPI（server/）                                                          │
│ main.py     ：全部 /api 路由、校验、静态托管、鉴权依赖                        │
│ scoring.py  ：规则评分 heuristic / 大模型评分 llm_review / 回退策略           │
│ llm.py      ：OpenAI 兼容 chat/completions + audio/transcriptions（标准库）  │
│ localasr.py ：faster-whisper 本地转写 + 语速/停顿统计                        │
│ aiconf.py   ：按用户存取模型/密钥配置（掩码返回，密钥不出后端）               │
│ db.py       ：SQLite 建表/迁移/灌种子/读写/统计/录音文件清理                 │
│ textutil.py ：HTML→纯文本、英文词数统计                                      │
│ config.py   ：.env / 环境变量（端口、口令、数据目录、模型默认配置）           │
│ seed.json   ：由 web/data.js 导出的内置题库                                  │
└───────────────────────────────┬─────────────────────────────────────────────┘
                                │
        data/app.db（SQLite WAL）  data/audio/（录音）  data/models/（本地模型，不纳入 Git）
```

**关键数据流**
- 启动：`GET /api/health` → 有口令则先输入 → `GET /api/users` 选用户 → `GET /api/state` 灌入答案/历史/统计 → 合并本地待同步队列并补传。
- 保存答案：前端先写 localStorage 并登记待同步队列 → 500ms 防抖 `PUT /api/answers/{qid}` → 成功后清队列；失败每 5 秒重试；404 直接丢弃失效缓存。
- 练习：`POST /api/practice`（multipart 录音）→ 仅当转写真正可用时在线程池内本地/云端转写（本地模型缺失不会偷偷联网下载）→ 存录音记录（数据库只存相对文件名）→ 前端拿到 `recording_id` 与转写 → `POST /api/review` 带上 `recording_id` → 存复盘记录并返回报告。
- 复盘：`scoring.review` 先尝试大模型；未配置密钥直接走规则；调用失败/返回格式异常回退规则并写入 `fallback_reason`。

---

## 三、本地部署教程

### 前置
- Windows 10/11（macOS/Linux 也可手动运行），Python 3.10+（安装时勾选 `Add python.exe to PATH`）
- 首次安装依赖需要联网（约 200MB）；之后离线可用
- 想做本地语音转写：需要 `faster-whisper` + `av`（`requirements.txt` 已包含），模型放 `data/models/base.en/`（约 145MB，仓库不提交，可从发布包获取或手动放入；缺失时本地转写视为未启用，不会在录音上传时偷偷联网拉模型）

### 方式 A：一键启动（推荐）
双击 `启动网站.bat`：
1. `tools/bootstrap.py` 检查/创建 `.venv`
2. 安装 `requirements.txt`（默认源失败自动换清华镜像）
3. `tools/launch.py` 自动挑可用端口（从 8000 开始）并打开浏览器

黑窗口不要关；`Ctrl + C` 停止。纯离线（不起服务，只写浏览器本地）可直接打开 `web/index.html` 或使用 `打开网站.bat`。

### 方式 B：手动启动
```powershell
cd speaking-site
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn server.main:app --host 127.0.0.1 --port 8000
# 或自动选端口并开浏览器
.\.venv\Scripts\python.exe tools\launch.py
```

### 配置（`.env`，可选）
复制 `.env.example` 为 `.env`。日常改模型/密钥推荐直接在网页左下角「模型与密钥」里改（存数据库、立即生效、按用户隔离）；`.env` 仅作兜底。

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `HOST` / `PORT` | `127.0.0.1` / `8000` | 监听地址与端口 |
| `ACCESS_TOKEN` | 空 | 访问口令；留空不校验。填了之后前端会要求输入 |
| `MANSHUO_DATA_DIR` | `<项目>/data` | 数据目录（app.db / audio / models / backups） |
| `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` | OpenAI 示例值 | 大模型兜底配置（OpenAI 兼容） |
| `LLM_TIMEOUT` | `60` | 大模型请求超时秒数 |
| `ASR_BASE_URL` / `ASR_API_KEY` / `ASR_MODEL` | 沿用 LLM | 云端转写兜底配置 |
| `LOCAL_ASR_MODEL` | `base.en` | 本地模型名/路径 |

### 语音转写说明
- 默认本地离线：模型目录 `data/models/base.en/`（`model.bin` 存在才算可用；设置面板会显示「已检测到本地模型 / 当前未检测到」），首次调用慢几秒。
- 云端：选支持 `/audio/transcriptions` 的服务（硅基流动 `FunAudioLLM/SenseVoiceSmall`、Groq `whisper-large-v3`、OpenAI `whisper-1`）；DeepSeek / 豆包 / 通义没有该兼容接口。
- 上传限制 25MB；空文件、不存在的题目会直接拒绝；扩展名白名单外统一按 `.webm` 存档。

### 测试
```powershell
# 隔离回归：临时数据目录 + 随机端口，不碰真实 data/app.db
.\.venv\Scripts\python.exe tools\run_tests.py

# 只跑某几个
.\.venv\Scripts\python.exe tools\run_tests.py tools\test_scoring.py tools\test_iter5.py

# 对已启动的服务跑（注意：test_api_all 会改测试用户的设置/答案，不要对真实数据跑）
.\.venv\Scripts\python.exe tools\test_api_all.py http://127.0.0.1:8000
```

### 打包发布
```powershell
.\.venv\Scripts\python.exe tools\pack.py
```
在上级目录生成 `慢慢说-雅思口语练习.zip`（排除 `.venv`、数据库、日志、备份、开发测试脚本；如存在 `data/models` 会打进压缩包）。

### 备份 / 恢复 / 重置
- 热备份数据库：`.\.venv\Scripts\python.exe tools\backup.py`（输出到 `data/backups/`，保留最近 20 份）
- 页面内备份：左下角「我的设置」→「导出我的数据（JSON）」/「从备份恢复」（答案 + 复盘分数历史 + 设置；不含录音）
- 重置全部：关服务 → 删 `data/app.db` → 再启动自动灌题库（浏览器里的旧缓存已不会再复活；如仍看到旧内容请硬刷新）

---

## 四、目录结构

```
speaking-site/
├─ README.md                 ← 本文件（功能 / 架构 / 部署 / 接口 / 数据表 / 优化清单）
├─ 使用说明.md               ← 面向开发者/维护者的快速说明
├─ 用户手册.md               ← 面向使用者的操作手册
├─ 启动网站.bat / 打开网站.bat / 打包发布.bat
├─ .env.example / .gitignore / requirements.txt
├─ web/
│  ├─ index.html  styles.css
│  ├─ app.js                 ← 前端逻辑
│  └─ data.js                ← 内置题库唯一真源
├─ server/
│  ├─ main.py  db.py  scoring.py  llm.py  localasr.py  aiconf.py
│  ├─ config.py  textutil.py  seed.json  __init__.py
├─ tools/
│  ├─ bootstrap.py  launch.py  backup.py  pack.py  export_seed.mjs
│  ├─ run_tests.py           ← 隔离回归入口
│  └─ test_*.py              ← 各专项测试（打包时不发给最终用户）
└─ data/                     ← 运行后生成，除截图外不纳入 Git
   ├─ app.db  audio/  backups/  models/  *.log
```

---

## 五、数据表（SQLite，`data/app.db`）

启用 WAL 模式；`_migrate()` 自动兼容旧单用户库 → 多用户库。内置题库 `user_id=0`，用户自建主题 `user_id=用户id`。

| 表 | 关键字段 | 说明 |
| --- | --- | --- |
| `users` | `id PK`, `name UNIQUE`, `profile TEXT(JSON)`, `created_at`, `last_active` | 用户；`profile` 存 `exam_date / target_band / daily_goal` |
| `topics` | `id TEXT PK`, `part 1/2/3`, `seq`, `name`, `name_en`, `cue`, `bullets(JSON)`, `sample`, `user_id` | 主题/话题卡；内置 id 如 `p1-01`、`p2-01`、`p3-01`，自建 id 形如 `u{uid}c{part}-{序号}` |
| `questions` | `id TEXT PK`（`主题id#序号`）, `topic_id`, `seq`, `q_zh`, `q_en`, `sample`, `logic` | 题目；Part 2 一题一卡 `#0` |
| `answers` | `user_id`, `question_id`, `content(富文本)`, `words`, `updated_at`，PK(`user_id`,`question_id`) | 我的答案；`words` 为去 HTML 后的英文词数 |
| `reports` | `id PK`, `user_id`, `question_id`, `transcript`, `total`, `payload(JSON 完整报告，新报告含 `recording_id`)`, `created_at` | 复盘记录；索引 `idx_r_q(question_id)`、`idx_r_u(user_id)` |
| `recordings` | `id PK`, `user_id`, `question_id`, `path`（相对 `data/audio` 文件名，兼容旧绝对路径）, `bytes`, `transcript`, `created_at` | 录音存档；删除主题/用户/孤儿清理时同步删磁盘文件 |
| `ai` | `user_id PK`, `data(JSON)` | 每用户模型/密钥配置（`provider/base_url/model/api_key/asr_*`） |
| `meta` | `key PK`, `value` | 内部元信息（`seeded` 等） |

---

## 六、接口说明

- 基础地址：`http://127.0.0.1:8000`；交互式文档：`/docs`（FastAPI 自动生成）。
- **用户头**：除 `/api/health` 外，所有业务接口必须带 `X-User-Id: <用户id>`；缺失/非法/用户不存在返回 `401`（`还没选用户` / `用户 id 不对` / `这个用户已经不存在了`）。
- **访问口令**：服务端设置了 `ACCESS_TOKEN` 时，除 `/api/health` 外全部接口都要带 `X-Access-Token: <口令>`（也兼容 `?token=`），否则 `401 访问口令不正确`。用户列表/新建/注销同样受保护。
- 常见错误码：`400` 参数/业务校验失败；`401` 未选用户或口令错；`403` 越权改别人；`404` 资源不存在；`413` 录音超过 25MB；`422` 请求体字段校验失败。
- 题目 ID 含 `#`，放进 URL 时编码为 `%23`（如 `p1-01%230`）。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查：版本、AI/ASR 状态、是否开口令、用户数、题库总量 |
| GET | `/api/users` | 用户列表（含已写题数、复盘次数、最近活跃） |
| POST | `/api/users` | 新建用户 `{name}`（1–20 字，重名 400） |
| PATCH | `/api/users/{uid}` | 改自己称呼（只能改自己 403，重名 400） |
| DELETE | `/api/users/{uid}` | 注销用户（清答案/复盘/自建主题/录音文件/密钥；最后一个用户 400） |
| GET | `/api/state` | 当前用户全量状态：`user`、`answers`、`reports`（最近 50 条分数）、`stats`、`server` |
| GET | `/api/stats` | 统计：`part1/2/3{topics,questions,answered}`、`reports`、`today`（今日去重已练题数）、`reviews_today`、`streak`（连续打卡天）、`avg_total`、`last_report_at` |
| GET | `/api/profile` | 当前用户设置 + 用户信息 |
| PUT | `/api/profile` | 保存设置 `{exam_date:'YYYY-MM-DD', target_band:0-9, daily_goal:0-50}`（非法日期 400） |
| GET | `/api/topics?part=1` | 主题列表（内置 + 自己的，可带 part 1/2/3） |
| GET | `/api/topics/{id}/questions` | 某主题题目（附当前用户 `saved/content`） |
| GET | `/api/questions/{id}` | 单题详情 + 当前用户答案 |
| GET | `/api/topics/template` | 题库导入模板 JSON |
| GET | `/api/topics/export?scope=all\|mine` | 导出全部题库 / 只导出自己导入的 |
| POST | `/api/topics/import` | 导入自定义题库 `{topics:[...]}`（最多 100 个主题；返回 `imported/count/stats`） |
| DELETE | `/api/topics/{id}` | 删除自建主题（连带题目/答案/复盘/录音文件；内置 400） |
| PUT | `/api/answers/{qid}` | 保存答案 `{content}`；去标签无英文词视为清空并删除；`words` 为去 HTML 词数 |
| DELETE | `/api/answers/{qid}` | 删除答案 |
| POST | `/api/review` | 复盘 `{question_id, transcript, band_hint?, recording_id?}`；`recording_id` 必须是自己名下且同题的录音，否则忽略不影响评分；返回 `id/total/dims/good/bad/rewrite?/engine/fallback_reason?/recording_id?`；空文本 400、题目不存在 404 |
| GET | `/api/reports/{report_id}` | 查看某次历史复盘详情（`report` 为完整 payload、`transcript` 为当时原文；只能看自己的，跨用户 404） |
| POST | `/api/practice` | multipart：`question_id` + `audio`（≤25MB，空文件 400）→ 存档，转写可用时再转写；返回 `recording_id/file/bytes/transcript/speech/asr` |
| GET | `/api/recordings/{recording_id}/audio` | 回听自己的历史录音（返回音频文件流；别人的录音/不存在 404；未带用户头 401） |
| GET | `/api/export/topic/{id}` | 导出当前主题纯文本（含参考范文与我的答案） |
| GET | `/api/export/answers` | 导出全部答案纯文本（抬头含用户名/时间/题数） |
| GET | `/api/backup` | 当前用户备份 JSON（`version: 3`）：`user/profile/answers/reports`（复盘含 `transcript` 与完整 `payload`；不含录音文件） |
| POST | `/api/restore` | 恢复备份 `{answers?, profile?, reports?}`（校验日期/范围，空答案跳过；复盘支持完整/旧版轻量两种格式，按 `question_id+total+created_at` 去重，剥离 `recording_id`） |
| GET | `/api/ai` | 读当前用户模型配置（密钥只回掩码 `****后四位`）+ 可选服务商列表 |
| PUT | `/api/ai` | 保存模型/密钥/转写配置，立即生效（密钥留空表示不修改） |
| DELETE | `/api/ai/key` | 清空当前用户密钥，退回本地规则引擎 |
| POST | `/api/ai/test` | 测试当前用户模型连通性（返回 `ok/ms/model/reply` 或 `ok:false,error`） |

---

## 七、测试与质量保障

`tools/run_tests.py` 会创建临时 `MANSHUO_DATA_DIR`、随机端口启动 uvicorn，依次运行以下脚本并在结束后清理，**不会读写真实 `data/app.db`**：

| 脚本 | 覆盖内容 | 检查数 |
| --- | --- | --- |
| `test_scoring.py` | 填充词 like 误判、目标分透传、模型字段缺失/非数字回退、未配置密钥静默规则 | 13 |
| `test_api_all.py` | 全部接口回归（健康/状态/设置/题库/导入/答案/复盘/导出/AI/备份恢复） | 25 |
| `test_users.py` | 多用户 401、重名、隔离、注销、同名重建全新状态 | 15 |
| `test_user_keys.py` | 按用户隔离 API Key、坏 Key 只影响自己、注销连带清 Key | 18 |
| `test_iter2.py` | 改名越权、备份含历史、跨用户恢复、导出抬头、删主题清报告 | 8 |
| `test_iter3.py` | 富文本词数口径、空答案删除、导出去标签、主题导出含我的答案 | 14 |
| `test_iter4.py` | 上传空文件/非法扩展名/不存在题目、删主题/用户清录音、恢复校验 | 10 |
| `test_iter5.py` | 今日已练去重、今日复盘次数、连续打卡、平均分、state 带统计 | 8 |
| `test_iter6.py` | 历史复盘详情、跨用户 404、不带用户头 401 | 8 |
| `test_iter7.py` | 复盘关联录音、历史录音读取、跨用户/错题/不存在录音忽略与隔离 | 11 |
| `test_iter8.py` | 备份 v3 含完整转写/payload、跨用户恢复、重复恢复去重、旧版轻量备份兼容、剥离 `recording_id` | 17 |

最近一次运行：**11 个脚本全部通过（147 项检查）**。  
前端关键交互（离线同步/旧缓存不复活、粘贴白名单防 XSS、浮层重开不串录音、麦克风授权竞态、口令输入、学习统计、历史回看、历史录音回放、离线弹窗关闭）已通过浏览器端到端手工验证。

---

## 八、优化清单（按优先级）

### P0 / 已完成 ✅
- [x] 离线答案同步不丢数据；删库后旧缓存不复活；失败自动重试、404 失效缓存丢弃
- [x] 答案富文本 XSS 白名单 + 纯文本粘贴；前后端词数口径统一；空答案视为清空
- [x] 修复 `like` 被误判为填充词导致流利度误扣；`like` 只在口头禅语境计数
- [x] 练习浮层重置不串上次录音/转写；麦克风授权竞态释放；准备阶段按钮语义修正；ASR 不覆盖用户已输入文本
- [x] 自建题库 Part 标签、筛选后随机抽题、搜索后左右两栏自动对齐、越界索引夹回、当前话题导出含我的答案
- [x] 录音上传边界（空文件/扩展名白名单/大小）、删除主题/用户同步清理录音文件、相对录音路径、恢复备份校验
- [x] `ACCESS_TOKEN` 口令输入页 + 用户管理接口鉴权；离线登录弹窗可关闭
- [x] 转写移入线程池，避免阻塞事件循环
- [x] 隔离回归测试环境（`MANSHUO_DATA_DIR` + `run_tests.py`）

### P1 / 已完成 ✅
- [x] 今日目标进度条、连续打卡、平均分统计与展示
- [x] 历史复盘详情接口与前端回看（报告内分数按钮 + 题目页「回看」）
- [x] Part 2 话题卡显示历史分与回看
- [x] 大模型回退原因展示；未配置密钥不报警；OpenAI 兼容接口不支持 `response_format` 时自动重试
- [x] 设置页考试已过天数展示修正

### P2 / 后续可做（建议优先级从高到低）
- [x] **历史录音回放**：新报告自动关联 `recording_id`，历史复盘内可回听当时录音（按用户隔离）✅
- [x] **完整备份**：`/api/backup` v3 与 `restore` 支持完整复盘 payload 与转写，兼容旧备份并去重 ✅
- [ ] **练习设置**：自定义准备/作答时长、Part 2 备注提纲、快捷键（空格开始/结束）
- [ ] **错题/薄弱项视图**：按分项分数聚合低分题，生成考前复习清单
- [ ] **移动端体验**：小屏摸屏布局与录音按钮优化
- [ ] **大模型批改增强**：语法纠错逐句标注、发音/语速结合转写时间戳给建议
- [ ] **题库同步脚本**：`seed.json` 更新后自动增量同步内置题目而不清空用户答案
- [ ] **可访问性**：模态框焦点陷阱、键盘导航、对比度检查

---

## 九、迭代记录（`main` 分支提交）

| 提交 | 内容 |
| --- | --- |
| `048bd60` | test: 隔离测试环境与 `MANSHUO_DATA_DIR` |
| `46f9717` | fix: 离线答案待同步队列，避免旧缓存复活 |
| `792c020` | fix: 富文本白名单过滤 + 统一词数口径 |
| `fc68e07` | fix: 修正 like 填充词误判、AI 回退原因与目标分透传 |
| `70c9d27` | fix: 自建题库 Part 标签/筛选抽题/导出含我的答案/Part2 历史 |
| `e65dd6d` | fix: 练习浮层不串录音 + 麦克风授权竞态 |
| `8742208` | fix: 上传/恢复校验 + 删除主题/用户清录音 |
| `1d3a2b9` | fix: 口令输入流程 + 离线弹窗可关闭 |
| `f0e4d7c` | feat: 今日目标进度、连续打卡、平均分 |
| `78b7609` | feat: 历史复盘详情 + 转写线程池 + 回退提示优化 |
| `58e1080` | feat: 题目页历史分可点击回看 |
| `823b893` | docs: 补充 README、功能列表、部署教程、接口与数据表说明 |
| `955b084` | feat: 历史复盘可回听当时录音，接口按用户隔离；本地转写不可用时不再尝试转写 |
| 本次 | feat: 备份升级为完整复盘（v3）并兼容旧备份；本地模型状态提示；文档/测试计数更新 |

---

## 十、已知限制与说明

- 这是**单机本地应用**：多用户是同一台电脑上的"分人记录"，不是带密码的账号体系；对公网使用请务必设置 `ACCESS_TOKEN` 并挂 HTTPS 反向代理。
- 本地语音转写模型（`data/models/base.en`，约 145MB）**不纳入 Git**（超过 GitHub 单文件限制）；发布压缩包由 `tools/pack.py` 按需带入。
- 历史复盘详情与录音回放对升级后新产生的报告生效（旧报告通常已有完整 `payload`，可看详情；但没有关联录音）；从旧版轻量备份恢复的记录只有总分，界面会明确提示"来自备份，只保存了总分"。JSON 备份不包含录音文件。
- 本地模型目录缺失时本地转写会自动停用（设置面板会提示未检测到模型），不会在录音上传时联网拉取模型。
- AI 点评依赖所选服务商的 OpenAI 兼容程度；失败会自动回退规则评分并展示原因，不影响继续练习。

---

*A little practice goes a long way.*
