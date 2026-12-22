# 参与贡献

感谢愿意改进自动记忆插件。提交贡献前，请先确认代码与示例数据均为原创或具有可再分发的许可，并且不包含真实用户的记忆、会话记录、凭据或私人路径。

## 开发环境

- Node.js 24（本仓库在 `v24.22.3` 验证；CI 使用 Node.js 24）；
- 无需安装任何第三方依赖，也无需构建步骤；
- Host 端为纯 ESM，浏览器端为 `window.__ModuleLoader__` 模块，源码即发布产物。

```bash
npm test
```

如需覆盖率（Host 回归测试会加载 `index.js`，浏览器面板 `client.js` 不在 Node 测试内）：

```bash
node --experimental-test-coverage --test tests/core.test.mjs tests/extractor.test.mjs tests/backfill.test.mjs tests/host.test.mjs
```

## 修改约定

- 保持零第三方运行依赖、无安装脚本；如需新增依赖，请先在 issue 中说明理由。
- 纯策略逻辑放在 `lib/core.js` 并用 Node 内置 `node:test` 覆盖；存储状态变化放在 `lib/store.js`，并补回归测试。
- 涉及 `lastRun` 或持久化结构时，保持旧数据可读取；扩大字段范围要同时验证真实 schema 的 `parse`，不要只测假领域。
- 自动整理与回填的模型答案属于过期快照：任何更新/删除/模糊合并写入前都应保留 `snapshotVersions()` + `expectedVersions` 的乐观并发校验，并添加“调用期间被编辑”的回归测试。
- 不要在日志、测试夹具或文档中写入真实记忆、会话记录、API Key 或本机用户名/绝对路径；测试请使用虚构内容。

## 手工验证

`npm test` 覆盖核心策略、模型调用适配、回填切块、存储层和 Host 自动整理的关键接线；真实 DSH 进程与浏览器面板需在测试 profile 中验证：

1. 从本地 Git checkout 或打包产物安装并启用，确认插件页和侧栏「记忆」入口出现；
2. 面板中新增、编辑、置顶、搜索、删除；切换自动记忆开关后确认状态持久化；
3. 完成一轮普通主会话，确认后台整理产生/更新记忆；在整理运行期间手工修改同一条记忆，确认旧结果返回后不会覆盖新内容，`lastRun.stale` 或日志中的 `stale` 计数增加；
4. 显式触发一次小规模历史回填（`maxSessions: 1`），确认进度、失败重试与最终统计；
5. 卸载后确认记忆域文件仍在（这是有意的数据保留策略）；如测试清除数据，请使用一次性 profile，不要动真实 profile。

隐私或安全问题请不要公开提交，按 [SECURITY.md](SECURITY.md) 的方式报告。

本项目采用 [MIT License](LICENSE)。提交 pull request 或补丁即表示你确认自己有权提供该贡献，并同意将其按 MIT License 许可、纳入本项目分发；请勿提交来自他人的受限代码或缺少归属的素材。
