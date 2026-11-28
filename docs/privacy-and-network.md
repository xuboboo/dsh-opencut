# 网络与隐私边界 / Network and privacy boundaries

本页根据当前源码列明出网类别与触发条件，不把静态核对冒充抓包或安全审计。
This page describes behavior established by source inspection on 2026-11-28.

## 谁会收到数据 / What receives data

| 类别 | 目的地 | 触发与边界 |
| --- | --- | --- |
| MCP 工具调用 | 本机 stdio 子进程（node bundle/server/server.mjs） | DSH 插件页安装后由 dsh-mcp-client 启动；不经网络 |
| 草稿读写 | 本机 JianyingPro 草稿目录 | 默认 %LOCALAPPDATA%/JianyingPro/User Data/Projects/com.lveditor.draft |
| 素材探测与渲染 | 本机 ffprobe.exe / ffmpeg.exe（剪映自带） | 只读取用户提供的本地绝对路径 |
| ASR（默认） | 本机 SenseVoice / faster-whisper 模型 | ffmpeg 转 16 kHz PCM 后本地推理，不出网 |
| ASR（可选） | OPENCUT_ASR_URL 指定的服务 | 仅在显式设置端点时，POST 文件路径与语言；若配置 OPENCUT_ASR_KEY 则带 Bearer |
| SaaS 网页 | 127.0.0.1:8790 | GET / 与 /api/*；设置 OPENCUT_SAAS_TOKEN 后需 Bearer |
| MCP HTTP（可选） | 127.0.0.1:OPENCUT_HTTP_PORT | JSON-RPC 2.0 POST /；仅显式设置端口时启动 |

## 不存在的出网 / What does not happen

- 不向项目维护者的服务器上传素材、转写或草稿。
- 不调用剪映私有 MCP 连接器、lyra-cli 官方引擎或任何云端 AIGC 接口。
- 不读取 DSH 凭据库、profile 文件或宿主 patch。
- 不向第三方发送素材，除非用户自己设置了 OPENCUT_ASR_URL。

## 源码入口

- bundle/server/server.mjs：stdio / HTTP 传输与工具路由
- bundle/server/lib/automation.mjs：本地 ASR 调用与 ASR 驱动的剪辑规划
- asr/transcribe.js：ffmpeg → PCM → SenseVoice / faster-whisper
- saas/server.mjs：回环监听、Bearer 鉴权、REST 路由

## 风险提示

SaaS 与 MCP HTTP 默认只监听回环，但若你把 HTTP 服务部署到可路由接口，
上游没有任何用户鉴权（除非自行设置 OPENCUT_SAAS_TOKEN 或反向代理鉴权）。
本地 ASR 模型约 1.6 GB 且为 CPU 推理，长音频耗时明显。
