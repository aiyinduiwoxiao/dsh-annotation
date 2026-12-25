# dsh-annotation

作者：刘俊彦（字镇朴）  
版权所有 (C) 2026 刘俊彦（字镇朴）  
许可：MIT，完整条款见 [LICENSE](LICENSE)；原项目 Copyright (c) 2026 omdsh-dev，基于 [omdsh-dev/dsh-annotation](https://github.com/omdsh-dev/dsh-annotation)（MIT）。

<div align="center">

**English** · [简体中文](./README.zh-CN.md)

</div>

<p align="center">Selection-annotation plugin for DSH Web: select text → annotate → press Enter to send it along with your message; the model replies to each annotation by number.</p>

<p align="center"><strong>🌐 <a href="https://omdsh-dev.github.io/dsh-annotation/">Upstream live product site (original) — Explore dsh-annotation in DSH</a></strong></p>

<p align="center">
  <img src="https://badgen.net/badge/license/MIT/blue" alt="license">
</p>

> **Status: experimental prototype — not polished yet, with upstream feedback planned.** This fork mainly explores annotation interaction ideas. New features such as annotation modes and reply organization, quick insert, inline reply expansion, and context capture are still prototypes; interfaces, defaults, layout, and prompt wording may keep changing and have not been fully validated. Do not rely on it as a stable dependency. The generally useful changes will later be distilled into an issue / PR to the original repository [omdsh-dev/dsh-annotation](https://github.com/omdsh-dev/dsh-annotation); feedback drafts live in [docs/upstream](./docs/upstream/README.md).

> **Tip**: hover any mode button and scroll to switch modes. Stacked 问 + 好 reads 问好 ("hello"); choosing 定 reads 定了 ("decided"). When the left global mode is affirmative and "Annotate on select" is on, selecting text creates the annotation directly without opening the box; the left rail and the annotation box do not follow each other's mode.

> **About the images**: The four images below are from the upstream README and show the basic annotation flow with the older interaction. This fork enables "annotate on select" and "voice on open" by default, and renders the bubble source chip with a trailing `|`. For current behavior, see the local fork notes and feature table below.

<img width="2940" height="1770" alt="Upstream original example 1" src="https://github.com/user-attachments/assets/c3186efc-44d3-4e7f-9523-1902d9d037e9" />
<img width="2940" height="1770" alt="Upstream original example 2" src="https://github.com/user-attachments/assets/0b48ac02-4648-4b94-8d8f-344f8b7c25b4" />
<img width="2940" height="1770" alt="Upstream original example 3" src="https://github.com/user-attachments/assets/8b2610d0-3d00-41be-b314-bac2fe616787" />
<img width="2940" height="1770" alt="Upstream original example 4" src="https://github.com/user-attachments/assets/9b66deea-3786-4296-9b0d-52873a15f5e1" />

Select any text in an assistant reply to annotate it (the annotation body may be left empty = just mark the passage). Annotations accumulate across messages and turns. An annotation-count icon with a numeric badge sits in the composer's bottom tool row — the leftmost entry of the right-hand control group, just left of the model selector, visually near the middle — hover to view all annotations, remove them one by one. Press Enter and the annotation block goes to the model together with whatever question is in the input box. **The annotation block never shows up as text in your own message bubble** — before the question you see an `annotated passage|` chip (up to 3 passages, 32 chars each; hover for all of them; hidden before paint, zero flicker). The model replies with `Annotation 1: …` … `Annotation N: …`, one per annotation, and every Annotation label in the reply is a hoverable chip showing the annotated passage and your note.

> **Local fork (since 2026-11-24, maintained by 刘俊彦（字镇朴）, MIT)**: the package name and browser module id are `dsh-annotation`.
> Changes from upstream:
>
> 1. **Bubble chip** (2026-11-24; ASCII pipe delimiter since 2026-12-18): instead of `Annotations ×N`,
>    each annotated passage ends with an ASCII pipe delimiter, e.g. `first passage| second passage|`.
>    This is for **turn titles** ([dsh-turn](https://gitee.com/ljyzp/dsh-turn) and other plugins that derive a title from the user row's
>    `innerText`), so a turn is identified by the quoted source text rather than only a count.
>    The pipes also separate annotation text from the user's own question. Hovering the chip still
>    shows every annotation and the total count.
> 2. **Interaction prototype** (1.4.11-fork.15, 2026-12-18): settings switches, annotate-on-select,
>    and voice input in the annotation box. These switches default to on and live under **Settings**
>    in the annotation box header:
>    - *Annotate on select*: selecting text opens the annotation box directly instead of the
>      "Annotate" toolbar. The auto-opened box does not steal focus from the selection; right-click,
>      Esc, or the copy key cancels; an untouched empty auto-opened box also closes on a left click outside.
>    - *Voice on open*: a new annotation box starts voice input automatically; while recording,
>      clicking any regular part of the box (text, title, quote, status, background; controls excluded)
>      or the microphone stops and transcribes. **A left click outside the box takes two clicks by
>      default to save and close**: the first stops/transcribes and leaves the text in the box for
>      preview ("Transcript ready — click outside once more to save"), the second saves. You can set it
>      to one click. **Drag-selecting other text** counts as one outside action by default (following
>      that count), or can be set to "save now and open the next annotation". The plugin distinguishes
>      a normal click from a drag selection by comparing the selection across pointerdown/pointerup. Recognition reuses the `speech` Remote mounted by
>      DSH's experimental Voice input bundle. Without that bundle the annotation box still works
>      and only reports that voice is unavailable.
> 3. **Auto-expanded reply annotations** (1.4.11-fork.15, 2026-12-19): an `Annotation N` chip now expands the full annotated source inline below its block without a click; an "Adjacent lines" tab uses the rendered context captured when the annotation was saved (preserving Markdown/code styling) even if the source message is no longer in the DOM; Annotation mentions inside reasoning blocks are no longer decorated. Clicking "Jump to source" or the source text scrolls the original message to the center of the conversation and briefly highlights it. Chip and detail font sizes follow the body text.

> Upstream project: [omdsh-dev/dsh-annotation](https://github.com/omdsh-dev/dsh-annotation) (MIT).
> Third-party copyright and license notices are in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
>
> 4. **Annotation modes and reply organization** (1.4.11-fork.15, 2026-12-19): each annotation can be marked Ask, OK, or Yes — Ask = a question, OK = adopt an AI option/proposal, Yes = confirm the AI's understanding. A global default-mode rail sits to the left of the message column, and each annotation box can override it. Settings offers reply organization (Auto / One by one / Overall); Auto chooses overall when there are more than five annotations or any OK/Yes, otherwise one by one. Each item in the annotation block carries an `[ask]/[ok]/[yes]` tag with a semantic note.
>
> 5. **Process rows skipped, one-shot jump, and quick insert** (1.4.11-fork.16, 2026-12-19): DSH reasoning/process rows (`data-variant="think"` / `data-chat-group-part="reasoning"`) and inline details are no longer decorated as reply text; Jump to source prefers the saved annotation anchor, falls back to final-response blocks only (never reasoning/process or inline details), and re-centers for a short window until the target lands in the middle; the mode area uses the body font size and the wheel switches modes while hovered; the annotation box gains Quick insert — 何/用/知 single-character buttons by default, expanding into three scrollable word columns.
>
> 6. **Quick insert reduced to single characters with drag-combining** (1.4.11-fork.17, 2026-12-19): the word-list dropdown is removed; only 何, 用, and 知 remain. Click inserts one character; press one character, drag onto others, and release to insert the joined string at once (e.g. 何用, 何知). More characters and layout will be tuned later.
>
> 7. **Mode order** (1.4.11-fork.18, 2026-12-19): Yes and OK are not merged — Yes confirms the AI's understanding, OK adopts an AI option/proposal; the global rail and per-annotation buttons now run Ask → Yes → OK, and the wheel moves in the same order.
>
> 8. **Mode wheel stops at the ends** (1.4.11-fork.19, 2026-12-19): wheel switching no longer wraps; it stops at Ask or OK, so with only three keys an extra notch does not make positioning harder.
>
> 9. **Annotation count docked into the composer tool row** (1.4.11-fork.20, 2026-12-25): the annotation count moves from a floating pill above the input to the leftmost entry of the right-hand control group in the composer's bottom tool row (`conversation.input.right`, just left of the model selector, visually near the middle), showing an annotation icon with a numeric badge; hover still opens the full annotation panel. When the official "Back to bottom" button exists, a matching icon button is mirrored next to the count and the original button in the chat view is hidden. After another plugin sends annotations directly, it can clear pending annotations in the source session by id through the `dsh-annotation:remove-pending` event on `window`.
>
> 10. **Single-select modes, empty mode-click save, and layering** (1.4.11-fork.21, 2026-12-25): mode buttons are now single-select (only one highlighted; the global rail follows the annotation being edited and returns to the default when it closes); clicking Ask / Yes / OK on an empty new annotation saves and closes it immediately without typing or waiting for voice (if the textarea was focused or the annotation already has text, a mode click only switches the mode); annotation overlays now sit below other plugins' floating windows and host menus; the pending-annotation hover list shows each item's mode.
>
> 11. **Modes collapse to "Ask + Affirm"** (1.4.11-fork.22, 2026-12-25): Yes and OK merge into one affirmative mode; Settings adds "Affirmative mode" to label it "OK" or "Yes" (default "OK"; stacked 问 + 好 reads 问好, "hello"). Clicking any mode in the annotation box finishes immediately (cancels voice, discards voice-only text, keeps typed text); in the left rail only the affirmative mode finishes, while Ask just switches. The block uses `[ok]` or `[yes]` per the current label, and the prompt no longer assumes an unspecified A/B choice. Replaces the three-mode and empty-note trigger rules in items 4 and 10.
>
> 12. **Add Supplement/Change and the 「定」 label** (1.4.11-fork.23, 2026-12-25): keep Ask and Affirm, and add Supplement (补充说明) and Change (修改/重写); the affirmative label can be "OK", "Yes", or "Decided" (default "OK"; 问 + 好 = 问好, 问 + 定 = 定了). In both the box and the left rail only the affirmative mode finishes on click; Ask, Supplement, and Change only switch modes, without finishing or interrupting voice (Supplement/Change normally need text). Remove the "Mode" label row; move the wheel-switch hint to the top of this README. The block adds `[supplement]`/`[change]` semantics; old affirmative markers stay compatible. The item-11 rule that any mode click finishes is narrowed to the affirmative mode only.
>
> 13. **Independent rail/box, select-to-annotate, and second click on Ask** (1.4.11-fork.24, 2026-12-25): the left rail only sets the global default; it neither follows nor changes an open annotation box, and it no longer completes annotations. In the box, clicking Ask switches to Ask when Ask was not active; clicking the already-active Ask once more finishes the annotation. Supplement/Change still only switch; Affirm still finishes on click. When the left global default is affirmative and "Annotate on select" is on, selecting text creates an affirmative annotation with an empty note directly, without opening the box; the same passage is not duplicated. These replace the item-12 rules for rail completion and the Ask click.
>
> 14. **Voice-edit integration** (1.4.11-fork.25, 2026-12-25): when dsh-voice-edit is enabled on the page, the annotation box's voice button and pastes reuse its settings and dictionary through its cross-plugin API for auto-replace, space cleanup, and punctuation cleanup. Pastes follow dsh-voice-edit's "Process pasted text" switch; the voice button does not need it. Behavior is unchanged when dsh-voice-edit is not enabled; word boxes and click-to-select stay in the main composer.

Form: official **bundle plugin** (`dsh.bundle` + a `dsh.client` declaration in package.json, injected into the browser via client-modules; the Node half is an empty implementation). **Zero core changes** — no DSH files are touched; `cordis.patch.yml` only inserts its own id once.

## Features

Sidebar file annotations (DSH 0.1.6-alpha.1): select plain text, Markdown, or code in a workspace file preview and use the same annotate, save, and Enter-to-send flow. The editor and model-facing quote include the file path. After reloading and reopening the original file, its markers are restored; identical passages in different files remain separate. PDF, images, and HTML inside iframes are not covered.

| Feature | Description |
|---|---|
| Select-to-annotate (manual flow) | Select assistant text → (with "Annotate on select" off) toolbar "Annotate" → write your note (may be empty) → outside left clicks save by the configured count (2 by default); right-click/Esc/close cancels |
| Annotate on select (default on) | Selecting text normally opens the annotation box directly; when the left global default mode is affirmative, the selection instead creates the annotation directly without opening the box; it keeps the selection focus; outside left clicks default to two (first stops/previews, second saves and closes; can be set to one); drag-selecting other text counts as an outside action by default, or can be set to save and open the next annotation immediately; right-click/Esc/copy cancels; an untouched empty box closes on an outside click |
| Voice input in the annotation box | Microphone in the box; a new box starts recording automatically when enabled, **click anywhere regular in the box (text, title, quote, status, background; buttons and settings controls excluded) or the microphone** to stop and transcribe (inserted into the textarea, not saved automatically); **the first outside left click during recording stops/transcribes and keeps the box for preview; the configured count saves**; recognition comes from DSH's experimental Voice input bundle |
| Voice-edit integration (optional) | When dsh-voice-edit is enabled on the page, the annotation box's voice button and pastes use its settings and dictionary for auto-replace, space cleanup, and punctuation cleanup (pastes are also gated by its "Process pasted text" switch); behavior is unchanged otherwise; word boxes and click-to-select stay out of the box |
| Settings switches | **Settings** in the annotation box header: annotate on select, voice on open, outside clicks to save (twice by default / once), and when drag-selecting other text (count as one outside action by default / save and open the next immediately); stored in `localStorage['dsh.annotation.settings.v1']`; the panel reports whether the speech service is available |
| Numbered marker + highlight | A blue numbered marker + highlight anchored to the passage, viewport-anchored with collision avoidance, never lost when scrolled out of view |
| Cross-turn collection | Any number of annotations accumulate across messages/turns, numbered from 1 |
| Annotation count icon | Leftmost entry of the composer bottom tool row's right-hand control group (left of the model selector, visually near the middle), showing an annotation icon + numeric badge; hover shows every annotation, deletable individually |
| Enter sends with your message | Annotation block + the question in the input box are sent to the model together (the model receives the full content) |
| Annotation modes | Four modes: Ask / Affirm / Supplement / Change; Settings labels the affirmative button "OK", "Yes", or "Decided" (default "OK", stacked as 问好; 定 reads 定了); in the box Affirm finishes on click (cancels voice, discards voice-only text, keeps typed text), Ask only switches when inactive and finishes when clicked again while active, Supplement/Change only switch and keep voice running (they normally need text); the left rail only changes the global default and does not affect an open box; when the left default is affirmative and annotate-on-select is on, selecting text creates the annotation directly; the block carries `[ask]`, `[ok]`/`[yes]`, `[supplement]`, `[change]`; no "Mode" label row; wheel-switch hint is at the top of this README; sits below other plugins' windows and host menus |
| Quick insert | Only the single characters 何/用/知 remain in the annotation box; click inserts one, while pressing and dragging across characters inserts the joined string at once |
| Reply organization | Settings choose Auto / One by one / Overall; Auto uses overall when there are more than five annotations or any affirmative-mode item, otherwise one by one |
| Hidden in your bubble | The annotation block is removed from your bubble's DOM the moment you send (before the browser paints), leaving an `annotated passage\|` chip before the question (hover for all items and the count); historical messages self-heal after a refresh |
| Numbered reply correspondence | A format instruction is injected into the message so the model replies `Annotation 1: …` … `Annotation N: …` one by one |
| Reply annotation chips | `Annotation N:` in the reply renders as a chip with an inline panel below its block showing the full source + note; switch between "Source" and "Adjacent lines"; adjacent lines use the rendered context captured at annotation time; clicking "Jump to source" or the source text scrolls to and centers the original message; reasoning blocks are not decorated; font size follows the body text |

## Interaction flow

```
Select assistant text ──▶ (default) annotation box (note optional; may auto-start voice) ──▶ Blue numbered marker + highlight
        ├─ (left global default is affirmative) create the annotation directly, no box ──▶ same
        └─ (with "Annotate on select" off) ──▶ Toolbar "Annotate" ──▶ annotation box ──▶ same
        ▲                                                        │
        └────────────── any number, accumulate across turns ◀────┘
                                │
                                ▼
              "Annotations ×N" chip beside the input (hover to view / delete)
                                │
                            Press Enter
                                ▼
    Model receives: annotation block (number + passage + note) + your question
Your bubble: question + "annotated passage|" chip (zero flicker; turn titles can identify it)
    Model reply: Annotation 1: … Annotation 2: … (source / adjacent lines expand inline below each block)
```

## Install (local fork)

This directory is already wired into the current web profile:
`~/.dsh/profiles/web/package.json` links to it, and `dsh.profile.bundles` lists `dsh-annotation`.
Sync the profile dependencies:

```sh
cd ~/.dsh/profiles/web
pnpm install
```

On another machine or after moving the directory, update the `link:` path and make sure the
`bundles` list does not still contain the upstream `@changfenhuang/dsh-annotation` — this fork's
browser module id is `dsh-annotation`.

Self-check:

```sh
dsh --profile web --dump-config | rg "id: dsh-annotation"   # must be exactly 1 line
```

After restarting `dsh web`, the browser console expression
`window.__DSH_BOOT__.entries.find(({ id }) => id === 'dsh-annotation')` must return an entry with a `url`.
**Note**: switching from the upstream package name to this fork changes the bundle id, so a hard
refresh is not enough — restart `dsh web`. Later `client.js` edits are read per request without
caching, so a hard refresh suffices.

## Restarting the web service

Pick the command for your platform:

```sh
# macOS (launchd)
launchctl kickstart -k "gui/$(id -u)/com.dsh.web"

# WSL / Linux with systemd user services
# The unit name may differ by install method; check with:
#   systemctl --user list-units | rg dsh
systemctl --user restart dsh-web
```

When only `client.js` changes, a hard refresh (Cmd/Ctrl+Shift+R) usually suffices: it is served per request with no caching.
Adding or renaming a bundle, or changing `dsh.profile.bundles`, requires restarting `dsh web` — the first switch to this
fork belongs to that category. The self-check commands above are platform-neutral.

## Architecture notes

- **Pure browser-side**: everything lives in `client.js` (a hand-written CJS bundle, no build step, served no-cache per request)
- **Message format** (the literal protocol block sent to the model; follows the DSH `locale` preference — zh or en):

  ```
  zh: 我批注了以下 N 处内容…\n\n1. 原文\n   批注：…\n\n请用「Annotation 1：…」…\n\n提问：
  en: I annotated the following N passage(s)…\n\n1. quote\n   Note: …\n\nPlease respond… "Annotation 1: …"…\n\nAsk:
  ```

  The zh delimiter is 「提问：」(ask:) rather than 「问题：」(question:) — the heading line "回答我的问题：" also contains the latter, and the bubble-hiding surgery would misfire on it; the en delimiter is `Ask:`. Hiding and reverse-parsing accept both languages plus the legacy 「问题：」 marker.
- **Bubble hiding**: user bubbles are plain-text rendered (a single MessageText node, not markdown); a MutationObserver in the microtask phase (before paint) splits at the last `\n提问：`, cuts the annotation block, and prepends a `passage|` chip (up to 3 passages, 32 chars each; falls back to `Annotations ×N` when no passage is available); a 1 s polling fallback plus historical-message repair after refresh. The chip text is what turn-title extractors read, so the title sees the annotated passages first
- **Reply chips**: after streaming settles (`data-streaming` removed), each `Annotation N:` is replaced with a hoverable chip; item data is stored on the most recent user message carrying the annotation tag (`tag.__annotationItems`) and rebuilt after refresh; **snapshot the text nodes collected by the TreeWalker before touching the DOM, then replace one by one** — replacing a child mid-walk invalidates the walker pointer and only the first node gets processed
- **Locale-aware**: UI copy and the protocol block follow DSH's `locale` service (`zh`/`en`, live switch); historical bubbles stay parseable across languages; missing locale service falls back to zh
- **Local settings and auto-annotate**: `autoOpen` / `autoVoice` (default true), `outsideClicks` (default 2, can be 1), and `selectionBehavior` (default `count`, can be `switch`) live in localStorage; after the selection settles, `onSelection` calls `enterEditing(true)` to skip the actions toolbar; the auto-opened editor does not focus the textarea initially (keeping the selection so copy/right-click work); switching sessions, closing, or unloading cancels the recording and releases the microphone
- **Outside-click count / preview / continuous annotating**: capture-phase `pointerdown` outside the box with the left button stores the baseline selection in `outsidePending`; `pointerup` then compares selection snapshots to distinguish a normal `click` from a drag `selection`. `performOutsideAction(kind, newSelection)` counts actions: below `outsideClicks`, it only stops the recording and sets `previewAfterTranscribe`, and `previewVoiceResult()` fills the textarea without focus or saving; at the threshold (or a drag selection when `selectionBehavior='switch'`), it sets `saveAfterTranscribe` and calls `saveAnnotation({ skipFocus: true, resumeSelection: true })`. A new Range is kept in `ui.pendingNextSelection` and restored by `resumeSelectionAfterAutoSave()`, which triggers `onSelection()` for the next annotation. Right-click cancels via `closeToolbar()`; `copy` still cancels an untouched auto-opened box; an untouched empty box keeps closing on an outside click
- **Voice in the annotation box**: browser `MediaRecorder` capture and `OfflineAudioContext` resampling to 16 kHz mono PCM16 WAV; calls `ctx.get('remote.speech').catalog()` / `transcribe()` (the `remote.speech` child service mounted by DSH's experimental Voice input bundle, not a hard dependency); capture/resampling adapted from the official voice-input plugin (MIT) and the community dsh-quote-annotate-pro plugin; no auto-send or streaming captions
- **Voice-edit bridge**: before inserting voice text, the annotation box calls `window.__dshVoiceEdit.processInsertion(...)` (the dsh-voice-edit cross-plugin API); pastes call it from the `paste` handler. When the bridge is absent, the original path is used; only that plugin's settings and dictionary are shared—word boxes, click-to-select, and the candidate panel stay in the main composer
- **Click the box to stop recording**: a card click delegate calls `finishVoice()` while `voice.phase === 'recording'`, excluding `button/input/select/label/a/.dsh-ann-settings`; the textarea counts as a regular area, so clicking it stops, transcribes, and inserts the result at the caret
- **IME-safe**: the Enter interception carries `isComposing` / keyCode 229 guards; never hard-edits the composer textarea's DOM; `setDraft` only assembles the annotation block at the last moment before submit and never clobbers the user's draft
- **No reliance on send-completion event chains**: bubble decoration uses MutationObserver + polling (`watchInputDraft` can be ineffective before the session is loaded at init; it is only a staging entry)
- **Source sync after another plugin sends**: listens to the `dsh-annotation:remove-pending` custom event on `window`; `detail` is `{ sessionId, ids }`. For the current session it removes those pending annotations from memory and `localStorage` and refreshes the chip/numbers; for background sessions it only edits their `localStorage`, and they load that on switching back. The session board clears source annotations through this event after a successful send
- **Composer tool row docking**: the annotation count renders through the `conversation.input.right` slot at the leftmost end of the composer bottom tool row's right-hand control group (left of the model selector, visually near the middle); it shows an icon + numeric badge and hover still opens the full panel. When the official "Back to bottom" button is present, a matching button is mirrored next to the count (clicks forwarded to the official button) and the original in the chat view is hidden; without React or `slots`, it falls back to the body-mounted floating pill
- **Focus-chat compatible**: works inside the focus conversation view of [dsh-focus-chat](https://github.com/dingyi222666/dsh-focus-chat) — assistant rows there are `[data-focus-flow]` containers with a `*_assistant` CSS-Modules class (plus `data-streaming` while running); selection, annotation, reply chips, and re-anchoring all work in the focus tab alongside the main chat view

## Developer testing

```sh
npm install
npm test        # annotation-title + auto-annotation: title text, locale, settings, two-click preview/save, drag-select modes, cancel gestures, and the voice-edit bridge
npm run check   # build + syntax checks + tests
```

[CI and DSH host testing](./docs/testing.md#english)

## Version history

| Version | Highlights |
|---|---|
| v1.4.11-fork.25 | Annotation-box voice button and pastes reuse dsh-voice-edit's auto-replace and cleanup when that plugin is enabled; pastes follow its toggle |
| v1.4.11-fork.24 | Left rail only changes the global default and does not follow the box; default affirmative + annotate-on-select creates annotations directly; clicking active Ask finishes; switching modes keeps voice running |
| v1.4.11-fork.23 | Add Supplement/Change; affirmative label gains 「定」 (default OK, 问好/定了); only Affirm finishes on click, Ask/Supplement/Change only switch and keep voice; remove the Mode label row and move the wheel hint to the README top |
| v1.4.11-fork.22 | Yes/OK merge into one affirmative mode with a label setting (default OK, stacked 问好); clicking any mode in the box finishes and discards voice-only text; the left rail finishes only on the affirmative mode; prompt no longer assumes an A/B option |
| v1.4.11-fork.21 | Mode buttons become single-select (fix stale highlights); clicking a mode on an empty new annotation saves it; the global rail follows the annotation being edited; overlays move below other plugins' windows and host menus; pending hover list shows modes |
| v1.4.11-fork.20 | Annotation count moves to the leftmost entry of the composer tool row's right-hand control group (icon + numeric badge); mirrors the official "Back to bottom" button when present; other plugins can clear source annotations after sending via the remove-pending event |
| v1.4.11-fork.19 | Mode wheel switching stops at the ends instead of wrapping |
| v1.4.11-fork.18 | Yes and OK stay separate; mode order becomes Ask → Yes → OK across the rail, annotation box, and wheel |
| v1.4.11-fork.17 | Quick insert drops the word dropdown and keeps only 何/用/知; press and drag across characters to insert the joined string at once |
| v1.4.11-fork.16 | Skip Annotation decoration in DSH reasoning/process rows; Jump to source prefers anchors and centers in one click; mode controls match body font size and switch on wheel; add Quick insert with scrollable word columns in the annotation box |
| v1.4.11-fork.15 | Added Ask / OK / Yes annotation modes (global mode rail left of the body + per-annotation override) and reply organization options (Auto / One by one / Overall) |
| v1.4.11-fork.14 | Reply annotation details gain "Jump to source": clicking the button or source text scrolls the original message to the center of the viewport and briefly highlights it |
| v1.4.11-fork.13 | Skip Annotation mentions in reasoning blocks (no stacked panels at the answer start); capture rendered context when an annotation is saved so adjacent content still works when the source message is unmounted |
| v1.4.11-fork.12 | Reply annotation source now expands inline automatically (no click); adjacent-line view reuses the rendered source DOM (preserving Markdown/code styling); font size follows the body text |
| v1.4.11-fork.11 | Clicking an `Annotation N` reply chip expands the full source plus an "Adjacent lines" diff-style context; chip and panel font sizes follow the body text |
| v1.4.11-fork.10 | Popup left edge and width now match the body column exactly; top boundary uses the conversation scrollport instead of misidentifying content headers (edited-files/reasoning blocks), also fixing marker clipping |
| v1.4.11-fork.9 | Pending-annotation popup always above the chip, same width as the body column, all text follows --dsh-content-font-size, and scroll position is remembered |
| v1.4.11-fork.8 | Pending-annotation hover panel widened to 420px with a 180px minimum height, extending left while right-aligned to the Annotations ×N chip |
| v1.4.11-fork.7 | Bubble tag no longer starts with a pipe (`passage|`); drag-selected text waits for mouse release before opening the annotation box; voice input inserts at the textarea caret/selection and keeps the selection |
| v1.4.11-fork.6 | Bubble chip delimiter changed from full-width brackets to an ASCII pipe to save title width |
| v1.4.11-fork.5 | Two outside left clicks save and close by default (first stops/transcribes into the box for preview; one-click option); normal click vs drag-select are distinguished, drag-select counts as an outside action by default or can save and open the next immediately; two new settings |
| v1.4.11-fork.4 | Left click outside the box during/after recording (including starting the next selection) stops, transcribes, and saves, then opens the next annotation; right-click cancels; saving no longer steals the selection |
| v1.4.11-fork.3 | Stop and transcribe by clicking any regular part of the annotation box (buttons/settings controls excluded) while recording |
| v1.4.11-fork.2 | Prototype: annotate on select, voice input in the annotation box (reusing DSH experimental Voice input), settings switches (autoOpen / autoVoice persisted in localStorage) |
| v1.4.x | Locale-aware: zh/en UI copy and annotation protocol block, live switch via DSH `locale` service |
| v1.3.x | Numbered reply correspondence: format-instruction injection + hoverable `Annotation N:` chips (TreeWalker snapshot fix) |
| v1.2.x | Hidden annotation block in bubble: MutationObserver microtask zero-flicker + polling fallback + historical-message repair |
| v1.x | Self-contained annotation flow (replaces the v0.9 chip design): capture-Enter assembles the block and sends it with the message |
| v0.9.x | Early chip design (insertReference + slash codec), superseded by v1.x |

## Friendly links

- [Linux.do](https://linux.do)
- [dsh-turn](https://gitee.com/ljyzp/dsh-turn): turn navigation and `?session=` / `?dsh-turn=` deep links for DSH Web; this fork's pipe-delimited source labels let its turn titles show the annotated passage

## License

MIT

<a href="https://github.com/deepseek-ai/deepseek-harness"><img src="assets/dsh-badge.png" alt="powered by dsh" width="121" height="20"></a>
