# 本地 ASR 安装说明

仓库**不包含** ASR 模型与 Python 依赖（约 1.6 GB），也不提交作者机器上的 asr/ junction。
以下能力依赖本机额外资产：transcribe、spoken_cleanup、smart_package。
没有这些资产时，其余草稿与渲染功能仍可用，测试会打印 SKIP 而不是失败。

## 目录结构

~~~
<checkout>/asr/
  transcribe.js        Node CLI：ffmpeg → 16 kHz PCM → SenseVoice / faster-whisper
  asr_engine.py        faster-whisper 引擎
  models/sensevoice/   SenseVoiceSmall int8 + tokens.txt + silero_vad.onnx
  models/faster-whisper-small/
  sherpa-js/           sherpa-onnx Node 绑定与原生模块
  pyenv/               Python 依赖（pip --target）
~~~

## 获取模型

SenseVoice 与 VAD 模型来自 csukuangfj 的 Hugging Face 仓库，faster-whisper-small 来自
Systran/faster-whisper-small。国内网络可用 hf-mirror.com 直链下载。
sherpa-onnx 的 Node 绑定可从 DSH 安装目录的 node_modules/sherpa-onnx-win-x64 复制：
在 Windows 上通常位于 %LOCALAPPDATA% 或 DSH 安装目录下的
resources/app.asar.unpacked/dsh/node_modules/sherpa-onnx-win-x64。

Python 依赖（可选，faster-whisper 回退用）：

~~~powershell
python -m pip install --target asr/pyenv faster-whisper av onnxruntime tokenizers huggingface_hub -i https://pypi.tuna.tsinghua.edu.cn/simple
~~~

## 验证

~~~powershell
node asr/transcribe.js tests/fixtures/zh_test.mp4 --engine sherpa
node scripts/test.mjs
~~~

预期第一条命令输出单 JSON 行，包含 start_ms / end_ms / text；第二条命令的 ASR 三项为 PASS。

## 无本地 ASR 时

- 用 OPENCUT_ASR_URL 指向你自己的 HTTP ASR 服务，POST {file_path, language}，
  返回 {segments:[{start,end,text}]}（毫秒）。
- 或提供 SRT/转写，用 srt_from_transcript + build_draft 完成字幕工作流。
