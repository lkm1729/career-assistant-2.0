<p align="center">
  <img src="public/app-icon.png" alt="" width="80" height="80">
</p>

<h1 align="center">Career Assistant 2.0</h1>

<p align="center">从整理履历、核对岗位要求，到准备面试的 Windows 求职工作台。</p>

<p align="center">
  <a href="https://github.com/lkm1729/career-assistant-2.0/releases"><strong>下载 Windows 版</strong></a> ·
  <a href="docs/USER-GUIDE.zh-CN.md">使用指南</a> ·
  <a href="CHANGELOG.md">更新记录</a>
</p>

Career Assistant 2.0 将个人履历、职缺资料和申请草稿保存在本机。你可以对照岗位要求查看原文证据，再用同一份资料准备 CV、求职信、面试问答和感谢信。软件界面与生成内容可单独选择语言。

**Beta 15** · Windows x64 便携版 · MIT

## 求职流程

| 阶段 | 在工作台里可以做什么 |
| --- | --- |
| 整理资料 | 填写履历，导入网页、PDF、DOCX 或图片。查看提取文字、逐页预览和截图，并按需要引用资料。 |
| 空缺评估 | 阅读岗位要求与履历的匹配报告，按来源核对报告中的原文引用，再决定是否申请。 |
| 准备申请材料 | 针对岗位编辑 CV 和求职信，查看 A4 排版并导出 Word 或 PDF。CV 也可导出 PNG。 |
| 面试与跟进 | 整理公司和岗位资料，练习主问题及追问，面试后撰写感谢信。 |

## Windows 快速开始

1. 打开 [Releases](https://github.com/lkm1729/career-assistant-2.0/releases)，选择 **Beta 15**，下载 `Career-Assistant-2.0-Beta15-open-source-win-x64.zip` 和 `SHA256SUMS.txt`。在下载目录运行 `Get-FileHash -Algorithm SHA256 -LiteralPath "Career-Assistant-2.0-Beta15-open-source-win-x64.zip"`，将结果与校验文件比较。
2. 将整个 ZIP 解压到一个文件夹，双击 `Career Assistant 2.0.exe`。便携版程序尚未签名，Windows 可能显示 SmartScreen 提示。
3. 在「个人履历」填写经历或导入资料，再到「空缺评估」粘贴岗位链接或正文。遇到需要登录的招聘网站，可用内置浏览器手动登录，回到岗位详情页后继续读取。
4. 使用 AI 时，在「软件设置」配置自己的模型供应商、Base URL 和 API Key。发送前核对模型和资料清单，采用结果前核对事实、引用与联系方式。

桌面版 **Microsoft Word** 用于实际 A4 分页预览。没有 Word 或 Word 转换失败时，仍可保存 DOCX，或选择兼容排版导出 PDF。

操作细节和常见任务见[使用指南](docs/USER-GUIDE.zh-CN.md)。

## 本机数据与联机处理

- 个人履历、草稿和历史保存在当前 Windows 用户的 `%APPDATA%\Career Assistant 2.0`。正文数据库未加密，API Key 使用 Windows 系统保护后存储。更换电脑或清除应用数据前请先备份。
- 编辑、文件文字提取和 OCR 在本机进行。打开或读取网页时，应用会访问目标网站。
- 启用 AI 功能后，所选供应商会处理发送清单中的资料，并按其数据政策及资费计费。支持 OpenAI Chat Completions、OpenAI Responses 和 Anthropic Messages 兼容接口。
- 应用没有自建账号、云同步或遥测。

## 从源码运行

在 Windows x64 上安装 Node.js 24 和 npm，从仓库根目录执行以下命令。

```powershell
npm ci
npm run build
npm start
```

开发模式运行 `npm run dev`。运行 `npm test` 执行单元测试，运行 `npm run package` 生成 Windows x64 ZIP，输出目录为 `release/beta15/`。首次安装依赖或打包需要联网。

## 参与贡献

报告问题或提交修改前，请阅读[贡献指南](CONTRIBUTING.md)。安全问题请按[安全报告说明](SECURITY.md)私下提交。

项目源码采用 [MIT 许可证](LICENSE)。字体、Electron 和其他随附组件各自适用相应许可证，详见[第三方声明](THIRD-PARTY-NOTICES.md)。

## English overview

Career Assistant 2.0 is a local-first Windows workspace for organising application materials, checking job-fit evidence, editing a CV and cover letter, and preparing for interviews. Download the portable Windows x64 ZIP from [Releases](https://github.com/lkm1729/career-assistant-2.0/releases), extract it, and open `Career Assistant 2.0.exe`. Switch the interface to **EN** in the upper right. AI features use your configured provider, and true A4 pagination requires desktop Microsoft Word.
