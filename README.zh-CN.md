# dsh-annotation

作者：刘俊彦（字镇朴）  
版权所有 (C) 2026 刘俊彦（字镇朴）  
许可：MIT，完整条款见 [LICENSE](LICENSE)；原项目 Copyright (c) 2026 omdsh-dev，基于 [omdsh-dev/dsh-annotation](https://github.com/omdsh-dev/dsh-annotation)（MIT）。

<div align="center">

[English](./README.md) · **简体中文**

</div>

<p align="center">DSH Web 选中批注插件：选文字 → 批注 → 回车随消息发给模型，回复按批注编号逐条对照</p>

<p align="center"><strong>🌐 <a href="https://omdsh-dev.github.io/dsh-annotation/">上游在线产品站（原版）：在 DSH 中体验 dsh-annotation</a></strong></p>

<p align="center">
  <img src="https://badgen.net/badge/license/MIT/blue" alt="license">
</p>

> **状态：实验性原型，尚未打磨，准备向上游反馈。** 本 fork 主要用于验证批注交互想法；批注模式与回复组织、快速补全、回复内联展开、上下文抓取等新功能仍在原型阶段，接口、默认值、界面布局和提示词都可能继续调整，尚未经过完整验证，不建议当作稳定版本依赖。后续会把通用、可接受的改动整理成 issue / PR，向原仓库 [omdsh-dev/dsh-annotation](https://github.com/omdsh-dev/dsh-annotation) 反馈；反馈草稿见 [docs/upstream](./docs/upstream/README.md)。

> **关于例图**：下面 4 张图沿用上游 README，展示基础批注流程和旧版交互；本 fork 默认开启「选中即批注」「打开即语音」，气泡标签也改为原文末尾带 `|`。当前界面与行为请以下方「本地 fork」说明和能力表为准。

<img width="2940" height="1770" alt="上游原版示例图 1" src="https://github.com/user-attachments/assets/c3186efc-44d3-4e7f-9523-1902d9d037e9" />
<img width="2940" height="1770" alt="上游原版示例图 2" src="https://github.com/user-attachments/assets/0b48ac02-4648-4b94-8d8f-344f8b7c25b4" />
<img width="2940" height="1770" alt="上游原版示例图 3" src="https://github.com/user-attachments/assets/8b2610d0-3d00-41be-b314-bac2fe616787" />
<img width="2940" height="1770" alt="上游原版示例图 4" src="https://github.com/user-attachments/assets/9b66deea-3786-4296-9b0d-52873a15f5e1" />

选中助手回复里的任意文字即可批注（批注内容可留空 = 仅标记原文），跨消息、跨回合连续收集；输入框底部工具行右侧控件组的最左端（模型选择器左侧，视觉上接近中间）出现批注计数图标与数字角标（悬浮可见全部内容、可删单条）；直接回车，批注块随输入框里的问题一起发给模型。**你的消息气泡里不会出现批注块文本**——问题前显示「被批注的原文|」标签（最多 3 条、每条 32 字；hover 看全部内容，绘制前隐藏、零闪烁）；模型回复按「Annotation 1：…」逐条回应，回复里的每个 Annotation 标签都可悬浮查看对应批注的原文与内容。

> **本地 fork（2026-11-24 起，维护：刘俊彦（字镇朴），MIT）**：包名和浏览器模块 id 改为 `dsh-annotation`。
> 相对上游的改动：
>
> 1. **气泡标签**（2026-11-24；2026-12-18 起分隔符改为竖线）：原来是「批注 ×N」，现在在被批注的原文末尾加 ASCII 竖线 `|` 作分隔符，
>    例如 `第一段原文| 第二段原文|`。这是为了让**轮标题**（[dsh-turn](https://gitee.com/ljyzp/dsh-turn) 等按用户行
>    `innerText` 生成标题的插件）能直接看到原文，而不是只剩一个「批注 ×3」计数；
>    竖线同时把批注来源和用户在输入框里写的问题区分开。悬浮标签仍显示完整条目与条数。
> 2. **交互原型**（1.4.11-fork.15，2026-12-18）：设置开关、选中即批注、批注框语音输入。
>    这些开关默认都打开，可在批注框头部的「设置」里调整：
>    - *选中即批注*：选中文字后直接打开批注框，不再先出「批注」工具条；自动打开的
>      批注框不抢选区焦点。右键、Esc 或复制键取消；空白且未交互的新批注左键点框外也会关闭。
>    - *打开即语音*：打开新批注框时自动开始语音输入；录音中点小窗内普通位置（按钮/设置控件除外）
>      或麦克风即可停止并识别。**左键点批注框外默认需要两下才保存并关闭**：第一下只停止录音并
>      把识别结果放进框内供预览（显示「已识别，再点一下框外保存」），第二下才保存；设置里可改为
>      一下。**拖选其他文字**默认也算一次框外动作（同样受两下设置控制），也可在设置中改为
>      「立即保存当前并打开下一条」。程序通过 pointerdown/pointerup 之间的选区变化区分普通点击与拖选。
>      语音识别复用 DSH「语音输入」插件挂出的 `speech` Remote（实验性 API）；
>      未启用语音插件时批注框仍可用，只提示语音不可用。
> 3. **回复批注自动展开**（1.4.11-fork.15，2026-12-19）：回复里的 `Annotation N` 芯片所在段落下方直接展开完整批注原文，不再需要点击；可在「原文 / 相邻行」间切换。相邻行使用批注保存时抓取的渲染上下文（保留 Markdown/代码样式），即使原消息后来不在 DOM 中也能显示；思考块里的 Annotation 引用不再被误装饰。点击「跳到原文」或原文段可把原消息滚到会话视口中央并短暂高亮。芯片和详情字号跟随正文。

> 上游项目：[omdsh-dev/dsh-annotation](https://github.com/omdsh-dev/dsh-annotation)（MIT）。
> 第三方代码的版权与许可声明见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
>
> 4. **批注模式与回复组织**（1.4.11-fork.15，2026-12-19）：每条批注可标「问 / 好 / 对」；问=提问，好=采纳 AI 提供的选项/方案，对=确认 AI 的理解。正文左侧有全局默认模式栏，批注小窗内也可单独修改。设置里可选回复组织（自动 / 逐条 / 整体）；自动规则为批注超过 5 条或含「好/对」时整体回答，否则逐条。批注块中每项带 `[ask]/[ok]/[yes]` 标记并说明语义。
>
> 5. **过程区跳过、单次跳转与快速补全**（1.4.11-fork.16，2026-12-19）：DSH 独立的 reasoning/过程行（`data-variant="think"` / `data-chat-group-part="reasoning"`）与内联详情不再被当作回复正文装饰；跳到原文优先用批注保存的锚点，回退时只查最终回复块，跳过思考/过程与内联详情，并多次补正滚动直到目标居中；模式选择区字号跟随正文，鼠标停在上面滚轮即可切换；批注小窗新增「快速补全」：默认显示 何/用/知 单字，展开后按字分为三列可滚动候选词。
>
> 6. **快速补全收敛为单字连字**（1.4.11-fork.17，2026-12-19）：去掉词表下拉，只保留 何 / 用 / 知 三个单字；点击插入单字，也可从一个字按住拖到其他字再松手，一次插入连起来的词（如何用、何知）。后续排列与候选字再调整。
>
> 7. **模式顺序调整**（1.4.11-fork.18，2026-12-19）：不合并「对」和「好」——对=确认 AI 的理解，好=采纳 AI 给出的选项/方案；全局模式栏与小窗模式按钮改为 问 → 对 → 好，滚轮也按此顺序移动。
>
> 8. **模式滚轮到顶停住**（1.4.11-fork.19，2026-12-19）：悬停滚轮切换不再首尾循环；到「问」或「好」两端就停住，避免只有三个键时多滚一下反而难定位。
>
> 9. **批注计数移入输入框工具行**（1.4.11-fork.20，2026-12-25）：批注计数胶囊改挂在输入框底部工具行右侧控件组的最左端（`conversation.input.right` 槽位，模型选择器左侧，视觉上接近中间），显示批注图标 + 右上角数字角标；悬停仍打开全部批注浮窗。检测到官方「回到底部」按钮时，在计数旁镜像同款图标按钮并隐藏聊天视图里的原按钮。其他插件直接发送批注后，可通过 `window` 上的 `dsh-annotation:remove-pending` 事件按 id 清理源会话的待发送批注。
>
> 10. **模式单选、空白直接保存与层级修正**（1.4.11-fork.21，2026-12-25）：模式按钮改为单选语义（同一处只高亮一个；小窗打开时全局模式栏跟随当前批注，关闭后恢复默认）；空白的新批注直接点「问 / 对 / 好」即可保存并关闭，不用输入或等待语音（聚焦过文本框或已有文字时只切换不代存）；批注浮层下调层级，不再挡住其他插件的浮窗；待发送批注的悬浮列表显示每条模式。

形态：官方 **bundle 插件**（`dsh.bundle` + package.json `dsh.client` 声明，经 client-modules 注入浏览器端，Node half 为空实现）。**零核心改动**——不改 DSH 本体任何文件，`cordis.patch.yml` 仅一次 `insert` 自身 id。

## 能力

侧边栏文件批注（DSH 0.1.6-alpha.1）：在工作区文件预览中选中文本、Markdown 或代码正文，即可沿用同一套批注、保存和回车发送流程。编辑器和发给模型的引用包含文件路径；刷新并重新打开原文件后恢复标记，同文不同文件可分别批注。当前不包含 PDF、图片或 iframe 内 HTML。

| 功能 | 说明 |
|---|---|
| 划词批注（手动流程） | 选中助手文字 →（关闭「选中即批注」时）工具条「批注」→ 写批注（可留空）→ 框外左键按设置次数保存（默认两下）；右键/Esc/关闭按钮取消 |
| 选中即批注（默认开启） | 选中文字直接打开批注框；不抢选区焦点；框外左键默认两下：第一下只停止录音/识别预览，第二下保存关闭（可设一下）；拖选其他文字默认也算一次框外动作，可设为立即保存并打开下一条；右键/Esc/复制键取消；空白且未交互时点框外关闭 |
| 批注框语音输入 | 批注框里的麦克风；打开新批注框按设置自动开始录音，**点一下小窗内任意常规位置（文本框/标题/引用/状态/空白，按钮与设置控件除外）或麦克风**即可停止并识别（结果插入文本框，不自动保存）；**录音中框外左键第一下停止识别并留在框内预览，达到设置的次数才保存批注**；语音服务来自 DSH 实验性「语音输入」Bundle |
| 设置开关 | 批注框头部「设置」：选中即批注、打开即语音、点框外几下保存（两下默认/一下）、拖选其他文字时算一次框外动作（默认）或立即保存并打开下一条；存于 `localStorage['dsh.annotation.settings.v1']`；设置区显示语音服务是否可用 |
| 编号脚标 + 高亮 | 原文位置亮蓝编号 + 高亮，视口内锚定、碰撞避让，滚出屏幕不丢失 |
| 跨回合收集 | 任意多条批注跨消息/回合累积，编号从 1 开始 |
| 批注计数图标 | 位于输入框底部工具行右侧控件组的最左端（模型选择器左侧，视觉上接近中间），显示批注图标 + 右上角数字角标；悬浮显示全部批注内容，可逐条删除 |
| 回车随消息发送 | 批注块 + 输入框问题一起发给模型（模型收到完整内容） |
| 批注模式 | 每条批注可标「问 / 对 / 好」（对在好上面）；正文左侧全局默认模式栏 + 小窗内按条修改；同一处只高亮一个模式，小窗打开时全局栏跟随当前批注；空白新批注点模式直接保存；批注块带 `[ask]/[ok]/[yes]` 标记；模式区字号跟随正文、悬停滚轮切换（到顶/到底停住，不循环）；层级低于其他插件浮窗和宿主菜单 |
| 快速补全 | 批注小窗只保留 何/用/知 单字按钮；点击插入单字，按住拖到其他字即可一次插入连字词（如何用、何知） |
| 回复组织 | 设置里可选「自动 / 逐条 / 整体」；自动在批注超过 5 条或含「好/对」时使用整体回答，否则逐条 |
| 气泡隐藏批注块 | 发送瞬间（浏览器绘制前）批注块从气泡 DOM 隐藏，只留问题前的「原文\|」标签（hover 可见全部条目与条数）；刷新后历史消息自动修复 |
| 回复逐条对照 | 消息内注入格式指令，模型按「Annotation 1：…」…「Annotation N：…」逐条回应 |
| 回复批注芯片 | 回复里的「Annotation N：」渲染为芯片，并在所在块后自动展开完整原文 + 批注内容；可切换「原文 / 相邻行」，相邻行使用批注保存时抓取的渲染上下文；点击「跳到原文」或原文段可跳到原消息并居中高亮；思考块不参与装饰；字号跟随正文 |

## 交互流

```
选中助手文字 ──▶（默认）批注框（可留空，打开时可按设置自动语音）──▶ 原文亮蓝编号+高亮
        └─（关闭「选中即批注」）─▶ 工具条「批注」──▶ 批注框 ──▶ 同上
        ▲                                                    │
        └────────────── 任意多条、跨回合累积 ◀────────────────┘
                        │
                        ▼
              输入框旁「批注 ×N」标签（hover 看内容/删除）
                        │
                    回车发送
                        ▼
   模型收到：批注块（编号+原文+批注）+ 你的问题
你的气泡：显示问题和「被批注的原文|」标签（零闪烁；轮标题可据此识别）
   模型回复：Annotation 1：… Annotation 2：…（块后直接展开原文/相邻行）
```

## 安装（本地 fork）

本目录已经接进当前 web profile：`~/.dsh/profiles/web/package.json` 用 `link:` 指向这里，
`dsh.profile.bundles` 里是 `dsh-annotation`。同步依赖：

```sh
cd ~/.dsh/profiles/web
pnpm install
```

换机器或换目录时，把这行 `link:` 换成实际路径，并确认 `bundles` 里没有同时保留上游的
`@changfenhuang/dsh-annotation`——本 fork 的浏览器模块 id 是 `dsh-annotation`。

自检：

```sh
dsh --profile web --dump-config | rg "id: dsh-annotation"   # 必须恰好 1 行
```

重启 `dsh web` 后，在浏览器控制台执行
`window.__DSH_BOOT__.entries.find(({ id }) => id === 'dsh-annotation')`，必须返回带 `url` 的登记。
**注意**：从上游包名切换到本 fork 改了 bundle id，浏览器硬刷新不够，必须重启 `dsh web`；
之后再改 `client.js` 时，按请求 no-cache 读取，硬刷新即可。

## 重启 web 服务

按平台选择对应命令：

```sh
# macOS（launchd）
launchctl kickstart -k "gui/$(id -u)/com.dsh.web"

# WSL / Linux（systemd 用户服务）
# 服务名可能因安装方式而异，可用以下命令确认：
#   systemctl --user list-units | rg dsh
systemctl --user restart dsh-web
```

只改 `client.js` 时通常**不需要重启**：它按请求读取、no-cache，硬刷新（Cmd/Ctrl+Shift+R）即可加载。
新增、改名 bundle 或改 `dsh.profile.bundles` 时，必须重启 `dsh web`——本 fork 首次切换就属于这一类。
上面的自检命令跨平台通用。

## 架构要点

- **纯浏览器端**：全部能力在 `client.js`（hand-written CJS bundle，无构建步骤，按请求读取 no-cache）
- **消息格式**（跟随 DSH `locale` 语言偏好，zh/en 双语）：

  ```
  zh：我批注了以下 N 处内容…\n\n1. 原文\n   批注：…\n\n请用「Annotation 1：…」…\n\n提问：
  en：I annotated the following N passage(s)…\n\n1. quote\n   Note: …\n\nPlease respond… "Annotation 1: …"…\n\nAsk:
  ```

  （zh 分隔标记用「提问：」而非「问题：」——标题行「回答我的问题：」里也含它，气泡隐藏手术会误命中；en 用 `Ask:`。隐藏手术与反解析同时兼容两种语言及「问题：」老格式）
- **气泡隐藏**：用户气泡是纯文本渲染（MessageText 单节点，非 markdown）；MutationObserver 微任务阶段（绘制前）按最后一个 `\n提问：` 切掉批注块、在气泡最前面贴「原文|」标签（最多 3 条、每条 32 字；无原文时回退「批注 ×N」）；1s 轮询兜底 + 刷新后历史消息自动修复。标签文本就是轮标题的来源，因此标题会先看到批注原文
- **回复芯片**：回复流式结束后（`data-streaming` 移除），把「Annotation N：」替换为可悬浮芯片；条目数据存于最近一条带批注标签的用户消息上（`tag.__annotationItems`），刷新后自动重建；**改 DOM 前先快照 TreeWalker 收集的文本节点再逐个替换**（遍历中途 replaceChild 会让 walker 指针失效，只处理到第一个节点）
- **语言跟随**：UI 文案与批注协议块跟随 DSH `locale` 服务（zh/en，实时切换）；历史气泡跨语言可解析；locale 服务缺失时回退 zh
- **本地设置与自动批注**：`autoOpen` / `autoVoice`（默认 true）、`outsideClicks`（默认 2，可 1）、`selectionBehavior`（默认 `count`，可 `switch`）存于 localStorage；`onSelection` 稳定后直接 `enterEditing(true)` 跳过 actions 工具条，自动编辑框初始不聚焦文本域（保留选区，复制/右键可用）。切会话/关闭/卸载时取消录音并释放麦克风
- **框外点击计数 / 预览 / 连续批注**：`pointerdown` 框外左键先记下基线选区并挂起，`pointerup` 后再比较选区快照，区分普通点击（`click`）与拖选新文字（`selection`）；`performOutsideAction(kind, newSelection)` 负责计数：未达 `outsideClicks` 时只把录音停止并置 `previewAfterTranscribe`，识别完成后 `previewVoiceResult()` 把文字放进文本框但不聚焦、不保存；达到次数（或 `selectionBehavior='switch'` 且是拖选）时置 `saveAfterTranscribe` 并 `saveAnnotation({ skipFocus: true, resumeSelection: true })`。拖选产生的新选区以 `ui.pendingNextSelection`（克隆 Range）暂存，保存后 `resumeSelectionAfterAutoSave()` 恢复并触发 `onSelection()` 打开下一条；右键 `closeToolbar()` 取消；`copy` 仍取消失去交互前的自动批注；空白未交互的新批注点击框外保持立即关闭
- **批注框语音**：浏览器内 `MediaRecorder` 录音，`OfflineAudioContext` 重采样为 16kHz 单声道 PCM16 WAV；调用 `ctx.get('remote.speech').catalog()` / `transcribe()`（DSH 实验性语音输入 Bundle 挂出的 `remote.speech` 子服务，未声明为硬依赖）；录音/重采样实现参照官方 voice-input 插件（MIT）与社区插件 dsh-quote-annotate-pro；不做自动发送或流式字幕
- **录音中点小窗停止**：卡片 click 委托在 `voice.phase === 'recording'` 时触发 `finishVoice()`，排除 `button/input/select/label/a/.dsh-ann-settings`；文本框也算常规位置，点进文本框会停止并识别后把结果插入光标处
- **IME 安全**：Enter 拦截带 `isComposing`/keyCode 229 守卫；不 DOM 硬改 composer textarea；`setDraft` 仅在提交前一刻拼批注块，不覆盖用户草稿
- **不依赖发送完成事件链**：气泡装饰走 MutationObserver + 轮询（`watchInputDraft` 在初始化时会话未加载时会失效，仅作暂存入口）
- **其他插件发送后的源同步**：监听 `window` 上的 `dsh-annotation:remove-pending` 自定义事件，`detail` 为 `{ sessionId, ids }`。当前会话从内存与 `localStorage` 中移除对应待发送批注并刷新角标/编号；背景会话只改对应 `localStorage`，切回时载入。会话看板发送批注成功后通过该事件清理源批注
- **输入框工具行挂载**：批注计数通过 `conversation.input.right` 槽位渲染在输入框底部工具行右侧控件组最左端（模型选择器左侧，视觉上接近中间）；显示图标 + 数字角标，悬停仍打开完整浮窗。检测到官方「回到底部」按钮时在计数旁镜像同款按钮（点击转发官方按钮），并隐藏聊天视图里的原按钮；拿不到 React 或 `slots` 时退回 body 上的悬浮胶囊
- **聚焦对话兼容**：支持 [dsh-focus-chat](https://github.com/dingyi222666/dsh-focus-chat) 的聚焦会话视图——其助手行是 `[data-focus-flow]` 内 class 含 `*_assistant`（CSS Modules 哈希名）的容器（流式期间行带 `data-streaming`）；选区批注、回复芯片、角标重新定位在聚焦 tab 与主视图一样可用

## 开发测试

```sh
npm install
npm test        # annotation-title + auto-annotation：标题文本、语言切换、设置开关、两次框外点击预览/保存、拖选分支与取消手势
npm run check   # 构建 + 语法检查 + 测试
```

[CI 与 DSH 宿主测试](./docs/testing.md#简体中文)

## 版本历史

| 版本 | 内容 |
|---|---|
| v1.4.11-fork.21 | 模式按钮单选化（修复旧模式仍高亮）；空白新批注点模式直接保存；小窗打开时全局模式栏跟随当前批注；批注浮层整体下调层级，不再挡住其他插件小窗；悬浮列表显示模式 |
| v1.4.11-fork.20 | 批注计数移入输入框底部工具行右侧控件组最左端（图标 + 数字角标）；按需镜像官方「回到底部」按钮；支持其他插件发送后经事件同步清理源批注 |
| v1.4.11-fork.19 | 模式滚轮切换到两端停住，不再循环 |
| v1.4.11-fork.18 | 「对」和「好」不合并，模式顺序调整为 问 → 对 → 好（全局栏、小窗与滚轮同步） |
| v1.4.11-fork.17 | 快速补全去掉词表下拉，只保留 何/用/知 三个单字；支持按住单字拖动连字后一次插入 |
| v1.4.11-fork.16 | 修正 DSH 独立 reasoning/过程行里的 Annotation 误装饰；跳到原文优先锚点并单次居中原消息；模式区字号随正文、滚轮切换；批注小窗新增「快速补全」多列滚动词表 |
| v1.4.11-fork.15 | 增加「问 / 好 / 对」批注模式（正文左侧全局模式栏 + 小窗内切换）及回复组织选项（自动 / 逐条 / 整体） |
| v1.4.11-fork.14 | 回复批注详情增加「跳到原文」：点击按钮或原文段把原消息滚到视口中央并短暂高亮 |
| v1.4.11-fork.13 | 跳过思考块里的 Annotation 引用（不再在回答开头堆叠详情）；批注保存时抓取渲染上下文，原消息不在 DOM 时也能显示相邻内容 |
| v1.4.11-fork.12 | 回复批注芯片后的原文改为自动内联展开（不需要点击）；相邻行复用原消息渲染 DOM（保留 Markdown/代码格式），字号跟随正文 |
| v1.4.11-fork.11 | 回复里的 `Annotation N` 芯片点击展开完整原文与「相邻行」diff 风格上下文；芯片和面板字号统一跟随正文 |
| v1.4.11-fork.10 | 批注浮窗左边界与宽度完全对齐正文列；上边界改用会话滚动区上沿，修正把「已编辑文件/思考块」等内容 header 误当页面头部的问题（也修正标记裁切） |
| v1.4.11-fork.9 | 输入框批注浮窗强制显示在胶囊上方、宽度与正文列相同、字号统一跟随正文（--dsh-content-font-size），并记忆滚动位置 |
| v1.4.11-fork.8 | 输入框上方悬停批注浮窗加宽至 420px、最小高度 180px，并向左扩展（右边缘对齐「批注 ×N」胶囊） |
| v1.4.11-fork.7 | 气泡标签去掉左侧竖线（`原文|`），标题开头不再多一个分隔符；拖拽选区松开鼠标后才打开批注框；批注框语音按光标/选区插入并保留选区 |
| v1.4.11-fork.6 | 气泡标签分隔符由全角括号改为 ASCII 竖线，节省轮标题宽度 |
| v1.4.11-fork.5 | 默认需要两下框外左键才保存并关闭（第一下只停止录音/识别预览，可设一下）；区分普通点击与拖选文字，拖选默认算一次框外动作，可设为立即保存并打开下一条；设置面板增加两项选择 |
| v1.4.11-fork.4 | 录音中或录音完成后左键点批注框外（含继续拖选下一条）停止识别并保存批注，保存后自动接着打开下一条；右键取消当前批注；取消/保存不抢选区焦点 |
| v1.4.11-fork.3 | 录音中点击批注框内任意常规位置（按钮/设置控件除外）即可停止并识别 |
| v1.4.11-fork.2 | 原型：选中即批注、批注框语音输入（复用 DSH 实验性语音输入）、批注框设置开关（autoOpen / autoVoice，localStorage 持久化） |
| v1.4.11-fork.1 | 本地 fork：气泡标签改为「〔被批注的原文〕」（最多 3 条、每条 32 字），轮标题不再只剩「批注 ×N」 |
| v1.4.x | 语言跟随：zh/en UI 文案与批注协议块，经 DSH `locale` 服务实时切换 |
| v1.3.x | 回复逐条对照：格式指令注入 + 「Annotation N：」可悬浮芯片（TreeWalker 快照修复） |
| v1.2.x | 气泡隐藏批注块：MutationObserver 微任务零闪烁 + 轮询兜底 + 历史消息修复 |
| v1.x | 自包含批注流（取代 v0.9 chip 设计）：capture Enter 拼稿随消息发送 |
| v0.9.x | 早期 chip 设计（insertReference + slash codec），已被 v1.x 取代 |

## 友情链接

- [Linux.do](https://linux.do)
- [dsh-turn](https://gitee.com/ljyzp/dsh-turn)：DSH Web 轮次导航与 `?session=` / `?dsh-turn=` 会话深链接插件；本 fork 的竖线原文标签用于让它的轮标题读到被批注原文

## License

MIT

<a href="https://github.com/deepseek-ai/deepseek-harness"><img src="assets/dsh-badge.png" alt="powered by dsh" width="121" height="20"></a>
