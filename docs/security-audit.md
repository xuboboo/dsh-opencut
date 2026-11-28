# 上传前代码安全审计（2026-11-28）

审计范围：准备提交到 GitHub 的文件（README 中英文、docs/、bundle/、saas/、scripts/、tests/fixtures/、
LICENSE、package.json、.gitignore）。明确排除：.scratch/、.opencut/、asr/ 下的本地模型与依赖。
结论：可发布；未发现硬编码凭据或命令注入点。以下为方法与发现。

## 方法

1. 静态搜索：正则匹配 ghp_/gho_/github_pat_/api_key/secret/password/token= 等凭据形态。
2. 危险调用审查：搜索 eval、new Function、shell:true、child_process、execFileSync、spawn。
3. 网络面审查：列出所有 http(s) 字面量与监听地址。
4. 路径与写入审查：检查 path.join/resolve、safeName、basename、输出目录约束。
5. 配置审查：cordis.patch.yml、package.json、locale 与文档。

## 发现

| 项目 | 结果 |
| --- | --- |
| 硬编码 token / Key | 未发现。文档只写环境变量名，不含值；用户提供的 token 未写入任何文件 |
| eval / new Function | 未发现 |
| shell: true | 未发现；所有子进程均以 argv 数组调用 |
| child_process 调用 | ffprobe/ffmpeg（剪映自带）、本地 ASR node 脚本、powershell 文字转 PNG、启动剪映 exe；均为固定可执行文件 + 分离参数 |
| 网络端点 | 仅 README 徽章 URL、SaaS/MCP 回环地址、可选的 OPENCUT_ASR_URL |
| 默认监听 | saas/server.mjs 绑定 127.0.0.1；MCP HTTP 同样绑定 127.0.0.1 |
| 鉴权 | SaaS 设置 OPENCUT_SAAS_TOKEN 后所有 /api/* 要求 Bearer；默认无鉴权但只绑回环 |
| 路径处理 | 草稿名经 safeName 过滤；/out/ 下载使用 path.basename；素材路径由用户提供且只在本机读取 |
| 第三方内容 | ASR 模型与依赖不入库；只提供本地安装说明 |

## 已知风险与接受理由

- **本地素材路径由用户控制**：MCP/SaaS 的设计就是读取用户指定的本机媒体；这不是越权，调用方本身已能访问这些路径。
- **PowerShell -ExecutionPolicy Bypass**：仅用于调用系统 GDI 把字幕文本渲染成 PNG；脚本文件随仓库提供且不含用户输入拼接，
  输入通过独立 argv 传入。若不接受该方式，可在渲染工具中省略字幕烧录。
- **可选 ASR HTTP 端点**：用户显式设置 OPENCUT_ASR_URL 后，工具会向该地址 POST 文件路径与语言；
  这是配置信任，插件不内置任何远端地址。
- **草稿写入剪映草稿根目录**：publish=true 时的预期行为；dry_run 默认为 true。
- **第三方 ASR 模型**：未做二进制审计，按上游许可证使用，不包含在本仓库。

## 发布前整改

1. 新增 .gitignore，排除 .scratch/、.opencut/、asr/（本地 junction 与 1.6 GB 资产）。
2. cordis.patch.yml 改为占位符，由 scripts/prepare.mjs 按本机路径生成，避免提交个人机器绝对路径。
3. tests/fixtures/ 只提交约 1 MB 的小媒体；ASR 资产缺失时测试打印 SKIP。
4. 新增本审计文档与 docs/privacy-and-network.md。
