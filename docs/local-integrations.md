# 本地集成：语音合成、翻译、画布与配乐

本页说明四项本地能力的安装、调用与许可证。模型与依赖都不进入仓库。

## 1. 语音合成（opencut_tts）

- 运行时：sherpa-onnx Node 绑定（Apache-2.0），本机已有于 asr/sherpa-js。
- 模型：MeloTTS zh_en int8（MIT，MyShell.ai），约 53 MB；本地放在 tts/models/melo-zh_en。
- 文件：tts/tts.js，输出 16-bit PCM WAV（44.1 kHz，单声道）。
- 实测：中文“你好，欢迎使用本地语音合成测试。”→ 2.6 秒 WAV，再用本地 ASR 回读得到同一句文本。

~~~powershell
$env:OPENCUT_SHERPA_DIR = 'path/to/sherpa-js'
$env:OPENCUT_TTS_MODEL_DIR = 'path/to/melo-zh_en'
~~~

模型目录需要：model.int8.onnx、lexicon.txt、tokens.txt。不需要 dataDir；
某些旧教程提到的 phontab 属于其它模型家族，MeloTTS 不需要。

## 2. 离线翻译（opencut_translate）

- 引擎：Argos Translate 1.11（MIT），模型 zh↔en 为 OPUS（CC-BY-4.0）。
- 文件：translate/translate.py，读 UTF-8 文本文件，输出 JSON。
- 注意：原生 sentencepiece 无法打开含非 ASCII 字符的路径，因此模型包复制到
  translate/packages/（ASCII 路径）；脚本会自动设置 ARGOS_PACKAGES_DIR 与 MINISBD。
- 实测：“今天天气很好” → “It's a nice day.”

~~~powershell
$env:OPENCUT_TRANSLATE_PYENV = 'path/to/python/site-packages'
$env:OPENCUT_PYTHON = 'path/to/python.exe'
~~~

## 3. 画布分镜（opencut_canvas + SaaS /canvas）

- 前端：Konva.js 9.3.22（MIT），已本地化为 saas/vendor/konva.min.js（约 175 KB），不依赖 CDN。
- 启动：node saas/server.mjs，打开 http://127.0.0.1:8790/canvas 。
- 能力：新增/删除镜头、拖拽、编辑文本/时长/素材路径、保存 JSON、一键生成草稿。
- 服务端：POST /api/canvas/build 调用 planStoryboard 生成草稿 manifest。

## 4. 程序化配乐（opencut_bgm）

- bgm/bgm.js 纯 Node.js，无依赖，输出 22.05 kHz 16-bit PCM WAV。
- 风格：ambient / upbeat / calm / cinematic；支持 bpm、seed、duration。
- 和弦、琶音与轻打击均由确定性算法生成，无采样素材与版权问题，MIT。
- 实测：5 秒 calm WAV 被 ffprobe 识别为 5.000 秒。

## 组合用法

~~~
opencut_tts → 得到 WAV → opencut_build_draft(audio track)
opencut_translate → 得到译文 → 写入字幕轨
opencut_bgm → 得到 WAV → 作为配乐轨
opencut_canvas → 编排镜头 → 生成草稿
~~~
