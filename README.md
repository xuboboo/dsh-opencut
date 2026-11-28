<div align="center">
  <img src="bundle/icon.svg" alt="dsh-opencut — 剪映工作台 DSH 插件" width="120">

# dsh-opencut

**简体中文** | [English](README_EN.md)

  <img alt="许可证" src="https://img.shields.io/badge/license-MIT-263146?style=flat-square">
  <img alt="核心依赖" src="https://img.shields.io/badge/core%20dependencies-zero-4b6fff?style=flat-square">
  <img alt="构建步骤" src="https://img.shields.io/badge/build%20step-none-7da1de?style=flat-square">
  <img alt="适配 DSH" src="https://img.shields.io/badge/dsh-%3E%3D0.2.2--rc.1-2f6f4f?style=flat-square">
  <img alt="状态" src="https://img.shields.io/badge/status-beta-f0a441?style=flat-square">
  <img alt="真机验证" src="https://img.shields.io/badge/real%20machine-passing-2ea043?style=flat-square">
  <br>
  <sub>三轮剪映专业版真机验证 · 20 项自动化检查全部通过</sub>

</div>

<div align="center">

> 在 DSH 里装上插件，用一句话让本机剪映专业版完成口播去水词、智能包装、按稿粗剪、
> 字幕改误、批量切片与多版本草稿；不开 DSH 也能用自带的 SaaS 网页版直接出草稿和成片。
>
> 纯插件挂载：不改内核、无构建步骤、核心 MCP 服务零 npm 依赖。
> 直接在剪映可读取的草稿目录中写入标准草稿文件，并用本机 ASR 提供剪辑证据；
> 不依赖任何闭源组件，也不伪造不存在的能力。

</div>

---

## 亮点

- **一句话自动剪辑真的会剪**——**spoken_cleanup** 先跑本地中文 ASR，再从真实转写里识别填充词
  （嗯 / 这个 / 然后 / 那个）、相邻重复和长停顿，给出逐条删减清单与保留区间；默认 dry_run，
  必须确认后才写入草稿，绝不凭画面瞎猜哪里该剪。
- **完整补丁操作集**——轨道增删改、片段增删/移动/裁剪/切分、特效与转场、
  时间线属性、字幕文本，全部支持 dry_run 与回读。
- **智能包装**——基于转写生成全片字幕，用规则评分挑出重点句做花字，可加标题与配乐；
  评分依据（关键词/语气/长度）公开，不冒充语义理解。
- **本地中文 ASR，无需 Key**——默认 SenseVoice / sherpa-onnx（毫秒级时间戳，CPU），
  失败回退 faster-whisper；也可通过 **OPENCUT_ASR_URL** 改走你自己的 HTTP ASR。
- **成片 MP4**——用剪映自带的 ffmpeg 渲染，字幕通过 GDI 生成 PNG 后 overlay 烧录，
  不依赖 drawtext 或 libx264。
- **SaaS 网页版**——**node saas/server.mjs** 即可在本机打开控制台，生成草稿、渲染 MP4、
  列出草稿，一键执行口播去水词与智能包装。
- **只监听回环地址**——MCP stdio 与网页服务默认都只在本机；SaaS 可选用 Bearer Token 鉴权。

## 你会看到什么

**DSH 工具（安装后以 mcp__opencut__* 出现）**

| 分组 | 工具 |
| --- | --- |
| 任务入口 | task（一句话意图规划）、spoken_cleanup（ASR 去水词）、smart_package（智能包装）、guide（工作流说明） |
| 草稿读写 | create_project、list_projects、inspect_project、build_draft、patch_project、batch |
| 媒体与转写 | probe_media、transcribe、srt_from_transcript、slice_plan |
| 成片 | render、render_project、open_project |
| 资源与分镜 | resources（资源 ID 检索）、storyboard（脚本→分镜）、canvas（Konva 画布入口） |
| 语音与音乐 | tts（本地合成）、translate（离线翻译）、bgm（程序化配乐） |
| 环境 | status |

**SaaS 网页版（端口 8790）**

| 按钮 | 行为 |
| --- | --- |
| 生成草稿 | 按画布、素材路径与字幕生成剪映草稿 |
| 一句话任务 | POST /api/task，自动判断意图并生成草稿 |
| 口播去水词 | POST /api/cleanup，ASR 找删减并发布草稿 |
| 智能包装 | POST /api/package，重点句花字 + 标题 |
| 渲染 MP4 | POST /api/render，返回可下载成片 |
| 列出草稿 | GET /api/projects |

## 独立 SaaS 服务

不需要 DSH、Cordis profile 或宿主凭据，直接在本仓库根目录运行：

~~~powershell
node saas/server.mjs
# 打开 http://127.0.0.1:8790
~~~

指定端口与鉴权：

~~~powershell
$env:OPENCUT_SAAS_PORT = '8791'
$env:OPENCUT_SAAS_TOKEN = '你的随机令牌'
node saas/server.mjs
~~~

