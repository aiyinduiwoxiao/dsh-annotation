// annotation-for-dsh 的浏览器端 half（client bundle）。
//
// 手写 CJS + ModuleLoader 包装（同 omdsh-dev navbar/greeter 模式，零构建
// 步骤）：纯 DOM 自渲染，无任何 @deepseek-ai 值导入（bundle purity gate 合规）；
// cordis 服务经 exports.inject 的字符串名接入（sessions / conversation /
// locale / uiSession——uiSession 用于读取「当前会话 id」：DSH 0.1.7 起
// sessions.list 快照不再带 current，见 apply 内的 readCurrentSessionId）。
//
// v1.4.x · 自包含批注流（取代 v0.9 chip 设计与 v1.0 发送面板）：
//   1. 选中助手文字 → 工具条「批注」→ 写批注（可留空 = 仅标记原文）
//   2. 保存后原文亮蓝编号 + 高亮（纯视觉，不弹窗）；跨消息/跨回合连续累积
//   3. 输入框旁「批注 ×N」标签：悬浮可见全部内容、可逐条删除
//   4. 回车发送：capture 阶段拦截 Enter（IME 守卫对齐官方 InputBar：isComposing /
//      keyCode 229 + compositionend 后短延迟 latch）→ 批注块 prepend 进草稿
//      （setDraft，不覆盖用户文字）→ composer 正常提交
//   5. 用户气泡不显示批注块：MutationObserver 微任务阶段（绘制前）按最后一个
//      「提问：」切掉批注块、贴「批注 ×N」标签（hover 可见）；1s 轮询兜底 +
//      历史消息自动修复（用户气泡是 MessageText 单文本节点，非 markdown）
//   6. 回复逐条对照：批注块末尾注入格式指令，模型按「Annotation N：…」逐条
//      回应；回复渲染完成（data-streaming 移除）后把「Annotation N：」替换为
//      可悬浮芯片（数据取最近一条带标签用户消息的 tag.__annotationItems，刷新
//      自动重建；改 DOM 前先快照 TreeWalker 收集的文本节点再逐个替换，遍历
//      中途 replaceChild 会让 walker 指针失效）
//   7. 语言跟随 DSH locale 服务（v1.4）：UI 文案与协议块 zh/en/ru 三语、实时切换，
//      隐藏手术与反解析同时兼容「提问：」/「Ask:」/「Вопрос:」与「问题：」老格式；
//      zh/en 之外的未知语言（fr、de…）走英文，绝不退回中文
//
// 本地 fork 原型（2026-12-18，1.4.11-fork.2）：
//   8. 设置开关（存在 localStorage['dsh.annotation.settings.v1']，批注框头部
//      「设置」进入）：选中文字后直接打开批注编辑框；打开新批注框时自动开始
//      语音输入。默认都打开。
//   9. 批注框语音输入：复用 DSH 实验性语音输入插件挂出的 `speech` Remote
//      （ctx.get('remote.speech')），浏览器内 MediaRecorder 录音 + Web Audio
//      重采样为 16kHz 单声道 PCM16 WAV；未启用语音插件时降级为不可用提示。
//      autoOpen 打开的编辑框不抢焦点，右键 / 点击别处 / 复制键会取消尚未
//      交互的自动批注（正在录音也会被取消）。
//  10. 语音速纠联动：页面启用 dsh-voice-edit 时，批注框的语音按钮与粘贴会先
//      调用它暴露的 processInsertion，用同一份设置和词库做自动替换、去空格、
//      去标点；未启用时保持原行为；词框与单击选词不进入批注小窗。
//
// 消息格式（zh）：我批注了以下 N 处内容…\n\n1. 原文\n   批注：…\n\n
//           请用「Annotation 1：…」…\n\n提问：
// （en 用 I annotated the following N passage(s)… + Note: … + Ask:；
//   ru 用 Я аннотировал следующие фрагменты (N шт.)… + Примечание: … + Вопрос:，
//   但格式指令里的 «Annotation N: …» 三种语言都保留拉丁写法 —— 回复里按它做
//   芯片替换（decorateAnnotationLabels），与界面语言无关；
//   zh 分隔标记用「提问：」而非「问题：」——标题行「回答我的问题：」里也含
//   它，气泡隐藏手术会误命中）
//
// 发送清空只认 watchInputDraft 的「草稿有→空」迁移（未就绪时订阅重试补齐）；
// 气泡装饰走 MutationObserver + 轮询，只负责隐藏/贴标签，绝不清空待发送批注
// （历史消息重装饰与刚发送在 DOM 上不可区分，见 decorateAll）。
//
// 判别式与 omdsh-dev/navbar 一致：助手行 = [data-time-hover-root] 且不含
// user bubble（[class*="bubble"]）。
// focus-chat（@dingyi222666/dsh-focus-chat）兼容：其会话视图挂载在
// [data-focus-flow] 内，助手行 = class 含 "assistant" 的容器（CSS Modules
// 哈希名形如 `<hash>_assistant`，流式期间行自带 data-streaming），用户行
// 沿用 data-time-hover-root；切换视图 tab 时主视图会卸载，故行判别必须
// 同时覆盖两种视图结构（见 assistantRows / allMessageRows / assistantRowOf）。
window.__ModuleLoader__.load({
  // 必须与 package.json "name" 完全一致，否则 client-modules 报：
  // bundle loaded without registering "dsh-annotation"
  id: 'dsh-annotation',
  factory: (require) => {
    'use strict'
    var module = { exports: {} }
    var exports = module.exports

    // 输入框底部工具行的右侧控件组用 React 渲染；拿不到 React 时保持旧的悬浮位置。
    var React = null
    try { React = require('react') || null } catch (_) { React = null }

    // ============================== 样式 ==============================
    var STYLE_ID = 'annotation-for-dsh-style'
    var style = document.getElementById(STYLE_ID)
    if (style === null) {
      style = document.createElement('style')
      style.id = STYLE_ID
      document.head.appendChild(style)
    }
    // 客户端 HMR 重新执行本模块时也要更新样式；只创建一次会让旧规则卡在页面里。
    style.textContent = [
        '[data-annotation-for-dsh] { all: initial; }',
        '[data-annotation-for-dsh] * { box-sizing: border-box; }',
        '.dsh-ann-bar { position: fixed; z-index: 80; display: flex; align-items: center;',
        '  gap: 2px; padding: 4px; border-radius: 12px;',
        '  border: 1px solid var(--dsw-alias-border-inverted);',
        '  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));',
        '  box-shadow: var(--dsw-shadow-lv3);',
        '  font-family: var(--dsw-font-family, system-ui);',
        '  animation: dsh-ann-pop .12s var(--ds-ease-in-out, ease); }',
        '@keyframes dsh-ann-pop { from { opacity: 0; transform: translateY(3px); }',
        '  to { opacity: 1; transform: none; } }',
        '.dsh-ann-ghost { display: inline-flex; align-items: center; gap: 5px; height: 28px;',
        '  padding: 0 10px; border: none; border-radius: 14px; background: transparent;',
        '  color: var(--dsw-alias-label-primary); font-family: inherit;',
        '  font-size: 12px; line-height: 18px; cursor: pointer; }',
        '.dsh-ann-ghost:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }',
        '.dsh-ann-ghost:disabled { opacity: .45; cursor: default; }',
        '.dsh-ann-ghost svg { width: 14px; height: 14px; }',
        '.dsh-ann-action { display: inline-flex; align-items: center; gap: 5px; height: 28px;',
        '  padding: 0 12px; border: none; border-radius: 14px;',
        '  background: var(--dsw-alias-button-primary-fill);',
        '  color: var(--dsw-alias-label-primary-foreground);',
        '  font-family: inherit; font-size: 12px; line-height: 18px; cursor: pointer; }',
        '.dsh-ann-action:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }',
        '.dsh-ann-action:disabled { opacity: .4; cursor: default; }',
        '.dsh-ann-action svg { width: 14px; height: 14px; }',
        '.dsh-ann-icon { display: inline-flex; align-items: center; justify-content: center;',
        '  width: 28px; height: 28px; padding: 0; border: none; border-radius: 28px;',
        '  background: transparent; color: var(--dsw-alias-label-tertiary); cursor: pointer; }',
        '.dsh-ann-icon:hover { background: var(--dsw-alias-interactive-bg-hover);',
        '  color: var(--dsw-alias-label-secondary); }',
        '.dsh-ann-icon svg { width: 14px; height: 14px; }',
        // 模式按钮统一用 aria-pressed 表示单选状态，并强制重置宿主/其他插件可能给
        // 裸 button 的背景色，避免全部按钮同时看起来被选中。
        '.dsh-ann-mode-btn { border: 1px solid var(--dsw-alias-border-inverted) !important;',
        '  border-radius: 8px; padding: 4px 8px; background: transparent !important;',
        '  color: var(--dsw-alias-label-secondary) !important; font-family: inherit;',
        '  font-size: var(--dsh-content-font-size, 14px); line-height: 1.4; cursor: pointer; }',
        '.dsh-ann-mode-btn:hover { background: var(--dsw-alias-interactive-bg-hover) !important; }',
        '.dsh-ann-mode-btn[aria-pressed="true"] {',
        '  background: var(--dsw-alias-text-accent, #4c9aff) !important;',
        '  color: #fff !important; border-color: var(--dsw-alias-text-accent, #4c9aff) !important; }',
        '.dsh-ann-mode-btn[aria-pressed="true"]:hover {',
        '  background: var(--dsw-alias-text-accent, #4c9aff) !important; }',
        '.dsh-ann-mode-btn:focus-visible {',
        '  outline: 2px solid var(--dsw-alias-text-accent, #4c9aff); outline-offset: 1px; }',
        '.dsh-ann-mode-row .dsh-ann-mode-btn { padding: 3px 9px; }',
        '.dsh-ann-card { position: fixed; z-index: 85; width: 400px;',
        '  max-width: calc(100vw - 16px); padding: 12px; border-radius: 12px;',
        '  border: 1px solid var(--dsw-alias-border-inverted);',
        '  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));',
        '  box-shadow: var(--dsw-shadow-lv3);',
        '  font-family: var(--dsw-font-family, system-ui);',
        '  animation: dsh-ann-pop .12s var(--ds-ease-in-out, ease); }',
        '.dsh-ann-card-head { display: flex; align-items: center; justify-content: space-between;',
        '  margin-bottom: 8px; cursor: move; touch-action: none; user-select: none; }',
        '.dsh-ann-card-title { font-size: 13px; font-weight: 600;',
        '  color: var(--dsw-alias-label-primary); }',
        '.dsh-ann-card-headmain { display: flex; align-items: center; gap: 2px; min-width: 0; }',
        '.dsh-ann-quote { font-size: 12px; line-height: 1.55;',
        '  color: var(--dsw-alias-label-tertiary);',
        '  border-left: 2px solid var(--dsw-alias-border-inverted);',
        '  background: var(--dsw-alias-bg-layer-1);',
        '  border-radius: 0 8px 8px 0; padding: 6px 10px; margin-bottom: 8px;',
        '  max-height: 72px; overflow: hidden; word-break: break-word;',
        '  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }',
        '.dsh-ann-quotes { display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px;',
        '  max-height: 150px; overflow-y: auto; }',
        '.dsh-ann-qitem { display: flex; align-items: flex-start; gap: 8px; padding: 6px 8px;',
        '  border-radius: 8px; background: var(--dsw-alias-bg-layer-1); }',
        '.dsh-ann-qnum { flex: none; display: inline-flex; align-items: center; justify-content: center;',
        '  width: 16px; height: 16px; margin-top: 1px; border-radius: 8px;',
        '  background: var(--dsw-alias-text-accent, #4c9aff); color: #fff;',
        '  font-size: 10px; font-weight: 700; }',
        '.dsh-ann-qbody { flex: 1; min-width: 0; }',
        '.dsh-ann-qtext { font-size: 12px; line-height: 1.5;',
        '  color: var(--dsw-alias-label-tertiary); max-height: 36px; overflow: hidden;',
        '  word-break: break-word; display: -webkit-box; -webkit-line-clamp: 2;',
        '  -webkit-box-orient: vertical; }',
        '.dsh-ann-qnote { font-size: 11px; line-height: 1.5; margin-top: 2px;',
        '  color: var(--dsw-alias-label-secondary); max-height: 34px; overflow: hidden;',
        '  word-break: break-word; white-space: pre-wrap; display: -webkit-box;',
        '  -webkit-line-clamp: 2; -webkit-box-orient: vertical; }',
        '.dsh-ann-qdel { flex: none; display: inline-flex; align-items: center; justify-content: center;',
        '  width: 18px; height: 18px; padding: 0; border: none; border-radius: 9px;',
        '  background: transparent; color: var(--dsw-alias-label-tertiary); cursor: pointer; }',
        '.dsh-ann-qdel:hover { background: var(--dsw-alias-interactive-bg-hover);',
        '  color: var(--dsw-alias-label-secondary); }',
        '.dsh-ann-qdel svg { width: 10px; height: 10px; }',
        '.dsh-ann-input { width: 100%; min-height: 64px; padding: 8px 10px;',
        '  border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px;',
        '  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);',
        '  font-family: inherit; font-size: 13px; line-height: 20px;',
        '  outline: none; resize: vertical; transition: border-color .15s ease; }',
        '.dsh-ann-input:focus { border-color: var(--dsw-alias-text-accent, #4c9aff); }',
        '.dsh-ann-input::placeholder { color: var(--dsw-alias-label-dimmed); }',
        '.dsh-ann-row { display: flex; gap: 8px; margin-top: 10px; justify-content: flex-end; }',
        '.dsh-ann-card-headright { display: flex; align-items: center; gap: 2px; flex: none; }',
        '.dsh-ann-mic { margin-right: auto; }',
        '.dsh-ann-mic:disabled { opacity: .45; cursor: default; }',
        '.dsh-ann-mic.dsh-ann-mic-rec { color: var(--dsw-alias-state-error-primary, #ff7a7a);',
        '  background: rgba(255, 107, 107, .12); }',
        '.dsh-ann-voice-status { display: none; margin-top: 6px; font-size: 11px;',
        '  line-height: 1.5; color: var(--dsw-alias-label-tertiary); word-break: break-word; }',
        '.dsh-ann-voice-status.dsh-ann-voice-error { color: var(--dsw-alias-state-error-primary, #ff7a7a); }',
        '.dsh-ann-settings { margin-top: 10px; padding-top: 8px;',
        '  border-top: 1px solid var(--dsw-alias-border-l2); display: flex;',
        '  flex-direction: column; gap: 6px; }',
        '.dsh-ann-setting { display: flex; align-items: flex-start; gap: 6px;',
        '  font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); cursor: pointer; }',
        '.dsh-ann-setting input { margin: 1px 0 0; flex: none;',
        '  accent-color: var(--dsw-alias-text-accent, #4c9aff); }',
        '.dsh-ann-setting-hint { display: block; color: var(--dsw-alias-label-tertiary);',
        '  font-size: 10px; line-height: 1.4; }',
        '.dsh-ann-setting select { flex: none; margin-left: auto; max-width: 170px;',
        '  font: inherit; font-size: 11px; color: var(--dsw-alias-label-primary);',
        '  background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2);',
        '  border-radius: 6px; padding: 2px 4px; }',
        '.dsh-ann-error { color: var(--dsw-alias-state-error-primary, #ff7a7a);',
        '  font-size: 12px; margin-top: 8px; word-break: break-word; }',
        '.dsh-ann-hl { position: fixed; z-index: 20; background: rgba(255, 195, 0, .15);',
        '  border-radius: 2px; pointer-events: none; animation: dsh-ann-fadein .15s ease; }',
        '.dsh-ann-num { position: fixed; z-index: 30; display: inline-flex; align-items: center;',
        '  justify-content: center; min-width: 16px; height: 16px; padding: 0 4px;',
        '  border-radius: 8px; border: 1px solid rgba(255, 255, 255, .3);',
        '  background: var(--dsw-alias-text-accent, #4c9aff); color: #fff;',
        '  font-family: var(--dsw-font-family, system-ui); font-size: 10px; font-weight: 700;',
        '  box-shadow: 0 1px 4px rgba(0,0,0,.35); pointer-events: auto; cursor: pointer;',
        '  transition: filter .12s ease; }',
        '.dsh-ann-num:hover { filter: brightness(1.15); }',
        'body:has([role="dialog"][aria-modal="true"]) [data-annotation-overlay],',
        'body:has([role="dialog"][aria-modal="true"]) [data-annotation-num-layer] { display: none; }',
        '.dsh-ann-tip { animation: dsh-ann-pop .12s var(--ds-ease-in-out, ease); }',
        // 批注计数胶囊移入输入框底部工具行后的样式，以及官方「回到底部」按钮的隐藏规则。
        '.dsh-ann-chip-docked { display: none; position: relative; align-items: center;',
        '  justify-content: center; width: 28px; height: 28px; padding: 0;',
        '  border: 0; border-radius: var(--dsw-radius-md, 8px);',
        '  background: transparent; font-family: var(--dsw-font-family, system-ui);',
        '  line-height: 18px; color: var(--dsw-alias-label-secondary);',
        '  white-space: nowrap; cursor: default; }',
        '.dsh-ann-chip-docked:hover { background: var(--dsw-alias-interactive-bg-hover);',
        '  color: var(--dsw-alias-label-primary); }',
        '.dsh-ann-chip-docked svg { display: block; width: 16px; height: 16px; }',
        '.dsh-ann-chip-badge { position: absolute; top: -3px; right: -5px; min-width: 14px;',
        '  height: 14px; padding: 0 4px; box-sizing: border-box; border-radius: 7px;',
        '  background: var(--dsw-alias-text-accent, #4c9aff); color: #fff;',
        '  font-size: 10px; font-weight: 700; line-height: 14px; text-align: center;',
        '  pointer-events: none; }',
        '.dsh-ann-tobottom { display: inline-flex; align-items: center; justify-content: center;',
        '  flex: none; width: 28px; height: 28px; padding: 0; border: 0;',
        '  border-radius: var(--dsw-radius-md, 8px); background: transparent;',
        '  color: var(--dsw-alias-label-secondary); cursor: pointer; }',
        '.dsh-ann-tobottom:hover { background: var(--dsw-alias-interactive-bg-hover);',
        '  color: var(--dsw-alias-label-primary); }',
        '.dsh-ann-tobottom svg { display: block; width: 16px; height: 16px; }',
        'body.dsh-ann-tobottom-docked [class*="_toBottomSlot"],',
        'body.dsh-ann-tobottom-docked button[class*="_toBottom"] { display: none !important; }',
        // 可交互浮层始终使用不透明主题底色；菜单 token 在新版宿主可能带 alpha，
        // 默认状态、键盘聚焦和鼠标悬停都不能让正文穿透影响可读性。
        '@keyframes dsh-ann-fadein { from { opacity: 0; } to { opacity: 1; } }',
    ].join('\n')

    // ============================== i18n（zh / en） ==============================
    // UI 文案与批注协议块双语化：当前语言由 DSH 的 locale 服务驱动
    // （ctx.locale.getSnapshot().active + subscribe()），服务缺失时回退 zh。
    // 历史消息的隐藏手术与反解析同时兼容 zh/en 标记，跨语言切换不丢批注。
    var STR = {
      zh: {
        actions: {
          annotate: '批注',
          already: '已批注',
          annotateTitle: '为选中的内容写一条批注',
          alreadyTitle: '这段内容已在批注清单中',
        },
        edit: {
          addTitle: '添加批注',
          editTitle: '编辑批注',
          placeholder: '写下批注…（补/改需写内容；点肯定可直接完成）',
          save: '保存批注',
          delete: '删除这条批注',
        },
        common: { cancel: '取消' },
        mode: {
          label: '模式',
          ask: '问',
          ok: '好',
          yes: '对',
          ding: '定',
          supplement: '补',
          change: '改',
          askHint: '提问或要求解释',
          affirmHint: '确认并继续（采纳选项、同意方案或确认理解）',
          supplementHint: '补充说明（需要填写内容）',
          changeHint: '修改或重写（需要填写内容）',
        },
        prompt: {
          quick: '快速补全',
          quickHint: '点击插入单字；按住一个单字拖到另一个单字上，可连成词后一次插入',
        },
        settings: {
          title: '设置',
          open: '批注设置',
          autoOpen: '选中文字后直接开始批注',
          autoOpenHint: '关闭后先显示「批注」工具条，点击才打开编辑框',
          autoVoice: '打开批注框时自动开始语音输入',
          autoVoiceHint: '需要启用 DSH 的「语音输入」插件；也可手动点麦克风',
          voiceReady: '语音识别服务可用（DSH 语音输入）',
          voiceMissing: '未检测到 DSH 语音输入服务，请先在插件页启用「语音输入」',
          outsideClicks: '点框外几下后保存并关闭',
          outsideClicksHint: '第一次点击只停止录音并识别到框内供预览，达到次数才保存',
          outsideClicksOne: '一下',
          outsideClicksTwo: '两下（默认）',
          selectionBehavior: '拖选其他文字时',
          selectionBehaviorHint: '拖选新文字可以和普通点击分开处理',
          selectionCount: '算一次框外点击（跟随上面的次数）',
          selectionSwitch: '立即保存当前并打开下一条',
          affirmMode: '肯定模式',
          affirmModeHint: '只保留「问」和一个肯定模式；肯定按钮可以叫「好」「对」或「定」——选「好」竖着看是「问好」；选「定」，这就是定了',
          replyOrganization: '回复组织',
          replyOrganizationHint: '自动：批注多或含肯定模式时整体回答，否则逐条',
          replyAuto: '自动',
          replyPer: '逐条',
          replyOverall: '整体',
        },
        voice: {
          start: '语音输入',
          stop: '停止录音并识别',
          requesting: '正在打开麦克风…',
          recording: '正在录音 {time} · 点击小窗或麦克风结束',
          transcribing: '正在识别…',
          unavailable: '语音输入不可用：未检测到 DSH 语音识别服务',
          noRecorder: '当前环境不支持录音',
          permission: '没有麦克风权限（在浏览器地址栏允许后重试）',
          deviceMissing: '没找到可用的麦克风',
          empty: '没录到声音',
          interrupted: '麦克风被中断了',
          failed: '语音识别失败：{message}',
          notReady: '语音识别服务尚未就绪（请到插件页的「语音输入」里准备模型或启用云端识别）',
          serviceUnavailable: '语音识别服务已不可用',
          inserted: '已插入语音文字（{n} 字）',
          noSpeech: '没有识别到内容，可再点麦克风重试',
          tooLarge: '录音太长，超过语音识别的长度上限',
          previewHint: '已识别，再点一下框外保存',
        },
        error: { noSelection: '没有选中的内容' },
        chip: { count: '条批注' },
        bottom: { label: '回到底部' },
        tip: { title: '批注（{n} 条）', notePrefix: '批注：', del: '删' },
        bubble: { tag: '批注 ×{n}', title: '本消息携带批注（{n} 条）' },
        reply: {
          headWithQuote: '批注 {n} 的原文',
          notePrefix: '你的批注：',
          expandHint: '点击展开完整原文与相邻行',
          sourceTab: '原文',
          contextTab: '相邻行',
          close: '关闭',
          contextMissing: '当前页面中找不到这段原文的相邻行上下文',
          jumpLabel: '跳到原文',
          jumpHint: '点击跳到原消息位置并居中',
          jumpMissing: '当前页面找不到原文位置，可能原消息尚未加载',
        },
        toast: {
          attachFail: '批注拼稿失败，消息将不带批注发送：',
          skipCommand: '本条是斜杠命令，未拼入批注；批注已保留，将随下一条消息发送',
          noSession: '无法确定当前会话，批注未拼入（已保留，将随下一条消息重试）',
        },
        block: {
          head: '我批注了以下 {n} 处内容（编号与原文对应），请针对它们回答我的问题：',
          notePrefix: '批注：',
          format: '请用「Annotation 1：…」到「Annotation {n}：…」的格式，逐条回应上面每一条批注，最后再回答我的问题。',
          headOnly: '我批注了以下内容，请逐条回应：',
          formatOnly: '请按「Annotation N：…」的格式，逐条回应以上批注。',
          modeNote: '模式标记：[ask]=提问；[{marker}]=肯定（确认、选择或同意，具体以引用的原文和批注为准；这个肯定模式在界面上叫「{label}」）；[supplement]=补充说明（把补充信息纳入后续处理，不当作新提问）；[change]=修改（按批注要求修改或重写引用原文）。对 [{marker}] 只需简短确认并纳入结论，不要重新反问；但如果引用和批注都没有明确指出我要选哪个选项或做哪件事，不要擅自假定，先简短问清。',
          formatOverall: '请先直接回答我的问题并给出统一结论，再按原文顺序处理批注；用彩色圆点+编号标出（保留「Annotation 1：」等字样），能合并的合并，避免为每条批注重写不同版本。',
          formatOverallOnly: '请按整体方式回应以上批注：先给统一结论，再按原文顺序用编号逐处标明（保留「Annotation N：」字样），避免每条各写一个版本。',
          marker: '提问：',
        },
      },
      en: {
        actions: {
          annotate: 'Annotate',
          already: 'Annotated',
          annotateTitle: 'Write a note about the selected text',
          alreadyTitle: 'This passage is already in your annotation list',
        },
        edit: {
          addTitle: 'Add annotation',
          editTitle: 'Edit annotation',
          placeholder: 'Write a note… (Supplement/Change need text; click the affirmative mode to finish)',
          save: 'Save annotation',
          delete: 'Delete this annotation',
        },
        common: { cancel: 'Cancel' },
        mode: {
          label: 'Mode',
          ask: 'Ask',
          ok: 'OK',
          yes: 'Yes',
          ding: 'Decided',
          supplement: 'Supplement',
          change: 'Change',
          askHint: 'Ask or request an explanation',
          affirmHint: 'Confirm and continue (adopt an option, approve a proposal, or confirm understanding)',
          supplementHint: 'Add a supplementary note (write the content)',
          changeHint: 'Revise or rewrite (write the content)',
        },
        prompt: {
          quick: 'Quick insert',
          quickHint: 'Click to insert a character; press and drag onto another character to insert them joined',
        },
        settings: {
          title: 'Settings',
          open: 'Annotation settings',
          autoOpen: 'Start annotating as soon as text is selected',
          autoOpenHint: 'When off, the “Annotate” toolbar appears first; click it to open the editor',
          autoVoice: 'Start voice input when the annotation box opens',
          autoVoiceHint: 'Requires DSH Voice input; you can also click the microphone manually',
          voiceReady: 'Speech recognition available (DSH Voice input)',
          voiceMissing: 'DSH Voice input was not detected; enable it on the Plugins page',
          outsideClicks: 'Outside clicks before saving and closing',
          outsideClicksHint: 'The first click only stops recording and previews the transcript; it saves when the count is reached',
          outsideClicksOne: 'Once',
          outsideClicksTwo: 'Twice (default)',
          selectionBehavior: 'When selecting other text',
          selectionBehaviorHint: 'Drag-selecting new text can be handled separately from a normal click',
          selectionCount: 'Count as one outside click (follow the count above)',
          selectionSwitch: 'Save now and open the next annotation',
          affirmMode: 'Affirmative mode',
          affirmModeHint: 'Keep Ask plus one affirmative mode, labeled "OK", "Yes", or "Decided" (stacked 问 + 好 reads 问好, "hello"; 问 + 定 reads 定了, "decided")',
          replyOrganization: 'Reply organization',
          replyOrganizationHint: 'Auto: overall when there are many annotations or any affirmative-mode item, otherwise one by one',
          replyAuto: 'Auto',
          replyPer: 'One by one',
          replyOverall: 'Overall',
        },
        voice: {
          start: 'Voice input',
          stop: 'Stop recording and transcribe',
          requesting: 'Opening microphone…',
          recording: 'Recording {time} · click anywhere in the box or the microphone to stop',
          transcribing: 'Transcribing…',
          unavailable: 'Voice input unavailable: DSH speech recognition service not found',
          noRecorder: 'Audio recording is not supported here',
          permission: 'Microphone access denied (allow it in the browser and try again)',
          deviceMissing: 'No microphone found',
          empty: 'No audio recorded',
          interrupted: 'Microphone was interrupted',
          failed: 'Transcription failed: {message}',
          notReady: 'Speech recognition is not ready yet (prepare a model or enable cloud recognition in Voice input on the Plugins page)',
          serviceUnavailable: 'Speech recognition service is no longer available',
          inserted: 'Inserted {n} character(s) from speech',
          noSpeech: 'No speech detected. Click the microphone to try again',
          tooLarge: 'The recording is too long for speech recognition',
          previewHint: 'Transcript ready — click outside once more to save',
        },
        error: { noSelection: 'No text selected' },
        chip: { count: ' annotation(s)' },
        bottom: { label: 'Back to bottom' },
        tip: { title: 'Annotations ({n})', notePrefix: 'Note: ', del: 'Del' },
        bubble: { tag: 'Annotations ×{n}', title: 'This message carries {n} annotation(s)' },
        reply: {
          headWithQuote: 'Source of annotation {n}',
          notePrefix: 'Your note: ',
          expandHint: 'Click to expand the full source and adjacent lines',
          sourceTab: 'Source',
          contextTab: 'Adjacent lines',
          close: 'Close',
          contextMissing: 'Adjacent-line context for this passage is not available in the current page.',
          jumpLabel: 'Jump to source',
          jumpHint: 'Click to jump to the source message and center it',
          jumpMissing: 'The source message is not available in the current page.',
        },
        toast: {
          attachFail: 'Failed to attach annotations; the message will be sent without them: ',
          skipCommand: 'Slash command detected — annotations stay pending and will attach to your next message',
          noSession: 'Cannot determine the current session; annotations kept pending and will retry with your next message',
        },
        block: {
          head: 'I annotated the following {n} passage(s) (the numbers match the quotes below); please respond to them when answering my question:',
          notePrefix: 'Note: ',
          format: 'Please respond to each annotation in the format "Annotation 1: …" through "Annotation {n}: …", then answer my question.',
          headOnly: 'I annotated the following passages; please respond to each annotation:',
          formatOnly: 'Please respond to each annotation above in the format "Annotation N: …".',
          modeNote: 'Mode tags: [ask] = question; [{marker}] = affirmative (confirm, choose, or approve; judge by the quoted text and the note, and the UI calls this "{label}"); [supplement] = supplementary note (fold the added information into the follow-up; do not treat it as a new question); [change] = revision (modify or rewrite the quoted text as the note requires). For [{marker}], briefly confirm and fold it into the conclusion without asking again—but if neither the quote nor the note identifies which option or action I mean, do not assume; ask briefly first.',
          formatOverall: 'First answer my question directly and give one unified conclusion, then process the annotations in source order; mark each position with a colored dot + number (keep the "Annotation 1:" wording), merge when possible, and avoid producing conflicting versions per annotation.',
          formatOverallOnly: 'Please respond to the annotations as one coherent answer: give a unified conclusion first, then mark each handling in source order with a numbered marker (keep the "Annotation N:" wording), avoiding separate conflicting versions for each.',
          marker: 'Ask:',
        },
      },
      ru: {
        actions: {
          annotate: 'Аннотировать',
          already: 'Уже аннотировано',
          annotateTitle: 'Написать примечание к выделенному тексту',
          alreadyTitle: 'Этот фрагмент уже в списке аннотаций',
        },
        edit: {
          addTitle: 'Добавить аннотацию',
          editTitle: 'Изменить аннотацию',
          placeholder: 'Примечание… («Дополнить»/«Изменить» требуют текста; нажмите режим подтверждения, чтобы завершить)',
          save: 'Сохранить аннотацию',
        },
        common: { cancel: 'Отмена' },
        mode: {
          label: 'Режим',
          ask: 'Спросить',
          ok: 'Хорошо',
          yes: 'Да',
          ding: 'Решено',
          supplement: 'Дополнить',
          change: 'Изменить',
          askHint: 'Задать вопрос или попросить объяснение',
          affirmHint: 'Подтвердить и продолжить (принять вариант, одобрить предложение или подтвердить понимание)',
          supplementHint: 'Дополнительное пояснение (нужно написать текст)',
          changeHint: 'Исправить или переписать (нужно написать текст)',
        },
        prompt: {
          quick: 'Быстрая вставка',
          quickHint: 'Нажмите, чтобы вставить символ; перетащите на другой символ, чтобы вставить их вместе',
        },
        settings: {
          title: 'Настройки',
          open: 'Настройки аннотаций',
          autoOpen: 'Начинать аннотацию сразу после выделения текста',
          autoOpenHint: 'Если выключено, сначала появляется панель «Аннотировать», по нажатию открывается редактор',
          autoVoice: 'Автоматически включать голосовой ввод при открытии поля аннотации',
          autoVoiceHint: 'Требуется плагин «Голосовой ввод» DSH; микрофон можно нажать и вручную',
          voiceReady: 'Распознавание речи доступно (DSH «Голосовой ввод»)',
          voiceMissing: 'Сервис голосового ввода DSH не обнаружен; включите «Голосовой ввод» на странице плагинов',
          outsideClicks: 'Нажатий вне окна до сохранения и закрытия',
          outsideClicksHint: 'Первое нажатие только останавливает запись и показывает распознанный текст; сохранение происходит после заданного числа',
          outsideClicksOne: 'Один раз',
          outsideClicksTwo: 'Два раза (по умолчанию)',
          selectionBehavior: 'При выделении другого текста',
          selectionBehaviorHint: 'Выделение нового текста можно обрабатывать отдельно от обычного нажатия',
          selectionCount: 'Считать одним нажатием вне окна (по счётчику выше)',
          selectionSwitch: 'Сразу сохранить и открыть следующую аннотацию',
          affirmMode: 'Режим подтверждения',
          affirmModeHint: 'Оставьте «Спросить» и один режим подтверждения: «Хорошо», «Да» или «Решено»; вместе 问 + 好 читается как 问好 («привет»), а 问 + 定 — как 定了 («решено»)',
          replyOrganization: 'Организация ответа',
          replyOrganizationHint: 'Авто: единый ответ, если аннотаций много или есть режим подтверждения; иначе по отдельности',
          replyAuto: 'Авто',
          replyPer: 'По отдельности',
          replyOverall: 'Единый ответ',
        },
        voice: {
          start: 'Голосовой ввод',
          stop: 'Остановить запись и распознать',
          requesting: 'Открываем микрофон…',
          recording: 'Запись {time} · нажмите на поле или микрофон, чтобы закончить',
          transcribing: 'Распознавание…',
          unavailable: 'Голосовой ввод недоступен: сервис распознавания речи DSH не найден',
          noRecorder: 'Запись звука не поддерживается в этом окружении',
          permission: 'Нет доступа к микрофону (разрешите его в браузере и повторите)',
          deviceMissing: 'Микрофон не найден',
          empty: 'Аудио не записано',
          interrupted: 'Запись с микрофона прервана',
          failed: 'Не удалось распознать речь: {message}',
          notReady: 'Распознавание речи ещё не готово (подготовьте модель или включите облачное распознавание в разделе «Голосовой ввод» на странице плагинов)',
          serviceUnavailable: 'Сервис распознавания речи больше недоступен',
          inserted: 'Распознанный текст вставлен ({n} симв.)',
          noSpeech: 'Речь не распознана. Нажмите на микрофон и попробуйте снова',
          tooLarge: 'Запись слишком длинная для распознавания речи',
          previewHint: 'Текст распознан — нажмите вне окна ещё раз, чтобы сохранить',
        },
        error: { noSelection: 'Текст не выделен' },
        // Три формы через «|» — их выбирает plural() по числу; у zh/en форма одна
        // (строка без «|»), поэтому их вывод не меняется.
        chip: { count: ' аннотация| аннотации| аннотаций' },
        bottom: { label: 'Вернуться вниз' },
        tip: { title: 'Аннотации ({n})', notePrefix: 'Примечание: ', del: 'Удал.' },
        bubble: { tag: 'Аннотации ×{n}', title: 'В этом сообщении аннотаций: {n}' },
        reply: {
          headWithQuote: 'Источник аннотации {n}',
          headNoQuote: 'Аннотация {n}',
          notePrefix: 'Ваше примечание: ',
          missing: '(подходящая аннотация не найдена)',
          expandHint: 'Нажмите, чтобы открыть полный источник и соседние строки',
          sourceTab: 'Источник',
          contextTab: 'Соседние строки',
          close: 'Закрыть',
          contextMissing: 'Контекст соседних строк для этого фрагмента сейчас недоступен.',
          jumpLabel: 'К источнику',
          jumpHint: 'Нажмите, чтобы перейти к исходному сообщению по центру',
          jumpMissing: 'Исходное сообщение на текущей странице недоступно.',
        },
        toast: {
          attachFail: 'Не удалось собрать аннотации; сообщение уйдёт без них: ',
          skipCommand: 'Это слэш-команда — аннотации остаются в очереди и уйдут со следующим сообщением',
        },
        // Разбор блока опирается на три вещи: заголовок начинается с BLOCK_HEADS.ru,
        // разделитель вопроса — block.marker, префикс примечания — notePrefix.
        // Формат ответа модели намеренно латинский («Annotation N: …»): по нему
        // работает замена в ответе ассистента (decorateAnnotationLabels), и он не
        // зависит от языка интерфейса.
        block: {
          head: 'Я аннотировал следующие фрагменты ({n} шт.) — номера соответствуют цитатам ниже; пожалуйста, ответьте на них, отвечая на мой вопрос:',
          notePrefix: 'Примечание: ',
          format: 'Ответьте на каждую аннотацию в формате «Annotation 1: …» — «Annotation {n}: …», затем ответьте на мой вопрос.',
          headOnly: 'Я аннотировал следующие фрагменты — ответьте, пожалуйста, на каждую аннотацию:',
          formatOnly: 'Ответьте на каждую аннотацию выше в формате «Annotation N: …».',
          modeNote: 'Метки режима: [ask] = вопрос; [{marker}] = подтверждение (согласиться, выбрать или одобрить; смотрите на цитату и примечание; в интерфейсе эта метка называется «{label}»); [supplement] = дополнение (включите добавленную информацию в дальнейшую обработку, не считайте это новым вопросом); [change] = изменение (исправьте или перепишите цитируемый текст, как требует примечание). Для [{marker}] достаточно кратко подтвердить и включить в итог, не переспрашивать, но если ни цитата, ни примечание не указывают, какой вариант или действие я имею в виду, не предполагайте — сначала коротко уточните.',
          formatOverall: 'Сначала напрямую ответьте на мой вопрос и дайте единый вывод, затем обработайте аннотации в порядке исходного текста; укажите каждую позицию цветной точкой + номером (сохраняя формат «Annotation 1:»), объединяйте, где возможно, и не создавайте противоречивые версии для каждой аннотации.',
          formatOverallOnly: 'Ответьте на аннотации как на единое целое: сначала единый вывод, затем в порядке исходного текста отметьте обработку каждой позиции номером (сохраняя «Annotation N:»), не создавая отдельные противоречивые версии.',
          marker: 'Вопрос:',
        },
      },
    }
    var currentLang = 'zh'
    function setLang(id) {
      // 文案有 zh / en / ru 三套，DSH 的 locale 服务可能有更多（fr、de…）。
      // 已知语言原样采用；未知语言走英文 —— 曾经这里把一切非 zh/en 都当成 zh，
      // 选了俄语的节点整套批注界面退回中文。
      currentLang = (id === 'zh' || id === 'en' || id === 'ru') ? id : 'en'
    }
    function dictVal(lang, key) {
      var cur = STR[lang]
      var parts = key.split('.')
      for (var i = 0; i < parts.length; i++) {
        if (cur === undefined || cur === null) return undefined
        cur = cur[parts[i]]
      }
      return cur
    }
    /** @param {string} key @param {Object<string, string|number>} [params] */
    function t(key, params) {
      var s = dictVal(currentLang, key)
      if (s === undefined) s = dictVal('zh', key)
      if (s === undefined) s = key
      if (params !== undefined && params !== null) {
        for (var k in params) {
          if (Object.prototype.hasOwnProperty.call(params, k)) {
            s = s.split('{' + k + '}').join(String(params[k]))
          }
        }
      }
      return s
    }
    /** Числовая форма из словаря: «одна|две|много» через «|»; без «|» — как есть.
     *  Нужна для русского: «1 аннотация», «3 аннотации», «5 аннотаций». */
    function plural(key, n) {
      var forms = String(t(key)).split('|')
      if (forms.length < 3) return forms[0]
      var mod10 = n % 10
      var mod100 = n % 100
      var index = (mod10 === 1 && mod100 !== 11) ? 0
        : (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) ? 1 : 2
      return forms[index] !== undefined ? forms[index] : forms[0]
    }
    // 批注块头部哨兵（zh/en/ru 都识别；兼容历史消息与跨语言切换）。
    var BLOCK_HEADS = { zh: '我批注了以下', en: 'I annotated the following', ru: 'Я аннотировал следующие' }
    function hasAnnotationBlock(text) {
      for (var lang in BLOCK_HEADS) {
        if (Object.prototype.hasOwnProperty.call(BLOCK_HEADS, lang) && text.indexOf(BLOCK_HEADS[lang]) !== -1) return true
      }
      return false
    }
    // 气泡隐藏手术的分隔标记：当前语言优先，另保留其他语言与「问题：」老格式。
    var BLOCK_MARKERS = {
      zh: ['\n提问：', '提问：', '\n问题：', '问题：'],
      en: ['\nAsk:', 'Ask:'],
      ru: ['\nВопрос:', 'Вопрос:'],
    }
    function blockMarkers() {
      var langs = [currentLang]
      var known = Object.keys(BLOCK_MARKERS)
      for (var k = 0; k < known.length; k++) if (langs.indexOf(known[k]) === -1) langs.push(known[k])
      var out = []
      for (var i = 0; i < langs.length; i++) out = out.concat(BLOCK_MARKERS[langs[i]])
      return out
    }
    // 反解析用的段落级分隔标记（批注块按协议生成，均以 \n\n 开头）。
    var PARSE_MARKERS = ['\n\n提问：', '\n\n问题：', '\n\nAsk:', '\n\nВопрос:']

    // ============================== 工具 ==============================
    // 助手行判别：0810 snapshot 起助手消息行 = ChatNodeSeat 上的
    // data-chat-flow-kind="assistant-step"（旧版 data-time-hover-root 已不再
    // 出现在助手消息主体上，只留在用户行与 turn 尾节点）；保留旧判别式兜底
    // 兼容回滚旧 snapshot，并排除新版 data-turn-tail 误判。
    function isAssistantRow(el) {
      if (el.matches('[data-chat-flow-kind="assistant-step"]')) return true
      return el.hasAttribute('data-time-hover-root')
        && el.querySelector('[class*="bubble"]') === null
        && !el.hasAttribute('data-turn-tail')
    }

    // ---------- focus-chat（@dingyi222666/dsh-focus-chat）视图兼容 ----------
    // 该插件在 conversation.view 槽注册「聚焦会话」视图：挂载于
    // [data-focus-flow]（列容器）→ [data-focus-anchor-key]（行包装）→ 行。
    // 助手行 = class 含 "assistant" 的容器（CSS Modules 哈希名保留 local 名，
    // 形如 `<hash>_assistant`；流式期间行自带 data-streaming，停流后移除）。
    // 用户行保留 data-time-hover-root + [class*="bubble"]，与旧判别式一致。
    function isFocusFlow(el) {
      return el !== null && typeof el.closest === 'function'
        && el.closest('[data-focus-flow]') !== null
    }

    function isFocusAssistantRow(el) {
      if (el === null || !el.classList || !isFocusFlow(el)) return false
      for (var i = 0; i < el.classList.length; i++) {
        if (el.classList[i].indexOf('assistant') !== -1) return true
      }
      return false
    }

    /** focus 视图的全部消息行（用户 + 助手，DOM 顺序）。只保留最外层助手
     *  容器（markdown 内部子元素也可能带含 assistant 的类名）。 */
    function focusMessageRows() {
      var flow = document.querySelector('[data-focus-flow]')
      if (flow === null) return []
      var out = []
      var all = flow.querySelectorAll('[data-time-hover-root], [class*="assistant"]')
      for (var i = 0; i < all.length; i++) {
        var el = all[i]
        if (el.hasAttribute('data-time-hover-root')) {
          if (!isAssistantRow(el)) out.push(el)
          continue
        }
        if (!isFocusAssistantRow(el)) continue
        var p = el.parentElement
        if (p !== null && p !== flow && isFocusAssistantRow(p)) continue
        out.push(el)
      }
      return out
    }

    function assistantRowOf(node) {
      var el = (node instanceof Element) ? node : (node !== null ? node.parentElement : null)
      while (el !== null && el !== document.body) {
        if (el.hasAttribute('data-chat-flow-kind')) {
          return el.getAttribute('data-chat-flow-kind') === 'assistant-step' ? el : null
        }
        if (el.hasAttribute('data-time-hover-root')) {
          return isAssistantRow(el) ? el : null
        }
        if (isFocusAssistantRow(el)) {
          // 冒到最外层 focus 助手容器（内部子元素可能也含 assistant 类名）。
          while (el.parentElement !== null && el.parentElement !== document.body
            && isFocusAssistantRow(el.parentElement)) {
            el = el.parentElement
          }
          return el
        }
        el = el.parentElement
      }
      return null
    }

    // 只接管宿主的可选文本正文；标题、按钮、PDF 和 iframe 不属于此接口。
    var DOCUMENT_TEXT = '[data-textpreview-plain], [data-document-markdown], [data-code-preview] pre'

    function documentSourceOf(node) {
      var el = node instanceof Element ? node : node && node.parentElement
      if (el && el.closest('button, input, textarea, [contenteditable="true"]')) return null
      var root = el && el.closest(DOCUMENT_TEXT)
      var preview = root && root.closest('[data-textpreview-url]')
      if (!preview) return null
      var url = preview.getAttribute('data-textpreview-url') || ''
      var match = /^dsh-resource:\/\/file\/session\/([^/]+)\/(.+)$/.exec(url)
      if (!match) return null
      try {
        var sessionId = decodeURIComponent(match[1])
        var path = match[2].split('/').map(decodeURIComponent).join('/')
        if (/[\u0000-\u001f\u007f]/.test(path) || /[?#]/.test(url)) return null
        return { root: root, sourceUrl: url, sourcePath: path, sessionId: sessionId }
      } catch (_) { return null }
    }

    function annotationRootOf(node) {
      var source = documentSourceOf(node)
      return source !== null ? source.root : assistantRowOf(node)
    }

    function quoteRects(range, saved) {
      var rects = Array.from(range.getClientRects())
      if (!saved.sourceUrl) return rects
      var clip = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight }
      var node = range.commonAncestorContainer
      var el = node instanceof Element ? node : node.parentElement
      for (; el && el !== document.body; el = el.parentElement) {
        var style = getComputedStyle(el)
        var box = el.getBoundingClientRect()
        if (/auto|scroll|hidden|clip/.test(style.overflowX)) {
          clip.left = Math.max(clip.left, box.left); clip.right = Math.min(clip.right, box.right)
        }
        if (/auto|scroll|hidden|clip/.test(style.overflowY)) {
          clip.top = Math.max(clip.top, box.top); clip.bottom = Math.min(clip.bottom, box.bottom)
        }
      }
      return rects.map(function (r) {
        var left = Math.max(r.left, clip.left), top = Math.max(r.top, clip.top)
        return new DOMRect(left, top, Math.max(0, Math.min(r.right, clip.right) - left), Math.max(0, Math.min(r.bottom, clip.bottom) - top))
      }).filter(function (r) { return r.width > 0 && r.height > 0 })
    }

    function quoteWithSource(q) {
      return q.sourcePath ? '[' + q.sourcePath + ']\n' + q.text : q.text
    }

    function assistantRows() {
      var modern = document.querySelectorAll('[data-chat-flow-kind="assistant-step"]')
      if (modern.length > 0) return Array.prototype.slice.call(modern)
      var focus = focusMessageRows().filter(isFocusAssistantRow)
      if (focus.length > 0) return focus
      return Array.prototype.slice.call(document.querySelectorAll('[data-time-hover-root]'))
        .filter(isAssistantRow)
    }

    /** 按 data-chat-anchor-key / focus 锚点 key 精确查行，避免把 reasoning 行的
     *  JSON key（含引号）拼进 CSS 选择器导致解析失败。 */
    function findAnchorByKey(key) {
      if (typeof key !== 'string' || key === '') return null
      var anchors = document.querySelectorAll('[data-chat-anchor-key], [data-focus-anchor-key]')
      for (var i = 0; i < anchors.length; i++) {
        if (anchors[i].getAttribute('data-chat-anchor-key') === key
          || anchors[i].getAttribute('data-focus-anchor-key') === key) return anchors[i]
      }
      return null
    }

    /** 全部消息行（用户 + 助手 + 其它节点）：新版走 data-chat-flow-kind，
     *  旧版回退 data-time-hover-root；focus-chat 视图单独按 DOM 顺序收集
     *  （会话视图 tab 切换时主视图会卸载，两种结构不同时存在）。
     *  用于气泡装饰、批注条目回溯。 */
    function allMessageRows() {
      var modern = document.querySelectorAll('[data-chat-flow-kind]')
      if (modern.length > 0) return Array.prototype.slice.call(modern)
      var focus = focusMessageRows()
      if (focus.length > 0) return focus
      return Array.prototype.slice.call(document.querySelectorAll('[data-time-hover-root]'))
    }

    /** 由字符偏移在元素内构造 Range（跨文本节点）。 */
    function rangeFromOffset(el, offset, length) {
      var nodes = []
      var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      var n
      while ((n = walker.nextNode()) !== null) nodes.push(n)
      var pos = 0
      for (var i = 0; i < nodes.length; i++) {
        var len = (nodes[i].nodeValue || '').length
        if (offset < pos + len) {
          var range = document.createRange()
          range.setStart(nodes[i], offset - pos)
          var remain = length
          var j = i
          var inner = offset - pos
          while (remain > 0) {
            var l = (nodes[j].nodeValue || '').length
            var take = Math.min(remain, l - inner)
            remain -= take
            if (remain === 0) { range.setEnd(nodes[j], inner + take); break }
            j++
            inner = 0
          }
          return range
        }
        pos += len
      }
      return null
    }

    function findRangeIn(el, quote) {
      var full = ''
      var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      var n
      while ((n = walker.nextNode()) !== null) full += n.nodeValue || ''
      var start = full.indexOf(quote)
      if (start === -1) return null
      return rangeFromOffset(el, start, quote.length)
    }

    /** 空白完全剥离匹配：返回 quote 在 full 中的所有原始偏移区间 [{start,end}]。
     *  解决选区文本跨块级元素（GenUI 表格单元格等）带出 \n、而 DOM textContent
     *  无此空白导致的匹配失败（此前会掉进宽松匹配命中旧轮次）。 */
    function allNormSpans(full, quote) {
      var nq = quote.replace(/\s+/g, '')
      if (nq === '') return []
      var nf = ''
      var map = []
      for (var i = 0; i < full.length; i++) {
        if (!/\s/.test(full[i])) { nf += full[i]; map.push(i) }
      }
      var out = []
      var idx = nf.indexOf(nq)
      while (idx !== -1) {
        out.push({ start: map[idx], end: map[idx + nq.length - 1] + 1 })
        idx = nf.indexOf(nq, idx + 1)
      }
      return out
    }

    function findNormSpan(full, quote) {
      var spans = allNormSpans(full, quote)
      return spans.length > 0 ? spans[0] : null
    }

    /** 批注芯片差异变体：选区文本里芯片是「Annotation N」（无冒号），而消息行
     *  渲染文本可能是「Annotation N：」（React 重渲染后冒号恢复）——匹配失败时
     *  用变体重试，抹平该差异。 */
    function quoteVariants(quote) {
      var out = [quote]
      var re = /Annotation[\s\u200b\u200c\u200d\u00ad]*(\d+)/gi
      var m
      while ((m = re.exec(quote)) !== null) {
        out.push(quote.slice(0, m.index) + 'Annotation ' + m[1] + '：' + quote.slice(m.index + m[0].length))
      }
      return out
    }

    function allPositionsOf(el, quote) {
      var full = el.textContent || ''
      var out = []
      var idx = full.indexOf(quote)
      while (idx !== -1) {
        out.push(idx)
        idx = full.indexOf(quote, idx + 1)
      }
      return out
    }

    function ctxScore(full, pos, len, ctx) {
      if (ctx === null) return 0
      var before = full.slice(Math.max(0, pos - 24), pos)
      var after = full.slice(pos + len, pos + len + 24)
      var s = 0
      for (var i = 0; i < Math.min(before.length, ctx.before.length); i++) {
        if (before[i] === ctx.before[i]) s++
      }
      for (var j = 0; j < Math.min(after.length, ctx.after.length); j++) {
        if (after[j] === ctx.after[j]) s++
      }
      return s
    }

    /** 由 Range 起点算出它在元素文本内的绝对字符偏移（真实位置）。 */
    function offsetOfRangeInRow(row, range) {
      try {
        var walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
        var n
        var pos = 0
        while ((n = walker.nextNode()) !== null) {
          var len = (n.nodeValue || '').length
          if (n === range.startContainer) return pos + range.startOffset
          pos += len
        }
      } catch (_) { /* fallthrough */ }
      return -1
    }

    /** 宽松定位：token 式匹配，双向容忍空白差异。 */
    function findRangeFlexible(el, quote) {
      var qNorm = quote.replace(/\s+/g, ' ').trim()
      if (qNorm === '') return null
      var tokens = qNorm.split(' ').filter(function (t) { return t !== '' })
      if (tokens.length === 0) return null
      var nodes = []
      var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      var n
      while ((n = walker.nextNode()) !== null) nodes.push(n)
      var stream = []
      for (var i = 0; i < nodes.length; i++) {
        var text = nodes[i].nodeValue || ''
        for (var k = 0; k < text.length; k++) stream.push({ node: nodes[i], offset: k, ch: text[k] })
      }
      var t = 0
      var ti = 0
      var startNode = null
      var startOff = 0
      var endNode = null
      var endOff = -1
      var seenGap = false
      for (var s = 0; s < stream.length && t < tokens.length; s++) {
        var ch = stream[s].ch
        var isWs = /\s/.test(ch)
        if (isWs) {
          if (ti === 0) seenGap = true
          continue
        }
        if (ti === 0) {
          if (t > 0 && !seenGap) seenGap = true
          if (ch === tokens[t][0]) {
            if (t === 0) { startNode = stream[s].node; startOff = stream[s].offset }
            ti = 1
          } else {
            seenGap = true
            continue
          }
          if (tokens[t].length === 1) {
            endNode = stream[s].node
            endOff = stream[s].offset
            t++
            ti = 0
            seenGap = false
          }
          continue
        }
        if (ch === tokens[t][ti]) {
          ti++
          if (ti === tokens[t].length) {
            endNode = stream[s].node
            endOff = stream[s].offset
            t++
            ti = 0
            seenGap = false
          }
        } else {
          ti = 0
          if (ch === tokens[t][0]) {
            if (t === 0) { startNode = stream[s].node; startOff = stream[s].offset }
            ti = 1
            if (tokens[t].length === 1) {
              endNode = stream[s].node
              endOff = stream[s].offset
              t++
              ti = 0
              seenGap = false
            }
          }
        }
      }
      if (t === tokens.length && startNode !== null) {
        var range = document.createRange()
        range.setStart(startNode, startOff)
        range.setEnd(endNode, endOff + 1)
        return range
      }
      return null
    }

    /** 定位批注的 Range：消息 seq 锚定优先，空白不敏感重搜兜底。 */
    function locateQuote(quote, saved) {
      if (saved && saved.sourceUrl) {
        var bodies = document.querySelectorAll(DOCUMENT_TEXT)
        for (var d = 0; d < bodies.length; d++) {
          var source = documentSourceOf(bodies[d])
          if (source === null || source.sourceUrl !== saved.sourceUrl || bodies[d].getClientRects().length === 0) continue
          if (saved.range && bodies[d].contains(saved.range.commonAncestorContainer)
            && saved.range.toString().trim() === quote) return saved.range
          if (saved.textOffset >= 0) {
            var exact = rangeFromOffset(bodies[d], saved.textOffset, quote.length)
            if (exact !== null && exact.toString() === quote) return exact
          }
          // 文件变化后只接受唯一匹配，避免标记重复代码中的另一处。
          var text = bodies[d].textContent || ''
          var at = text.indexOf(quote)
          if (at >= 0 && text.indexOf(quote, at + 1) === -1) return rangeFromOffset(bodies[d], at, quote.length)
        }
        return null
      }
      if (saved !== undefined && saved !== null && saved.range && saved.range.startContainer) {
        try {
          if (saved.range.startContainer.isConnected && saved.range.endContainer.isConnected) {
            var t = saved.range.toString()
            if (t.replace(/\s+/g, '') === quote.replace(/\s+/g, '')) {
              return saved.range
            }
          }
        } catch (_) { /* range 已失效 */ }
      }
      var rows = assistantRows()
      if (saved !== undefined && saved !== null && saved.seqKey !== '') {
        try {
          var item = findAnchorByKey(saved.seqKey)
          if (item !== null) {
            var itText = item.textContent || ''
            if (saved.textOffset >= 0) {
              var sp0 = findNormSpan(itText, quote)
              if (sp0 !== null && Math.abs(sp0.start - saved.textOffset) <= 2) {
                var itRange = rangeFromOffset(item, sp0.start, sp0.end - sp0.start)
                if (itRange !== null) return itRange
              }
            }
            if (saved.ctxBefore !== '') {
              var itIdx = itText.indexOf(saved.ctxBefore)
              if (itIdx !== -1) {
                var itNear = itIdx + saved.ctxBefore.length
                var sp1 = findNormSpan(itText.slice(itNear), quote)
                if (sp1 !== null) {
                  var itRange2 = rangeFromOffset(item, itNear + sp1.start, sp1.end - sp1.start)
                  if (itRange2 !== null) return itRange2
                }
              }
            }
            // 锚点消息内的全量扫描（空白不敏感 + 上下文评分）。
            var spansIt = allNormSpans(itText, quote)
            var bestIt = null
            var bestItScore = -1
            for (var pp2 = 0; pp2 < spansIt.length; pp2++) {
              var rngIt = rangeFromOffset(item, spansIt[pp2].start, spansIt[pp2].end - spansIt[pp2].start)
              if (rngIt === null) continue
              var scIt = ctxScore(itText, spansIt[pp2].start, spansIt[pp2].end - spansIt[pp2].start,
                { before: saved.ctxBefore || '', after: saved.ctxAfter || '' })
              if (scIt > bestItScore) { bestItScore = scIt; bestIt = rngIt }
            }
            if (bestIt !== null && (saved.ctxBefore === '' || bestItScore > 0)) return bestIt
            // 锚点消息还在但原文匹配不上：先试批注芯片差异变体（「Annotation N」
            // vs「Annotation N：」）在**同一条消息内**宽松重定位——绝不跨消息
            // 模糊搜索（那是「跳到旧轮次」的根源，v1.3.6 纪律）。
            var variants = quoteVariants(quote)
            for (var vi = 0; vi < variants.length; vi++) {
              var vsp = allNormSpans(itText, variants[vi])
              for (var vj = 0; vj < vsp.length; vj++) {
                var vrng = rangeFromOffset(item, vsp[vj].start, vsp[vj].end - vsp[vj].start)
                if (vrng !== null) return vrng
              }
              var vflex = findRangeFlexible(item, variants[vi])
              if (vflex !== null) return vflex
            }
            // 同消息内确实定位不到 → 放弃（脚标隐藏）。
            return null
          }
        } catch (_) { return null }
      }
      if (saved !== undefined && saved !== null && saved.rowHead !== '') {
        for (var r = 0; r < rows.length; r++) {
          var rowText = rows[r].textContent || ''
          if (rowText.slice(0, 24) !== saved.rowHead) continue
          if (saved.textOffset >= 0) {
            var spR = findNormSpan(rowText, quote)
            if (spR !== null && Math.abs(spR.start - saved.textOffset) <= 2) {
              var range = rangeFromOffset(rows[r], spR.start, spR.end - spR.start)
              if (range !== null) return range
            }
          }
          if (saved.ctxBefore !== '') {
            var bIdx = rowText.indexOf(saved.ctxBefore)
            if (bIdx !== -1) {
              var near = bIdx + saved.ctxBefore.length
              var spR2 = findNormSpan(rowText.slice(near), quote)
              if (spR2 !== null) {
                var range2 = rangeFromOffset(rows[r], near + spR2.start, spR2.end - spR2.start)
                if (range2 !== null) return range2
              }
            }
          }
          var spans = allNormSpans(rowText, quote)
          var bestRow = null
          var bestRowScore = -1
          for (var pp = 0; pp < spans.length; pp++) {
            var rng = rangeFromOffset(rows[r], spans[pp].start, spans[pp].end - spans[pp].start)
            if (rng === null) continue
            var sc = ctxScore(rowText, spans[pp].start, spans[pp].end - spans[pp].start,
              saved !== undefined && saved !== null
                ? { before: saved.ctxBefore || '', after: saved.ctxAfter || '' }
                : null)
            if (sc > bestRowScore) { bestRowScore = sc; bestRow = rng }
          }
          if (bestRow !== null) return bestRow
        }
      }
      var ctx = saved !== undefined && saved !== null
        ? { before: saved.ctxBefore || '', after: saved.ctxAfter || '' }
        : null
      var best = null
      var bestScore = -1
      for (var i = 0; i < rows.length; i++) {
        var full = rows[i].textContent || ''
        var spans = allNormSpans(full, quote)
        for (var p = 0; p < spans.length; p++) {
          var range = rangeFromOffset(rows[i], spans[p].start, spans[p].end - spans[p].start)
          if (range === null) continue
          var score = ctxScore(full, spans[p].start, spans[p].end - spans[p].start, ctx)
          if (score > bestScore) { bestScore = score; best = range }
        }
      }
      if (best !== null && (ctx === null || bestScore > 0)) return best
      var flow = document.querySelector('[data-chat-flow]')
      if (flow === null) flow = document.querySelector('[data-focus-flow]')
      if (flow !== null) {
        var full2 = flow.textContent || ''
        var positions2 = allPositionsOf(flow, quote)
        var best2 = null
        var bestScore2 = -1
        for (var q2 = 0; q2 < positions2.length; q2++) {
          var range2 = rangeFromOffset(flow, positions2[q2], quote.length)
          if (range2 === null) continue
          var score2 = ctxScore(full2, positions2[q2], quote.length, ctx)
          if (score2 > bestScore2) { bestScore2 = score2; best2 = range2 }
        }
        if (best2 !== null && (ctx === null || bestScore2 > 0)) return best2
      }
      return null
    }

    function truncate(s, n) {
      return s.length > n ? s.slice(0, n) + '…' : s
    }

    function placeAbove(rect, height) {
      var w = 400
      var left = rect.left + rect.width / 2 - w / 2
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8))
      // 下方优先：原生选中菜单（移动端长按菜单、桌面 Copy/Search 浮层）锚定在选区
      // 上沿附近，且原生 UI 恒绘制在页面内容之上（z-index 无效），工具条放上方必被
      // 遮挡；因此下方放得下就放下方，放不下才回上方。
      var belowTop = rect.bottom + 8
      var belowFits = belowTop + height <= window.innerHeight - 8
      var top
      if (belowFits) {
        top = belowTop
      } else {
        top = rect.top - height - 8
        if (top < 8) top = Math.min(rect.bottom + 8, window.innerHeight - height - 8)
      }
      return { left: Math.round(left), top: Math.round(Math.max(8, top)) }
    }

    function svg(paths, viewBox) {
      var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      s.setAttribute('viewBox', viewBox)
      s.setAttribute('fill', 'none')
      s.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
      for (var i = 0; i < paths.length; i++) {
        var p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
        p.setAttribute('d', paths[i])
        p.setAttribute('fill', 'currentColor')
        s.appendChild(p)
      }
      return s
    }
    function svgStroke(paths, viewBox) {
      var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      s.setAttribute('viewBox', viewBox)
      s.setAttribute('fill', 'none')
      s.setAttribute('stroke', 'currentColor')
      s.setAttribute('stroke-width', '1.4')
      s.setAttribute('stroke-linecap', 'round')
      s.setAttribute('stroke-linejoin', 'round')
      s.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
      for (var i = 0; i < paths.length; i++) {
        var p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
        p.setAttribute('d', paths[i])
        s.appendChild(p)
      }
      return s
    }
    var ICONS = {
      plus: function () {
        return svg(['M8.64453 1.5V7.34961H14.5V8.65039H8.64453V14.5H7.34473V8.65039H1.5V7.34961H7.34473V1.5H8.64453Z'], '0 0 16 16')
      },
      check: function () {
        return svg([
          'M15.0498 3.92579L8.49512 12.3818C8.25774 12.6881 8.04517 12.9645 7.84668 13.1689C7.63957 13.3823 7.38732 13.5841 7.04492 13.6719C6.86373 13.7183 6.6757 13.7346 6.48926 13.7197C6.13666 13.6915 5.8528 13.5355 5.6123 13.3604C5.38201 13.1926 5.12573 12.9567 4.83984 12.6953L1.03125 9.21289L1.96875 8.1875L5.77734 11.6699C6.08684 11.9529 6.27773 12.1249 6.43066 12.2363C6.50183 12.2882 6.54699 12.3135 6.57324 12.3252C6.58525 12.3305 6.59269 12.3322 6.5957 12.333C6.59802 12.3336 6.59961 12.334 6.59961 12.334C6.63317 12.3367 6.66758 12.3335 6.7002 12.3252C6.7002 12.3252 6.70211 12.3251 6.7041 12.3242C6.70698 12.3229 6.71348 12.319 6.72461 12.3115C6.74849 12.2956 6.78843 12.2642 6.84961 12.2012C6.98138 12.0654 7.13957 11.8628 7.39648 11.5313L13.9502 3.07422L15.0498 3.92579Z',
        ], '0 0 16 16')
      },
      close: function () {
        return svg([
          'M14.1168 13.197L13.197 14.1167L1.8833 2.80303L2.80309 1.88324L14.1168 13.197Z',
          'M13.197 1.88326L14.1168 2.80305L2.80309 14.1168L1.8833 13.197L13.197 1.88326Z',
        ], '0 0 16 16')
      },
      send: function () {
        return svg([
          'M8.3125 0.981587C8.66767 1.0545 8.97902 1.20558 9.2627 1.43374C9.48724 1.61438 9.73029 1.85933 9.97949 2.10854L14.707 6.83608L13.293 8.25014L9 3.95717V15.0431H7V3.95717L2.70703 8.25014L1.29297 6.83608L6.02051 2.10854C6.26971 1.85933 6.51277 1.61438 6.7373 1.43374C6.97662 1.24126 7.28445 1.04542 7.6875 0.981587C7.8973 0.94841 8.1031 0.956564 8.3125 0.981587Z',
        ], '0 0 16 16')
      },
      trash: function () {
        return svg([
          'M14.4782 4.84067L14.2138 10.1152C14.1102 12.1872 14.067 13.0115 13.3866 13.9607C13.1044 14.3546 12.7498 14.6912 12.3424 14.9535C11.8239 15.2872 11.2415 15.4316 10.5585 15.4998C9.88727 15.5668 9.04946 15.5656 7.99998 15.5656C6.95051 15.5656 6.1127 15.5668 5.44142 15.4998C4.75851 15.4316 4.17602 15.2872 3.65753 14.9535C3.25012 14.6912 2.89559 14.3546 2.61332 13.9607C1.93296 13.0115 1.88979 12.1872 1.78619 10.1152L1.52179 4.84067L2.89006 4.77277L3.15343 10.0463C3.26221 12.2218 3.32452 12.6015 3.72646 13.1624C3.90825 13.4161 4.13686 13.6334 4.39927 13.8023C4.66204 13.9714 5.00263 14.0792 5.57825 14.1367C6.16562 14.1953 6.92298 14.1963 7.99998 14.1963C9.07699 14.1963 9.83434 14.1953 10.4217 14.1367C10.9973 14.0792 11.3379 13.9714 11.6007 13.8023C11.8631 13.6334 12.0917 13.4161 12.2735 13.1624C12.6755 12.6015 12.7378 12.2218 12.8465 10.0463L13.1099 4.77277L14.4782 4.84067ZM5.43011 6.22849H6.7994V11.3909H5.43011V6.22849ZM9.20056 6.22849H10.5699V11.3909H9.20056V6.22849ZM8.53597 0.434431C9.17976 0.434431 9.6522 0.426926 10.0966 0.571258C10.2357 0.616451 10.3717 0.672554 10.502 0.738948C10.9182 0.951107 11.2464 1.29099 11.7015 1.74612L12.4978 2.54136H15.3742V3.91169H0.625732V2.54136H3.50218L4.29845 1.74612C4.75358 1.29099 5.08174 0.951107 5.49801 0.738948C5.62831 0.672554 5.76425 0.616451 5.90334 0.571258C6.34776 0.426926 6.82021 0.434431 7.46399 0.434431H8.53597ZM7.46399 1.80476C6.73208 1.80476 6.51641 1.81187 6.32617 1.87369C6.25545 1.89667 6.18668 1.92533 6.12041 1.95907C5.96398 2.03878 5.82348 2.16253 5.44142 2.54136H10.5585C10.1765 2.16253 10.036 2.03878 9.87955 1.95907C9.81329 1.92533 9.74452 1.89667 9.6738 1.87369C9.48356 1.81187 9.26789 1.80476 8.53597 1.80476H7.46399Z',
        ], '0 0 16 16')
      },
      mic: function () {
        return svgStroke([
          'M8 1.6a2.2 2.2 0 0 0-2.2 2.2v2.8a2.2 2.2 0 0 0 4.4 0V3.8A2.2 2.2 0 0 0 8 1.6Z',
          'M3.9 7.4a4.1 4.1 0 0 0 8.2 0',
          'M8 11.5v2.6',
          'M5.8 14.1h4.4',
        ], '0 0 16 16')
      },
      settings: function () {
        return svgStroke([
          'M2.2 4H6.4', 'M9.6 4h4.2', 'M8 2.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8Z',
          'M2.2 8h7.4', 'M12.8 8h1', 'M11.2 6.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8Z',
          'M2.2 12h2', 'M7.4 12h6.4', 'M5.8 10.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8Z',
        ], '0 0 16 16')
      },
    }

    var PENDING_STORAGE_PREFIX = 'dsh.annotation.pending.v1.'

    /** 模式语义：问 / 肯定 / 补 / 改；对、好、定只是同一个肯定模式的显示叫法。 */
    function isAffirmModeKey(key) {
      return key === 'ok' || key === 'yes' || key === 'affirm'
    }
    function normalizeModeKey(key) {
      if (key === 'supplement' || key === 'change') return key
      return key === 'ask' ? 'ask' : (isAffirmModeKey(key) ? 'affirm' : 'ask')
    }
    /** 肯定模式在批注块里的标记：对 → yes；好/定 → ok。 */
    function affirmMarkerKey(affirmMode) {
      return affirmMode === 'yes' ? 'yes' : 'ok'
    }

    function pendingStorageKey(sessionId) {
      return PENDING_STORAGE_PREFIX + encodeURIComponent(String(sessionId))
    }

    /** Temporary diagnostic for the pending-annotation send path; remove after verification. */
    function logPendingDebug(stage, quotes) {
      console.log('[annotation-debug] ' + stage, {
        at: new Date().toISOString(),
        count: quotes.length,
        quotes: quotes.map(function (q) {
          return {
            id: q.id || '',
            seqKey: q.seqKey || '',
            mode: normalizeModeKey(q.mode),
            text: (q.text || '').slice(0, 24),
          }
        }),
      })
    }

    function parsePendingQuotes(raw) {
      if (typeof raw !== 'string' || raw === '') return []
      try {
        var value = JSON.parse(raw)
        if (!Array.isArray(value)) return []
        return value.filter(function (q) {
          return q !== null && typeof q === 'object'
            && typeof q.id === 'string' && typeof q.text === 'string' && q.text !== ''
        }).map(function (q) {
          return {
            id: q.id,
            text: q.text,
            note: typeof q.note === 'string' ? q.note : '',
            ...(typeof q.sourceUrl === 'string' && typeof q.sourcePath === 'string'
              ? { sourceUrl: q.sourceUrl, sourcePath: q.sourcePath } : {}),
            range: null,
            seqKey: typeof q.seqKey === 'string' ? q.seqKey : '',
            rowHead: typeof q.rowHead === 'string' ? q.rowHead : '',
            textOffset: Number.isFinite(q.textOffset) ? q.textOffset : -1,
            ctxBefore: typeof q.ctxBefore === 'string' ? q.ctxBefore : '',
            ctxAfter: typeof q.ctxAfter === 'string' ? q.ctxAfter : '',
            context: (q.context !== null && typeof q.context === 'object'
              && typeof q.context.block === 'string') ? q.context : null,
            mode: normalizeModeKey(q.mode),
          }
        })
      } catch (_) {
        return []
      }
    }

    function stringifyPendingQuotes(quotes) {
      return JSON.stringify(quotes.map(function (q) {
        return {
          id: q.id,
          text: q.text,
          note: q.note || '',
          ...(q.sourceUrl ? { sourceUrl: q.sourceUrl, sourcePath: q.sourcePath } : {}),
          seqKey: q.seqKey || '',
          rowHead: q.rowHead || '',
          textOffset: Number.isFinite(q.textOffset) ? q.textOffset : -1,
          ctxBefore: q.ctxBefore || '',
          ctxAfter: q.ctxAfter || '',
          context: q.context || null,
          mode: normalizeModeKey(q.mode),
        }
      }))
    }

    // ============================== 本地设置 ==============================
    var SETTINGS_STORAGE_KEY = 'dsh.annotation.settings.v1'
    var DEFAULT_SETTINGS = {
      autoOpen: true,
      autoVoice: true,
      outsideClicks: 2,
      selectionBehavior: 'count',
      affirmMode: 'ok',
      defaultMode: 'ask',
      replyOrganization: 'auto',
    }
    function readSettings() {
      var out = {
        autoOpen: DEFAULT_SETTINGS.autoOpen,
        autoVoice: DEFAULT_SETTINGS.autoVoice,
        outsideClicks: DEFAULT_SETTINGS.outsideClicks,
        selectionBehavior: DEFAULT_SETTINGS.selectionBehavior,
        affirmMode: DEFAULT_SETTINGS.affirmMode,
        defaultMode: DEFAULT_SETTINGS.defaultMode,
        replyOrganization: DEFAULT_SETTINGS.replyOrganization,
      }
      try {
        var raw = localStorage.getItem(SETTINGS_STORAGE_KEY)
        if (typeof raw === 'string' && raw !== '') {
          var parsed = JSON.parse(raw)
          if (parsed !== null && typeof parsed === 'object') {
            if (typeof parsed.autoOpen === 'boolean') out.autoOpen = parsed.autoOpen
            if (typeof parsed.autoVoice === 'boolean') out.autoVoice = parsed.autoVoice
            if (parsed.outsideClicks === 1 || parsed.outsideClicks === 2) out.outsideClicks = parsed.outsideClicks
            if (parsed.selectionBehavior === 'count' || parsed.selectionBehavior === 'switch') {
              out.selectionBehavior = parsed.selectionBehavior
            }
            if (parsed.affirmMode === 'ok' || parsed.affirmMode === 'yes' || parsed.affirmMode === 'ding') {
              out.affirmMode = parsed.affirmMode
            } else if (parsed.defaultMode === 'yes') {
              // 旧版「对」默认迁移成肯定模式标签「对」，避免显示突然变成「好」。
              out.affirmMode = 'yes'
            }
            if (parsed.defaultMode === 'ask' || parsed.defaultMode === 'supplement' || parsed.defaultMode === 'change') {
              out.defaultMode = parsed.defaultMode
            } else if (isAffirmModeKey(parsed.defaultMode)) {
              out.defaultMode = 'affirm'
            }
            if (parsed.replyOrganization === 'auto' || parsed.replyOrganization === 'per' || parsed.replyOrganization === 'overall') {
              out.replyOrganization = parsed.replyOrganization
            }
          }
        }
      } catch (_) { /* 存储不可用或数据损坏时用默认值 */ }
      return out
    }
    function writeSettings(settings) {
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({
          autoOpen: settings.autoOpen === true,
          autoVoice: settings.autoVoice === true,
          outsideClicks: settings.outsideClicks === 1 ? 1 : 2,
          selectionBehavior: settings.selectionBehavior === 'switch' ? 'switch' : 'count',
          affirmMode: settings.affirmMode === 'yes' || settings.affirmMode === 'ding' ? settings.affirmMode : 'ok',
          defaultMode: normalizeModeKey(settings.defaultMode),
          replyOrganization: settings.replyOrganization === 'per' || settings.replyOrganization === 'overall'
            ? settings.replyOrganization : 'auto',
        }))
      } catch (_) { /* 忽略持久化失败 */ }
    }

    // ============================== 浏览器语音录制 ==============================
    // 采音、重采样与编码参照 DSH 官方语音输入插件
    // `@deepseek-ai/dsh-experimental-client-ui-voice-input`（MIT）的 audio.ts，
    // 以及社区插件 dsh-quote-annotate-pro 的改写。宿主 speech Remote 只接收
    // 16kHz 单声道 PCM16 WAV，因此这里在浏览器内完成采集与重采样。
    var VOICE_FALLBACK_LIMITS = { maxDurationSeconds: 120, maxAudioBytes: 4 * 1024 * 1024 }
    class VoiceRecordingError extends Error {
      constructor(kind) { super(kind); this.kind = kind; this.name = 'VoiceRecordingError' }
    }
    function encodeVoiceWave(samples) {
      var bytes = new Uint8Array(44 + samples.length * 2)
      var view = new DataView(bytes.buffer)
      function text(at, value) {
        for (var i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i)
      }
      text(0, 'RIFF')
      view.setUint32(4, bytes.length - 8, true)
      text(8, 'WAVE')
      text(12, 'fmt ')
      view.setUint32(16, 16, true)
      view.setUint16(20, 1, true)
      view.setUint16(22, 1, true)
      view.setUint32(24, 16000, true)
      view.setUint32(28, 32000, true)
      view.setUint16(32, 2, true)
      view.setUint16(34, 16, true)
      text(36, 'data')
      view.setUint32(40, samples.length * 2, true)
      for (var s = 0; s < samples.length; s++) {
        var value = Math.max(-1, Math.min(1, samples[s]))
        view.setInt16(44 + s * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true)
      }
      return bytes
    }
    function voiceBase64(bytes) {
      var text = ''
      for (var i = 0; i < bytes.length; i += 8192) {
        text += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192))
      }
      return btoa(text)
    }
    function offlineAudioContext(size) {
      var Ctor = typeof OfflineAudioContext !== 'undefined' ? OfflineAudioContext
        : (typeof webkitOfflineAudioContext !== 'undefined' ? webkitOfflineAudioContext : null)
      if (Ctor === null) throw new VoiceRecordingError('unavailable')
      return new Ctor(1, size, 16000)
    }
    class VoiceRecorder {
      constructor() {
        this.stream = null
        this.recorder = null
        this.chunks = []
        this.disposed = false
        this.onInterrupt = null
      }
      async start(onInterrupt) {
        if (typeof navigator === 'undefined' || !navigator.mediaDevices
          || typeof navigator.mediaDevices.getUserMedia !== 'function') throw new VoiceRecordingError('unavailable')
        if (typeof MediaRecorder === 'undefined') throw new VoiceRecordingError('unavailable')
        this.onInterrupt = onInterrupt || null
        var stream
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true }, video: false,
          })
        } catch (error) {
          if (error && (error.name === 'NotAllowedError' || error.name === 'SecurityError')) throw new VoiceRecordingError('permission')
          if (error && (error.name === 'NotFoundError' || error.name === 'OverconstrainedError')) throw new VoiceRecordingError('deviceMissing')
          throw new VoiceRecordingError('unavailable')
        }
        if (this.disposed) {
          try { stream.getTracks().forEach(function (track) { track.stop() }) } catch (_) { /* ignore */ }
          throw new VoiceRecordingError('cancelled')
        }
        this.stream = stream
        try { this.recorder = new MediaRecorder(stream) }
        catch (_) { await this.dispose(); throw new VoiceRecordingError('unavailable') }
        var self = this
        this.recorder.ondataavailable = function (event) {
          if (!self.disposed && event.data && event.data.size > 0) self.chunks.push(event.data)
        }
        this.recorder.onerror = function () {
          if (self.disposed) return
          var cb = self.onInterrupt
          self.dispose().catch(function () { /* ignore */ })
          try { if (cb) cb(new VoiceRecordingError('interrupted')) } catch (_) { /* ignore */ }
        }
        try { this.recorder.start() }
        catch (_) { await this.dispose(); throw new VoiceRecordingError('unavailable') }
      }
      async stop(maxDurationSeconds) {
        var recorder = this.recorder
        var maxSeconds = Number.isFinite(maxDurationSeconds) && maxDurationSeconds > 0
          ? maxDurationSeconds : VOICE_FALLBACK_LIMITS.maxDurationSeconds
        if (!recorder || recorder.state !== 'recording') {
          await this.dispose()
          throw new VoiceRecordingError('empty')
        }
        try {
          await new Promise(function (resolve, reject) {
            recorder.onstop = function () { resolve() }
            recorder.onerror = function () { reject(new VoiceRecordingError('empty')) }
            try { recorder.stop() } catch (_) { reject(new VoiceRecordingError('empty')) }
          })
          try {
            this.stream.getTracks().forEach(function (track) { track.stop() })
          } catch (_) { /* ignore */ }
          var blob = new Blob(this.chunks, { type: recorder.mimeType || 'audio/webm' })
          if (blob.size === 0) throw new VoiceRecordingError('empty')
          var decoded
          try {
            decoded = await offlineAudioContext(1).decodeAudioData(await blob.arrayBuffer())
          } catch (_) { throw new VoiceRecordingError('unavailable') }
          var frames = Math.max(1, Math.floor(Math.min(decoded.duration, maxSeconds) * 16000))
          var offline = offlineAudioContext(frames)
          var source = offline.createBufferSource()
          source.buffer = decoded
          source.connect(offline.destination)
          source.start()
          var resampled = await offline.startRendering()
          return encodeVoiceWave(resampled.getChannelData(0))
        } finally {
          await this.dispose()
        }
      }
      async dispose() {
        if (this.disposed) return
        this.disposed = true
        try { if (this.recorder && this.recorder.state === 'recording') this.recorder.stop() } catch (_) { /* ignore */ }
        try { if (this.stream) this.stream.getTracks().forEach(function (track) { track.stop() }) } catch (_) { /* ignore */ }
        this.stream = null
        this.recorder = null
        this.chunks = []
      }
    }

    // ============================== 插件主体 ==============================
    function apply(ctx) {
      var sessions = ctx.sessions
      // 本地偏好：选中即批注 / 批注框自动语音。缺失或损坏时使用模块默认值。
      var settings = readSettings()

      // ---------- 当前会话 id 的跨版本解析（覆盖 DSH 0.1.1 ~ 0.2.0-rc.2）----------
      // 优先级（自上而下，命中即返回）：
      // ① uiSession 服务的 `adapter.current`（HostObservable<binding>，binding.key =
      //    sessionId）—— 0.1.7 起的公开选中态：selection 收进 ClientSessions 私有
      //    selection，list 快照不再带 current。已对照 0.1.7-rc.2 与 0.2.0-rc.2 内核
      //    源码核实（packages/client/ui-session/src/client/index.ts:312 起暴露）。
      // ② `localStorage['dsh.sessions.current'].sessionId` —— 内核 workspace 服务
      //    持久化的选择态（`createSnapshotStore({}, { persist: { name: ... } })`，
      //    写入形状 `{ sessionId }`，会话归档时由内核 clearArchivedCurrent 自行清理）。
      //    0.1.6-alpha.2 ~ 0.1.6 上这是唯一真实可用的路径（#68 的考证）。
      // ③ list 快照上的 `current` —— 0.1.6-alpha.2 之前的宿主，该字段是精确选中值。
      // ④ list 行上的 `retainedBy.mainView > 0` —— 公开成员，兜底「尚未落盘 / 存储
      //    被清」的场景。它是「主视图 retain 的会话」而非选中值：内核自己也只在
      //    id 未知时才用它猜，故排在精确值之后。
      // （曾挂在 sessions 服务上的 `currentProvideInfo` 只存在于旧源码线
      // packages/client/runtime，上游现契约已无此成员，不再尝试。）
      var uiSessionService = null

      /** ui-session 服务（惰性探测：apply 时机早于它注册时下次再取）。 */
      function uiSessionFace() {
        if (uiSessionService === null) {
          try { uiSessionService = ctx.get('uiSession') || null } catch (_) { uiSessionService = null }
        }
        return uiSessionService
      }

      /** ① 命中时返回可订阅的选中态源（HostObservable），否则 null。 */
      function currentSessionSource() {
        try {
          var face = uiSessionFace()
          var adapter = face !== null ? face.adapter : undefined
          var source = adapter !== undefined && adapter !== null ? adapter.current : undefined
          if (source !== undefined && source !== null
            && typeof source.getSnapshot === 'function' && typeof source.subscribe === 'function') return source
        } catch (_) { /* 旧版内核：无 uiSession */ }
        return null
      }

      function readCurrentSessionId() {
        try {
          var source = currentSessionSource()
          if (source !== null) {
            var binding = source.getSnapshot()
            if (binding !== undefined && binding !== null && binding.key !== undefined) return binding.key
          }
        } catch (_) { /* 落到下一级 */ }
        try {
          if (typeof localStorage !== 'undefined') {
            var raw = localStorage.getItem('dsh.sessions.current')
            if (raw !== null) {
              var parsed = JSON.parse(raw)
              if (parsed !== null && typeof parsed === 'object'
                && typeof parsed.sessionId === 'string' && parsed.sessionId !== '') return parsed.sessionId
            }
          }
        } catch (_) { /* 落到下一级 */ }
        try {
          var snap = sessions.list.getSnapshot()
          if (snap !== undefined && snap !== null) {
            if (typeof snap.current === 'string' && snap.current !== '') return snap.current
            var byId = snap.byId
            if (byId !== undefined && byId !== null && typeof byId === 'object') {
              var ids = Array.isArray(snap.ids) ? snap.ids : Object.keys(byId)
              for (var i = 0; i < ids.length; i++) {
                var retained = byId[ids[i]] !== undefined && byId[ids[i]] !== null
                  ? byId[ids[i]].retainedBy : null
                if (retained !== null && typeof retained === 'object'
                  && typeof retained.mainView === 'number' && retained.mainView > 0) return ids[i]
              }
            }
          }
        } catch (_) { /* 落到下一级 */ }
        return undefined
      }

      var host = document.createElement('div')
      host.setAttribute('data-annotation-for-dsh', '')
      document.body.appendChild(host)
      var overlay = document.createElement('div')
      overlay.setAttribute('data-annotation-overlay', '')
      overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:20;'
      document.body.appendChild(overlay)

      // 编号单独成层：overlay 是 z-index 20 的 stacking context，编号挂在里面
      // 只能跟着它走——既会被宿主里层级更高的内容压住，也会被输入框/头部的
      // 裁剪一起切掉（表现为「滚到输入框上就不显示」）。分层之后编号有自己
      // 统一的层级（35，仍低于胶囊/菜单层），不随宿主文档结构变化，也不再
      // 参与标记层的裁剪。
      var numLayer = document.createElement('div')
      numLayer.setAttribute('data-annotation-num-layer', '')
      numLayer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:35;'
      document.body.appendChild(numLayer)

      var ui = {
        mode: 'closed',      // closed | actions | editing | composing
        editingId: null,     // 非空 = 正在编辑该 id 的已有批注（点角标进入）
        quote: '',
        quotes: [],          // [{ id, text, note, range, seqKey, rowHead, textOffset, ctxBefore, ctxAfter }]
        noteDraft: '',
        pos: { left: 0, top: 0 },
        error: null,
        busy: false,
        lastKey: '',
        pendingAnchor: null,
        el: null,
        autoOpened: false,   // 由选区自动打开的编辑框（未交互时右键/点击别处/复制键可取消）
        interacted: false,   // 用户是否已点进编辑框/输入过内容
        settingsOpen: false, // 编辑框底部的设置区是否展开
        outsideCount: 0,     // 本次编辑框已经发生的框外左键动作次数（用于“两下关闭”）
        pendingNextSelection: null, // 框外动作中选中的下一段文字（Range，达到次数后用来开下一条）
        taSelection: null,   // 批注文本框上次的光标/选区（点麦克风失焦后仍按它插入）
        noteTyped: false,    // 本次文本框里有没有用户自己打字/快捷补全的内容
        noteVoiceOnly: false, // 当前内容全部来自语音识别（点模式完成时可丢弃）
        modeDraft: 'ask',    // 当前编辑批注的模式：ask | affirm
        refs: null,          // 当前编辑框内的 DOM 引用（文本域/麦克风/状态行）
      }

      // 语音输入状态（单实例；编辑框关闭或切会话时会取消并释放麦克风）
      var voice = {
        phase: 'idle',       // idle | requesting | recording | transcribing
        error: '',
        info: '',
        elapsed: 0,
        token: 0,
        recording: null,
        abort: null,
        timer: null,
        startedAt: 0,
        limits: { maxDurationSeconds: VOICE_FALLBACK_LIMITS.maxDurationSeconds, maxAudioBytes: VOICE_FALLBACK_LIMITS.maxAudioBytes },
        selection: null,
        saveAfterTranscribe: false,
        previewAfterTranscribe: false,
      }

      function readPendingQuotes(sessionId) {
        if (sessionId === undefined) return []
        try {
          return parsePendingQuotes(localStorage.getItem(pendingStorageKey(sessionId)))
        } catch (err) {
          console.warn('[annotation] 读取待发送批注失败：', err)
          return []
        }
      }

      function writePendingQuotes(sessionId) {
        if (sessionId === undefined) return
        try {
          var key = pendingStorageKey(sessionId)
          if (ui.quotes.length === 0) localStorage.removeItem(key)
          else localStorage.setItem(key, stringifyPendingQuotes(ui.quotes))
        } catch (err) {
          console.warn('[annotation] 保存待发送批注失败：', err)
        }
      }

      function writeCurrentPendingQuotes() {
        writePendingQuotes(readCurrentSessionId())
      }

      var ignoreUntil = 0
      var settleTimer = null
      var outsidePending = null
      var selectionPointerDown = false

      // ---------- IME 合成 latch（对齐官方 InputBar composingRef）----------
      // macOS / 豆包等：compositionend 之后才会到 keydown(Enter, isComposing=false,
      // keyCode=13)，仅查 isComposing / 229 挡不住「上屏确认 Enter」。若此时
      // attachAndSend → setDraft，会打断合成，表现为只能打出拼音字母。
      // 延迟清 latch 与 InputBar 一致（略放宽到 50ms，兼容第三方输入法时序）。
      var imeComposing = false
      var imeClearTimer = null
      var imeTouchedAt = 0
      function markImeComposing() {
        imeComposing = true
        imeTouchedAt = Date.now()
        if (imeClearTimer !== null) {
          clearTimeout(imeClearTimer)
          imeClearTimer = null
        }
      }
      function markImeEnded() {
        if (imeClearTimer !== null) clearTimeout(imeClearTimer)
        imeClearTimer = setTimeout(function () {
          imeComposing = false
          imeClearTimer = null
        }, 50)
      }
      /** @param {KeyboardEvent} e */
      function isImeKeyBlocked(e) {
        if (e.isComposing === true || e.keyCode === 229) {
          imeTouchedAt = Date.now()
          return true
        }
        // compositionend 偶尔会丢失。只在浏览器已明确报告「非合成」且 latch
        // 1.2 秒没有活动时复位，避免一次异常把之后所有 Enter 永久锁死。
        if (imeComposing && imeClearTimer === null && Date.now() - imeTouchedAt >= 1200) {
          imeComposing = false
        }
        return imeComposing
      }
      document.addEventListener('compositionstart', markImeComposing, true)
      document.addEventListener('compositionend', markImeEnded, true)

      // ---------- 轻提示 ----------
      var toastTimer = null
      function showToast(msg) {
        try {
          var old = document.querySelector('[data-annotation-toast]')
          if (old !== null) old.remove()
          var el = document.createElement('div')
          el.setAttribute('data-annotation-toast', '')
          el.textContent = msg
          el.style.cssText = 'position:fixed;z-index:90;left:50%;bottom:88px;transform:translateX(-50%);max-width:min(420px,calc(100vw - 24px));padding:8px 14px;border-radius:10px;background:var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));border:1px solid var(--dsw-alias-border-inverted);box-shadow:var(--dsw-shadow-lv3);color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-family,system-ui);font-size:12px;pointer-events:none;'
          document.body.appendChild(el)
          if (toastTimer !== null) clearTimeout(toastTimer)
          toastTimer = setTimeout(function () {
            toastTimer = null
            if (el.parentNode) el.parentNode.removeChild(el)
          }, 3000)
        } catch (_) { /* toast 失败忽略 */ }
      }

      // ---------- 语音输入（复用 DSH 实验性语音输入挂出的 speech Remote） ----------
      function speechRemote() {
        try {
          var direct = ctx.get('remote.speech')
          if (direct && typeof direct.transcribe === 'function') return direct
        } catch (_) { /* 服务未挂载 */ }
        try {
          var remote = ctx.get('remote')
          var inner = remote && remote.speech
          if (inner && typeof inner.transcribe === 'function') return inner
        } catch (_) { /* ignore */ }
        return null
      }

      function voiceSupported() {
        return speechRemote() !== null && typeof MediaRecorder !== 'undefined'
          && (typeof OfflineAudioContext !== 'undefined' || typeof webkitOfflineAudioContext !== 'undefined')
      }

      function voiceClock(totalSeconds) {
        var s = Math.max(0, Math.floor(totalSeconds))
        return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
      }

      function voiceFailureText(failure) {
        var kind = failure && failure.kind
        if (kind === 'permission') return t('voice.permission')
        if (kind === 'deviceMissing') return t('voice.deviceMissing')
        if (kind === 'unavailable') return t('voice.noRecorder')
        if (kind === 'empty') return t('voice.empty')
        if (kind === 'interrupted') return t('voice.interrupted')
        if (kind === 'cancelled') return ''
        var message = failure && failure.message ? String(failure.message) : ''
        return message === '' ? t('voice.serviceUnavailable') : t('voice.failed', { message: message })
      }

      function voiceStatusText() {
        if (voice.phase === 'requesting') return t('voice.requesting')
        if (voice.phase === 'recording') return t('voice.recording', { time: voiceClock(voice.elapsed) })
        if (voice.phase === 'transcribing') return t('voice.transcribing')
        if (voice.error !== '') return voice.error
        return voice.info
      }

      function clearVoiceTimer() {
        if (voice.timer !== null) { clearInterval(voice.timer); voice.timer = null }
      }

      function updateVoiceUi() {
        var refs = ui.refs
        if (refs === null) return
        if (refs.status) {
          var text = voiceStatusText()
          refs.status.textContent = text
          refs.status.style.display = text === '' ? 'none' : 'block'
          refs.status.className = 'dsh-ann-voice-status' + (voice.error !== '' ? ' dsh-ann-voice-error' : '')
        }
        if (refs.mic) {
          var supported = voiceSupported()
          var busy = voice.phase === 'requesting' || voice.phase === 'transcribing'
          refs.mic.disabled = !supported || busy
          if (voice.phase === 'recording') refs.mic.classList.add('dsh-ann-mic-rec')
          else refs.mic.classList.remove('dsh-ann-mic-rec')
          var title = !supported ? t('voice.unavailable')
            : voice.phase === 'recording' ? t('voice.stop')
              : voice.phase === 'requesting' ? t('voice.requesting')
                : voice.phase === 'transcribing' ? t('voice.transcribing')
                  : t('voice.start')
          refs.mic.title = title
          refs.mic.setAttribute('aria-label', title)
        }
      }

      function updateSetting(key, value) {
        if (key === 'autoOpen' || key === 'autoVoice') {
          settings[key] = value === true
        } else if (key === 'outsideClicks') {
          settings[key] = (value === 1 || value === '1') ? 1 : 2
        } else if (key === 'selectionBehavior') {
          settings[key] = value === 'switch' ? 'switch' : 'count'
        } else if (key === 'affirmMode') {
          settings[key] = value === 'yes' || value === 'ding' ? value : 'ok'
        } else if (key === 'defaultMode') {
          settings[key] = normalizeModeKey(value)
        } else if (key === 'replyOrganization') {
          settings[key] = value === 'per' || value === 'overall' ? value : 'auto'
        } else {
          return
        }
        writeSettings(settings)
        if (key === 'affirmMode' && typeof updateModeRail === 'function') updateModeRail()
        if (key === 'autoVoice' && settings.autoVoice === false && voice.phase !== 'idle') cancelVoice()
      }

      function cancelVoice() {
        voice.token += 1
        clearVoiceTimer()
        if (voice.abort !== null) {
          try { voice.abort.abort() } catch (_) { /* ignore */ }
          voice.abort = null
        }
        var recorder = voice.recording
        voice.recording = null
        if (recorder !== null) {
          try { recorder.dispose().catch(function () { /* ignore */ }) } catch (_) { /* ignore */ }
        }
        voice.phase = 'idle'
        voice.error = ''
        voice.info = ''
        voice.elapsed = 0
        voice.selection = null
        voice.saveAfterTranscribe = false
        voice.previewAfterTranscribe = false
        if (ui.mode === 'editing') updateVoiceUi()
      }

      /** 语音文字插入位置：正在编辑用当前选区；失焦但保留过选区时用上次光标；否则追加到末尾。 */
      function voiceInsertionRange() {
        var ta = ui.refs !== null ? ui.refs.ta : null
        var value = ui.noteDraft || ''
        var start = value.length
        var end = value.length
        var selected = null
        if (ta !== null) {
          if (document.activeElement === ta) {
            selected = { start: ta.selectionStart, end: ta.selectionEnd }
          } else if (ui.taSelection !== null) {
            selected = ui.taSelection
          }
        }
        if (selected !== null
          && typeof selected.start === 'number' && typeof selected.end === 'number') {
          start = Math.max(0, Math.min(value.length, selected.start))
          end = Math.max(start, Math.min(value.length, selected.end))
        }
        return { ta: ta, value: value, start: start, end: end }
      }

      /** dsh-voice-edit 暴露的页面接口；未启用该插件时保持原行为。 */
      function voiceEditBridge() {
        var api = window.__dshVoiceEdit
        if (api === null || api === undefined || typeof api !== 'object') return null
        return typeof api.processInsertion === 'function' ? api : null
      }

      function processWithVoiceEdit(draft, start, end, text, channel) {
        var api = voiceEditBridge()
        if (api === null) return null
        try {
          var result = api.processInsertion(draft, start, end, text, channel)
          if (result === null || result === undefined || typeof result !== 'object') return null
          if (typeof result.draft !== 'string') return null
          var caret = Number(result.caret)
          if (!Number.isFinite(caret)) return null
          return {
            draft: result.draft,
            caret: Math.max(0, Math.min(result.draft.length, Math.floor(caret))),
          }
        } catch (failure) {
          try { console.warn('[annotation] voice-edit processInsertion failed', failure) } catch (_) { /* ignore */ }
          return null
        }
      }

      function applyVoiceText(text, focus, fromVoice) {
        var loc = voiceInsertionRange()
        var next = loc.value.slice(0, loc.start) + text + loc.value.slice(loc.end)
        var caret = loc.start + text.length
        if (fromVoice) {
          var processed = processWithVoiceEdit(loc.value, loc.start, loc.end, text, 'voice')
          if (processed !== null) {
            next = processed.draft
            caret = processed.caret
          }
          // 用户没自己打过字时，整段内容都算语音；点模式完成时可以整段丢弃。
          if (!ui.noteTyped) ui.noteVoiceOnly = true
        } else {
          ui.noteTyped = true
          ui.noteVoiceOnly = false
        }
        ui.noteDraft = next
        ui.interacted = true
        ui.taSelection = { start: caret, end: caret }
        if (loc.ta !== null && loc.ta.isConnected) {
          loc.ta.value = next
          if (focus) {
            loc.ta.focus()
            try { loc.ta.setSelectionRange(caret, caret) } catch (_) { /* ignore */ }
          } else if (document.activeElement === loc.ta) {
            try { loc.ta.setSelectionRange(caret, caret) } catch (_) { /* ignore */ }
          }
        }
        return loc
      }

      function insertVoiceText(text) {
        if (ui.mode !== 'editing') return
        applyVoiceText(text, true, true)
        updateVoiceUi()
      }

      /** 自动保存语音结果：不聚焦输入框/不碰选区，避免打断“继续选下一条”。 */
      function saveVoiceResult(text) {
        voice.saveAfterTranscribe = false
        voice.previewAfterTranscribe = false
        if (text !== '') applyVoiceText(text, false, true)
        voice.phase = 'idle'
        voice.recording = null
        voice.error = ''
        voice.info = ''
        updateVoiceUi()
        if (ui.mode === 'editing') saveAnnotation({ skipFocus: true, resumeSelection: true })
      }

      /** 语音识别完成但尚未达到框外次数：只放进文本框供预览，不保存、不抢焦点。 */
      function previewVoiceResult(text) {
        voice.saveAfterTranscribe = false
        voice.previewAfterTranscribe = false
        if (ui.mode !== 'editing') return
        if (text !== '') applyVoiceText(text, false, true)
        voice.phase = 'idle'
        voice.recording = null
        voice.error = ''
        voice.info = t('voice.previewHint')
        updateVoiceUi()
      }

      /** 当前可批注选区的快照（用于区分“框外点击”与“拖选下一段文字”）。 */
      function selectionSnapshot() {
        try {
          var sel = window.getSelection()
          if (sel === null || sel.isCollapsed || sel.rangeCount === 0) return null
          var range = sel.getRangeAt(0)
          var text = sel.toString().trim()
          if (text === '') return null
          var root = annotationRootOf(range.commonAncestorContainer)
          if (root === null) return null
          return { key: selectionKey(sel), text: text, range: range.cloneRange() }
        } catch (_) { return null }
      }

      function restoreSelection(range) {
        if (range === null || range === undefined) return
        try {
          if (range.startContainer && range.startContainer.isConnected === false) return
          if (range.endContainer && range.endContainer.isConnected === false) return
          var sel = window.getSelection()
          if (sel === null) return
          sel.removeAllRanges()
          sel.addRange(range)
        } catch (_) { /* ignore */ }
      }

      /**
       * 框外左键动作。kind = 'click'（普通框外点击）或 'selection'（框外拖选了下一段文字）。
       * 普通点击按 settings.outsideClicks 计次；选中文字在 selectionBehavior='switch' 时立即
       * 保存并切换，否则也算一次普通框外动作。未达到次数时：停止/识别到文本框里供预览，
       * 批注框保留不关闭；达到次数时：保存当前批注（若期间选了下一条，保存后打开下一条）。
       */
      function performOutsideAction(kind, newSelection) {
        if (ui.mode !== 'editing') return
        var active = voice.phase !== 'idle'
        var hasContent = (ui.noteDraft || '').trim() !== ''
        if (!active && !hasContent && ui.editingId === null && !ui.interacted) {
          // 空白且未交互的新批注：保持原来的立即关闭，不堆空批注。
          closeToolbar()
          if (kind === 'selection' && newSelection !== null) {
            restoreSelection(newSelection.range)
            setTimeout(onSelection, 0)
          }
          return
        }
        if (kind === 'selection' && newSelection !== null) {
          ui.pendingNextSelection = newSelection.range
        }
        var required = settings.outsideClicks === 1 ? 1 : 2
        var final = false
        if (kind === 'selection' && settings.selectionBehavior === 'switch') {
          final = true
        } else {
          ui.outsideCount += 1
          final = ui.outsideCount >= required
        }
        if (final) {
          voice.previewAfterTranscribe = false
          if (voice.phase === 'recording') {
            voice.saveAfterTranscribe = true
            finishVoice()
          } else if (voice.phase === 'transcribing') {
            voice.saveAfterTranscribe = true
          } else if (voice.phase === 'requesting') {
            cancelVoice()
            saveAnnotation({ skipFocus: true, resumeSelection: true })
          } else {
            saveAnnotation({ skipFocus: true, resumeSelection: true })
          }
          return
        }
        // 未达到次数：只停止并识别到批注框里供预览，不保存、不关闭。
        voice.saveAfterTranscribe = false
        if (voice.phase === 'recording') {
          voice.previewAfterTranscribe = true
          finishVoice()
        } else if (voice.phase === 'transcribing') {
          voice.previewAfterTranscribe = true
        } else if (voice.phase === 'requesting') {
          cancelVoice()
          voice.info = hasContent ? t('voice.previewHint') : ''
          updateVoiceUi()
        } else if (hasContent) {
          voice.info = t('voice.previewHint')
          updateVoiceUi()
        }
      }

      /** 自动保存后如果用户此时已经拖选了下一段文字（或之前存下了 pending），重新走一次选区监听。 */
      function resumeSelectionAfterAutoSave(savedQuote, pendingRange) {
        restoreSelection(pendingRange)
        setTimeout(function () {
          if (ui.mode !== 'closed') return
          var sel = window.getSelection()
          if (sel === null || sel.isCollapsed || sel.rangeCount === 0) return
          var text = sel.toString().trim()
          if (text === '' || text === savedQuote) return
          onSelection()
        }, 0)
      }

      function startVoice() {
        if (ui.mode !== 'editing') return
        if (voice.phase !== 'idle') return
        voice.error = ''
        voice.info = ''
        voice.elapsed = 0
        var speech = speechRemote()
        if (speech === null) {
          voice.error = t('voice.unavailable')
          updateVoiceUi()
          return
        }
        if (!voiceSupported()) {
          voice.error = t('voice.noRecorder')
          updateVoiceUi()
          return
        }
        var token = ++voice.token
        voice.phase = 'requesting'
        updateVoiceUi()
        ;(async function () {
          var recorder = null
          try {
            var result = await speech.catalog()
            if (token !== voice.token) return
            if (!result || result.ok !== true) {
              var message = result && result.error ? (result.error.message || result.error.code || '') : ''
              throw new Error(message)
            }
            var catalog = result.value || {}
            var maxSeconds = Number(catalog.maxDurationSeconds)
            voice.limits.maxDurationSeconds = Number.isFinite(maxSeconds) && maxSeconds > 0
              ? maxSeconds : VOICE_FALLBACK_LIMITS.maxDurationSeconds
            var maxBytes = Number(catalog.maxAudioBytes)
            voice.limits.maxAudioBytes = Number.isFinite(maxBytes) && maxBytes > 0
              ? maxBytes : VOICE_FALLBACK_LIMITS.maxAudioBytes
            var selection = catalog.selection && typeof catalog.selection === 'object' ? catalog.selection : null
            var provider = selection && Array.isArray(catalog.providers)
              ? catalog.providers.filter(function (p) { return p && p.id === selection.providerId })[0]
              : null
            var preparation = provider && provider.preparation ? provider.preparation.phase : ''
            if (provider !== null && !(preparation === 'ready' || preparation === 'standby' || preparation === 'waking')) {
              throw new Error(t('voice.notReady'))
            }
            voice.selection = selection && typeof selection === 'object'
              ? { providerId: selection.providerId, language: selection.language } : null
            recorder = new VoiceRecorder()
            voice.recording = recorder
            await recorder.start(function (failure) {
              if (token !== voice.token) return
              clearVoiceTimer()
              voice.recording = null
              voice.phase = 'idle'
              voice.error = voiceFailureText(failure)
              updateVoiceUi()
            })
            if (token !== voice.token) {
              try { await recorder.dispose() } catch (_) { /* ignore */ }
              return
            }
            voice.phase = 'recording'
            voice.elapsed = 0
            voice.startedAt = Date.now()
            updateVoiceUi()
            clearVoiceTimer()
            voice.timer = setInterval(function () {
              if (token !== voice.token || voice.phase !== 'recording') return
              voice.elapsed = Math.max(0, Math.floor((Date.now() - voice.startedAt) / 1000))
              updateVoiceUi()
              if (voice.elapsed >= voice.limits.maxDurationSeconds) finishVoice()
            }, 250)
          } catch (failure) {
            if (token !== voice.token) return
            clearVoiceTimer()
            voice.recording = null
            voice.phase = 'idle'
            voice.error = voiceFailureText(failure)
            if (recorder !== null) { try { await recorder.dispose() } catch (_) { /* ignore */ } }
            updateVoiceUi()
          }
        })()
      }

      function finishVoice() {
        if (voice.phase !== 'recording') return
        var recorder = voice.recording
        var token = voice.token
        clearVoiceTimer()
        voice.phase = 'transcribing'
        voice.error = ''
        voice.info = ''
        updateVoiceUi()
        ;(async function () {
          try {
            if (recorder === null) throw new Error(t('voice.serviceUnavailable'))
            var bytes = await recorder.stop(voice.limits.maxDurationSeconds)
            if (token !== voice.token) return
            voice.recording = null
            if (bytes.length > voice.limits.maxAudioBytes) throw new Error(t('voice.tooLarge'))
            var speech = speechRemote()
            if (speech === null) throw new Error(t('voice.serviceUnavailable'))
            var abort = typeof AbortController === 'function' ? new AbortController() : null
            voice.abort = abort
            var request = { audioBase64: voiceBase64(bytes) }
            if (voice.selection && voice.selection.providerId) request.providerId = voice.selection.providerId
            if (voice.selection && voice.selection.language) request.language = voice.selection.language
            var result = await speech.transcribe(request, abort ? abort.signal : undefined)
            if (token !== voice.token) return
            if (!result || result.ok !== true) {
              var failureMessage = result && result.error ? (result.error.message || result.error.code || '') : ''
              throw new Error(failureMessage || t('voice.serviceUnavailable'))
            }
            var text = String(result.value && result.value.text ? result.value.text : '').trim()
            if (text === '') {
              if (voice.saveAfterTranscribe) {
                showToast(t('voice.noSpeech'))
                saveVoiceResult('')
                return
              }
              voice.previewAfterTranscribe = false
              voice.phase = 'idle'
              voice.recording = null
              voice.error = ''
              voice.info = t('voice.noSpeech')
              updateVoiceUi()
              return
            }
            if (voice.saveAfterTranscribe) {
              saveVoiceResult(text)
              return
            }
            if (voice.previewAfterTranscribe) {
              previewVoiceResult(text)
              return
            }
            insertVoiceText(text)
            voice.phase = 'idle'
            voice.recording = null
            voice.error = ''
            voice.info = t('voice.inserted', { n: text.length })
          } catch (failure) {
            if (token !== voice.token) return
            if (voice.saveAfterTranscribe) {
              var autoSaveFailure = voiceFailureText(failure)
              if (autoSaveFailure !== '') showToast(autoSaveFailure)
              if (recorder !== null) { try { await recorder.dispose() } catch (_) { /* ignore */ } }
              saveVoiceResult('')
              return
            }
            voice.previewAfterTranscribe = false
            voice.phase = 'idle'
            voice.recording = null
            voice.error = voiceFailureText(failure)
            if (recorder !== null) { try { await recorder.dispose() } catch (_) { /* ignore */ } }
          } finally {
            if (token === voice.token) {
              voice.abort = null
              updateVoiceUi()
            }
          }
        })()
      }

      function toggleVoice() {
        if (voice.phase === 'recording') { finishVoice(); return }
        if (voice.phase === 'requesting' || voice.phase === 'transcribing') return
        startVoice()
      }

      /** 录音中点击批注框内的常规位置（按钮/设置控件除外）= 停止并识别。 */
      function onCardClick(e) {
        if (voice.phase !== 'recording') return
        var target = e.target instanceof Element ? e.target : null
        if (target !== null
          && target.closest('button, input, select, label, a, .dsh-ann-settings, [role="button"]')) return
        finishVoice()
      }


      // ---------- 选区监听 ----------
      function selectionKey(sel) {
        if (sel === null || sel.rangeCount === 0) return ''
        var r = sel.getRangeAt(0)
        return String(r.startContainer === r.endContainer ? 1 : 0)
          + ':' + r.startOffset + ':' + r.endOffset + ':' + sel.toString().length
      }

      function onSelection() {
        if (ui.mode !== 'closed' && host.childNodes.length === 0) {
          ui.mode = 'closed'
          ui.lastKey = ''
        }
        if (ui.mode === 'editing' || ui.mode === 'composing' || ignoreUntil > Date.now()) return
        var sel = window.getSelection()
        if (sel === null || sel.isCollapsed || sel.rangeCount === 0) {
          clearSettle()
          return
        }
        // 鼠标还按着（正在拖拽选区）时不弹批注框；等 pointerup 后再识别并打开。
        if (selectionPointerDown) {
          clearSettle()
          return
        }
        var range = sel.getRangeAt(0)
        var anc = range.commonAncestorContainer
        var ancEl = anc instanceof Element ? anc : (anc && anc.parentElement)
        if (ancEl !== null && ancEl.closest) {
          if (ancEl.closest('[data-annotation-for-dsh]') || ancEl.closest('[data-annotation-overlay]')
            || ancEl.closest('[data-annotation-num-layer]')
            || ancEl.closest('[data-composer-card]') || ancEl.closest('[data-input-scroll]')) {
            clearSettle()
            return
          }
        }
        if (host.contains(anc) || overlay.contains(anc) || numLayer.contains(anc)) {
          clearSettle()
          return
        }
        var text = sel.toString().trim()
        if (text.length === 0) { clearSettle(); return }
        var key = selectionKey(sel)
        var rootEl = annotationRootOf(range.commonAncestorContainer)
        var source = documentSourceOf(range.commonAncestorContainer)
        var selSessionId = readCurrentSessionId()
        if (source !== null && selSessionId !== undefined && source.sessionId !== selSessionId) rootEl = null
        if (rootEl === null) { clearSettle(); closeToolbar(); return }
        if (ui.mode === 'actions' && key === ui.lastKey && text === ui.quote && rootEl === ui.selectionRoot
          && (ui.source && ui.source.sourceUrl) === (source && source.sourceUrl)) { clearSettle(); return }
        clearSettle()
        settleTimer = setTimeout(function () {
          settleTimer = null
          if (ui.mode === 'editing' || ui.mode === 'composing') return
          var s = window.getSelection()
          if (s === null || s.isCollapsed || selectionKey(s) !== key) return
          var r = s.getRangeAt(0)
          if (annotationRootOf(r.commonAncestorContainer) !== rootEl) return
          var currentSource = documentSourceOf(r.commonAncestorContainer)
          var settleSessionId = readCurrentSessionId()
          if ((currentSource && currentSource.sourceUrl) !== (source && source.sourceUrl)
            || (source !== null && settleSessionId !== undefined && source.sessionId !== settleSessionId)) return
          var rect = r.getBoundingClientRect()
          if (rect.width === 0 || rect.height === 0) return
          var p = placeAbove(rect, 40)
          if (ui.mode === 'actions' && ui.quote === text && (ui.source && ui.source.sourceUrl) === (source && source.sourceUrl)) {
            ui.lastKey = key
            ui.pos = p
            if (ui.el !== null && ui.el.style) {
              ui.el.style.left = p.left + 'px'
              ui.el.style.top = p.top + 'px'
            }
            return
          }
          ui.lastKey = key
          ui.quote = text
          ui.source = source
          ui.selectionRoot = rootEl
          ui.error = null
          ui.pos = p
          // 左侧全局默认是肯定模式时，选中即直接生成批注，不打开小窗。
          if (autoAnnotateSelectedAffirm()) return
          if (settings.autoOpen) {
            // 选中即批注：跳过「批注」工具条，直接打开编辑框。保持原选区
            // （编辑框最初不抢焦点），让右键 / 点击别处 / 复制键仍能取消。
            enterEditing(true)
          } else {
            ui.mode = 'actions'
            render()
          }
        }, 250)
      }
      document.addEventListener('selectionchange', onSelection)

      function clearSettle() {
        if (settleTimer !== null) { clearTimeout(settleTimer); settleTimer = null }
      }

      function onHostPointerDown() { ignoreUntil = Date.now() + 80 }
      host.addEventListener('pointerdown', onHostPointerDown)

      function onDocPointerDown(e) {
        var pointerButton = typeof e.button === 'number' ? e.button : 0
        if (pointerButton === 0) {
          selectionPointerDown = true
          clearSettle()
        }
        if (ui.mode === 'actions' && !host.contains(e.target) && !overlay.contains(e.target)
          && !(modeRail && modeRail.contains(e.target))) {
          closeToolbar()
          return
        }
        if (ui.mode === 'editing') {
          var inside = host.contains(e.target) || overlay.contains(e.target) || numLayer.contains(e.target)
            || (modeRail && modeRail.contains(e.target))
          if (!inside) {
            if (pointerButton === 2) {
              // 右键取消当前批注；不阻止浏览器原生右键菜单。
              closeToolbar()
              return
            }
            if (pointerButton !== 0) return
            // 左键点批注框外：等 pointerup 后判断是普通点击还是拖选了下一段文字，
            // 再按 settings.outsideClicks / selectionBehavior 计数或切换。
            outsidePending = { pointerId: e.pointerId, selection: selectionSnapshot() }
          }
        }
      }
      document.addEventListener('pointerdown', onDocPointerDown, true)

      function onOutsidePointerUp(e) {
        if (outsidePending === null) return
        var pending = outsidePending
        if (pending.pointerId !== undefined && e.pointerId !== undefined
          && pending.pointerId !== e.pointerId) return
        outsidePending = null
        setTimeout(function () {
          if (ui.mode !== 'editing') return
          var current = selectionSnapshot()
          var isNewSelection = current !== null
            && (pending.selection === null
              || current.key !== pending.selection.key
              || current.text !== pending.selection.text)
            && current.text !== ui.quote
          performOutsideAction(isNewSelection ? 'selection' : 'click', isNewSelection ? current : null)
        }, 0)
      }
      function onOutsidePointerCancel() { outsidePending = null }
      document.addEventListener('pointerup', onOutsidePointerUp, true)
      document.addEventListener('pointercancel', onOutsidePointerCancel, true)

      function onSelectionPointerUp(e) {
        var pointerButton = typeof e.button === 'number' ? e.button : 0
        if (pointerButton !== 0 || !selectionPointerDown) return
        selectionPointerDown = false
        if (ui.mode === 'closed') {
          setTimeout(function () {
            if (ui.mode === 'closed') onSelection()
          }, 0)
        }
      }
      function onSelectionPointerCancel() { selectionPointerDown = false }
      document.addEventListener('pointerup', onSelectionPointerUp, true)
      document.addEventListener('pointercancel', onSelectionPointerCancel, true)

      /** 默认语音/自动批注时，复制键（含原选区右键菜单里的复制）取消尚未交互的自动批注。 */
      function onCopyCancel() {
        if (ui.mode !== 'editing' || !ui.autoOpened || ui.interacted) return
        closeToolbar()
      }
      document.addEventListener('copy', onCopyCancel, true)

      function onVisibilityChange() {
        if (document.hidden && voice.phase === 'recording') cancelVoice()
      }
      document.addEventListener('visibilitychange', onVisibilityChange)

      var anchorRaf = false
      var lostSince = 0
      var ANCHOR_LOST_MS = 1000
      function onLayoutChange() {
        if (anchorRaf) return
        anchorRaf = true
        requestAnimationFrame(function () {
          anchorRaf = false
          if (ui.quotes.length > 0) renderMarkers()
          updateChip()
          updateModeRail()
          if (ui.mode === 'editing' && ui.el !== null) positionEditor(ui.el, ui.pos.left, ui.pos.top)
          if (ui.mode !== 'actions' || ui.quote === '') return
          var rect = null
          var sel = window.getSelection()
          if (sel !== null && !sel.isCollapsed && sel.rangeCount > 0) {
            var live = sel.getRangeAt(0)
            if (annotationRootOf(live.commonAncestorContainer) === ui.selectionRoot
              && (documentSourceOf(live.commonAncestorContainer)?.sourceUrl || '') === (ui.source && ui.source.sourceUrl || '')
              && sel.toString().trim() === ui.quote) {
              rect = live.getBoundingClientRect()
            }
          }
          if (rect === null) {
            var range = locateQuote(ui.quote, ui.source)
            if (range !== null) rect = range.getBoundingClientRect()
          }
          if (rect === null || rect.width === 0 || rect.height === 0) {
            if (lostSince === 0) lostSince = Date.now()
            if (Date.now() - lostSince > ANCHOR_LOST_MS) { lostSince = 0; closeToolbar() }
            return
          }
          lostSince = 0
          var p = placeAbove(rect, 40)
          if (Math.abs(p.left - ui.pos.left) + Math.abs(p.top - ui.pos.top) > 2) {
            ui.pos = p
            if (ui.el !== null && ui.el.style) {
              ui.el.style.left = p.left + 'px'
              ui.el.style.top = p.top + 'px'
            } else {
              render()
            }
          }
        })
      }
      window.addEventListener('scroll', onLayoutChange, true)
      window.addEventListener('resize', onLayoutChange)

      function mutationRelevant(mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var t = mutations[i].target
          var el = t instanceof Element ? t : (t && t.parentElement)
          if (el === null || !el.closest) return true
          if (el.closest('[data-composer-card]') || el.closest('[data-input-scroll]')
            || el.closest('[data-annotation-for-dsh]') || el.closest('[data-annotation-overlay]')
            || el.closest('[data-annotation-num-layer]')
            || el.closest('[data-annotation-chip]') || el.closest('[data-annotation-tip-layer]')
            || el.closest('[data-annotation-mode-rail]')) {
            continue
          }
          return true
        }
        return false
      }
      var observer = new MutationObserver(function (mutations) {
        if (!mutationRelevant(mutations)) return
        onLayoutChange()
        // 只有「消息行插入」批次才同步执行气泡装饰（隐藏批注块 + 贴标签）：
        // MutationObserver 回调在微任务阶段运行，早于浏览器绘制，
        // 用户看不到「先显示批注块再隐藏」的闪烁。
        // 流式输出期的主体 mutation 是 attributes/characterData（每个 token 帧一层
        // class/style/文本变更，实测 20s 内 245 批次 0 个 childList）：行插入本来
        // 就携带完整批注块，逐一触发全文档扫描（decorateAll 是 querySelectorAll +
        // 每行子树查询 + textContent，成本随会话长度线性增长）会在长会话上白白
        // 烧主线程；漏网场景由下方 1s 兜底轮询覆盖。
        var hasRowInsert = false
        for (var i = 0; i < mutations.length; i++) {
          if (mutations[i].type === 'childList') { hasRowInsert = true; break }
        }
        if (hasRowInsert) {
          scheduleDecorateAll()
          return
        }
        // 流式批次: 只做助手回复芯片的限流装饰(行内 data-streaming 守卫已保证
        // 流式中不做替换, 结束后的首拍芯片滞后 ≤500ms), 不再逐批全文档扫描。
        scheduleAssistantDecorate()
      })
      observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true })

      function onKeyDown(e) {
        if (e.key === 'Escape') {
          if (ui.mode !== 'closed') closeToolbar()
          return
        }
        // 【回车随输入框发送】在 composer 里按 Enter（且已收集批注、非输入法合成）：
        // 提交前一刻把批注块拼进草稿，composer 自己的 Enter 提交继续——模型收到
        // 批注清单 + 用户输入的问题。用户始终看不到文本被塞进去。
        // IME 铁律（v1.3.10 修了 nativeEvent.keyCode；v1.3.11 补 compositionend
        // 后 Enter keyCode=13 的时序洞）：合成期 / 上屏确认 Enter 绝不能 setDraft。
        // 修饰键守卫（v1.3.18 修 issue #10）：Shift+Enter 换行、Alt+Enter 默认路径
        // 不触发拼稿；裸 Enter 继续处理带文字草稿，Cmd/Ctrl+Enter 只接管空草稿
        // 的纯批注。已有文字时交回 composer，保留宿主的 Queue / Steer 策略。
        // 纯批注的 Cmd/Ctrl+Enter 需要在这里直接提交：composer 的 accelerated 路径在
        // 「运行中 + 有排队消息」时会走 steerQueue，而不是发送当前草稿；我们在
        // capture 阶段 setDraft 后 stopPropagation，主动 submit('queue')，保证
        // 纯批注能直接发出，同时不会把批注块明文留在输入框。
        if (e.key === 'Enter' && !e.shiftKey && !e.altKey
          && ui.quotes.length > 0) {
          // 双分支门控：DSH ≥0.1.2 是 div[data-composer-input] 输入区，≤0.1.1 是 textarea。
          // 1.4.6 适配 0.1.2 时移除了 textarea 分支，旧核心上 Enter 因此不再拼入批注块
          // （只剩发送按钮路径可用）。两条分支并行保留。
          var input = e.target instanceof Element &&
            (e.target.closest('[data-composer-input]') ||
              (e.target instanceof HTMLTextAreaElement && e.target.closest('[data-composer-card]')))
          if (input && input.closest('[data-composer-card]') !== null) {
            if (isImeKeyBlocked(e)) {
              // 宿主的合成尾窗可能短于这里的 50ms。仅在本来会拼批注的
              // 手势上拦住宿主提交；不 preventDefault，保留输入法确认行为。
              if (shouldGuardImeEnter(e)) e.stopPropagation()
              return
            }
            var attached = attachAndSend(e)
            if (attached && (e.ctrlKey || e.metaKey)) {
              e.preventDefault()
              e.stopPropagation()
              submitAttached()
            }
          }
        }
      }
      // capture 阶段：必须先于 composer 自己的 Enter 处理（React 在容器层冒泡
      // 提交）——否则等我们执行时消息已提交，拼稿永远太迟。
      document.addEventListener('keydown', onKeyDown, true)

      function submitAttached() {
        var current = readCurrentSessionId()
        if (current === undefined) {
          console.warn('[annotation] 无法确定当前会话，批注直接提交已跳过')
          return
        }
        var scoped = sessions.scope(current)
        if (scoped === undefined) {
          console.warn('[annotation] 当前会话 scope 不可用，批注直接提交已跳过')
          return
        }
        try {
          ctx.conversation.input.for(scoped).submit('queue')
        } catch (err) {
          console.warn('[annotation] 批注直接提交失败：', err)
        }
      }

      function sendButtonOf(target) {
        if (!(target instanceof Element) || typeof target.closest !== 'function') return null
        var button = target.closest('button')
        if (!(button instanceof HTMLButtonElement)
          || button.closest('[data-composer-card]') === null) return null
        var label = button.getAttribute('aria-label')
        return label === '发送消息' || label === 'Send message' ? button : null
      }

      // 鼠标/触控发送不经过 textarea 的 Enter 路径。pointerdown 能覆盖宿主因
      // 空草稿而禁用的发送按钮；已有文字时只拼稿，后续 click 仍由宿主提交。
      function onSendPointerDown(e) {
        if (ui.quotes.length === 0 || e.button !== 0) return
        var button = sendButtonOf(e.target)
        if (button === null) return
        var wasDisabled = button.disabled
        if (!attachAndSend({ ctrlKey: false, metaKey: false }) || !wasDisabled) return
        e.preventDefault()
        e.stopPropagation()
        submitAttached()
      }

      // 键盘/辅助技术激活按钮时没有 pointerdown，以 detail=0 的 click 补齐。
      function onSendKeyboardClick(e) {
        if (e.detail !== 0 || ui.quotes.length === 0 || sendButtonOf(e.target) === null) return
        attachAndSend({ ctrlKey: false, metaKey: false })
      }
      document.addEventListener('pointerdown', onSendPointerDown, true)
      document.addEventListener('click', onSendKeyboardClick, true)

      // ---------- 渲染 ----------
      function iconButton(cls, icon, title, onClick) {
        var b = document.createElement('button')
        b.type = 'button'
        b.className = cls
        b.title = title
        b.appendChild(icon())
        b.addEventListener('click', function () { ignoreUntil = Date.now() + 80; onClick() })
        return b
      }

      function ghostButton(icon, label, title, disabled, onClick) {
        var b = document.createElement('button')
        b.type = 'button'
        b.className = 'dsh-ann-ghost'
        b.title = title
        if (icon !== null) b.appendChild(icon())
        b.appendChild(document.createTextNode(label))
        b.disabled = disabled === true
        b.addEventListener('click', function () { ignoreUntil = Date.now() + 80; onClick() })
        return b
      }

      function render() {
        host.textContent = ''
        ui.el = null
        ui.refs = null
        if (ui.mode === 'actions') {
          var bar = document.createElement('div')
          bar.className = 'dsh-ann-bar'
          bar.style.left = ui.pos.left + 'px'
          bar.style.top = ui.pos.top + 'px'
          var already = ui.quotes.some(function (q) { return q.text === ui.quote && (q.sourceUrl || '') === (ui.source && ui.source.sourceUrl || '') })
          bar.appendChild(ghostButton(
            already ? null : ICONS.plus,
            already ? t('actions.already') : t('actions.annotate'),
            already ? t('actions.alreadyTitle') : t('actions.annotateTitle'),
            already,
            enterEditing,
          ))
          host.appendChild(bar)
          ui.el = bar
        } else if (ui.mode === 'editing') {
          var card = document.createElement('div')
          card.className = 'dsh-ann-card'
          card.style.left = ui.pos.left + 'px'
          card.style.top = ui.pos.top + 'px'
          card.addEventListener('click', onCardClick)
          ui.el = card
          var head = document.createElement('div')
          head.className = 'dsh-ann-card-head'
          makeEditorDraggable(head, card)
          var headMain = document.createElement('div')
          headMain.className = 'dsh-ann-card-headmain'
          var title = document.createElement('div')
          title.className = 'dsh-ann-card-title'
          title.textContent = ui.editingId !== null ? t('edit.editTitle') : t('edit.addTitle')
          headMain.appendChild(title)
          // 编辑已有批注时，标题右侧紧邻一个删除按钮（新增批注没有可删对象）。
          if (ui.editingId !== null) {
            var editingId = ui.editingId
            var del = document.createElement('button')
            del.type = 'button'
            del.className = 'dsh-ann-qdel'
            del.title = t('edit.delete')
            del.setAttribute('aria-label', t('edit.delete'))
            del.appendChild(ICONS.trash())
            del.addEventListener('click', function () {
              closeToolbar()
              removeQuote(editingId)
            })
            headMain.appendChild(del)
          }
          head.appendChild(headMain)
          var headRight = document.createElement('div')
          headRight.className = 'dsh-ann-card-headright'
          var settingsBtn = ghostButton(null, t('settings.title'), t('settings.open'), false, function () {
            ui.settingsOpen = !ui.settingsOpen
            render()
          })
          settingsBtn.style.padding = '0 8px'
          headRight.appendChild(settingsBtn)
          headRight.appendChild(iconButton('dsh-ann-icon', ICONS.close, t('common.cancel'), closeToolbar))
          head.appendChild(headRight)
          card.appendChild(head)
          var quote = document.createElement('div')
          quote.className = 'dsh-ann-quote'
          quote.textContent = truncate(quoteWithSource({ text: ui.quote, sourcePath: ui.source && ui.source.sourcePath }), 200)
          quote.title = quoteWithSource({ text: ui.quote, sourcePath: ui.source && ui.source.sourcePath })
          card.appendChild(quote)
          // 每条批注的语义模式；全局默认值由正文左侧的模式栏控制。
          var modeRow = document.createElement('div')
          modeRow.className = 'dsh-ann-mode-row'
          modeRow.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:8px 0;font-size:var(--dsh-content-font-size,14px);'
          var modeDefs = [
            { key: 'ask', label: modeButtonText('ask'), hint: modeButtonHint('ask') },
            { key: 'affirm', label: modeButtonText('affirm'), hint: modeButtonHint('affirm') },
            { key: 'supplement', label: modeButtonText('supplement'), hint: modeButtonHint('supplement') },
            { key: 'change', label: modeButtonText('change'), hint: modeButtonHint('change') },
          ]
          modeRow.setAttribute('role', 'group')
          modeRow.setAttribute('aria-label', t('mode.label'))
          for (var mi = 0; mi < modeDefs.length; mi++) {
            var modeBtn = document.createElement('button')
            modeBtn.type = 'button'
            modeBtn.className = 'dsh-ann-mode-btn'
            modeBtn.textContent = modeDefs[mi].label
            modeBtn.title = modeDefs[mi].hint
            modeBtn.setAttribute('aria-label', modeDefs[mi].hint)
            modeBtn.setAttribute('aria-pressed', modeDefs[mi].key === ui.modeDraft ? 'true' : 'false')
            modeBtn.setAttribute('data-annotation-mode', modeDefs[mi].key)
            ;(function (key) {
              modeBtn.addEventListener('click', function () {
                var wasActive = ui.modeDraft === key
                ui.interacted = true
                applyEditorModeKey(key)
                // 肯定点一下完成；问只有在已选中时再点才完成；补/改只切换。
                if (key === 'affirm') completeEditingByMode()
                else if (key === 'ask' && wasActive) saveAnnotation()
              })
            })(modeDefs[mi].key)
            modeRow.appendChild(modeBtn)
          }
          attachModeWheel(modeRow, function (dir) {
            var nextMode = stepModeKey(ui.modeDraft, dir)
            if (nextMode === ui.modeDraft) return
            ui.interacted = true
            applyEditorModeKey(nextMode)
          })
          card.appendChild(modeRow)
          var ta = document.createElement('textarea')
          ta.className = 'dsh-ann-input'
          ta.placeholder = t('edit.placeholder')
          ta.value = ui.noteDraft
          ta.spellcheck = false
          var rememberTaSelection = function () {
            if (ui.refs === null || ui.refs.ta !== ta) return
            ui.taSelection = { start: ta.selectionStart, end: ta.selectionEnd }
          }
          ta.addEventListener('input', function () {
            ui.noteDraft = ta.value
            ui.interacted = true
            ui.noteTyped = true
            ui.noteVoiceOnly = false
            rememberTaSelection()
          })
          ta.addEventListener('paste', function (e) {
            if (voiceEditBridge() === null) return
            var clipboard = e.clipboardData
            if (clipboard === null || clipboard === undefined || typeof clipboard.getData !== 'function') return
            var text = ''
            try { text = clipboard.getData('text/plain') } catch (_) { text = '' }
            if (typeof text !== 'string' || text === '') return
            var start = typeof ta.selectionStart === 'number' ? ta.selectionStart : ta.value.length
            var end = typeof ta.selectionEnd === 'number' ? ta.selectionEnd : start
            var processed = processWithVoiceEdit(ta.value, start, end, text, 'paste')
            if (processed === null) return
            e.preventDefault()
            ta.value = processed.draft
            try { ta.setSelectionRange(processed.caret, processed.caret) } catch (_) { /* ignore */ }
            ta.dispatchEvent(new window.Event('input', { bubbles: true }))
          })
          ta.addEventListener('focus', function () {
            ui.interacted = true
            rememberTaSelection()
          })
          ta.addEventListener('click', rememberTaSelection)
          ta.addEventListener('keyup', rememberTaSelection)
          ta.addEventListener('select', rememberTaSelection)
          ta.addEventListener('blur', rememberTaSelection)
          ta.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && !e.shiftKey && !isImeKeyBlocked(e)) { e.preventDefault(); saveAnnotation() }
          })
          card.appendChild(ta)
          // 快速补全：只保留 何 / 用 / 知 三个单字，点击依次插入，可自然组合成词。
          var quick = document.createElement('div')
          quick.className = 'dsh-ann-quick'
          quick.style.cssText = 'display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-top:6px;user-select:none;'
          var quickLabel = document.createElement('span')
          var quickLabelBase = t('prompt.quick')
          quickLabel.textContent = quickLabelBase
          quickLabel.title = t('prompt.quickHint')
          quickLabel.style.cssText = 'color:var(--dsw-alias-label-tertiary);font-size:12px;'
          quick.appendChild(quickLabel)
          var quickCharStyle = 'border:1px solid var(--dsw-alias-border-inverted);border-radius:7px;padding:2px 6px;background:transparent;color:var(--dsw-alias-label-primary);font-family:inherit;font-size:12px;line-height:1.4;cursor:pointer;touch-action:none;'
          var quickButtons = []
          var quickPath = []
          var quickDragging = false
          var quickSuppressClickUntil = 0
          for (var qci = 0; qci < QUICK_COMPLETIONS.length; qci++) {
            var quickBtn = document.createElement('button')
            quickBtn.type = 'button'
            quickBtn.textContent = QUICK_COMPLETIONS[qci]
            quickBtn.title = t('prompt.quickHint')
            quickBtn.setAttribute('data-annotation-quick-char', QUICK_COMPLETIONS[qci])
            quickBtn.style.cssText = quickCharStyle
            ;(function (ch, btn) {
              btn.addEventListener('mousedown', function (e) { e.preventDefault() })
              btn.addEventListener('pointerdown', function (e) { onQuickPointerDown(e, btn) })
              btn.addEventListener('click', function () {
                if (Date.now() < quickSuppressClickUntil) return
                insertNoteText(ch)
              })
            })(QUICK_COMPLETIONS[qci], quickBtn)
            quickButtons.push(quickBtn)
            quick.appendChild(quickBtn)
          }
          function paintQuickPath() {
            for (var i = 0; i < quickButtons.length; i++) {
              var active = false
              for (var j = 0; j < quickPath.length; j++) {
                if (quickPath[j].btn === quickButtons[i]) { active = true; break }
              }
              quickButtons[i].style.outline = active ? '2px solid var(--dsw-alias-text-accent,#4c9aff)' : ''
              quickButtons[i].style.outlineOffset = active ? '1px' : ''
            }
            quickLabel.textContent = quickLabelBase + (quickPath.length > 0
              ? '：' + quickPath.map(function (entry) { return entry.ch }).join('') : '')
          }
          function addQuickPathButton(btn) {
            if (quickPath.length > 0 && quickPath[quickPath.length - 1].btn === btn) return
            quickPath.push({ btn: btn, ch: btn.getAttribute('data-annotation-quick-char') || '' })
            paintQuickPath()
          }
          function quickButtonAtPoint(x, y) {
            var hit = document.elementFromPoint(x, y)
            if (hit === null || !hit.closest) return null
            var btn = hit.closest('[data-annotation-quick-char]')
            return btn !== null && quick.contains(btn) ? btn : null
          }
          function onQuickPointerMove(e) {
            if (!quickDragging) return
            var btn = quickButtonAtPoint(e.clientX, e.clientY)
            if (btn !== null) addQuickPathButton(btn)
          }
          function endQuickDrag(commit) {
            if (!quickDragging) return
            quickDragging = false
            document.removeEventListener('pointermove', onQuickPointerMove, true)
            document.removeEventListener('pointerup', onQuickPointerUp, true)
            document.removeEventListener('pointercancel', onQuickPointerCancel, true)
            var text = quickPath.map(function (entry) { return entry.ch }).join('')
            quickPath = []
            paintQuickPath()
            quickSuppressClickUntil = Date.now() + 150
            if (commit && text !== '') insertNoteText(text)
          }
          function onQuickPointerUp(e) {
            if (!quickDragging) return
            if (e && e.preventDefault) e.preventDefault()
            endQuickDrag(true)
          }
          function onQuickPointerCancel() { endQuickDrag(false) }
          function onQuickPointerDown(e, btn) {
            if (e.button !== undefined && e.button !== 0) return
            if (quickDragging) return
            if (e.preventDefault) e.preventDefault()
            quickDragging = true
            quickPath = []
            addQuickPathButton(btn)
            document.addEventListener('pointermove', onQuickPointerMove, true)
            document.addEventListener('pointerup', onQuickPointerUp, true)
            document.addEventListener('pointercancel', onQuickPointerCancel, true)
          }
          card.appendChild(quick)
          var status = document.createElement('div')
          status.className = 'dsh-ann-voice-status'
          status.style.display = 'none'
          card.appendChild(status)
          var row = document.createElement('div')
          row.className = 'dsh-ann-row'
          var mic = iconButton('dsh-ann-icon dsh-ann-mic', ICONS.mic, t('voice.start'), toggleVoice)
          // 点麦克风不要让文本框失焦：保留光标/选区；失焦前也记下位置。
          mic.addEventListener('pointerdown', function () {
            if (ui.refs !== null && ui.refs.ta !== null
              && (document.activeElement === ui.refs.ta || ui.taSelection !== null)) {
              ui.taSelection = { start: ui.refs.ta.selectionStart, end: ui.refs.ta.selectionEnd }
            }
          })
          mic.addEventListener('mousedown', function (e) { e.preventDefault() })
          row.appendChild(mic)
          var save = document.createElement('button')
          save.type = 'button'
          save.className = 'dsh-ann-action'
          save.appendChild(ICONS.check())
          save.appendChild(document.createTextNode(t('edit.save')))
          save.addEventListener('click', saveAnnotation)
          row.appendChild(save)
          card.appendChild(row)
          if (ui.settingsOpen) {
            var panel = document.createElement('div')
            panel.className = 'dsh-ann-settings'
            var addToggle = function (key, label, hint) {
              var labelEl = document.createElement('label')
              labelEl.className = 'dsh-ann-setting'
              var input = document.createElement('input')
              input.type = 'checkbox'
              input.checked = settings[key] === true
              input.setAttribute('data-annotation-setting', key)
              input.addEventListener('change', function () {
                updateSetting(key, input.checked)
                render()
              })
              var textEl = document.createElement('span')
              textEl.appendChild(document.createTextNode(label))
              var hintEl = document.createElement('span')
              hintEl.className = 'dsh-ann-setting-hint'
              hintEl.textContent = hint
              textEl.appendChild(hintEl)
              labelEl.appendChild(input)
              labelEl.appendChild(textEl)
              return labelEl
            }
            panel.appendChild(addToggle('autoOpen', t('settings.autoOpen'), t('settings.autoOpenHint')))
            panel.appendChild(addToggle('autoVoice', t('settings.autoVoice'), t('settings.autoVoiceHint')))
            var addSelect = function (key, label, hint, options) {
              var labelEl = document.createElement('label')
              labelEl.className = 'dsh-ann-setting'
              var textEl = document.createElement('span')
              textEl.appendChild(document.createTextNode(label))
              var hintEl = document.createElement('span')
              hintEl.className = 'dsh-ann-setting-hint'
              hintEl.textContent = hint
              textEl.appendChild(hintEl)
              var select = document.createElement('select')
              select.setAttribute('data-annotation-setting', key)
              for (var oi = 0; oi < options.length; oi++) {
                var opt = document.createElement('option')
                opt.value = options[oi].value
                opt.textContent = options[oi].label
                select.appendChild(opt)
              }
              select.value = String(settings[key])
              select.addEventListener('change', function () {
                updateSetting(key, key === 'outsideClicks' ? Number(select.value) : select.value)
                render()
              })
              labelEl.appendChild(textEl)
              labelEl.appendChild(select)
              return labelEl
            }
            panel.appendChild(addSelect('outsideClicks', t('settings.outsideClicks'), t('settings.outsideClicksHint'), [
              { value: '2', label: t('settings.outsideClicksTwo') },
              { value: '1', label: t('settings.outsideClicksOne') },
            ]))
            panel.appendChild(addSelect('selectionBehavior', t('settings.selectionBehavior'), t('settings.selectionBehaviorHint'), [
              { value: 'count', label: t('settings.selectionCount') },
              { value: 'switch', label: t('settings.selectionSwitch') },
            ]))
            panel.appendChild(addSelect('affirmMode', t('settings.affirmMode'), t('settings.affirmModeHint'), [
              { value: 'ok', label: t('mode.ok') },
              { value: 'yes', label: t('mode.yes') },
              { value: 'ding', label: t('mode.ding') },
            ]))
            panel.appendChild(addSelect('replyOrganization', t('settings.replyOrganization'), t('settings.replyOrganizationHint'), [
              { value: 'auto', label: t('settings.replyAuto') },
              { value: 'per', label: t('settings.replyPer') },
              { value: 'overall', label: t('settings.replyOverall') },
            ]))
            var availability = document.createElement('div')
            availability.className = 'dsh-ann-setting-hint'
            availability.textContent = voiceSupported() ? t('settings.voiceReady') : t('settings.voiceMissing')
            panel.appendChild(availability)
            card.appendChild(panel)
          }
          if (ui.error !== null) {
            var err = document.createElement('div')
            err.className = 'dsh-ann-error'
            err.textContent = ui.error
            card.appendChild(err)
          }
          host.appendChild(card)
          ui.refs = { ta: ta, mic: mic, status: status }
          updateVoiceUi()
          // autoOpen 自动打开的编辑框先不抢焦点：原选区保留，复制键、右键、
          // 点击别处都还能取消；手动点「批注」或已与编辑框交互后照常聚焦。
          if (!ui.autoOpened || ui.interacted) {
            ta.focus()
            ta.setSelectionRange(ta.value.length, ta.value.length)
          }
          requestAnimationFrame(function () {
            if (card.isConnected) positionEditor(card, ui.pos.left, ui.pos.top)
          })
        }
      }

      function positionEditor(card, left, top) {
        ui.pos = {
          left: Math.max(8, Math.min(left, window.innerWidth - card.offsetWidth - 8)),
          top: Math.max(8, Math.min(top, window.innerHeight - card.offsetHeight - 8)),
        }
        card.style.left = ui.pos.left + 'px'
        card.style.top = ui.pos.top + 'px'
      }

      function makeEditorDraggable(head, card) {
        var drag = null
        head.addEventListener('pointerdown', function (e) {
          if (e.button !== 0 || !e.isPrimary || e.target.closest('button')) return
          var r = card.getBoundingClientRect()
          drag = { id: e.pointerId, x: e.clientX - r.left, y: e.clientY - r.top }
          head.setPointerCapture(e.pointerId)
          e.preventDefault()
        })
        head.addEventListener('pointermove', function (e) {
          if (drag === null || e.pointerId !== drag.id) return
          positionEditor(card, e.clientX - drag.x, e.clientY - drag.y)
        })
        head.addEventListener('lostpointercapture', function () { drag = null })
      }

      // ---------- 批注标记 ----------
      var markersSig = null
      function markersSignature(blockers) {
        var parts = []
        for (var i = 0; i < ui.quotes.length; i++) {
          var q = ui.quotes[i]
          var range = locateQuote(q.text, q)
          if (range === null) { parts.push(q.id + ':gone'); continue }
          var rects = quoteRects(range, q)
          for (var c = 0; c < rects.length; c++) {
            var r = rects[c]
            if (r.width === 0 || r.height === 0) continue
            parts.push(q.id + ':' + Math.round(r.left) + ',' + Math.round(r.top) + ',' + Math.round(r.width) + ',' + Math.round(r.height))
          }
          if (rects.length > 0) parts.push(q.id + ':chip')
        }
        // 遮挡区（输入框 + 会话头部）也进签名：它们改变时编号必须重走
        // 让位/隐藏，否则旧位置会被裁剪成半截残影。
        for (var b = 0; b < blockers.length; b++) {
          var br = blockers[b]
          parts.push('b:' + Math.round(br.left) + ',' + Math.round(br.top) + ',' + Math.round(br.width) + ',' + Math.round(br.height))
        }
        return parts.join('|')
      }

      /** 按 CSS Modules local 名取宿主元素的可见矩形：类名形如 `wSkVaW_header`
       *  （哈希前缀随版本变），故认「以 _<local> 收尾的 class token」，
       *  headerActions / composerSeatInner 这类同前缀兄弟名不会被误认。 */
      function hostLocalRects(local, excludeInside) {
        var out = []
        var found = document.querySelectorAll('[class*="_' + local + '"]')
        var re = new RegExp('(^|\\s)[^\\s]*_' + local + '(\\s|$)')
        for (var i = 0; i < found.length; i++) {
          var cls = found[i].getAttribute('class') || ''
          if (!re.test(cls)) continue
          if (excludeInside !== undefined && excludeInside !== null && excludeInside.contains(found[i])) continue
          var r = found[i].getBoundingClientRect()
          if (r.width <= 0 || r.height <= 0) continue
          if (r.bottom <= 0 || r.top >= window.innerHeight) continue
          out.push(r)
        }
        return out
      }

      /** 会话列的可视范围（x 轴 + 上沿）：优先 `data-conversation-scroll`（#63，
       *  data 属性跨版本稳定，已核实 0.2.0-rc.2 仍在 ui-chat/ChatView.tsx），
       *  找不到时退回 scrollBody 类名启发式取并集。侧边栏文件预览的批注与
       *  顶栏横带在 x 轴上重叠（#57），顶栏挖洞必须限制在会话列内。 */
      function conversationColumnRange() {
        var view = document.querySelector('[data-conversation-scroll]')
        var r = view !== null && typeof view.getBoundingClientRect === 'function'
          ? view.getBoundingClientRect() : null
        if (r === null || r.width <= 0) {
          var rects = hostLocalRects('scrollBody')
          if (rects.length === 0) return null
          var left = Infinity
          var right = -Infinity
          var top = Infinity
          for (var i = 0; i < rects.length; i++) {
            left = Math.min(left, rects[i].left)
            right = Math.max(right, rects[i].right)
            top = Math.min(top, rects[i].top)
          }
          return { left: left, right: right, top: top }
        }
        return { left: r.left, right: r.right, top: r.top }
      }

      /** 会盖住会话内容的宿主头部：标记层是 fixed 定位，原生绘制顺序上恒在
       *  头部之上——只有把头部区域从标记层裁掉，编号与高亮才会像会话内容
       *  一样被头部遮住。
       *  #63：只取会话列以内的部分。顶栏横带在侧边栏上方同样延伸，若整幅
       *  裁掉会把侧边栏文件批注一并裁掉；且类名启发式（_<header>）也会误中
       *  侧边栏自己的头——故逐个矩形与会话列求交，完全在列外的直接丢弃。 */
      function hostHeaderRects() {
        var col = conversationColumnRange()
        // 只认会话滚动区之外的页面头部；会话内的思考块、文件变更卡片等
        // 组件也可能有 _header 类名，不能当页面头部（否则会限制浮窗/裁切标记）。
        var scroller = document.querySelector('[data-conversation-scroll]')
        var rects = hostLocalRects('header', scroller)
        if (col === null) return []
        var out = []
        for (var i = 0; i < rects.length; i++) {
          var r = rects[i]
          var left = Math.max(r.left, col.left)
          var right = Math.min(r.right, col.right)
          if (right - left <= 0) continue
          out.push({
            left: left, right: right, top: r.top, bottom: r.bottom,
            width: right - left, height: r.bottom - r.top,
          })
        }
        return out
      }

