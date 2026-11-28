# 验收与真机记录（2026-11-28）

本记录只写本会话中实际执行过并留下输出的项目；未验证的内容不在此声称通过。

## 自动化

命令：node scripts/test.mjs（最后一次运行：20/20 PASS）
- MCP initialize 与 tools/list：18 个工具
- status / guide / slice_plan
- build_draft dry_run 与发布（1280x720，2 视频 + 2 字幕，6 秒）
- inspect_project 回读字幕文本
- patch_project 的 set_text 与回读
- 扩展补丁：split_clip + add_track + set_timeline_property，一次提交三项，回读轨道 3 条、首轨片段 3 个、画布 960x540
- task 规划：request「把这段口播剪紧凑，去掉停顿」+ keep_ranges → intent=spoken_video_cut，2 轨
- render：303270 字节带字幕 MP4
- render_project：从已发布草稿读取时间线再渲染，160507 字节
- 本地中文 ASR：asr/zh_test.mp4 返回 4 条毫秒级时间戳分段
- spoken_cleanup：11.7 秒中文测试音频，4 处删减（嗯/然后/那个/长停顿），共 2286 ms
- smart_package：关键词「公园」命中重点句，生成花字段落
- list_projects

## 真机（剪映专业版，本机自动发现 11.9.1.14906）

- 第一轮：单草稿被列入「本地草稿」，截图 jianying-discovers-draft.png
- 第一轮：批量 3 条草稿触发「草稿列表异常」弹窗，截图 jianying-batch-anomaly-before-fix.png
- 修复：预先写入完整 root_meta_info.json（all_draft_store / root_path / draft_ids），异常消失，见 jianying-batch-after-index-fix.png
- 第一轮：提取首帧生成 draft_cover.jpg 后草稿卡片显示缩略图，见 jianying-covers-after-fix.png
- 第二轮：一句话任务草稿 clip1-spoken_video_cut 经 split_clip/字幕/画布补丁后仍被列出，见 round2-task-draft.png
- 第三轮：ASR 生成的 opencut-口播去水词 与 opencut-智能包装 出现在本地草稿列表，无异常弹窗，见 round3-automation.png

## 发现并修复的缺陷

1. 剪映自带 ffmpeg 没有 drawtext 滤镜 → 改用 PowerShell GDI 生成字幕 PNG + overlay。
2. 批量草稿触发「草稿列表异常」→ 预写完整 root_meta_info.json。
3. 草稿卡片黑缩略图 → 提取首帧生成 draft_cover.jpg。
4. 测试残留草稿导致重复构建失败 → 测试脚本启动前清理工作目录。
5. 异步 ASR fetch 位于同步 callTool 中 → 改为异步 dispatch。
6. automation.mjs 的 ASR 路径少了一级 .. → 修正后 ASR 工具可用。
7. ASR 毫秒被当作微秒，草稿时长缩小 1000 倍 → 全部 /1000000 改为 /1000，重新发布并复测。
8. 清理后的字幕仍保留被删的开头填充词 → 同步改写 caption 文本。

## 未验证

- 未在剪映时间线内逐帧播放审片（本环境无法注入鼠标点击）。
- 未在 DSH 会话内确认 mcp__opencut__* 工具出现（desktop profile 由 Electron 独占管理，无 plugin_manager 工具）。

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
