# 验证记录（2026-11-28）

## 自动化
- `node scripts/test.mjs`：15/15 PASS（initialize、tools/list=15、status、guide、slice plan、dry-run、发布、回读、补丁、补丁回读、渲染、从已发布草稿渲染、ASR 缺端点诚实报错、列表）。
- `node --check`：server.mjs、draft.mjs、render.mjs、prepare.mjs 全部通过。
- HTTP/SaaS 传输：`OPENCUT_HTTP_PORT=18787`，`tools/list` 返回 15 个工具。

## 真机（剪映专业版，本机自动发现 11.9.1.14906）
- 单草稿生成：`opencut-smoke-01` 出现在「本地草稿」（见 jianying-discovers-draft.png）。
- 批量生成 3 条草稿：发现「草稿列表异常」缺陷（jianying-batch-anomaly-before-fix.png）。
- 修复：预先写入完整 `root_meta_info.json`（all_draft_store + root_path + draft_ids）后重新测试，异常消失（jianying-batch-after-index-fix.png）。
- 封面：生成 draft_cover.jpg 后草稿卡片显示蓝色缩略图（jianying-covers-after-fix.png）。
- 渲染：preview-with-burned-captions.mp4（303 KB）与 preview-rendered-from-published-draft.mp4（284 KB）可播放。

## 发现并修复的问题
1. ffmpeg 缺少 drawtext → 改用 PowerShell GDI 生成字幕 PNG + ffmpeg overlay。
2. 批量草稿触发剪映「草稿列表异常」→ 预写完整 root_meta_info.json。
3. 草稿卡片黑缩略图 → 提取首帧生成 draft_cover.jpg。
4. 测试中残留草稿导致重复构建失败 → 测试脚本启动前清理工作目录。
5. 异步 ASR fetch 位于同步 callTool → 改为 async dispatch。

## SaaS 网页服务
- `node saas/server.mjs` 监听 127.0.0.1:8790。
- GET `/` → 200，HTML 含 dsh-opencut。
- POST `/api/build` → ok=true，草稿 saas-web-test 生成成功。
- POST `/api/render` → ok=true，173478 字节 MP4，下载路径可用。
- GET `/api/projects` → 列出 3 条草稿。

## Round 2 (2026-11-28)
- 工具数 16；测试 18/18 PASS（新增扩展补丁、一句话任务、真实中文 ASR）。
- 完整补丁操作集实测：split_clip + add_track + set_timeline_property 一次提交，回读轨道数 3、首轨片段 3、画布 960x540。
- 一句话任务：request『把这段口播剪紧凑，去掉停顿』+ keep_ranges → intent=spoken_video_cut，生成草稿并渲染 MP4。
- 本地 ASR：asr/zh_test.mp4 经 MCP opencut_transcribe 返回 4 条中文时间戳分段（SenseVoice）。
- 真机：clip1-spoken_video_cut 打补丁后仍被剪映列出，无草稿列表异常（round2-task-draft.png）。
- SaaS：新增 /api/task，Node UTF-8 客户端实测 intent、草稿、MP4 全部返回。
- 安装调查：dsh CLI 存在但 desktop profile 由 Electron 独占管理，CLI 无法安装；CDP 目标 dsh://host 无 DOM；因此仍需用户在插件页手动添加 bundle 目录。

## Round 3 (2026-11-28)
- 工具数 18；测试 20/20 PASS。
- 新增 ASR 驱动的 `spoken_cleanup`（填充词/重复/长停顿）与 `smart_package`（重点句花字/标题/配乐）。
- 发现并修复真实缺陷：ASR 毫秒被当作微秒，导致生成草稿时长缩小 1000 倍；修复后重新发布并复测通过。
- 真机：opencut-口播去水词、opencut-智能包装 两条草稿出现在剪映本地草稿列表（round3-automation.png）。
- SaaS 新增 /api/cleanup 与 /api/package 路由及界面按钮。

## Round 4 / 能力补齐（2026-11-28）
- 工具数 20；测试 22/22 PASS（新增 resources 与 storyboard）。
- 资源目录：从 Apache-2.0 元数据提取 3551 条真实 ID（转场 453、滤镜 1052、字体 798、入场动画 154、画面特效 1094），附上游 LICENSE。
- build_draft 按名称解析「叠化」转场与「1980」滤镜，materials 写入 transitions=1、effects=1。
- storyboard：脚本文本 → 3 个镜头 + 字幕轨草稿，已发布到剪映草稿根目录。
- 真机截图 round4-resources-storyboard.png 被其它窗口遮挡，未作为独立视觉证据；此前三轮的草稿发现与封面已有独立截图。

## Round 5 / 四项本地集成（2026-11-28）
- 工具数 24；测试 26/26 PASS。
- TTS：MeloTTS zh_en int8 + sherpa-onnx，中文合成 2.6 秒 WAV，再用本地 ASR 回读出同一句文本。
- 翻译：Argos Translate zh→en，实测「今天天气很好」→ It's a nice day.；原生 sentencepiece 需 ASCII 路径，已用 translate/packages 解决。
- 画布：Konva.js 9.3.22 本地化到 saas/vendor；GET /canvas 200、vendor 脚本 200、POST /api/canvas/build 返回 2 镜头草稿。
- 配乐：纯 Node 确定性 WAV，5 秒 calm 风格经 ffprobe 验证为 5.000 秒。
- 所有新增工具在缺少本地模型时返回明确错误或测试打印 SKIP，不伪造能力。

## Round 6 / AIGC 代码级接入（2026-11-28）
- 工具数 26；测试 29/29 PASS。
- 新增 aigc/adapters.mjs 与 aigc/worker.py：AnimateDiff(CPU)、CogVideoX、Wan、LTX、SVD 五个后端契约与真实调度代码。
- py_compile 与 node --check 均通过；MCP 后端枚举 5 项、未知后端明确报错。
- 未做任何推理测试：本机 CPU 无实用速度，GPU 后端无 CUDA 设备；代码层交付，不伪造生成结果。
