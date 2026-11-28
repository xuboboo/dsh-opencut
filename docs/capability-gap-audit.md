# 能力缺口全面审计（2026-11-28）

本页逐项核对当前实现与公开产品说明中的目标能力集，区分「已实现 / 部分实现 / 未实现」，
并给出可落地的开源替代方案。审计基于本仓库源码与实际运行的 MCP 工具清单，
不把计划中的功能写成已完成。

## 已实现（20 个 MCP 工具）

| 能力 | 工具 | 证据 |
| --- | --- | --- |
| 环境探测 | status、probe_media | 返回剪映版本、草稿根目录、ffprobe/ffmpeg 路径 |
| 项目检索与空工程 | list_projects、create_project | 真机草稿被剪映列出 |
| 草稿读写 | build_draft、inspect_project、patch_project、batch | 20 项自动化测试含写入/回读 |
| 完整时间线补丁 | patch_project | add/remove/update_track、add/remove/update_clip、move/trim/split_clip、effect/transition、set_timeline_property |
| 口播去水词 | spoken_cleanup、transcribe | 本地 ASR 识别填充词/重复/长停顿；11.7 秒样本删减 2.3 秒 |
| 智能包装（规则版） | smart_package | 全片字幕 + 规则评分重点句花字 + 标题/配乐 |
| 按稿粗剪 | task、build_draft | keep_ranges / 片段区间驱动，dry_run 默认 |
| 字幕改误 | inspect_project + patch_project(set_text)、srt_from_transcript | 文本与时间点回读 |
| 批量切片 / 多版本 | slice_plan、batch | 平均/随机切片，一次生成多份草稿 |
| 成片导出 | render、render_project | 本地 ffmpeg 输出带烧录字幕的 MP4 |
| 资源 ID 检索 | resources | 从 Apache-2.0 元数据目录检索 3551 个真实资源 ID（转场/滤镜/字体/动画/特效） |
| 剧本与分镜 | storyboard | 脚本文本 → 结构化镜头列表 + 草稿时间线（需用户素材或外部生成器） |
| 工作流引导 | guide | 按意图返回步骤与工具调用顺序 |
| 打开剪辑软件 | open_project | 启动本机已安装的剪映应用 |

## 部分实现

| 能力 | 当前程度 | 缺口 |
| --- | --- | --- |
| 项目打开 | 启动应用 + 列出草稿 | 不能以程序选中某个具体草稿并进入时间线 |
| 智能包装 | 字幕 + 规则花字 + 标题/配乐 | 已有真实滤镜/转场/动画/字体 ID 可选用；花字与贴纸仍依赖用户资源；重点语义理解仍为规则评分 |
| 对话式修改 | 草稿文件持久化 + 工具回读 | 没有把对话会话绑定到草稿的专用状态服务 |
| 预览 | 输出 MP4 文件 | 不提供应用内播放器卡片，需用户打开文件 |

## 未实现（按影响排序）

| 能力 | 为什么没接 | 影响 |
| --- | --- | --- |
| 文生视频 / 图生视频 | 需要云端视频生成模型与账号；当前无合法接口 | 不能凭空生成新镜头，只能剪本地已有素材 |
| 画布创作 / 资产组 | 缺少节点图、连线与云端素材库 | 不能做角色/场景/道具资产整理和画布生成 |
| 剧本与分镜创作 | 已补 storyboard 工具 | 输出结构化镜头（含首帧提示词）；画面素材仍需用户提供或外部生成器 |
| 配音 / TTS / 翻译 | 未接语音合成与机器翻译 | 不能自动生成旁白或多语种字幕 |
| 平台特效/贴纸/音乐资源 | 已补 3551 条真实 ID 的本地目录（资源检索） | 覆盖转场/滤镜/字体/视频动画/画面特效；贴纸与音乐仍需用户提供 id |
| 画质增强 / 防抖 / 人声增强 | 只用了基础 ffmpeg 拼接与缩放 | 降噪、超分、防抖等专用算法未接 |
| 多机位 / 音画同步 | 无信号对齐算法 | 多机位素材需人工对齐 |

