# dsh-opencut（OpenCut 剪映工作台）

用自然语言让 DSH 操作本机剪映专业版草稿。

## 安装

1. 在 DSH 侧栏打开 **插件**。
2. 选择 **添加插件 / Add plugin**，指向 `D:\ai-tool\opencut\bundle` 目录。
3. 新开一个会话，工具以 `mcp__opencut__status` 等名称出现。

## 典型用法

- “把这段口播去掉重复和停顿，按 0-8s、12-20s 保留生成草稿” → `opencut_guide(spoken_video_cut)` + `opencut_build_draft`。
- “给这段素材加字幕和包装，标题 3 秒” → `opencut_guide(packaging)` + `opencut_build_draft`。
- “把字幕里的错字改掉” → `opencut_inspect_project` + `opencut_patch_project`。
- “按 10 秒一段批量切片，做三个版本” → `opencut_slice_plan` + `opencut_batch`。
- “导出预览视频” → `opencut_render`。

## 实现说明

- MCP 服务：`bundle/server/server.mjs`，零依赖 Node.js，stdio 传输。
- 草稿引擎：`bundle/server/lib/draft.mjs`，基于公开的剪映草稿结构，dry_run 默认开启。
- 渲染：`bundle/server/lib/render.mjs`，使用剪映自带的 ffmpeg/ffprobe。
- 官方引擎 `lyra-cli.exe` 有宿主进程签名校验，外部程序无法合法调用，因此采用直接生成草稿的方式；不伪造“官方插件”身份。

## 验证

`node scripts/test.mjs` 会执行工具发现、草稿生成、回读与补丁的端到端自检。
