# 能力矩阵

按公开资料与本地实现逐项说明项目状态。

| 能力项 | 本项目 | 入口 / 说明 |
| --- | --- | --- |
| 口播去水词 | 已实现（ASR 证据驱动） | spoken_cleanup；填充词/重复/长停顿，给出删减清单 |
| 智能包装 | 部分实现 | smart_package；全片字幕 + 规则评分重点句花字 + 标题/配乐；不含平台花字资源库 |
| 按稿粗剪 | 已实现（区间驱动） | task / build_draft；按脚本或 keep_ranges 排列镜头 |
| 字幕改误 | 已实现 | patch_project set_text；inspect_project 回读；srt_from_transcript |
| 批量切片 | 已实现 | slice_plan + batch |
| 多版本剪辑 | 已实现 | batch / build_draft，只改 name/canvas/style |
| 多轨编辑 | 已实现 | build_draft / patch_project 的完整轨道操作 |
| 画布分镜 | 部分实现 | canvas + Konva.js 本地画布，可编排镜头并生成草稿；无云端素材库 |
| 成片预览 / 导出 | 已实现（本地 MP4） | render / render_project；不经过剪映客户端导出流程 |
| Seedance 2.5 / 图生视频 | 未实现 | 需要云端账号与私有接口，不伪造 |
| 剪映 Hub 文稿转动画 | 未实现 | 同上 |
| 平台特效/贴纸/音乐资源库 | 未实现 | 需要真实 resource_id；插件不编造 |
| 自动字幕识别 | 已实现（本地 ASR） | transcribe / spoken_cleanup / smart_package |