## 开源替代调研结果（2026-11-28）

### 已接入

| 缺口 | 开源方案 | 许可证 | 结果 |
| --- | --- | --- | --- |
| 真实资源 ID 库 | pyJianYingDraft 元数据枚举（转场 453 / 滤镜 1052 / 字体 798 / 入场动画 154 / 画面特效 1094） | Apache-2.0 | 已提取 3551 条到 bundle/server/data/resources.json；新增 resources 工具；build_draft 与 patch_project 支持按名称解析资源 |
| 剧本与分镜 | 自建确定性 storyboard 规划器 | MIT（本项目） | 已新增 storyboard 工具：脚本文本 → 镜头 JSON → 草稿字幕轨 |

资源目录附上游 LICENSE 于 bundle/server/data/THIRD_PARTY/。目录里的 ID 是元数据事实，
不代表拥有对应素材的使用权；商用前请核对素材许可。

### 可接入但尚未接入（按投入排序）

| 缺口 | 候选 | 许可证 / 体积 | 本机可运行 | 集成工作量 |
| --- | --- | --- | --- | --- |
| 配音 / TTS | sherpa-onnx-node + MeloTTS zh_en | Apache-2.0 运行时（本机已有约 23.5 MB）+ MIT 模型约 163 MB | 是，离线 | 2–4 小时，复用现有 ASR 子进程模式 |
| 配音 / TTS | sherpa-onnx + Kokoro int8 多语种 | Apache-2.0，约 140 MB | 是，离线 | 2–4 小时 |
| 翻译 | Argos Translate + zh↔en OPUS 模型 | MIT + CC-BY-4.0，约 70 MB/语种 | 是，ctranslate2 已在本机 | 2–3 小时 sidecar |
| 画布 UI | Konva.js / react-konva | MIT，约 150 KB gzip | 是 | 1–2 天 |
| 本地 BGM | 自建程序化 WAV 生成器 | 本项目 MIT | 是 | 2–4 小时 |

### 明确不适合本机

| 缺口 | 候选 | 原因 |
| --- | --- | --- |
| 文生视频 / 图生视频 | CogVideoX-2B、Wan2.1-T2V-1.3B、LTX-Video 2B | Apache-2.0 或开放权重，但最低 4–8 GB 显存；本机 CPU-only，5 秒片段耗时小时级 |
| 文生视频 / 图生视频 | HunyuanVideo | 社区许可证有地区与月活限制，60 GB 显存起 |
| 文生视频 / 图生视频 | Stable Video Diffusion | 非商用许可限制，需 8–16 GB 显存 |
| CPU 勉强可跑 | AnimateDiff-Lightning 4 步 + SD 1.5 | 512×320 下约 20 秒/帧，16 帧约 5–30 分钟，不能产出实用 5 秒 24fps 成片 |
| 音乐生成 | MusicGen-small | 权重 CC-BY-NC，商用受限 |
| 音乐生成 | Stable Audio 3 Small ONNX int4 | 社区许可证 + 约 640 MB，集成 1–2 天 |

结论：**资源 ID 与分镜两个缺口已用开源方案补上**；AIGC 生成在无 GPU 的本机不具备实用替代，
不把“存在开源项目”等同于“已接入”。若后续提供 GPU 或合法云端接口，可加适配器再接入。

### 验证

- 自动化 22/22 PASS（工具数 20，含 resources 与 storyboard）。
- build_draft 按名称解析“叠化”转场与“1980”滤镜，写入 resource_id 成功。
- 真机：resource-id 草稿与 storyboard 草稿已发布到剪映草稿根目录；本轮截图受其它窗口遮挡，
  未作为独立视觉证据；此前三轮的草稿发现与封面已有独立截图。