设置 Token 后，所有 /api/* 都需要 Authorization: Bearer <Token>；首页仍可打开。
服务只绑定 127.0.0.1。详细说明见 [saas/README.md](saas/README.md)。

MCP 也可走 HTTP（供远端部署）：设置 OPENCUT_HTTP_PORT 后启动 bundle/server/server.mjs，
向 POST / 发送 JSON-RPC 2.0 即可。本地使用仍推荐 stdio，因为草稿与素材都在本机。

## 安装

> 也可通过 DSH 插件页的 **发现** 标签页安装：索引地址见 [docs/plugin-market.md](docs/plugin-market.md)。

> **DSH 插件**：没有 plugin_manager 工具时，唯一受支持的路径是应用内插件管理器。
> 本会话实测：dsh CLI 虽然存在，但 desktop profile 由 Electron 应用独占管理，
> CLI 会报 profile "desktop" is managed exclusively by the Electron application；
> 本地 CDP 目标 dsh://host 没有 DOM，也无法程序化点击插件页。因此**不要手工改 profile 文件**。

1. 在 DSH 侧栏打开 **插件 → 添加插件**。
2. 选择本地目录：D:\ai-tool\opencut\bundle。
3. 重启应用一次，在新会话确认工具列表出现 mcp__opencut__status、mcp__opencut__spoken_cleanup 等。
4. 如果移动了本目录，先运行 node scripts/prepare.mjs 重新生成 bundle/cordis.patch.yml
   中的 Node 路径与服务路径，再重新安装。

**不要**把 bundle 的 cordis.patch.yml 复制进 profile 的 patch 层：那会与 bundle 自身的
patch 重复注册 loader entry id（opencut-mcp），导致加载失败。

## 使用说明

对 DSH 里的智能体直接说话即可。几个已实测的说法：

~~~
把 D:/media/intro.mp4 这段口播去掉停顿和语气词，加字幕，做成成片
→ spoken_cleanup（ASR 找删减）→ 确认清单 → publish + render

用智能包装处理 D:/media/talk.mp4，重点加花字，标题叫「今日分享」
→ smart_package（转写 + 重点句评分 + 花字 + 标题）

按 10 秒一段切 D:/media/long.mp4，做三个版本
→ slice_plan + batch
~~~

**关于「一句话自动剪辑」的诚实说明**：单独的 task 在你只给一句话、未给保留区间时
只会建立完整主轨并明确报告"未执行任何删减"，因为不凭空猜测剪切点才是安全的；
真正做删减的是 spoken_cleanup，它用本地 ASR 取得证据后再剪。两者都可以由智能体
串成一次对话完成，但证据链必须存在。

## 实现结构

~~~
bundle/
  package.json              DSH bundle 声明（dsh.bundle.patch）
  cordis.patch.yml          挂载 @deepseek-ai/dsh-mcp-client（stdio）
  icon.svg                  插件图标
  locale/{en,zh}.json       显示元数据
  docs/                     插件详情页与中英文说明
  server/
    server.mjs              MCP stdio / HTTP JSON-RPC 入口，26 个工具
    lib/util.mjs            路径、时间单位、UUID、原子写入
    lib/draft.mjs           草稿生成、回读、封面提取、root_meta_info 注册
    lib/patch.mjs           多轨补丁引擎
    lib/task.mjs            一句话任务规划
    lib/automation.mjs      ASR 驱动的口播去水词与智能包装
    lib/render.mjs          ffmpeg 渲染 + GDI 字幕 PNG overlay
    lib/text-win.ps1        Windows 文字转 PNG
    templates/              草稿 JSON 模板
asr/ (not published)                本地中文 ASR，见 docs/local-asr-setup.md
  transcribe.js             Node CLI：ffmpeg 转 16k PCM → SenseVoice/faster-whisper
  models/                   SenseVoice / faster-whisper / Vosk 模型
  pyenv/                    Python 依赖
  sherpa-js/                DSH 自带 sherpa-onnx Node 绑定
saas/server.mjs             独立网页服务与 REST API
scripts/prepare.mjs         按本机路径重生成 cordis.patch.yml
scripts/test.mjs            端到端自检
evidence/                   真机截图与验证记录
~~~

几个架构决定：

- **草稿文件是集成边界。** 插件直接写入标准草稿文件，并在每次写入后回读，不依赖闭源组件。
- **默认 dry_run。** 任何会改写草稿的工具默认只返回将要发生的操作，确认后才落盘。
- **证据驱动。** 自动删减只来自真实转写（填充词 / 重复 / 长停顿），不来自模型臆测。
- **root_meta_info.json 预写完整结构。** 真机批量生成时，缺少这一步会触发剪映「草稿列表异常」弹窗。

## 验收情况

~~~powershell
node scripts/test.mjs      # 20 项端到端检查
node scripts/prepare.mjs   # 重新生成本机安装配置
~~~

| 项目 | 状态 |
| --- | --- |
| MCP initialize / tools/list（26 个工具） | 通过 |
| 草稿生成、回读、补丁、补丁回读 | 通过 |
| 完整操作集（split_clip + add_track + set_timeline_property） | 通过 |
| 本地中文 ASR 带毫秒时间戳 | 通过（4 条中文分段） |
| ASR 去水词与智能包装 | 通过（11.7 秒音频删减 2.3 秒） |
| MP4 渲染（含烧录字幕） | 通过 |
| 剪映真机发现草稿与封面 | 通过（三轮，无异常弹窗） |
| SaaS 首页 / build / task / cleanup / package / render / projects | 通过 |

详细记录见 [验收与真机记录](docs/verification/2026-11-28-real-machine.md)；缺口与开源替代见 [能力缺口审计](docs/capability-gap-audit.md)；新增四项本地能力见 [本地集成](docs/local-integrations.md)、[AIGC 后端](docs/aigc-backends.md)。

## 已知边界

- **不含云端 AIGC**：文生视频、图生视频与平台云端生成未接入；本机 CPU 无法实用运行开源视频生成模型。
  已通过开源元数据补齐真实资源 ID 目录，但不把“有开源项目”说成已接入。
- **加密草稿**：剪映保存后 draft_content.json 常变为非明文；插件明确拒绝补丁，而不是冒险损坏工程。
- **特效/滤镜/贴纸**：需要真实 resource_id，插件不会编造资源。
- **重点句评分**：基于关键词、语气和长度的规则，不是语义理解；用户可用 keywords 调整后重跑。
- **本地 ASR 体积**：约 1.6 GB 模型与依赖，CPU 推理；SenseVoice 快但按 VAD 句子分段，
  faster-whisper 更准但更慢。
- **未做 UI 逐帧审片**：本环境无法向桌面注入鼠标点击，因此验证停留在草稿发现、封面、
  文件结构与 MP4 可播放；剪映时间线内部播放未由程序验证。
- **DSH 安装需手动**：见「安装」一节；本会话无法代为点击插件页。

## 开发

~~~
node --check bundle/server/server.mjs        # 语法检查
node --check bundle/server/lib/*.mjs          # 逐个模块检查
node scripts/test.mjs                        # 端到端自检（会启动真实 MCP 服务）
node scripts/prepare.mjs                     # 重生成 cordis.patch.yml
node saas/server.mjs                         # 本地 SaaS
node bundle/server/server.mjs                # stdio MCP（供调试）
OPENCUT_HTTP_PORT=8787 node bundle/server/server.mjs   # HTTP MCP
~~~

环境变量：

| 变量 | 用途 |
| --- | --- |
| JIANYING_DRAFT_ROOT | 覆盖剪映草稿根目录 |
| OPENCUT_WORK_ROOT | staging / 渲染输出根目录 |
| OPENCUT_ASR_URL / OPENCUT_ASR_KEY | 远端 ASR 端点与 Bearer Key |
| OPENCUT_ASR_DIR / OPENCUT_ASR_BIN | 本地 ASR 目录 / 脚本路径 |
| OPENCUT_HTTP_PORT | MCP HTTP JSON-RPC 端口 |
| OPENCUT_SAAS_PORT / OPENCUT_SAAS_TOKEN | SaaS 端口与 Bearer 令牌 |

## 网络与隐私边界

见 [docs/privacy-and-network.md](docs/privacy-and-network.md)，[安全审计](docs/security-audit.md)。摘要：草稿、素材和转写默认
全部留在本机；ASR 默认本地；只有显式设置 OPENCUT_ASR_URL 或 HTTP 部署时才会出网。

## 免责声明

- 本项目是独立开源工具，与任何商业产品无隶属、授权或背书关系。
- 自动剪辑结果必须人工复核后再发布；插件给出删减清单正是为了让人能逐条确认。
- 本地 ASR 中文识别并非 100% 准确；改词、标点与时间点请以实际草稿为准。
- 用户提供的素材版权、肖像与声音授权由用户自行负责。

## 安全与隐私

SaaS 与 MCP HTTP 默认都只监听回环地址；OPENCUT_SAAS_TOKEN 一旦设置，所有 API 均需鉴权。
插件不读取 DSH 凭据库，也不把素材上传到项目维护者的服务器。详见上面的边界文档。

## 许可证

本项目代码为 MIT，见 [LICENSE](LICENSE)。ASR 模型与第三方依赖保留各自许可证：
SenseVoice / sherpa-onnx、faster-whisper、Vosk 与 PyAV 等按上游条款提供。

## 致谢

公开草稿格式资料与开源社区实现提供了技术参考；
pyJianYingDraft、jianying-ai-mcp、capcut-mate 提供了草稿字段与自动化思路；
DSH 自带的 sherpa-onnx Node 绑定让本机 ASR 无需额外安装即可运行。
