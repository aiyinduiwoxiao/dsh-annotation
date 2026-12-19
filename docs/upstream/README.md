# 上游反馈草稿

本目录文件生成于 2026-12-18，用于向原仓库 [omdsh-dev/dsh-annotation](https://github.com/omdsh-dev/dsh-annotation) 反馈本地 fork 的交互原型。

> 这些改动目前仍在实验和打磨中，接口、默认值、布局和提示词可能继续调整；下方补丁与草稿是阶段性快照，用于讨论方向，不代表最终形态。

- `annotation-prototype.patch`：基于上游 `main`（`48eac63badf93641f2276b8b0068f6ebbe22ba9b`）生成的干净补丁，不包含本 fork 的包名/模块 id 改名、`-fork.19` 版本号和「原文|」气泡标签改动。改动文件：`client.js`、`package.json`（仅新增测试依赖 happy-dom）、`package-lock.json`、`test/auto-annotation.test.mjs`。
- `issue.md`：给上游的 issue 草稿（讨论方向 / 默认值 / 拆分方式）。
- `pr.md`：配套 PR 描述草稿。

Gitee 仓库已发布：<https://gitee.com/ljyzp/dsh-annotation>；上游仓库在 GitHub，Gitee 仓库不能直接向上游提 PR。

应用补丁的参考命令（在真实的上游 git clone 中）：

```sh
git checkout -b feat/annotation-interaction-prototype 48eac63badf93641f2276b8b0068f6ebbe22ba9b
git apply /path/to/docs/upstream/annotation-prototype.patch
git diff --stat
npm install
npm run check
```
