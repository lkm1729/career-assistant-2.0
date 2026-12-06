# Third-party notices / 第三方声明

本项目源码使用 [MIT 许可证](LICENSE)。以下组件按各自的许可证分发。Windows ZIP 附带许可证正文。

| 组件 | Windows 发布包中的许可证位置 |
| --- | --- |
| Electron 和 Chromium | ZIP 根目录内的 `LICENSE.electron.txt` 和 `LICENSES.chromium.html` |
| npm 运行依赖、PDF.js 字体和解析组件 | `resources/licenses/INVENTORY.json` 和同目录许可证 |
| Tesseract 英文和简体中文 OCR 数据 | `resources/licenses/tessdata-4.0.0-COPYING.txt` 和 `tessdata-Apache-LICENSE.txt` |
| Google Sans v14.000 | `resources/licenses/GoogleSans-OFL.txt`，另有作者与商标声明 |

Google Sans 按 SIL Open Font License 1.1 原样附带。MiSans 使用本机安装版本，Windows ZIP 不含其字体文件。字体版本和校验值见 [字体清单](vendor/fonts.json)。

英文和简体中文 OCR 模型取自 Tesseract tessdata，适用 Apache-2.0。Project Naptha 提供 gzip 封装，解压后的模型内容与记录的上游 Git 文件一致。安装依赖后，构建会校验并提取这两个文件。详见 [OCR 来源](vendor/licenses/ocr-data.json)。

`tr46@0.0.3` 的 npm 文件声明 MIT，来源库的补充文本包含原作者声明。它的 JSON 映射表由上游从 Unicode 8.0.0 IDNA 数据转换而来。相应 MIT 和 Unicode 许可文本见 [来源清单](vendor/licenses/provenance.json)。

运行 `npm run licenses` 可从安装的依赖生成 `build/third-party/`。项目、依赖与资源的打包验证说明见 [CONTRIBUTING](CONTRIBUTING.md)。