/** 输入区（整块 composer 容器，含输入卡片与下方统计行）——不是单个
       *  `[data-composer-card]`：卡片下方那段同样被容器盖住，编号落在那里
       *  会像「显示在对话区下面」。找不到容器时退回输入卡片。 */
      function hostComposerRects() {
        var rects = hostLocalRects('composerSeat')
        if (rects.length > 0) return rects
        var card = document.querySelector('[data-composer-card]')
        if (card === null) return []
        var r = card.getBoundingClientRect()
        return r.width > 0 && r.height > 0 ? [r] : []
      }

      /** 外框保留、逐个矩形挖空（evenodd）：标记层的裁剪路径。 */
      function clipWithHoles(rects) {
        var d = 'polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0'
        for (var i = 0; i < rects.length; i++) {
          var r = rects[i]
          d += ', ' + r.left + 'px ' + r.top + 'px, ' + r.right + 'px ' + r.top + 'px, '
            + r.right + 'px ' + r.bottom + 'px, ' + r.left + 'px ' + r.bottom + 'px, '
            + r.left + 'px ' + r.top + 'px'
        }
        return d + ')'
      }

      function renderMarkers() {
        // 对整个标记层挖去输入区与会话头部区域；滚动、尺寸变化时即使原文没动也要刷新。
        var holes = hostComposerRects().concat(hostHeaderRects())
        overlay.style.clipPath = holes.length > 0 ? clipWithHoles(holes) : 'none'
        // 编号层用同一条裁剪路径兜底：编号只允许出现在会话内容可视区里，
        // 绝不压在输入框或会话头部之上（定位逻辑已先让位/隐藏，这里是保险）。
        numLayer.style.clipPath = overlay.style.clipPath
        var sig = markersSignature(holes)

        if (sig !== markersSig) {
          markersSig = sig
          overlay.textContent = ''
          numLayer.textContent = ''
          buildMarkers()
        }
      }

      function buildMarkers() {
        if (ui.quotes.length === 0) return
        var placed = []
        for (var i = 0; i < ui.quotes.length; i++) {
          var q = ui.quotes[i]
          var range = locateQuote(q.text, q)
          if (range === null) continue
          var rects = quoteRects(range, q)
          for (var c = 0; c < rects.length; c++) {
            var rect = rects[c]
            if (rect.width === 0 || rect.height === 0) continue
            var hl = document.createElement('div')
            hl.className = 'dsh-ann-hl'
            hl.style.left = rect.left + 'px'
            hl.style.top = rect.top + 'px'
            hl.style.width = rect.width + 'px'
            hl.style.height = rect.height + 'px'
            overlay.appendChild(hl)
          }
          var anchor = null
          for (var k = 0; k < rects.length; k++) {
            var r = rects[k]
            if (r.width === 0 || r.height === 0) continue
            if (r.top > -8 && r.top < window.innerHeight) { anchor = r; break }
          }
          if (anchor === null && rects.length > 0 && rects[0].width > 0) anchor = rects[0]
          if (anchor !== null) {
            var chipTop = anchor.top - 20
            if (chipTop < 4) chipTop = Math.min(anchor.top + 2, window.innerHeight - 22)
            if (chipTop < 4) chipTop = 4
            // #63：编号下限抬到会话列可视区上沿 + 4px——原文起于其下时，把落在
            // 顶栏横带里的编号压回正文区（而不是被裁成半截或整条跳过）；原文
            // 顶部已滚入顶栏之下时不钳制，仍走下方「与遮挡区相交即跳过」的
            // 逻辑（跟正文一样，滚出可视区即消失）。
            var col = conversationColumnRange()
            var chipFloor = col !== null ? col.top + 4 : 4
            if (col !== null && anchor.top >= chipFloor && chipTop < chipFloor) chipTop = chipFloor
            var chipLeft = Math.max(4, Math.min(anchor.left - 4, window.innerWidth - 24))
            // 编号只允许出现在「会话正文实际看得见」的地方：跟正文一样，滚出
            // 内容可视区就消失，绝不贴边钉住（钉住会浮在输入框上/下面的空处）。
            // 两条判据：① 落在正文滚动容器里；② 不与宿主遮挡 UI（会话头部、
            // 整块输入区）相交。任一不满足就整条不渲染——不渲染也就不会出现
            // 被裁掉半截的"阴影残影"。
            var skipChip = false
            var views = hostLocalRects('scrollBody')
            for (var vc = 0; vc < views.length; vc++) {
              var vr = views[vc]
              if (chipLeft + 26 <= vr.left || chipLeft >= vr.right) continue
              if (chipTop < vr.top || chipTop + 18 > vr.bottom) skipChip = true
              break
            }
            var blockers = hostHeaderRects().concat(hostComposerRects())
            for (var bc = 0; bc < blockers.length && !skipChip; bc++) {
              var bk = blockers[bc]
              if (chipLeft + 26 <= bk.left || chipLeft >= bk.right) continue
              if (chipTop + 18 > bk.top && chipTop < bk.bottom) skipChip = true
            }
            if (!skipChip) {
              var chip = document.createElement('div')
              chip.className = 'dsh-ann-num'
              chip.textContent = String(i + 1)
              var tries = 0
              while (tries < 12) {
                var clash = false
                for (var p = 0; p < placed.length; p++) {
                  var bp = placed[p]
                  if (Math.abs(bp.left - chipLeft) < 18 && Math.abs(bp.top - chipTop) < 18) {
                    clash = true
                    break
                  }
                }
                if (!clash) break
                chipLeft += 18
                if (chipLeft > window.innerWidth - 24) { chipLeft = 4; chipTop += 18 }
                tries++
              }
              placed.push({ left: chipLeft, top: chipTop })
              chip.style.left = chipLeft + 'px'
              chip.style.top = chipTop + 'px'
              ;(function (q) {
                chip.addEventListener('click', function (ev) {
                  ev.stopPropagation()
                  openEditorFor(q)
                })
              })(q)
              numLayer.appendChild(chip)
            }
          }
        }
      }

      // ---------- 动作 ----------
      function captureAnchor(text) {
        var anchor = {
          range: null, seqKey: '', rowHead: '', textOffset: -1,
          ctxBefore: '', ctxAfter: '',
        }
        try {
          var sel = window.getSelection()
          if (sel === null || sel.isCollapsed || sel.rangeCount === 0) return anchor
          var live = sel.getRangeAt(0)
          var liveText = live.toString()
          // 选区文本与 settle 快照一致才持有 live range；不一致（选区微变、DOM
          // 被批注芯片等装饰改写）时也绝不返回全空锚——尽力抓行级锚点
          // （seqKey/rowHead），让 locateQuote 在锚点消息内宽松重定位。
          var textMatch = liveText.trim() === text
            || liveText.trim().replace(/\s+/g, ' ') === text.replace(/\s+/g, ' ')
          if (textMatch) {
            anchor.range = live.cloneRange()
          }
          var source = documentSourceOf(live.commonAncestorContainer)
          if (source !== null) {
            anchor.sourceUrl = source.sourceUrl
            anchor.sourcePath = source.sourcePath
            anchor.textOffset = offsetOfRangeInRow(source.root, live) + liveText.indexOf(text)
            return anchor
          }
          var node = live.commonAncestorContainer
          var el = node instanceof Element ? node : (node !== null ? node.parentElement : null)
          // 主视图锚 key 为 data-chat-anchor-key；focus-chat 视图为
          // data-focus-anchor-key，两者等价（消息 seq 锚定）。
          while (el !== null && el !== document.body
            && !el.hasAttribute('data-chat-anchor-key')
            && !el.hasAttribute('data-focus-anchor-key')) {
            el = el.parentElement
          }
          if (el !== null
            && (el.hasAttribute('data-chat-anchor-key') || el.hasAttribute('data-focus-anchor-key'))) {
            anchor.seqKey = el.getAttribute('data-chat-anchor-key')
              || el.getAttribute('data-focus-anchor-key') || ''
            if (textMatch) {
              var itemText = el.textContent || ''
              var realOff = offsetOfRangeInRow(el, live)
              if (realOff >= 0) {
                anchor.textOffset = realOff
                anchor.ctxBefore = itemText.slice(Math.max(0, realOff - 24), realOff)
                anchor.ctxAfter = itemText.slice(realOff + text.length, realOff + text.length + 24)
              }
            }
          }
          var row = assistantRowOf(live.commonAncestorContainer)
          if (row !== null) {
            anchor.rowHead = (row.textContent || '').slice(0, 24)
          }
        } catch (_) { /* 抓取失败则保持空锚 */ }
        return anchor
      }

      function enterEditing(autoOpened) {
        ui.mode = 'editing'
        ui.noteDraft = ''
        ui.error = null
        ui.editingId = null
        ui.autoOpened = autoOpened === true
        ui.interacted = false
        ui.settingsOpen = false
        ui.modeDraft = normalizeModeKey(settings.defaultMode)
        ui.noteTyped = false
        ui.noteVoiceOnly = false
        ui.outsideCount = 0
        ui.pendingNextSelection = null
        ui.taSelection = null
        outsidePending = null
        ui.pendingAnchor = captureAnchor(ui.quote)
        render()
        if (settings.autoVoice) startVoice()
      }

      /** 点击角标数字 → 重新打开该批注的编辑面板（预填批注内容，可修改后保存）。 */
      function openEditorFor(q) {
        cancelVoice()
        ui.mode = 'editing'
        ui.quote = q.text
        ui.source = q
        ui.noteDraft = q.note !== undefined ? q.note : ''
        ui.error = null
        ui.editingId = q.id
        ui.autoOpened = false
        ui.interacted = false
        ui.settingsOpen = false
        ui.modeDraft = normalizeModeKey(q.mode)
        ui.noteTyped = ui.noteDraft.trim() !== ''
        ui.noteVoiceOnly = false
        ui.outsideCount = 0
        ui.pendingNextSelection = null
        ui.taSelection = null
        outsidePending = null
        ui.pendingAnchor = null
        var range = locateQuote(q.text, q)
        var rect = range !== null ? range.getBoundingClientRect() : null
        ui.pos = rect !== null && rect.width > 0
          ? placeAbove(rect, 40)
          : { left: 8, top: 8 }
        render()
      }

      /** 组装批注块；只有附带正文时才添加「提问：」分隔标记。 */
      function resolveReplyOrganization() {
        if (settings.replyOrganization === 'per' || settings.replyOrganization === 'overall') {
          return settings.replyOrganization
        }
        var hasDecision = false
        for (var i = 0; i < ui.quotes.length; i++) {
          if (isAffirmModeKey(ui.quotes[i].mode)) { hasDecision = true; break }
        }
        return (hasDecision || ui.quotes.length > 5) ? 'overall' : 'per'
      }

      function buildBlock(hasQuestion) {
        var n = ui.quotes.length
        var parts = ui.quotes.map(function (q, i) {
          var marker = isAffirmModeKey(q.mode) ? affirmMarkerKey(settings.affirmMode) : normalizeModeKey(q.mode)
          var s = (i + 1) + '. [' + marker + '] ' + quoteWithSource(q).replace(/\n/g, '\n   ')
          if (q.note !== undefined && q.note.trim() !== '') {
            s += '\n   ' + t('block.notePrefix') + q.note.replace(/\n/g, '\n    ')
          }
          return s
        })
        var organization = resolveReplyOrganization()
        var formatKey = hasQuestion
          ? (organization === 'overall' ? 'block.formatOverall' : 'block.format')
          : (organization === 'overall' ? 'block.formatOverallOnly' : 'block.formatOnly')
        return t(hasQuestion ? 'block.head' : 'block.headOnly', { n: n }) + '\n\n'
          + parts.join('\n\n')
          + '\n\n' + t('block.modeNote', {
            marker: affirmMarkerKey(settings.affirmMode),
            label: modeButtonText('affirm'),
          })
          + '\n\n' + t(formatKey, { n: n })
          + (hasQuestion ? '\n\n' + t('block.marker') : '')
      }

      function shouldAttachForEnter(e, draft) {
        return !(e.ctrlKey || e.metaKey) || draft.trim() === ''
      }

      /** 裸斜杠开头的草稿按宿主约定是命令（/goal、/model 等）：
       *  宿主输入机靠「草稿以命令 token 开头」维持命令声明。 */
      function isCommandDraft(draft) {
        return draft.trimStart().charAt(0) === '/'
      }

      /** 合成结束后的保护窗只拦住原本会携带批注的提交。
       *  原生合成信号仍交给宿主编辑器，草稿读取不改动合成文本。 */
      function shouldGuardImeEnter(e) {
        if (imeClearTimer === null || e.isComposing === true || e.keyCode === 229) return false
        var current = readCurrentSessionId()
        if (current === undefined) return false
        try {
          var scoped = sessions.scope(current)
          if (scoped === undefined) return false
          var draft = ctx.conversation.input.for(scoped).state.getSnapshot().draft || ''
          return shouldAttachForEnter(e, draft) && !isCommandDraft(draft)
        } catch (_) { return false }
      }

      /** 提交前把批注块拼进 composer 草稿（随回车一起发送）。
       *  返回 true 表示批注块已在草稿中（本次刚拼入，或之前已拼入未发送）。 */
      function attachAndSend(e) {
        var current = readCurrentSessionId()
        if (current === undefined) {
          console.warn('[annotation] 无法确定当前会话，批注未拼入草稿')
          showToast(t('toast.noSession'))
          return false
        }
        try {
          var scoped = sessions.scope(current)
          if (scoped === undefined) {
            console.warn('[annotation] 当前会话 scope 不可用，批注未拼入草稿')
            showToast(t('toast.noSession'))
            return false
          }
          var shell = ctx.conversation.input.for(scoped)
          var st = shell.state.getSnapshot()
          var draft = st.draft || ''
          if (!shouldAttachForEnter(e, draft)) return false
          // 斜杠命令不拼批注（issue #20）：批注块前置会破坏命令 token 前缀，
          // 宿主 watchClaim 释放声明后 /goal 被降级为普通消息；后置追加则会
          // 把块原样并入命令参数。命令草稿原样放行，批注保留待下一条消息。
          if (isCommandDraft(draft)) {
            showToast(t('toast.skipCommand'))
            return false
          }
          logPendingDebug('attach', ui.quotes)
          // 草稿已含批注块（上次追加未发送）→ 不重复追加（zh/en 双哨兵）。
          if (hasAnnotationBlock(draft)) {
            annotationAttached = true
            return true
          }
          var hasQuestion = draft.trim() !== ''
          var block = buildBlock(hasQuestion)
          shell.setDraft(block + (hasQuestion ? '\n' + draft : ''))
          annotationAttached = true
          console.log('[annotation] 批注块已拼入草稿，回车将随消息发送（' + ui.quotes.length + ' 条）')
          return true
        } catch (err) {
          console.warn('[annotation] 批注拼稿失败：', err)
          showToast(t('toast.attachFail') + (err && err.message ? err.message : err))
          return false
        }
      }

      // 批注保存/删除完成后把焦点还给 composer 输入框（光标在末尾），
      // 用户可直接回车发送，无需再点一下输入框。
      // preventScroll：长会话中选中文字时输入框可能在视口外，默认 focus
      // 会强制滚动页面（视觉上"卡一下"）；延迟一帧让卡片关闭动画先完成，
      // 焦点回归更平滑。
      function focusComposer() {
        var input = document.querySelector('[data-composer-card] [data-composer-input]')
        if (!(input instanceof HTMLElement) || !input.isContentEditable) return
        requestAnimationFrame(function () {
          if (!input.isConnected) return
          input.focus({ preventScroll: true })
          var selection = window.getSelection()
          if (selection !== null) {
            selection.selectAllChildren(input)
            selection.collapseToEnd()
          }
        })
      }

      function saveAnnotation(options) {
        var opts = options && typeof options === 'object' ? options : {}
        var skipFocus = opts.skipFocus === true
        var resumeSelection = opts.resumeSelection === true
        var pendingNextSelection = resumeSelection ? ui.pendingNextSelection : null
        if (voice.phase !== 'idle') cancelVoice()
        var text = ui.quote
        if (text === '') { ui.error = t('error.noSelection'); render(); return }
        var note = ui.noteDraft.trim()
        // 编辑已有批注（点击角标进入）：按 id 更新批注内容。
        if (ui.editingId !== null) {
          for (var ei = 0; ei < ui.quotes.length; ei++) {
            if (ui.quotes[ei].id === ui.editingId) {
              ui.quotes[ei].note = note
              ui.quotes[ei].mode = normalizeModeKey(ui.modeDraft)
              ui.editingId = null
              ui.pendingAnchor = null
              ui.noteDraft = ''
              ui.error = null
              writeCurrentPendingQuotes()
              logPendingDebug('save-edit', ui.quotes)
              closeToolbar()
              updateChip()
              renderMarkers()
              if (!skipFocus) focusComposer()
              if (resumeSelection) resumeSelectionAfterAutoSave(text, pendingNextSelection)
              return
            }
          }
          ui.editingId = null
        }
        if (!ui.quotes.some(function (q) { return q.text === text && (q.sourceUrl || '') === (ui.pendingAnchor && ui.pendingAnchor.sourceUrl || '') })) {
          var a = ui.pendingAnchor || { range: null, seqKey: '', rowHead: '', textOffset: -1, ctxBefore: '', ctxAfter: '' }
          var capturedContext = captureReplyContextForQuote(a.range, text, a)
          ui.quotes.push({
            id: 'q-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
            text: text,
            note: note,
            mode: normalizeModeKey(ui.modeDraft),
            range: a.range,
            ...(a.sourceUrl ? { sourceUrl: a.sourceUrl, sourcePath: a.sourcePath } : {}),
            seqKey: a.seqKey,
            rowHead: a.rowHead,
            textOffset: a.textOffset,
            ctxBefore: a.ctxBefore,
            ctxAfter: a.ctxAfter,
            context: capturedContext,
          })
        }
        writeCurrentPendingQuotes()
        logPendingDebug('save', ui.quotes)
        ui.pendingAnchor = null
        ui.noteDraft = ''
        ui.error = null
        closeToolbar()
        updateChip()
        renderMarkers()
        if (!skipFocus) focusComposer()
        if (resumeSelection) resumeSelectionAfterAutoSave(text, pendingNextSelection)
      }

      /** 全局默认模式为肯定时，选中文字直接保存一条空批注，不打开小窗。 */
      function autoAnnotateSelectedAffirm() {
        if (!settings.autoOpen || !isAffirmModeKey(normalizeModeKey(settings.defaultMode))) return false
        if (ui.mode !== 'closed') return false
        var text = ui.quote
        if (text === '') return false
        var anchor = captureAnchor(text)
        var duplicate = ui.quotes.some(function (q) {
          return q.text === text && (q.sourceUrl || '') === (anchor.sourceUrl || '')
        })
        if (duplicate) return true
        // 借用统一保存路径，但不 render 编辑框：暂时标记 editing 让 closeToolbar 正常收尾。
        ui.mode = 'editing'
        ui.modeDraft = 'affirm'
        ui.noteDraft = ''
        ui.editingId = null
        ui.autoOpened = false
        ui.interacted = false
        ui.settingsOpen = false
        ui.pendingAnchor = anchor
        ui.pendingNextSelection = null
        ui.error = null
        saveAnnotation({ skipFocus: true })
        return true
      }

      function removeQuote(id) {
        ui.quotes = ui.quotes.filter(function (q) { return q.id !== id })
        writeCurrentPendingQuotes()
        updateChip()
        render()
        renderMarkers()
        // 面板正在显示时同步重建：否则删掉的条目还留在面板里，必须重新 hover 才消失。
        if (tipOwner === chipLayer) showChipTip()
      }

      function closeToolbar() {
        if (ui.mode === 'closed') return
        cancelVoice()
        clearSettle()
        ui.mode = 'closed'
        ui.autoOpened = false
        ui.interacted = false
        ui.settingsOpen = false
        ui.outsideCount = 0
        ui.pendingNextSelection = null
        ui.taSelection = null
        outsidePending = null
        ui.error = null
        ui.busy = false
        ui.lastKey = ''
        ui.editingId = null
        render()
      }

      // ---------- 输入框底部工具行的批注计数（N 条批注 · 悬浮看全部内容） ----------
      var CHIP_FLOAT_STYLE = 'position:fixed;z-index:60;display:none;align-items:center;gap:4px;height:22px;padding:0 10px;border-radius:11px;border:1px solid var(--dsw-alias-border-inverted);background:var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));box-shadow:var(--dsw-shadow-lv3);font-family:var(--dsw-font-family,system-ui);font-size:11px;color:var(--dsw-alias-label-primary);cursor:default;animation:dsh-ann-pop .12s var(--ds-ease-in-out, ease);'
      var chipLayer = document.createElement('div')
      chipLayer.setAttribute('data-annotation-chip', '')
      chipLayer.style.cssText = CHIP_FLOAT_STYLE
      document.body.appendChild(chipLayer)
      // conversation.input.right 槽位（输入框底部工具行右侧控件组的最左端、模型选择器左侧，
      // 视觉上接近中间）挂载后接管 chipLayer；卸载时退回 body 上的悬浮位置。
      var chipSlot = null
      var tipLayer = document.createElement('div')
      tipLayer.setAttribute('data-annotation-tip-layer', '')
      document.body.appendChild(tipLayer)
      // tipLayer 是三类悬浮面板（输入框胶囊 / 气泡标签 / 回复芯片）共享的单例容器。
      // 记录当前面板的归属元素：任何清空都必须指名归属，无归属清空会误杀用户
      // 正在观看的面板——宿主 layout mutation 会高频触发 updateChip，面板刚显示
      // 就被抹掉（表现为「芯片显示内容后直接消失」）。
      var tipOwner = null
      // 输入框上方批注列表浮窗的滚动位置记忆（隐藏后再次悬停时恢复）。
      var chipTipScrollTop = 0
      function clearTip(owner) {
        if (owner !== undefined && tipOwner !== owner) return
        if (tipOwner === chipLayer) {
          var current = tipLayer.firstElementChild
          if (current !== null && typeof current.scrollTop === 'number') chipTipScrollTop = current.scrollTop
        }
        tipLayer.textContent = ''
        tipOwner = null
      }
      function presentTip(owner, el) {
        if (tipOwner === chipLayer) {
          var current = tipLayer.firstElementChild
          if (current !== null && typeof current.scrollTop === 'number') chipTipScrollTop = current.scrollTop
        }
        tipLayer.textContent = ''
        tipLayer.appendChild(el)
        tipOwner = owner
      }
      // 共享容器的监听器只注册一次（sharedTipMouseEnter / sharedTipMouseLeave）。
      // 气泡标签与回复芯片会被反复重建：原先每个面板在 mouseenter 里都往共享容器
      // 追加一对监听器却从不移除，每重建一代净增两个闭包（持有已废弃的 grace 定时器
      // 与被移出 DOM 的触发元素）。这里改为两处固定监听器 + 一个「当前面板的关闭钩子」
      // 指针（tipActiveHide），由面板在 mouseenter 时登记，真正关闭后解除。
      var tipActiveHide = null
      function sharedTipMouseEnter() {
        if (tipActiveHide === null) return
        tipActiveHide.keep()
      }
      function sharedTipMouseLeave() {
        if (tipActiveHide === null) return
        tipActiveHide.hide()
      }
      tipLayer.addEventListener('mouseenter', sharedTipMouseEnter)
      tipLayer.addEventListener('mouseleave', sharedTipMouseLeave)
      var observedComposer = null
      var composerObserver = typeof ResizeObserver === 'function'
        ? new ResizeObserver(onLayoutChange)
        : null

      /** 待发送胶囊必须让开整个输入区：队列的「立即发送」按钮在卡片上方
       *  的 dock 内（#60）。优先稳定的 data hook，旧宿主认完整 CSS local，
       *  不能误中 composerSeatInner；没有 seat 的宿主仍以输入卡片为锚。 */
      function composerSeatOf(card) {
        var seat = card.closest('[data-composer-seat]')
        if (seat !== null) return seat
        for (var el = card.parentElement; el !== null; el = el.parentElement) {
          if (/(^|\s)\S*_composerSeat(\s|$)/.test(el.getAttribute('class') || '')) return el
        }
        return card
      }

      function updateChip() {
        if (ui.quotes.length === 0) {
          chipTipScrollTop = 0
          chipLayer.style.display = 'none'
          clearTip(chipLayer)
          return
        }
        chipLayer.textContent = ''
        // 输入框底部工具行右侧控件组的最左端（视觉上接近中间）：只放批注图标，
        // 条数作为右上角角标，避免和模型/保存控件抢宽度；悬停仍打开完整列表浮窗。
        if (chipSlot !== null && chipLayer.parentNode === chipSlot) {
          chipLayer.appendChild(svgStroke([
            'M2.5 13.5l.7-3.2L10.8 2.7a1.2 1.2 0 0 1 1.7 0l.8.8a1.2 1.2 0 0 1 0 1.7L5.7 12.8l-3.2.7Z',
            'M9.9 3.6l2.5 2.5',
          ], '0 0 16 16'))
          var badge = document.createElement('span')
          badge.className = 'dsh-ann-chip-badge'
          badge.textContent = ui.quotes.length > 99 ? '99+' : String(ui.quotes.length)
          chipLayer.appendChild(badge)
          chipLayer.setAttribute('aria-label', t('tip.title', { n: ui.quotes.length }))
          chipLayer.style.display = 'flex'
          return
        }
        var b = document.createElement('b')
        b.style.cssText = 'color:var(--dsw-alias-text-accent,#4c9aff);font-weight:700;'
        b.textContent = String(ui.quotes.length)
        chipLayer.appendChild(b)
        chipLayer.appendChild(document.createTextNode(plural('chip.count', ui.quotes.length)))
        var card = document.querySelector('[data-composer-card]')
        var seat = card === null ? null : composerSeatOf(card)
        if (seat !== observedComposer) {
          if (composerObserver !== null) composerObserver.disconnect()
          observedComposer = seat
          // 队列增加/展开时卡片尺寸可能完全不变，要观察包含 dock 的 seat。
          if (composerObserver !== null && seat !== null) composerObserver.observe(seat)
        }
        if (card === null) {
          chipLayer.style.display = 'none'
          clearTip(chipLayer)
          return
        }
        var r = card.getBoundingClientRect()
        if (r.width === 0 || r.height === 0 || r.right <= 0 || r.bottom <= 0
          || r.left >= window.innerWidth || r.top >= window.innerHeight) {
          chipLayer.style.display = 'none'
          clearTip(chipLayer)
          return
        }
        // display:none 时 offsetWidth 为 0；先显示再量，首帧也能正确对齐长文案。
        chipLayer.style.display = 'flex'
        var w = chipLayer.offsetWidth || 80
        var h = chipLayer.offsetHeight || 24
        var top = Math.min(r.top, seat.getBoundingClientRect().top) - h - 6
        // 不能把胶囊钳回 seat 内而遮住队列控件；空间恢复后下一次布局刷新会重显。
        if (top < 8) {
          chipLayer.style.display = 'none'
          clearTip(chipLayer)
          return
        }
        chipLayer.style.left = Math.max(8, Math.min(r.right - w - 12, window.innerWidth - w - 8)) + 'px'
        chipLayer.style.top = top + 'px'
      }

      // 悬停宽限：标签与面板间有间隙，鼠标跨越间隙的瞬间不在任何元素上——
      // 离开后给 250ms 宽限期，期间进入面板则取消关闭（官方 HoverCard 的
      // pointer-grace 同款思路），同时杜绝闪烁循环。
      //
      // 但固定 250ms 只是「赌手快」：面板定位是 r.bottom + 6 或 r.top - h - 6，
      // 与触发元素之间有 6px 间隙，指针停在间隙里把宽限走满，面板照样消失；
      // 触摸板细调或系统卡顿更容易命中。这里改成确定性判定：宽限到点时复查
      // **实时**指针位置，只要还在「触发元素 + 面板 + 间隙容差」的并集内就不关闭。
      //
      // 必须用实时坐标：mouseleave 事件的 clientX/clientY 是离开那一刻的，
      // 250ms 后再拿它判断会读到过期位置，等于没判。
      var TIP_GAP_TOLERANCE = 10
      var livePointerX = null
      var livePointerY = null
      function onTipPointerMove(e) {
        livePointerX = e.clientX
        livePointerY = e.clientY
      }
      document.addEventListener('pointermove', onTipPointerMove, true)
      function pointerInsideRect(r) {
        if (r === undefined || r === null) return false
        if (livePointerX === null || livePointerY === null) return false
        return livePointerX >= r.left - TIP_GAP_TOLERANCE && livePointerX <= r.right + TIP_GAP_TOLERANCE
          && livePointerY >= r.top - TIP_GAP_TOLERANCE && livePointerY <= r.bottom + TIP_GAP_TOLERANCE
      }
      /** 实时指针是否仍在任一已展开面板内（含间隙容差）。 */
      function pointerWithinTipLayer() {
        for (var i = 0; i < tipLayer.childNodes.length; i++) {
          var node = tipLayer.childNodes[i]
          if (node.nodeType !== 1 || typeof node.getBoundingClientRect !== 'function') continue
          if (pointerInsideRect(node.getBoundingClientRect())) return true
        }
        return false
      }
      /** 关不关面板的统一判据：指针还在面板上或触发元素上就保持展开。 */
      function shouldKeepTipOpen(trigger) {
        if (pointerWithinTipLayer()) return true
        if (trigger === undefined || trigger === null) return false
        if (typeof trigger.getBoundingClientRect !== 'function') return false
        return pointerInsideRect(trigger.getBoundingClientRect())
      }
      var hoverGrace = null
      // 触发元素由调用方传入：面板留在 DOM 里时指针常常停在触发元素上
      // （还没移进面板），只判面板矩形会误关。
      function scheduleHide(trigger) {
        if (hoverGrace !== null) clearTimeout(hoverGrace)
        hoverGrace = setTimeout(function () {
          hoverGrace = null
          if (shouldKeepTipOpen(trigger)) return
          releaseActiveTip()
          clearTip(chipLayer)
        }, 250)
      }
      function cancelHide() {
        if (hoverGrace !== null) { clearTimeout(hoverGrace); hoverGrace = null }
      }
      /** 面板已真正关闭时解除登记：此后共享容器上的 mouseenter/leave 不再有对象可派发。 */
      function releaseActiveTip() {
        tipActiveHide = null
      }
      chipLayer.addEventListener('mouseenter', function () {
        cancelHide()
        showChipTip()
        tipActiveHide = { keep: cancelHide, hide: function () { scheduleHide(chipLayer) } }
      })
      chipLayer.addEventListener('mouseleave', function () { scheduleHide(chipLayer) })

      /** 正文列（DSH 消息列）的矩形；找不到宿主布局时返回 null。 */
      function bodyContentRect() {
        var best = null
        var columns = document.querySelectorAll('[data-chat-flow]')
        for (var i = 0; i < columns.length; i++) {
          var rect = columns[i].getBoundingClientRect()
          if (rect.width > 0 && (best === null || rect.width > best.width)) {
            best = { left: rect.left, width: rect.width }
          }
        }
        return best
      }

      // 按显示顺序单向移动；到顶/到底停住，不首尾循环。
      function stepModeKey(current, dir) {
        var order = ['ask', 'affirm', 'supplement', 'change']
        var idx = order.indexOf(current)
        if (idx < 0) idx = 0
        var next = idx + (dir > 0 ? 1 : -1)
        if (next < 0 || next >= order.length) return current
        return order[next]
      }

      /** 模式按钮的文字：肯定按钮按设置显示为「好」「对」或「定」，内部始终是 affirm。 */
      function modeButtonText(key) {
        if (key === 'affirm') return t('mode.' + settings.affirmMode)
        return t('mode.' + key)
      }
      function modeButtonHint(key) {
        if (key === 'ask') return t('mode.askHint')
        if (key === 'affirm') return t('mode.affirmHint')
        return t('mode.' + key + 'Hint')
      }

      // 快速补全只保留这三个单字；点击依次插入，供用户自行组合（如 何用、何知）。
      var QUICK_COMPLETIONS = ['何', '用', '知']

      function insertNoteText(text) {
        if (ui.mode !== 'editing' || typeof text !== 'string' || text === '') return
        applyVoiceText(text, true, false)
      }

      function paintEditorModeButtons(key) {
        var buttons = host.querySelectorAll('[data-annotation-mode]')
        for (var b = 0; b < buttons.length; b++) {
          var active = buttons[b].getAttribute('data-annotation-mode') === key
          buttons[b].setAttribute('aria-pressed', active ? 'true' : 'false')
        }
      }

      function applyEditorModeKey(key) {
        ui.modeDraft = key
        paintEditorModeButtons(key)
      }

      /** 点模式直接完成：取消语音并保存；纯语音草稿直接丢弃，手写内容保留。 */
      function completeEditingByMode() {
        if (ui.mode !== 'editing') return false
        if (ui.noteVoiceOnly) {
          ui.noteDraft = ''
          ui.noteVoiceOnly = false
        }
        saveAnnotation()
        return true
      }

      /** 鼠标停在模式控件上时，滚轮独立切换模式，不滚动会话。 */
      function attachModeWheel(el, onStep) {
        var accumulated = 0
        el.addEventListener('wheel', function (e) {
          if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
          var delta = e.deltaY
          if (delta === 0) delta = e.deltaX
          if (delta === 0) return
          e.preventDefault()
          e.stopPropagation()
          accumulated += delta
          if (Math.abs(accumulated) < 24) return
          var direction = accumulated > 0 ? 1 : -1
          accumulated = 0
          onStep(direction)
        }, { passive: false })
      }

      function applyGlobalModeKey(key) {
        updateSetting('defaultMode', key)
        updateModeRail()
      }

      // ---------- 全局模式栏（正文左侧） ----------
      var modeRail = document.createElement('div')
      modeRail.setAttribute('data-annotation-mode-rail', '')
      modeRail.setAttribute('role', 'group')
      modeRail.style.cssText = 'position:fixed;z-index:50;display:none;flex-direction:column;align-items:stretch;gap:3px;padding:4px;border-radius:12px;border:1px solid var(--dsw-alias-border-inverted);background:var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));box-shadow:var(--dsw-shadow-lv3);font-family:var(--dsw-font-family,system-ui);font-size:var(--dsh-content-font-size,14px);opacity:.82;'
      var modeRailButtons = {}
      var modeRailKeys = ['ask', 'affirm', 'supplement', 'change']
      function paintModeRailButton(btn, active) {
        btn.setAttribute('aria-pressed', active ? 'true' : 'false')
      }
      for (var mri = 0; mri < modeRailKeys.length; mri++) {
        ;(function (key) {
          var btn = document.createElement('button')
          btn.type = 'button'
          btn.className = 'dsh-ann-mode-btn'
          btn.setAttribute('aria-pressed', 'false')
          btn.setAttribute('data-annotation-rail-mode', key)
          btn.addEventListener('click', function () { applyGlobalModeKey(key) })
          modeRailButtons[key] = btn
          modeRail.appendChild(btn)
        })(modeRailKeys[mri])
      }
      attachModeWheel(modeRail, function (dir) {
        var current = normalizeModeKey(settings.defaultMode)
        var nextMode = stepModeKey(current, dir)
        if (nextMode === current) return
        applyGlobalModeKey(nextMode)
      })
      document.body.appendChild(modeRail)

      function updateModeRail() {
        if (!modeRail) return
        modeRail.setAttribute('aria-label', t('mode.label'))
        for (var i = 0; i < modeRailKeys.length; i++) {
          var key = modeRailKeys[i]
          var btn = modeRailButtons[key]
          if (btn === undefined) continue
          btn.textContent = modeButtonText(key)
          btn.title = modeButtonHint(key)
          btn.setAttribute('aria-label', modeButtonHint(key))
          paintModeRailButton(btn, normalizeModeKey(settings.defaultMode) === key)
        }
        var content = bodyContentRect()
        if (content === null) {
          modeRail.style.display = 'none'
          return
        }
        modeRail.style.visibility = 'hidden'
        modeRail.style.display = 'flex'
        var railWidth = modeRail.offsetWidth || 34
        var left = content.left - railWidth - 12
        if (left < 8) {
          modeRail.style.display = 'none'
          modeRail.style.visibility = ''
          return
        }
        var railHeight = modeRail.offsetHeight || 96
        var scroller = document.querySelector('[data-conversation-scroll]')
        var mid = window.innerHeight / 2
        if (scroller !== null) {
          var sr = scroller.getBoundingClientRect()
          if (sr.height > 0) mid = sr.top + sr.height / 2
        }
        modeRail.style.left = Math.round(left) + 'px'
        modeRail.style.top = Math.round(Math.max(8, Math.min(window.innerHeight - railHeight - 8, mid - railHeight / 2))) + 'px'
        modeRail.style.visibility = ''
      }

      function showChipTip() {
        if (ui.quotes.length === 0) return
        var el = document.createElement('div')
        el.className = 'dsh-ann-tip'
        el.style.cssText = 'position:fixed;z-index:70;box-sizing:border-box;width:420px;max-width:calc(100vw - 16px);padding:10px 12px;border-radius:12px;border:1px solid var(--dsw-alias-border-inverted);background:var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));box-shadow:var(--dsw-shadow-lv3);font-family:var(--dsw-font-family,system-ui);font-size:var(--dsh-content-font-size,14px);line-height:1.5;color:var(--dsw-alias-label-primary);'
        var head = document.createElement('div')
        head.style.cssText = 'font-weight:600;margin-bottom:6px;'
        head.textContent = t('tip.title', { n: ui.quotes.length })
        el.appendChild(head)
        for (var i = 0; i < ui.quotes.length; i++) {
          var q = ui.quotes[i]
          var item = document.createElement('div')
          item.style.cssText = 'padding:6px 0;border-top:1px solid var(--dsw-alias-border-strong,#444);'
          var num = document.createElement('span')
          num.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;margin-right:6px;border-radius:9px;background:var(--dsw-alias-text-accent,#4c9aff);color:#fff;font-size:var(--dsh-content-font-size,14px);font-weight:700;'
          num.textContent = String(i + 1)
          var modeKey = normalizeModeKey(q.mode)
          var modeTag = document.createElement('span')
          modeTag.style.cssText = 'display:inline-block;margin-right:6px;padding:0 6px;border:1px solid var(--dsw-alias-border-inverted);border-radius:6px;font-size:var(--dsh-content-font-size,14px);line-height:1.4;color:var(--dsw-alias-label-secondary);'
          modeTag.textContent = modeButtonText(modeKey)
          modeTag.title = modeButtonHint(modeKey)
          var body = document.createElement('span')
          body.style.cssText = 'font-size:var(--dsh-content-font-size,14px);line-height:1.5;color:var(--dsw-alias-label-tertiary);'
          body.textContent = truncate(quoteWithSource(q), 100)
          item.appendChild(num)
          item.appendChild(modeTag)
          item.appendChild(body)
          if (q.note !== undefined && q.note.trim() !== '') {
            var note = document.createElement('div')
            note.style.cssText = 'font-size:var(--dsh-content-font-size,14px);color:var(--dsw-alias-label-secondary);margin:2px 0 0 24px;word-break:break-word;'
            note.textContent = t('tip.notePrefix') + truncate(q.note, 60)
            item.appendChild(note)
          }
          var del = document.createElement('button')
          del.type = 'button'
          del.textContent = t('tip.del')
          del.style.cssText = 'margin-left:8px;background:transparent;border:1px solid rgba(255,107,107,.4);color:#ff8a8a;border-radius:6px;font-size:var(--dsh-content-font-size,14px);cursor:pointer;padding:2px 8px;'
          ;(function (qid) {
            del.addEventListener('click', function (ev) {
              ev.stopPropagation()
              removeQuote(qid)
            })
          })(q.id)
          item.appendChild(del)
          el.appendChild(item)
        }
        var content = bodyContentRect()
        var r2 = chipLayer.getBoundingClientRect()
        var gap = 8
        var w2
        var left2
        if (content !== null) {
          // 与正文列完全同宽同左边界；面板仍位于胶囊上方。
          w2 = Math.max(240, Math.min(content.width, window.innerWidth - 16))
          left2 = Math.max(8, Math.min(content.left, window.innerWidth - w2 - 8))
        } else {
          w2 = Math.max(240, Math.min(420, window.innerWidth - 16))
          // 找不到正文列时退回：右边缘对齐胶囊，向左展开。
          left2 = Math.max(8, Math.min(r2.right - w2, window.innerWidth - w2 - 8))
        }
        // 浮窗只允许出现在正文可见区里（避开会话头部与整块输入区）：批注条数多
        // 时先把它限制在这个高度内、内部滚动——否则十来个批注会把浮窗顶出屏幕
        // 或压到输入框上，看起来就是"浮窗显示错乱"。
        var topLimit = gap
        // 上边界用会话滚动区上沿，而不是扫所有 _header 类名（会话内
        // 思考块/文件变更卡片的 header 会把浮窗错误地卡在正文中间）。
        var scroller = document.querySelector('[data-conversation-scroll]')
        if (scroller !== null) {
          var sr = scroller.getBoundingClientRect()
          if (sr.height > 0 && sr.top > 0) topLimit = Math.max(gap, Math.round(sr.top) + 4)
        }
        // 强制出现在胶囊上方（只在高度不足时在内部滚动）。
        var room = Math.max(80, Math.round(r2.top - gap - topLimit))
        // 至少高一点：内容很少时也保持最小高度（受可用空间约束）。
        var minHeight = Math.min(180, room)
        el.style.minHeight = minHeight + 'px'
        el.style.maxHeight = room + 'px'
        el.style.overflowY = 'auto'
        el.style.width = w2 + 'px'
        el.addEventListener('scroll', function () {
          if (tipOwner === chipLayer) chipTipScrollTop = el.scrollTop
        })
        presentTip(chipLayer, el)
        var h2 = Math.min(el.offsetHeight || 120, room)
        var top = Math.max(topLimit, r2.top - h2 - gap)
        el.style.left = left2 + 'px'
        el.style.top = Math.round(top) + 'px'
        el.scrollTop = chipTipScrollTop
      }

      // ---------- 发送完成监听（草稿从有内容变空 → 清空批注集） ----------
      var inputUnsub = null
      // 仅当批注块真正拼入过草稿（用户按过回车）才在草稿清空时清除批注，
      // 避免普通草稿编辑（打字后删字）误触发「已发送」判定而清空批注集。
      var annotationAttached = false
      var inputWatchTimer = null
      function tryWatchInputDraft(id) {
        try {
          var sc = sessions.scope(id)
          if (sc === undefined) return false
          var sh = ctx.conversation.input.for(sc)
          if (sh === undefined || sh === null || typeof sh.state.subscribe !== 'function') return false
          var hadDraft = false
          inputUnsub = sh.state.subscribe(function () {
            var d = (sh.state.getSnapshot().draft || '').trim()
            var wasHad = hadDraft
            hadDraft = d !== ''
            if (ui.quotes.length === 0) return
            // 发送完成：草稿从有内容变空 → 脚标消失、编号下次从 1 开始；
            // 同时在刚发出的用户消息气泡上贴「N 条批注」标签。
            if (wasHad && d === '' && annotationAttached) {
              var sentItems = ui.quotes.map(function (q) {
                return {
                  text: quoteWithSource(q), note: q.note || '',
                  seqKey: q.seqKey || '', rowHead: q.rowHead || '',
                  textOffset: Number.isFinite(q.textOffset) ? q.textOffset : -1,
                  ctxBefore: q.ctxBefore || '', ctxAfter: q.ctxAfter || '',
                  context: q.context || null,
                  mode: normalizeModeKey(q.mode),
                  ...(q.sourceUrl ? { sourceUrl: q.sourceUrl, sourcePath: q.sourcePath } : {}),
                }
              })
              logPendingDebug('clear', ui.quotes)
              ui.quotes = []
              annotationAttached = false
              writeCurrentPendingQuotes()
              clearTip(chipLayer)
              updateChip()
              renderMarkers()
              pendingDeco.push({ items: sentItems })
              kickDecorate()
            }
          })
          return true
        } catch (_) { inputUnsub = null; return false }
      }
      // 发送清空只认这里的「草稿有→空」迁移（装饰扫描不再兜底，见 decorateAll）。
      // 插件可能先于会话加载完成：current 未定、scope/input 尚不可用时订阅会失败，
      // 必须每秒重试直到挂上，否则一次发送的清空被漏掉，已发送的批注会永远留在
      // 待发送集里，之后每次 Enter 都重新拼进草稿。
      function watchInputDraft() {
        if (inputWatchTimer !== null) { clearInterval(inputWatchTimer); inputWatchTimer = null }
        if (typeof inputUnsub === 'function') { inputUnsub(); inputUnsub = null }
        // 会话切换时旧 scope 的订阅由上层先释放，这里只负责挂上当前会话；
        // 切换后若 scope 尚不可用，仍靠下方的 1s 重试补齐（同 watchInputDraft 原有语义）。
        // 注意：切换后必须重新订阅新会话的草稿，否则“草稿有→空”的发送清空权威会
        // 继续监听旧会话，新会话发送后待发送批注永远不清（每次 Enter 重复拼稿）。
        var id = readCurrentSessionId()
        if (id !== undefined && tryWatchInputDraft(id)) return
        inputWatchTimer = setInterval(function () {
          var cur = readCurrentSessionId()
          if (cur !== undefined && tryWatchInputDraft(cur)) {
            clearInterval(inputWatchTimer)
            inputWatchTimer = null
          }
        }, 1000)
      }

      /** 把批注块文本从用户消息气泡里藏掉（模型消息内容不受影响）：
       *  用户气泡是纯文本渲染（MessageText，单个文本节点），
       *  找到最后一个「\n提问：」（老格式回退「\n问题：」），
       *  保留其后的用户问题，整块批注文本从 DOM 移除。
       *  返回是否成功（内容未渲染完时返回 false，轮询稍后重试）。 */
      function hideAnnotationBlock(row) {
        try {
          var bubble = row.querySelector('[class*="bubble"]')
          if (bubble === null) return false
          var nodes = []
          var full = ''
          var walker = document.createTreeWalker(bubble, NodeFilter.SHOW_TEXT)
          var n
          while ((n = walker.nextNode()) !== null) {
            nodes.push(n)
            full += n.nodeValue || ''
          }
          // 纯批注用完整首尾文案识别，避免原文中的「提问：」被误当成正文分隔符。
          // 语言列表取自词典本身：多一种语言（ru）就自动多一条识别路径。
          var annotationOnly = Object.keys(STR).some(function (lang) {
            var tail = full.trimEnd()
            return full.indexOf(dictVal(lang, 'block.headOnly')) === 0
              && (tail.endsWith(dictVal(lang, 'block.formatOnly'))
                || tail.endsWith(dictVal(lang, 'block.formatOverallOnly')))
          })
          if (annotationOnly) {
            nodes.forEach(function (node) { node.nodeValue = '' })
            return true
          }
          // 标记定位：当前语言优先（zh「提问：」/ en「Ask:」，均先带「\n」再裸匹配），
          // 另兼容另一语言与「问题：」老格式，保证历史消息跨语言切换可解析。
          var markers = blockMarkers()
          var marker = -1
          var markerStr = ''
          for (var p = 0; p < markers.length && marker === -1; p++) {
            var idx = full.lastIndexOf(markers[p])
            if (idx !== -1) { marker = idx; markerStr = markers[p] }
          }
          if (marker === -1) return false
          // 连同分隔标记一起切掉，保留其后的问题。
          var skip = markerStr.length
          // 定位到具体文本节点。
          var pos = 0
          var ti = -1
          var inner = 0
          for (var j = 0; j < nodes.length; j++) {
            var len = (nodes[j].nodeValue || '').length
            if (marker < pos + len) { ti = j; inner = marker - pos; break }
            pos += len
          }
          if (ti === -1) return false
          // 去掉标记及其前的所有内容，保留其后的问题。
          nodes[ti].nodeValue = (nodes[ti].nodeValue || '').slice(inner + skip).replace(/^\s+/, '')
          for (var m2 = ti - 1; m2 >= 0; m2--) {
            if (nodes[m2].parentNode !== null) nodes[m2].parentNode.removeChild(nodes[m2])
          }
          // 清理空元素。
          var empties = bubble.querySelectorAll('div,span,p')
          for (var e = 0; e < empties.length; e++) {
            var em = empties[e]
            if (em.parentNode !== null && (em.textContent || '').trim() === '') em.remove()
          }
          return true
        } catch (err) {
          console.warn('[annotation] 气泡隐藏手术失败：', err)
          return false
        }
      }

      /** 从气泡文本反解析批注条目（用于刷新后旧消息的 hover 内容）。 */
      function parseItemsFromBubble(row) {
        try {
          var b = row.querySelector('[class*="bubble"]')
          var text = (b ? b.textContent : '') || ''
          var mi = -1
          for (var mk = 0; mk < PARSE_MARKERS.length; mk++) {
            var pmi = text.lastIndexOf(PARSE_MARKERS[mk])
            if (pmi > mi) mi = pmi
          }
          if (mi !== -1) text = text.slice(0, mi)
          var nl = text.indexOf('\n\n')
          var body = nl === -1 ? '' : text.slice(nl + 2)
          var out = []
          var parts = body.split('\n\n')
          for (var i = 0; i < parts.length; i++) {
            var mm = /^(\d+)\.\s*([\s\S]*)$/.exec(parts[i])
            if (mm === null) continue
            var item = mm[2]
            var note = ''
            var nm = /\n\s*(?:批注：|Note:|Примечание:)\s*([\s\S]*)$/.exec(item)
            if (nm !== null) { note = nm[1].trim(); item = item.slice(0, nm.index) }
            var mode = 'ask'
            var mt = /^\[(ask|ok|yes|affirm|supplement|change)\]\s*/i.exec(item)
            if (mt !== null) {
              mode = normalizeModeKey(mt[1].toLowerCase())
              item = item.slice(mt[0].length)
            }
            out.push({ text: item.replace(/\n   /g, '\n').trim(), note: note, mode: mode })
          }
          return out
        } catch (_) { return [] }
      }

      // 轮标题（dsh-turn 等按 innerText 取标题的插件）只能看到气泡里留下的文本。
      // 原先只留「批注 ×N」，纯批注消息的标题就只剩一个计数；现在把原文放在
      // 标签开头、末尾加 ASCII 竖线 | 作分隔符，标题即可按“被批注的原文”识别
      // 这一轮，同时把批注来源与用户自己输入的问题区分开；竖线比全角括号省宽度。
      var TITLE_QUOTE_CHARS = 32
      var TITLE_QUOTE_ITEMS = 3

      /** 从条目里提取适合放进标题的原文（去掉文件来源前缀、压平空白、限长）。 */
      function titleQuoteText(item) {
        var text = String(item && item.text !== undefined ? item.text : '')
        // quoteWithSource() 会给来自文件/网页的引用加「[来源路径]\n」前缀；
        // 标题只需要原文，前缀在这里剥掉。
        text = text.replace(/^\[[^\]\n]{1,200}\]\n/, '')
        text = text.replace(/\s+/g, ' ').trim()
        if (text.length > TITLE_QUOTE_CHARS) {
          text = text.slice(0, TITLE_QUOTE_CHARS).trimEnd() + '…'
        }
        return text
      }

      /** 标签文本：最多取前 N 条原文，逐条末尾加 ASCII 竖线分隔；没有原文时退回「批注 ×N」。 */
      function bubbleTagText(items) {
        var parts = []
        var hasMore = false
        for (var i = 0; i < items.length; i++) {
          var quote = titleQuoteText(items[i])
          if (quote === '') continue
          if (parts.length >= TITLE_QUOTE_ITEMS) { hasMore = true; break }
          parts.push(quote + '|')
        }
        if (parts.length === 0) return t('bubble.tag', { n: items.length }) + ' '
        // 末尾留一个空格：标签在气泡里是 inline-block，innerText 不会补间距，
        // 没有它标题会变成「原文|问题」；纯批注标题会被 trim 掉。
        return parts.join(' ') + (hasMore ? '…' : '') + ' '
      }

      /** 在用户气泡上贴批注标签（显示批注原文，hover 显示全部条目内容）。 */
      function attachBubbleTag(row, items) {
        if (row.querySelector('[data-annotation-bubble-tag]') !== null) return
        var bubble = row.querySelector('[class*="bubble"]') || row
        var tag = document.createElement('span')
        tag.setAttribute('data-annotation-bubble-tag', '')
        tag.setAttribute('data-annotation-count', String(items.length))
        tag.textContent = bubbleTagText(items)
        tag.style.cssText = 'display:inline-block;box-sizing:border-box;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:middle;height:18px;padding:0 8px;margin:0 4px 4px 0;border-radius:9px;border:1px solid var(--dsw-alias-border-inverted);background:var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));color:var(--dsw-alias-label-secondary);font-family:var(--dsw-font-family,system-ui);font-size:10px;line-height:16px;cursor:default;'
        ;(function (list) {
          tag.addEventListener('mouseenter', function () {
            tipActiveHide = { keep: bubbleKeep, hide: bubbleHide }
            var el = document.createElement('div')
            el.className = 'dsh-ann-tip'
            el.style.cssText = 'position:fixed;z-index:70;box-sizing:border-box;width:300px;max-width:calc(100vw - 16px);padding:10px 12px;border-radius:12px;border:1px solid var(--dsw-alias-border-inverted);background:var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));box-shadow:var(--dsw-shadow-lv3);font-family:var(--dsw-font-family,system-ui);font-size:12px;color:var(--dsw-alias-label-primary);'
            var head = document.createElement('div')
            head.style.cssText = 'font-weight:600;margin-bottom:6px;'
            head.textContent = t('bubble.title', { n: list.length })
            el.appendChild(head)
            for (var i = 0; i < list.length; i++) {
              var item = document.createElement('div')
              item.style.cssText = 'padding:6px 0;border-top:1px solid var(--dsw-alias-border-strong,#444);'
              var num = document.createElement('span')
              num.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;margin-right:6px;border-radius:8px;background:var(--dsw-alias-text-accent,#4c9aff);color:#fff;font-size:10px;font-weight:700;'
              num.textContent = String(i + 1)
              var body = document.createElement('span')
              body.style.cssText = 'font-size:11px;line-height:1.5;color:var(--dsw-alias-label-tertiary);'
              body.textContent = truncate(list[i].text, 50)
              item.appendChild(num)
              item.appendChild(body)
              if (list[i].note !== '') {
                var note = document.createElement('div')
                note.style.cssText = 'font-size:11px;color:var(--dsw-alias-label-secondary);margin:2px 0 0 22px;word-break:break-word;'
                note.textContent = t('tip.notePrefix') + truncate(list[i].note, 60)
                item.appendChild(note)
              }
              el.appendChild(item)
            }
            presentTip(tag, el)
            var r2 = tag.getBoundingClientRect()
            var w2 = 300
            var h2 = el.offsetHeight || 120
            var left = Math.max(8, Math.min(r2.left, window.innerWidth - w2 - 8))
            var top = r2.bottom + 6
            if (top + h2 > window.innerHeight - 8) top = r2.top - h2 - 6
            el.style.left = left + 'px'
            el.style.top = Math.max(8, top) + 'px'
            el.style.width = w2 + 'px'
          })
          var bubbleGrace = null
          function bubbleHide() {
            if (bubbleGrace !== null) clearTimeout(bubbleGrace)
            bubbleGrace = setTimeout(function () {
              bubbleGrace = null
              if (shouldKeepTipOpen(tag)) return
              releaseActiveTip()
              clearTip(tag)
            }, 250)
          }
          function bubbleKeep() {
            if (bubbleGrace !== null) { clearTimeout(bubbleGrace); bubbleGrace = null }
          }
          // 只登记关闭钩子，不再往共享 tipLayer 上追加监听器（见 tipActiveHide 注释）
          tag.addEventListener('mouseleave', bubbleHide)
        })(items)
        tag.__annotationItems = items
        // 标签放在气泡最前面：批注块原本就在消息开头，标题提取（innerText）
        // 优先看到原文|而不是后面的问题；纯批注消息则只剩这段原文。
        bubble.insertBefore(tag, bubble.firstChild)
        console.log('[annotation] 气泡已贴批注标签 ×' + items.length)
      }

      /** 发送完成时暂存批注数据（供气泡 hover 面板使用）。 */
      var pendingDeco = []

      // ---------- 助手回复中的「Annotation N：」→ 悬浮批注芯片 ----------

      /** 找到该回复行之前最近一条携带批注标签的用户消息的条目数据。 */
      function findPrevAnnotationItems(row) {
        var rows = allMessageRows()
        var idx = rows.indexOf(row)
        if (idx === -1) return null
        for (var i = idx - 1; i >= 0; i--) {
          var tag = rows[i].querySelector('[data-annotation-bubble-tag]')
          if (tag !== null && Array.isArray(tag.__annotationItems) && tag.__annotationItems.length > 0) {
            return tag.__annotationItems
          }
        }
        return null
      }

      /** 扫描所有已结束流式输出的助手行：把「Annotation N：」替换为可悬浮芯片。 */
      /** 流式 mutation 批次的芯片装饰限流: 前导 + 500ms 拖尾, 每批次最多触发一次
       *  增量扫描(只扫助手行), 代替逐批全文档 decorateAll。 */
      var lastAssistantDecorate = 0
      var assistantDecorateTimer = null
      function scheduleAssistantDecorate() {
        var now = performance.now()
        if (now - lastAssistantDecorate >= 500) {
          lastAssistantDecorate = now
          decorateAssistantAnnotations()
          return
        }
        if (assistantDecorateTimer !== null) return
        assistantDecorateTimer = setTimeout(function () {
          assistantDecorateTimer = null
          lastAssistantDecorate = performance.now()
          decorateAssistantAnnotations()
        }, 500 - (now - lastAssistantDecorate))
      }

      function decorateAssistantAnnotations() {
        var rows = assistantRows()
        for (var i = 0; i < rows.length; i++) {
          var el = rows[i]
          if (!isAssistantRow(el) && !isFocusAssistantRow(el)) continue
          // DSH 会把同一条 assistant-step 拆成 reasoning 行与 response 行；过程行里
          // 的 Annotation 引用不是对批注的回复，绝不装饰。
          if (el.getAttribute('data-chat-group-part') === 'reasoning') continue
          // 新版 data-streaming 标记在 AssistantMarkdown 内部元素上（行元素
          // 本身没有）——必须查行内，否则流式输出途中就把「Annotation N：」
          // 替换成芯片，与 React 正在更新的文本节点冲突，整条回复可能渲染
          // 异常（表现为看不到回复消息）。
          if (el.hasAttribute('data-streaming') || el.querySelector('[data-streaming]') !== null) continue
          if (el.querySelector('[data-annotation-reply-chip]') !== null) continue
          if ((el.textContent || '').indexOf('Annotation') === -1) continue
          var items = findPrevAnnotationItems(el)
          // 拿不到条目数据就干脆不生成芯片，保留原文「Annotation N：」——
          // 一个 hover 只显示「未找到对应批注条目」的占位芯片没有任何价值。
          if (items === null || items.length === 0) continue
          decorateAnnotationLabels(el, items)
        }
      }

      /** 在行内所有文本节点中找「Annotation N：」（不区分大小写），替换为芯片。 */
      function isReasoningTextNode(node, row) {
        var el = node !== null ? node.parentElement : null
        while (el !== null && el !== row) {
          if (el.hasAttribute('data-turn-process-inline')) return true
          if (el.getAttribute('data-variant') === 'think') return true
          if (el.getAttribute('data-chat-group-part') === 'reasoning') return true
          var cls = el.getAttribute('class') || ''
          if (/(?:^|\s)[^\s]*(?:_reasoning|_think)(?=\s|$)/.test(cls)) return true
          el = el.parentElement
        }
        return false
      }

      function decorateAnnotationLabels(row, items) {
        var re = /Annotation[\s\u200b\u200c\u200d\u00ad]*(\d+)[\s\u200b\u200c\u200d\u00ad]*[:：]?/gi
        // 先快照所有文本节点，再逐个处理：遍历中途修改树会让 TreeWalker
        // 指针失效（处理完第一个节点后遍历就断了）——这是「只有第一个
        // Annotation 变成芯片」的根因。
        var nodes = []
        var walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
        var n
        while ((n = walker.nextNode()) !== null) nodes.push(n)
        var done = 0
        for (var i = 0; i < nodes.length; i++) {
          n = nodes[i]
          if (n.parentNode === null) continue
          // 思考/推理块里也会出现「Annotation 1/2」这样的引用；不能把它们
          // 当成真正的回复批注芯片，否则会在回答开头堆叠出一串详情。
          if (isReasoningTextNode(n, row)) continue
          var v = n.nodeValue || ''
          re.lastIndex = 0
          if (!re.test(v)) continue
          var frag = document.createDocumentFragment()
          var last = 0
          re.lastIndex = 0
          var m
          var replaced = 0
          while ((m = re.exec(v)) !== null) {
            if (m.index > last) frag.appendChild(document.createTextNode(v.slice(last, m.index)))
            var num = parseInt(m[1], 10)
            var item = items[num - 1]
            // 编号越界（比如模型自己在思考里写了「Annotation 5：」，实际只有 3 条）
            // 不是真正的逐条回应：原文照旧，不生成芯片。
            if (item !== undefined) {
              frag.appendChild(makeReplyChip(num, item))
              replaced++
              done++
            } else {
              frag.appendChild(document.createTextNode(m[0]))
            }
            last = m.index + m[0].length
          }
          // 一个都没真正替换时绝不碰 DOM：否则 replaceChild 会用一个内容相同的
          // 新节点换上，产生 childList mutation → MutationObserver → 全量装饰 →
          // 再替换…… 自激成死循环，把客户端主线程打满。
          if (replaced === 0) continue
          if (last < v.length) frag.appendChild(document.createTextNode(v.slice(last)))
          n.parentNode.replaceChild(frag, n)
        }
        // 匹配不到完整「Annotation N：」时静默：正文里出现 annotation 这个词
        // （模型自己的措辞、英文注解说明等）本来就不该产生任何日志。
        if (done > 0) {
          mountReplyInlineDetails(row, items)
          console.log('[annotation] 回复批注芯片 ×' + done, row.querySelectorAll('[data-annotation-reply-chip]').length + ' 个元素')
        }
      }

      // ---------- 回复批注芯片：直接展开原文 / 相邻行 ----------
      function replyTextOf(el) {
        if (el === null || el === undefined) return ''
        var out = ''
        try { out = el.innerText || '' } catch (_) { out = '' }
        if (out === '') out = el.textContent || ''
        return out
      }
      function stripReplySourcePrefix(text) {
        return String(text || '').replace(/^\[[^\]\n]{1,200}\]\n/, '')
      }

      function replyIsProcessRow(el) {
        return el !== null && el !== undefined && el.getAttribute('data-chat-group-part') === 'reasoning'
      }

      function replyIsReasoningRow(el) {
        return el !== null && el !== undefined
          && (el.getAttribute('data-chat-group-part') === 'reasoning'
            || el.getAttribute('data-variant') === 'think')
      }

      /** 过程/思考区、批注内联详情与芯片不是真正的原文来源。 */
      function replyExcludedBlock(block, root) {
        var el = block
        while (el !== null && el !== root) {
          if (el.nodeType === 1) {
            if (el.hasAttribute('data-turn-process-inline') || el.getAttribute('data-variant') === 'think') return true
            if (el.getAttribute('data-chat-group-part') === 'reasoning') return true
            if (el.hasAttribute('data-annotation-reply-inline') || el.hasAttribute('data-annotation-reply-chip')) return true
            var cls = el.getAttribute('class') || ''
            if (/(?:^|\s)[^\s]*(?:_reasoning|_think)(?=\s|$)/.test(cls)) return true
          }
          el = el.parentElement
        }
        return false
      }

      /** 原文候选块：只取状态无过程/无插件的普通 Markdown 块。 */
      function replyCandidateBlocks(root) {
        var out = []
        if (root === null || root === undefined) return out
        if (root.matches && REPLY_BLOCK_TAGS[root.tagName] === 1) out.push(root)
        if (root.querySelectorAll) {
          var blocks = root.querySelectorAll('p, li, pre, blockquote, h1, h2, h3, h4, h5, h6, td, th, dt, dd, figcaption')
          for (var i = 0; i < blocks.length; i++) {
            if (!replyExcludedBlock(blocks[i], root)) out.push(blocks[i])
          }
        }
        return out
      }

      function replyFindRangeInRoot(root, raw) {
        if (root === null || root === undefined) return null
        var blocks = replyCandidateBlocks(root)
        for (var i = 0; i < blocks.length; i++) {
          var text = blocks[i].textContent || ''
          var spans = allNormSpans(text, raw)
          for (var s = 0; s < spans.length; s++) {
            var range = rangeFromOffset(blocks[i], spans[s].start, spans[s].end - spans[s].start)
            if (range !== null) return { range: range, block: blocks[i] }
          }
        }
        return null
      }

      function replyRangeInDecoration(range) {
        try {
          var node = range.commonAncestorContainer
          var el = node.nodeType === 1 ? node : node.parentElement
          return el !== null && el.closest
            && el.closest('[data-annotation-reply-inline], [data-annotation-reply-chip], [data-turn-process-inline], [data-variant="think"], [data-chat-group-part="reasoning"]') !== null
        } catch (_) { return false }
      }

      function replyRangeMatchesAnchor(range, item) {
        try {
          if (item && item.sourceUrl) {
            var source = documentSourceOf(range.commonAncestorContainer)
            return source !== null && source.sourceUrl === item.sourceUrl
          }
          if (item && typeof item.seqKey === 'string' && item.seqKey !== '') {
            var node = range.commonAncestorContainer
            var el = node.nodeType === 1 ? node : node.parentElement
            var row = el !== null && el.closest
              ? el.closest('[data-chat-anchor-key], [data-focus-anchor-key]') : null
            if (row === null) return false
            var key = row.getAttribute('data-chat-anchor-key')
              || row.getAttribute('data-focus-anchor-key') || ''
            return key === item.seqKey
          }
        } catch (_) {}
        return false
      }

      /** 在之前消息/文件预览里找被批注原文的源文本，用来显示相邻行。 */
      function replyContextSource(currentRow, item) {
        var raw = stripReplySourcePrefix(item && item.text)
        if (raw === '') return null
        if (item && item.sourceUrl) {
          var previews = document.querySelectorAll('[data-textpreview-url]')
          for (var p = 0; p < previews.length; p++) {
            if (previews[p].getAttribute('data-textpreview-url') !== item.sourceUrl) continue
            var root = previews[p].querySelector(DOCUMENT_TEXT)
            if (root !== null && allNormSpans(replyTextOf(root), raw).length > 0) return root
          }
        }
        if (item && typeof item.seqKey === 'string' && item.seqKey !== '') {
          var anchor = findAnchorByKey(item.seqKey)
          if (anchor !== null && allNormSpans(replyTextOf(anchor), raw).length > 0) return anchor
        }
        // 批注原文来自助手消息（文件预览在下面兜底）；不要误命中用户消息里
        // 隐藏的批注块文本/问题。
        var rows = assistantRows()
        var idx = currentRow === null ? rows.length : rows.indexOf(currentRow)
        if (idx === -1) idx = rows.length
        for (var i = idx - 1; i >= 0; i--) {
          if (replyIsProcessRow(rows[i]) || replyIsReasoningRow(rows[i])) continue
          if (replyFindRangeInRoot(rows[i], raw) !== null) return rows[i]
        }
        var roots = document.querySelectorAll(DOCUMENT_TEXT)
        for (var j = roots.length - 1; j >= 0; j--) {
          if (replyFindRangeInRoot(roots[j], raw) !== null) return roots[j]
        }
        return null
      }
      var REPLY_BLOCK_TAGS = { P: 1, LI: 1, PRE: 1, BLOCKQUOTE: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, TD: 1, TH: 1, DT: 1, DD: 1, FIGCAPTION: 1 }

      function replyNearestBlock(node, root) {
        var el = node instanceof Element ? node : (node !== null ? node.parentElement : null)
        while (el !== null && el !== root) {
          if (REPLY_BLOCK_TAGS[el.tagName] === 1) return el
          el = el.parentElement
        }
        return null
      }

      function replyMarkdownClass(block, source) {
        var el = block
        while (el !== null && el !== document.body) {
          var cls = el.getAttribute('class') || ''
          var m = /(?:^|\s)([^\s]+_markdown)(?=\s|$)/.exec(cls)
          if (m !== null) return m[1]
          if (el === source) break
          el = el.parentElement
        }
        return ''
      }

      function replySanitizedClone(el) {
        var clone = el.cloneNode(true)
        var bad = clone.querySelectorAll ? clone.querySelectorAll('script,style,iframe,object,embed') : []
        var list = []
        for (var b = 0; b < bad.length; b++) list.push(bad[b])
        for (var bi = 0; bi < list.length; bi++) list[bi].remove()
        var all = [clone]
        var descendants = clone.querySelectorAll ? clone.querySelectorAll('*') : []
        for (var d = 0; d < descendants.length; d++) all.push(descendants[d])
        for (var a = 0; a < all.length; a++) {
          var attrs = all[a].attributes
          if (attrs === undefined) continue
          for (var j = attrs.length - 1; j >= 0; j--) {
            var name = attrs[j].name
            if (name.slice(0, 2).toLowerCase() === 'on') {
              all[a].removeAttribute(name)
            } else if ((name === 'href' || name === 'src') && /^\s*javascript:/i.test(attrs[j].value)) {
              all[a].removeAttribute(name)
            }
          }
        }
        return clone
      }

      function replyOuterHtml(el) {
        if (el === null) return ''
        return replySanitizedClone(el).outerHTML
      }

      function replyContextSnapshotFromRange(range, root) {
        if (range === null || root === null || range.startContainer === undefined) return null
        var block = replyNearestBlock(range.startContainer, root)
        if (block === null) return null
        var parent = block.parentElement
        var siblings = []
        if (parent !== null) {
          for (var i = 0; i < parent.children.length; i++) {
            var child = parent.children[i]
            if (REPLY_BLOCK_TAGS[child.tagName] === 1) siblings.push(child)
          }
        }
        var idx = siblings.indexOf(block)
        return {
          markdownClass: replyMarkdownClass(block, root),
          before: idx > 0 ? replyOuterHtml(siblings[idx - 1]) : '',
          block: replyOuterHtml(block),
          after: idx >= 0 && idx + 1 < siblings.length ? replyOuterHtml(siblings[idx + 1]) : '',
          moreBefore: idx > 1,
          moreAfter: idx >= 0 && idx < siblings.length - 2,
        }
      }

      function replyRenderedContext(currentRow, item) {
        if (item !== undefined && item !== null && item.context !== undefined && item.context !== null
          && typeof item.context.block === 'string' && item.context.block !== '') {
          return item.context
        }
        var raw = stripReplySourcePrefix(item && item.text)
        if (raw === '') return null
        var source = replyContextSource(currentRow, item)
        if (source === null) return null
        var spans = allNormSpans(source.textContent || '', raw)
        if (spans.length === 0) return null
        var range = rangeFromOffset(source, spans[0].start, spans[0].end - spans[0].start)
        return replyContextSnapshotFromRange(range, source)
      }

      function captureReplyContextForQuote(range, text, anchor) {
        try {
          if (range !== null && range !== undefined && range.startContainer && range.startContainer.isConnected) {
            var root = annotationRootOf(range.commonAncestorContainer)
            if (root !== null) {
              var ctx = replyContextSnapshotFromRange(range, root)
              if (ctx !== null) return ctx
            }
          }
          var located = locateQuote(text, anchor)
          if (located !== null) {
            var root2 = annotationRootOf(located.commonAncestorContainer)
            if (root2 !== null) {
              var ctx2 = replyContextSnapshotFromRange(located, root2)
              if (ctx2 !== null) return ctx2
            }
          }
        } catch (_) { /* best-effort context capture */ }
        return null
      }

      function cloneReplyRenderedBlock(html, quoted) {
        var row = document.createElement('div')
        row.style.cssText = 'display:flex;gap:8px;align-items:flex-start;padding:4px 8px;' + (quoted ? 'background:rgba(63,185,80,.14);' : '')
        var marker = document.createElement('span')
        marker.textContent = quoted ? '+' : ' '
        marker.style.cssText = 'flex:none;width:1ch;font-family:var(--dsh-font-family-code,ui-monospace,monospace);color:' + (quoted ? '#3fb950' : 'var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary))') + ';'
        var content = document.createElement('div')
        content.style.cssText = 'min-width:0;flex:1;'
        var wrap = document.createElement('div')
        wrap.innerHTML = html
        var node = wrap.firstElementChild
        if (node !== null) {
          node.style.marginTop = '0'
          node.style.marginBottom = '0'
          content.appendChild(node)
        }
        row.appendChild(marker)
        row.appendChild(content)
        return row
      }

      function replyEllipsis() {
        var ellipsis = document.createElement('div')
        ellipsis.style.cssText = 'padding:1px 8px;color:var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary));'
        ellipsis.textContent = '⋯'
        return ellipsis
      }

      function appendRenderedReplyContext(body, context) {
        var box = document.createElement('div')
        box.style.cssText = 'border-radius:8px;overflow:hidden;background:rgba(127,127,127,.06);'
        if (typeof context.markdownClass === 'string' && context.markdownClass !== '') {
          box.classList.add(context.markdownClass)
        }
        if (context.moreBefore) box.appendChild(replyEllipsis())
        if (context.before !== '' && context.before !== null && context.before !== undefined) {
          box.appendChild(cloneReplyRenderedBlock(context.before, false))
        }
        box.appendChild(cloneReplyRenderedBlock(context.block, true))
        if (context.after !== '' && context.after !== null && context.after !== undefined) {
          box.appendChild(cloneReplyRenderedBlock(context.after, false))
        }
        if (context.moreAfter) box.appendChild(replyEllipsis())
        body.appendChild(box)
      }

      function replyLocateSourceRange(currentRow, item) {
        var raw = stripReplySourcePrefix(item && item.text)
        if (raw === '') return { range: null, source: null }
        var hasAnchors = item && (item.sourceUrl || item.seqKey || item.rowHead)
        if (hasAnchors) {
          try {
            var anchored = locateQuote(raw, item)
            if (anchored !== null && replyRangeMatchesAnchor(anchored, item)) {
              return { range: anchored, source: annotationRootOf(anchored.commonAncestorContainer) }
            }
          } catch (_) {}
        }
        var source = replyContextSource(currentRow, item)
        if (source !== null) {
          var found = replyFindRangeInRoot(source, raw)
          if (found !== null) return { range: found.range, source: source }
          var spans = allNormSpans(replyTextOf(source), raw)
          if (spans.length > 0) {
            return {
              range: rangeFromOffset(source, spans[0].start, spans[0].end - spans[0].start),
              source: source,
            }
          }
        }
        try {
          var located = locateQuote(raw, item)
          if (located !== null && !replyRangeInDecoration(located)) {
            return { range: located, source: annotationRootOf(located.commonAncestorContainer) }
          }
        } catch (_) {}
        return { range: null, source: null }
      }

      function replyVisibleRect(range) {
        var rects = []
        try { rects = Array.from(range.getClientRects()) } catch (_) { rects = [] }
        var best = null
        for (var i = 0; i < rects.length; i++) {
          var r = rects[i]
          if (r.width <= 0 || r.height <= 0) continue
          if (best === null) {
            best = { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
          } else {
            best.top = Math.min(best.top, r.top)
            best.bottom = Math.max(best.bottom, r.bottom)
            best.left = Math.min(best.left, r.left)
            best.right = Math.max(best.right, r.right)
          }
        }
        if (best !== null) return best
        try {
          var node = range.startContainer
          var el = node instanceof Element ? node : node.parentElement
          if (el !== null) return el.getBoundingClientRect()
        } catch (_) {}
        return null
      }

      function replyScrollContainer(el) {
        var node = el
        while (node !== null && node !== document.body && node !== document.documentElement) {
          var style = window.getComputedStyle(node)
          if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) return node
          node = node.parentElement
        }
        return null
      }

      function replyFlashRange(range) {
        try {
          var rects = Array.from(range.getClientRects())
          var boxes = []
          for (var i = 0; i < rects.length; i++) {
            var r = rects[i]
            if (r.width <= 0 || r.height <= 0) continue
            var box = document.createElement('div')
            box.style.cssText = 'position:fixed;z-index:45;pointer-events:none;box-sizing:border-box;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;border:1px solid rgba(76,154,255,.8);background:rgba(76,154,255,.16);border-radius:3px;transition:opacity .35s ease;'
            document.body.appendChild(box)
            boxes.push(box)
          }
          if (boxes.length === 0) return
          setTimeout(function () {
            for (var b = 0; b < boxes.length; b++) boxes[b].style.opacity = '0'
            setTimeout(function () {
              for (var c = 0; c < boxes.length; c++) boxes[c].remove()
            }, 400)
          }, 1000)
        } catch (_) {}
      }

      var replyJumpVersion = 0
      var replyJumpTimers = []
      function cancelReplyJump() {
        replyJumpVersion += 1
        for (var i = 0; i < replyJumpTimers.length; i++) clearTimeout(replyJumpTimers[i])
        replyJumpTimers.length = 0
      }

      /** 跳到原消息里的被批注文字，并把它滚到会话视口中央。 */
      function jumpToReplySource(currentRow, item) {
        var loc = replyLocateSourceRange(currentRow, item)
        if (loc.range === null) {
          showToast(t('reply.jumpMissing'))
          return false
        }
        var target = replyNearestBlock(loc.range.startContainer, loc.source || document.body)
        if (target === null) target = loc.source
        if (target === null) target = loc.range.startContainer.parentElement
        // 虚拟化聊天在滚动时会补挂历史行、调整锚点；一次 scrollTo 可能被宿主
        // 的滚动校正拉回。这里先直接跳，再在随后几帧重新量位置补正，直到目标
        // 真正落在视口中央（最多 ~1 秒），避免用户需要多次点击才到原文。
        cancelReplyJump()
        var version = replyJumpVersion
        var container = target !== null ? replyScrollContainer(target) : null
        var flashed = false
        function centerOnce() {
          if (version !== replyJumpVersion) return true
          if (!loc.range || !loc.range.startContainer || !loc.range.startContainer.isConnected) return true
          var r = replyVisibleRect(loc.range)
          if (r === null) return true
          var width = r.right - r.left
          if (width < 0) return true
          if (container !== null) {
            var cr = container.getBoundingClientRect()
            var delta = r.top + (r.bottom - r.top) / 2 - (cr.top + cr.height / 2)
            if (Math.abs(delta) <= 6) return true
            container.scrollTop = Math.max(0, container.scrollTop + delta)
          } else {
            var delta2 = r.top + (r.bottom - r.top) / 2 - window.innerHeight / 2
            if (Math.abs(delta2) <= 6) return true
            window.scrollTo(0, Math.max(0, window.scrollY + delta2))
          }
          return false
        }
        function finishJump() {
          if (version !== replyJumpVersion || flashed) return
          flashed = true
          replyFlashRange(loc.range)
        }
        if (centerOnce()) finishJump()
        else {
          var delays = [60, 160, 320, 550, 800]
          for (var di = 0; di < delays.length; di++) {
            ;(function (delay, last) {
              replyJumpTimers.push(setTimeout(function () {
                if (version !== replyJumpVersion) return
                var done = centerOnce()
                if (done || last) finishJump()
              }, delay))
            })(delays[di], di === delays.length - 1)
          }
        }
        return true
      }

      function buildReplyInlineSection(num, item, currentRow) {
        var section = document.createElement('div')
        section.setAttribute('data-annotation-reply-inline-section', '')
        section.style.cssText = 'padding:4px 0;'
        var head = document.createElement('div')
        head.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:6px;'
        var title = document.createElement('div')
        title.style.cssText = 'font-weight:600;margin-right:auto;'
        title.textContent = t('reply.headWithQuote', { n: num })
        head.appendChild(title)
        var jump = document.createElement('button')
        jump.type = 'button'
        jump.textContent = t('reply.jumpLabel')
        jump.title = t('reply.jumpHint')
        jump.style.cssText = 'border:1px solid var(--dsw-alias-border-inverted);border-radius:8px;padding:3px 10px;background:transparent;color:var(--dsw-alias-label-secondary);font-family:inherit;font-size:inherit;cursor:pointer;'
        jump.addEventListener('click', function () { jumpToReplySource(currentRow, item) })
        head.appendChild(jump)
        var tabs = document.createElement('div')
        tabs.style.cssText = 'display:inline-flex;border:1px solid var(--dsw-alias-border-inverted);border-radius:8px;overflow:hidden;'
        function makeTab(label) {
          var btn = document.createElement('button')
          btn.type = 'button'
          btn.textContent = label
          btn.style.cssText = 'border:none;padding:3px 10px;background:transparent;color:var(--dsw-alias-label-primary);font-family:inherit;font-size:inherit;cursor:pointer;'
          return btn
        }
        var sourceTab = makeTab(t('reply.sourceTab'))
        var contextTab = makeTab(t('reply.contextTab'))
        tabs.appendChild(sourceTab)
        tabs.appendChild(contextTab)
        head.appendChild(tabs)
        section.appendChild(head)
        var body = document.createElement('div')
        section.appendChild(body)
        var context = replyRenderedContext(currentRow, item)
        function setActive(mode) {
          var activeBg = 'var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.16))'
          sourceTab.style.background = mode === 'source' ? activeBg : 'transparent'
          contextTab.style.background = mode === 'context' ? activeBg : 'transparent'
        }
        function appendNote() {
          if (typeof item.note !== 'string' || item.note === '') return
          var note = document.createElement('div')
          note.style.cssText = 'margin-top:8px;color:var(--dsw-alias-text-accent,#4c9aff);word-break:break-word;'
          note.textContent = t('reply.notePrefix') + item.note
          body.appendChild(note)
        }
        function renderSource() {
          var quote = document.createElement('div')
          quote.style.cssText = 'white-space:pre-wrap;word-break:break-word;color:var(--dsw-alias-label-primary);cursor:pointer;'
          quote.textContent = item.text || ''
          quote.title = t('reply.jumpHint')
          quote.addEventListener('click', function () { jumpToReplySource(currentRow, item) })
          body.appendChild(quote)
          appendNote()
        }
        function renderContext() {
          if (context === null) {
            var miss = document.createElement('div')
            miss.style.cssText = 'color:var(--dsw-alias-label-tertiary);'
            miss.textContent = t('reply.contextMissing')
            body.appendChild(miss)
            return
          }
          appendRenderedReplyContext(body, context)
          appendNote()
        }
        function render(mode) {
          body.textContent = ''
          setActive(mode)
          if (mode === 'context') renderContext()
          else renderSource()
        }
        sourceTab.addEventListener('click', function () { render('source') })
        contextTab.addEventListener('click', function () { render('context') })
        render('source')
        return section
      }

      function replyBlockOf(chip, row) {
        var el = chip.parentElement
        while (el !== null && el !== row) {
          if (REPLY_BLOCK_TAGS[el.tagName] === 1) return el
          el = el.parentElement
        }
        return row
      }

      function mountReplyInlineDetails(row, items) {
        if (row.querySelector('[data-annotation-reply-inline]') !== null) return
        var chips = row.querySelectorAll('[data-annotation-reply-chip]')
        if (chips.length === 0) return
        var groups = []
        for (var i = 0; i < chips.length; i++) {
          var chip = chips[i]
          var num = parseInt(chip.getAttribute('data-annotation-num') || '', 10)
          var item = items[num - 1]
          if (item === undefined) continue
          var target = replyBlockOf(chip, row)
          var group = null
          for (var g = 0; g < groups.length; g++) {
            if (groups[g].target === target) { group = groups[g]; break }
          }
          if (group === null) {
            group = { target: target, entries: [] }
            groups.push(group)
          }
          group.entries.push({ num: num, item: item })
        }
        for (var gi = 0; gi < groups.length; gi++) {
          var entryGroup = groups[gi]
          var detail = document.createElement('div')
          detail.setAttribute('data-annotation-reply-inline', '')
          detail.style.cssText = 'margin:6px 0 14px;padding:8px 10px;border:1px solid var(--dsw-alias-border-inverted);border-left:2px solid var(--dsw-alias-text-accent,#4c9aff);border-radius:8px;background:var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));font-family:var(--dsw-font-family,system-ui);font-size:var(--dsh-content-font-size,14px);line-height:1.5;color:var(--dsw-alias-label-primary);'
          for (var ei = 0; ei < entryGroup.entries.length; ei++) {
            var entry = entryGroup.entries[ei]
            var section = buildReplyInlineSection(entry.num, entry.item, row)
            if (ei > 0) section.style.borderTop = '1px solid var(--dsw-alias-border-strong, #444)'
            detail.appendChild(section)
          }
          if (entryGroup.target === row) row.appendChild(detail)
          else entryGroup.target.insertAdjacentElement('afterend', detail)
        }
      }

      /** 构造「Annotation N」芯片；原文/相邻行由所在块后的内联详情直接展开。 */
      function makeReplyChip(num, item) {
        var chip = document.createElement('span')
        chip.setAttribute('data-annotation-reply-chip', '')
        chip.setAttribute('data-annotation-num', String(num))
        chip.style.cssText = 'display:inline-flex;align-items:center;padding:0 6px;margin:0 2px;border-radius:9px;border:1px solid var(--dsw-alias-border-inverted);background:var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));color:var(--dsw-alias-text-accent,#4c9aff);font-family:var(--dsw-font-family,system-ui);font-size:var(--dsh-content-font-size,14px);font-weight:600;line-height:1.4;cursor:default;vertical-align:middle;'
        chip.textContent = 'Annotation ' + num
        return chip
      }

      /** 全局轮询装饰：找所有「携带批注块但未装饰」的用户气泡 → 隐藏批注块 + 贴标签。
       *  不依赖发送事件链：异步渲染、刷新后的历史消息都能被覆盖。 */
      function decorateAll() {
        try {
          var rows = allMessageRows()
          for (var i = rows.length - 1; i >= 0; i--) {
            var el = rows[i]
            if (el.hasAttribute('data-pending-steering')) continue
            if (el.querySelector('[data-annotation-bubble-tag]') !== null) continue
            var b = el.querySelector('[class*="bubble"]')
            if (b === null || !hasAnnotationBlock(b.textContent || '')) continue
            // 最新一条优先消费发送时暂存的数据；其余从气泡文本反解析（须在隐藏前）。
            var items = null
            var fromSend = false
            if (i === rows.length - 1 && pendingDeco.length > 0) { items = pendingDeco[0].items; fromSend = true }
            if (items === null || items.length === 0) { items = parseItemsFromBubble(el); fromSend = false }
            if (!hideAnnotationBlock(el)) continue // 内容未渲染完 → 留给下轮（发送暂存数据不弹出）
            if (fromSend) pendingDeco.shift()
            attachBubbleTag(el, items)
            // 这里绝不清空待发送批注：DOM 层面无法区分「刚发送的消息」与「会话
            // 切换/刷新后重新渲染的历史消息」，历史消息重装饰曾被误判为已发送而
            // 清空刚恢复的待发送批注（issue #28 复测）。发送清空的唯一权威是
            // watchInputDraft 的「草稿有→空」迁移，其初始化时序洞由订阅重试补齐。
          }
          // 助手回复：把「Annotation N：」变为可悬浮的批注芯片（内容取自最近一条带批注的用户消息）。
          decorateAssistantAnnotations()
        } catch (err) {
          console.warn('[annotation] 装饰扫描失败：', err)
        }
      }

      var decoTimer = null
      /** 全量装饰的合并调度：首个批次立即执行（气泡隐藏要赶在浏览器绘制前，
       *  否则会闪一下批注块），紧随其后的批次合并进 120ms 窗口。
       *  原因：装饰本身会改宿主 DOM（贴标签、换芯片、切气泡文本）并再次触发
       *  MutationObserver，一条回复上的多次替换会在长会话里滚成高频全量扫描，
       *  把主线程烧满——表现就是客户端卡死、什么都点不动。 */
      var decorateAllPending = null
      var lastDecorateAllAt = 0
      function scheduleDecorateAll() {
        var now = performance.now()
        if (now - lastDecorateAllAt >= 120) {
          lastDecorateAllAt = now
          decorateAll()
          return
        }
        if (decorateAllPending !== null) return
        decorateAllPending = setTimeout(function () {
          decorateAllPending = null
          lastDecorateAllAt = performance.now()
          decorateAll()
        }, 120)
      }
      function kickDecorate() {
        decorateAll()
        if (decoTimer === null) decoTimer = setInterval(decorateAll, 1000)
      }

      // ---------- locale 服务（zh/en）订阅与实时回流 ----------
      // locale.subscribe() 触发时：重绘打开中的浮层、更新输入框旁计数与历史气泡标签。
      // 服务缺失（旧 host / 测试环境）时保持 zh，全部功能不变。
      var localeUnsub = null
      function applyLocale() {
        var next = 'zh'
        try {
          if (ctx.locale !== undefined && ctx.locale !== null
            && typeof ctx.locale.getSnapshot === 'function') {
            var snap = ctx.locale.getSnapshot()
            if (snap !== undefined && snap !== null && snap.active) next = String(snap.active)
          }
        } catch (_) { /* keep zh */ }
        if (next === currentLang) return
        setLang(next)
        if (ui.mode !== 'closed') render()
        updateChip()
        updateModeRail()
        // 打开的悬浮面板按新语言关闭（下次 hover 以新语言重建）。
        clearTip()
        var tags = document.querySelectorAll('[data-annotation-bubble-tag]')
        for (var i = 0; i < tags.length; i++) {
          var items = tags[i].__annotationItems
          if (Array.isArray(items) && items.length > 0) {
            tags[i].textContent = bubbleTagText(items)
            tags[i].setAttribute('data-annotation-count', String(items.length))
          }
        }
      }
      applyLocale()
      if (ctx.locale !== undefined && ctx.locale !== null
        && typeof ctx.locale.subscribe === 'function') {
        try { localeUnsub = ctx.locale.subscribe(applyLocale) } catch (_) { localeUnsub = null }
      }

      // ---------- 待发送批注按会话恢复 ----------
      // 0.1.6-alpha.2 起选择态已移出 list store：list.subscribe 不再于会话切换时触发。
      // 切换检测三层并行（onSessionSwitch 幂等，重复触发无害）：
      // ① uiSession 的 current source（0.1.7+ 精确；uiSession 晚于插件注册时，
      //    onSessionSwitch 内的惰性探测仍能读到，订阅缺口由轮询兜底）；
      // ② list.subscribe（0.1.6-alpha.2 之前的宿主精确）；
      // ③ 1s 轮询（新宿主上 ② 永不触发、① 缺席时它是唯一触发点）。
      var lastSessionId = readCurrentSessionId()
      ui.quotes = readPendingQuotes(lastSessionId)
      function onSessionSwitch() {
        var cur = readCurrentSessionId()
        if (cur === lastSessionId) return
        writePendingQuotes(lastSessionId)
        lastSessionId = cur
        if (ui.mode !== 'closed') closeToolbar()
        ui.quotes = readPendingQuotes(cur)
        annotationAttached = false
        // 旧会话未消费的发送暂存作废：留着会被新会话的历史消息误消费（错贴标签）；
        // 旧会话那条消息回切后会由气泡反解析路径重新装饰。
        pendingDeco.length = 0
        ui.noteDraft = ''
        clearTip()
        updateChip()
        watchInputDraft()
        renderMarkers()
      }
      // ---------- 其他插件发送后的源批注同步 ----------
      // 会话看板等插件直接向源会话 prompt，不经过本插件的 Enter 拼稿流程；
      // 发送成功后通过该事件按 id 移除对应待发送批注。当前会话同步内存与
      // localStorage；背景会话只改其 localStorage，切回时会重新载入。
      function removeExternalPendingQuotes(sessionId, ids) {
        if (sessionId === undefined || ids.length === 0) return
        var current = readCurrentSessionId()
        if (current === sessionId) {
          var kept = ui.quotes.filter(function (q) { return ids.indexOf(q.id) === -1 })
          if (kept.length === ui.quotes.length) return
          var removedEditing = ui.editingId !== null && ids.indexOf(ui.editingId) !== -1
          ui.quotes = kept
          writeCurrentPendingQuotes()
          if (removedEditing && ui.mode !== 'closed') closeToolbar()
          updateChip()
          renderMarkers()
          return
        }
        var list = readPendingQuotes(sessionId)
        var next = list.filter(function (q) { return ids.indexOf(q.id) === -1 })
        if (next.length === list.length) return
        try {
          var key = pendingStorageKey(sessionId)
          if (next.length === 0) localStorage.removeItem(key)
          else localStorage.setItem(key, stringifyPendingQuotes(next))
        } catch (err) {
          console.warn('[annotation] 外部同步待发送批注失败：', err)
        }
      }
      function onBoardRemovePending(event) {
        var detail = event && event.detail
        if (!detail || typeof detail.sessionId !== 'string' || !Array.isArray(detail.ids)) return
        var ids = detail.ids.filter(function (id) { return typeof id === 'string' && id !== '' })
        if (ids.length === 0) return
        removeExternalPendingQuotes(detail.sessionId, ids)
      }
      window.addEventListener('dsh-annotation:remove-pending', onBoardRemovePending)

      var unsubList = null
      var unsubSession = null
      var switchTimer = null
      try {
        if (sessions.list !== undefined && sessions.list !== null
          && typeof sessions.list.subscribe === 'function') {
          unsubList = sessions.list.subscribe(onSessionSwitch)
        }
      } catch (_) { unsubList = null }
      try {
        var uiSource = currentSessionSource()
        if (uiSource !== null) unsubSession = uiSource.subscribe(onSessionSwitch)
      } catch (_) { unsubSession = null }
      switchTimer = setInterval(onSessionSwitch, 1000)
      function unsubSessionSwitch() {
        try { if (typeof unsubList === 'function') unsubList() } catch (_) { /* ignore */ }
        try { if (typeof unsubSession === 'function') unsubSession() } catch (_) { /* ignore */ }
        if (switchTimer !== null) { clearInterval(switchTimer); switchTimer = null }
      }
      var unsub = unsubSessionSwitch

      // ---------- 输入框底部工具行右侧：批注计数 + 官方「回到底部」 ----------
      // 计数胶囊通过 conversation.input.right 槽位挂进输入框底部工具行右侧控件组
      // 的最左端（模型选择器左侧，视觉上接近中间）。官方「回到底部」按钮仍在聊天
      // 视图里按滚动状态渲染；这里检测到它存在时，在计数旁渲染同款图标按钮，点击
      // 转发给官方按钮，并隐藏聊天视图里的原按钮。
      var toBottomHiddenRefs = 0
      function officialToBottomButton() {
        return document.querySelector('button[class*="_toBottom"], [class*="_toBottomSlot"] button')
      }
      function setOfficialToBottomHidden(hidden) {
        if (typeof document === 'undefined' || document.body === null) return
        if (hidden) {
          toBottomHiddenRefs += 1
          document.body.classList.add('dsh-ann-tobottom-docked')
        } else {
          toBottomHiddenRefs = Math.max(0, toBottomHiddenRefs - 1)
          if (toBottomHiddenRefs === 0) document.body.classList.remove('dsh-ann-tobottom-docked')
        }
      }
      function AnnotationInputRight() {
        var arrowState = React.useState(function () { return officialToBottomButton() !== null })
        var arrowVisible = arrowState[0]
        var setArrowVisible = arrowState[1]
        var attachChip = React.useCallback(function (host) {
          if (host === null) {
            if (chipSlot === null) return
            var previous = chipSlot
            chipSlot = null
            if (chipLayer.parentNode === previous) {
              chipLayer.className = ''
              chipLayer.style.cssText = CHIP_FLOAT_STYLE
              chipLayer.removeAttribute('data-annotation-chip-docked')
              document.body.appendChild(chipLayer)
            }
            updateChip()
            return
          }
          chipSlot = host
          chipLayer.className = 'dsh-ann-chip-docked'
          chipLayer.style.cssText = ''
          chipLayer.setAttribute('data-annotation-chip-docked', '')
          if (chipLayer.parentNode !== host) host.appendChild(chipLayer)
          updateChip()
        }, [])
        React.useEffect(function () {
          function check() {
            var next = officialToBottomButton() !== null
            setArrowVisible(function (previous) { return previous === next ? previous : next })
          }
          check()
          var timer = setInterval(check, 200)
          return function () { clearInterval(timer) }
        }, [])
        React.useEffect(function () {
          if (!arrowVisible) return undefined
          setOfficialToBottomHidden(true)
          return function () { setOfficialToBottomHidden(false) }
        }, [arrowVisible])
        return React.createElement(React.Fragment, null,
          React.createElement('span', {
            ref: attachChip,
            'data-annotation-chip-slot': '',
            style: { display: 'contents' },
          }),
          arrowVisible ? React.createElement('button', {
            type: 'button',
            className: 'dsh-ann-tobottom',
            'data-annotation-to-bottom': '',
            'aria-label': t('bottom.label'),
            title: t('bottom.label'),
            onClick: function () {
              var official = officialToBottomButton()
              if (official !== null) official.click()
            },
          }, React.createElement('svg', {
            width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none',
            'aria-hidden': 'true', xmlns: 'http://www.w3.org/2000/svg',
          }, React.createElement('path', {
            d: 'M3.75 6.25 8 10.5l4.25-4.25',
            stroke: 'currentColor', strokeWidth: 1.4,
            strokeLinecap: 'round', strokeLinejoin: 'round',
          }))) : null)
      }
      if (React !== null && typeof React.createElement === 'function'
        && ctx.slots !== undefined && ctx.slots !== null
        && typeof ctx.slots.inject === 'function') {
        ctx.slots.inject('conversation.input.right', function () {
          return ctx.slots.register({
            name: 'conversation.input.right',
            id: 'dsh-annotation-right',
            order: 30,
          }, AnnotationInputRight)
        })
      }

      watchInputDraft()
      kickDecorate()
      updateChip()
      updateModeRail()

      // ---------- 清理 ----------
      return function () {
        cancelVoice()
        clearSettle()
        document.removeEventListener('selectionchange', onSelection)
        document.removeEventListener('pointerdown', onDocPointerDown, true)
        document.removeEventListener('pointerup', onOutsidePointerUp, true)
        document.removeEventListener('pointercancel', onOutsidePointerCancel, true)
        document.removeEventListener('pointerup', onSelectionPointerUp, true)
        document.removeEventListener('pointercancel', onSelectionPointerCancel, true)
        selectionPointerDown = false
        document.removeEventListener('copy', onCopyCancel, true)
        document.removeEventListener('visibilitychange', onVisibilityChange)
        document.removeEventListener('keydown', onKeyDown, true)
        document.removeEventListener('pointermove', onTipPointerMove, true)
        document.removeEventListener('pointerdown', onSendPointerDown, true)
        document.removeEventListener('click', onSendKeyboardClick, true)
        document.removeEventListener('compositionstart', markImeComposing, true)
        document.removeEventListener('compositionend', markImeEnded, true)
        document.removeEventListener('pointermove', onTipPointerMove, true)
        if (imeClearTimer !== null) { clearTimeout(imeClearTimer); imeClearTimer = null }
        window.removeEventListener('scroll', onLayoutChange, true)
        window.removeEventListener('resize', onLayoutChange)
        window.removeEventListener('dsh-annotation:remove-pending', onBoardRemovePending)
        host.removeEventListener('pointerdown', onHostPointerDown)
        observer.disconnect()
        if (typeof unsub === 'function') unsub()
        if (inputWatchTimer !== null) { clearInterval(inputWatchTimer); inputWatchTimer = null }
        if (typeof inputUnsub === 'function') inputUnsub()
        if (typeof localeUnsub === 'function') localeUnsub()
        if (decoTimer !== null) { clearInterval(decoTimer); decoTimer = null }
        if (decorateAllPending !== null) { clearTimeout(decorateAllPending); decorateAllPending = null }
        if (composerObserver !== null) composerObserver.disconnect()
        toBottomHiddenRefs = 0
        if (typeof document !== 'undefined' && document.body !== null) {
          document.body.classList.remove('dsh-ann-tobottom-docked')
        }
        chipLayer.remove()
        tipLayer.remove()
        modeRail.remove()
        host.remove()
        overlay.remove()
        numLayer.remove()
      }
    }

    exports.name = 'dsh-annotation'
    exports.inject = ['sessions', 'conversation', 'locale', 'uiSession', 'slots']
    exports.apply = apply

    return module.exports
  },
})
