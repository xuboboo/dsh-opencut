# dsh-opencut SaaS

独立网页服务，不需要 DSH、Cordis profile 或宿主凭据。只监听 127.0.0.1。

## 启动

~~~powershell
node saas/server.mjs
~~~

打开 http://127.0.0.1:8790 。可选环境变量：

~~~powershell
$env:OPENCUT_SAAS_PORT = '8791'
$env:OPENCUT_SAAS_TOKEN = 'random-token'
~~~

设置 token 后所有 /api/* 需要 Authorization: Bearer <token>。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | / | 中文控制台 |
| GET | /api/projects | 列出草稿 |
| POST | /api/build | {manifest, publish} 生成草稿 |
| POST | /api/task | {request, sources, keep_ranges, publish, render} 一句话任务 |
| POST | /api/cleanup | {source, max_gap_ms, publish} ASR 去水词 |
| POST | /api/package | {source, keywords, title, publish} 智能包装 |
| POST | /api/render | {manifest} 渲染 MP4，返回 download 路径 |
| POST | /api/inspect | {name} 回读草稿 |
| GET | /out/<file> | 下载渲染结果 |

## 实测

首页 200；/api/build 成功；/api/task 返回 intent、草稿与 385714 字节 MP4；
/api/cleanup 与 /api/package 已接通；/api/projects 列出草稿。
