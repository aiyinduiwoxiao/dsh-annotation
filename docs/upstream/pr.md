# feat: 可选设置、选中即批注、批注框语音与框外点击计数（原型）

> 这是先征求方向用的 PR 描述草稿，默认值/范围可按维护者意见调整；对应 issue 草稿见同目录 `issue.md`。

## 摘要

为 DSH Web 的选中批注增加一组可选交互：

- 选中文字后可直接打开批注框（不再必须点「批注」工具条）
- 批注框内语音输入（可选依赖 DSH 实验性 Voice input Bundle 的 `speech` Remote）
- 框外左键默认两下才保存关闭：第一下停止录音并识别进框内预览，第二下保存（可设一下）
- 普通框外点击与拖选其他文字可区分：拖选默认算一次框外动作，也可设为立即保存并打开下一条
- 右键 / Esc / 复制键取消；自动打开的批注框不抢焦点
- 拖拽选区时等松开鼠标才打开批注框；语音转写按批注框光标/选区插入
- 回复批注芯片后的原文自动内联展开，可切换相邻行（批注保存时抓取渲染上下文），点击可跳回原消息并居中高亮，字号跟随正文；跳过思考块里的 Annotation 引用
- 批注块支持 `[ask]/[ok]/[yes]` 模式标记与「问 / 好 / 对」按钮；正文左侧全局默认模式栏；回复组织可选自动/逐条/整体

## 设置

批注框头部「设置」中持久化到 `localStorage['dsh.annotation.settings.v1']`：

- 选中文字后直接开始批注（默认开）
- 打开新批注框时自动开始语音输入（默认开）
- 点框外几下后保存并关闭（两下默认 / 一下）
- 拖选其他文字时（算一次框外点击默认 / 立即保存当前并打开下一条）

## 实现要点

- 纯客户端 bundle，无核心改动；语音通过 `ctx.get('remote.speech')` 可选读取，缺失时提示不可用，不阻断批注
- `MediaRecorder` → `OfflineAudioContext` 重采样为 16kHz 单声道 PCM16 WAV，再调用 `speech.catalog()` / `speech.transcribe()`
- 框外点击在 pointerdown 记录基线选区，pointerup 后比较 `selectionKey`/文本区分普通点击和拖选；拖选的新选区以克隆 Range 暂存在 `ui.pendingNextSelection`，保存后恢复并打开下一条
- 达到次数前只停止并识别到文本框预览（不聚焦、不保存），达到次数才保存
- 回复芯片后的原文自动内联展开；原文/相邻行切换；相邻行从原助手消息或打开的文件预览中克隆源 DOM，高亮被批注块并保留 Markdown/代码渲染；字号读取 `--dsh-content-font-size`

## 测试

- 干净补丁基于上游 `main`（`48eac63badf93641f2276b8b0068f6ebbe22ba9b`）：`node --test test/auto-annotation.test.mjs` 14/14 通过
- 本地 fork `npm run check` 18/18 通过
- 独立 Chromium 页面（fake 麦克风 + stub `remote.speech`）验证了真实鼠标的两次框外点击预览/保存、真实拖选下一段后的续批流程，无页面错误

## 依赖与兼容性说明

- 新增 `happy-dom` 仅用于测试（package.json devDependencies + package-lock.json）；如不接受可改为仓库现有抽取式测试
- 运行时对 DSH 语音输入使用实验性 `speech` Remote（需启用对应 Bundle）；未启用时「打开即语音」会显示不可用提示，其他功能正常
- 不修改 DSH 本体，不处理 #101（DSH 0.3.0 `setDraft` 覆盖其他插件草稿）

## 未包含 / 后续

- 未包含本地 fork 的包名/模块 id 改名、`-fork.15` 版本号和「原文|」气泡标签改动
- README/CHANGELOG 文档可在方向确认后补；截图/浏览器可视化验证可随 PR 补上
- 原型里两个「默认开」的开关如果合入上游，建议按维护者偏好改成默认关（更不打扰现有用户）
