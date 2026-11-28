# AIGC 生成后端（代码级接入）

本页记录文生视频/图生视频后端的代码级接入状态。模型未随仓库分发，
本机 CPU 不测试推理；代码路径与契约已做语法与单元测试，不把“能写代码”说成“能出成片”。

## 后端契约

| 后端 | 许可证 | 最低显存 | 本机可运行 | 产物 |
| --- | --- | --- | --- | --- |
| cpu-animatediff | 模块 Apache-2.0，SD 权重 OpenRAIL-M | 0 | 理论可跑，低分辨率短循环 | H.264 MP4 |
| gpu-cogvideox | Apache-2.0 | 4 GB | 否（需 CUDA） | H.264 MP4 |
| gpu-wan | Apache-2.0 | 8 GB | 否（需 CUDA） | H.264 MP4 |
| gpu-ltx | 自定义 Open Weights License | 8 GB | 否（需 CUDA） | H.264 MP4 |
| gpu-svd | Stability AI Community License（商用限制） | 8 GB | 否（需 CUDA） | 仅图生视频 |

## 代码入口

- aigc/adapters.mjs：后端声明、参数与帧数校验，拒绝未知后端与不支持的图像条件。
- aigc/worker.py：diffusers 管线（AnimateDiff/CogVideoX/SVD）与 Wan/LTX CLI 调度，
  统一用 imageio-ffmpeg 导出 H.264 MP4；任何失败返回 ok=false，不伪造视频。
- MCP 工具：opencut_aigc_backends（列举契约）、opencut_aigc_generate（提交生成任务）。

## 环境变量

~~~
OPENCUT_AIGC_PYTHON   带 torch/diffusers/imageio-ffmpeg 的 Python
OPENCUT_WAN_DIR       Wan2.1 仓库目录
OPENCUT_LTX_DIR       LTX-Video 仓库目录
OPENCUT_AIGC_MODEL    可选：自定义模型 ID/路径
~~~

## 已验证与未验证

- 已验证：adapters.mjs 语法、worker.py 编译、MCP 工具发现（26 个）、后端枚举 5 项、
  未知后端返回明确错误。
- 未验证：任何实际推理。本机 CPU 无实用生成速度，GPU 后端无 CUDA 设备。
- 结论：代码层可用，运行时需用户自备 GPU 或合法云端接口。
