# Contributing / 参与贡献

欢迎在 Issues 分享功能建议或界面问题。可以用中文或英文报告。

- 提交问题时请写明应用版本、Windows 版本、操作步骤、预期结果和实际结果。涉及 Word 排版时也请注明 Word 版本。复现材料请使用合成文本，并移除履历、真实职缺申请信息、API Key、登录信息和本机路径。
- 提交改动前，在 Windows 上运行 `npm ci`、`npm run build` 和 `npm test`。如涉及桌面流程，请构建后使用 `npx playwright test tests/<spec>.e2e.ts` 运行对应场景。如需测试基本启动、离线编辑和重开，选择 `tests/offline.e2e.ts`。Word 实际分页测试需要本机桌面版 Word。升级回归使用 `CAREER_E2E_UPGRADE_FROM` 指定旧版 `app.asar`。
- 本版审计的生产依赖为零条告警。完整依赖审计仍列出打包工具链的中危告警。构建命令预期处理可信源码和依赖，详情可通过 `npm audit` 查看。
- `src/` 是 React 界面，`electron/` 负责桌面进程、解析、存储和联网，`shared/` 保存数据契约与共享逻辑，`tests/` 包含回归用例。测试请用隔离资料和模拟供应商。
- Pull Request 请简述改动目的、用户可见影响和验证结果。安全问题通过 [SECURITY](SECURITY.md) 中的渠道报告。
