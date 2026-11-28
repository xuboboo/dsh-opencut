# 加入 DSH 插件生态

本仓库同时提供 DSH 自定义插件索引，可在插件页的 **发现** 标签页安装。

## 索引地址

~~~
https://raw.githubusercontent.com/xuboboo/dsh-opencut/main/market/index.json
~~~

## 步骤

1. 在 DSH 打开 **插件**，在实验性插件中启用 **自定义插件索引**。
2. 切到 **发现** 标签页，点击 **添加索引源**，填入上面的 URL。
3. 选择 **OpenCut 剪映工作台**，确认来源为
   https://github.com/xuboboo/dsh-opencut.git ，子目录 bundle，commit 与索引一致。
4. 安装后重启一次，在新会话确认 mcp__opencut__* 工具出现。

索引文件位于 [market/index.json](../market/index.json)，version 1，git 源指向本仓库的
bundle 子目录，因此安装的是随仓库发布的同一份代码。离线或无法访问 GitHub 时，
仍可按主文档说明用 **插件 → 添加插件** 指向本地 bundle 目录。
