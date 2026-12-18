# 第三方声明与许可

本仓库（dsh-annotation 本地 fork）基于 [omdsh-dev/dsh-annotation](https://github.com/omdsh-dev/dsh-annotation)（MIT，Copyright (c) 2026 omdsh-dev）。上游项目的完整许可文本见本仓库 [LICENSE](./LICENSE)。

本仓库的 `client.js` 在实现批注框语音输入时改写/参考了下列第三方代码，按 MIT 许可保留其版权与许可声明：

## DeepSeek DSH 语音输入插件

- 来源：`@deepseek-ai/dsh-experimental-client-ui-voice-input`（DSH 0.3.0-rc.4 安装包；仓库 <https://github.com/deepseek-ai/deepseek-harness>）
- 使用部分：`src/client/audio.ts` 的麦克风采集、Web Audio 重采样与 PCM16 WAV 编码逻辑；本仓库的 `VoiceRecorder` / `encodeVoiceWave` 等为其改写。
- 许可：MIT

```
MIT License

Copyright (c) 2026 DeepSeek

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## dsh-quote-annotate-pro

- 来源：<https://github.com/zhao-guang-ai/dsh-quote-annotate-pro>（npm `dsh-quote-annotate-pro` 0.5.8）
- 使用部分：`speech` Remote 调用与浏览器端录音器（`VoiceRecorder`）的写法参考了该插件的 `lib/client.js`。
- 许可：MIT

```
MIT License

Copyright (c) 2026 wangwei-wade
Copyright (c) 2026 zhao-guang-ai and dsh-quote-annotate-pro contributors
Copyright (c) 2026 DoggyHU (fork changes and Excel preview annotations)
Copyright (c) 2026 Jayden-27 (dark-mode and multi-line annotation fixes)
Copyright (c) 2026 pranas (English localization of the UI and annotation protocol)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
