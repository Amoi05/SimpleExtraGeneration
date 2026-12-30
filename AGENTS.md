# Agents
## 环境
- TauriTavern(tt酒馆/tt)：基于 SillyTavern(st/酒馆) 重构的分支，前端同步上游，并存在部分自创API，后端用 Rust 替换了 sNode.js。
- 当前插件优先适配 TauriTavern，不用兼容 SillyTavern。
- 插件处于测试阶段与测试仓库，未分发，涉及变量结构修改不用考虑兼容和旧变量清理

## 技术栈
- TypeScript + Vue 3（SFC）+ webpack
- 加载器：`ts-loader`（transpileOnly + appendTsSuffixTo）、`vue-loader`、`mini-css-extract`
- 构建：`npm install` → `npm run build` → `dist/index.js` + `dist/style.css`
- 类型检查：`./node_modules/.bin/tsc --noEmit`（`.vue` 内逻辑不做 tsc 检查，靠构建转译 + 实测）
- 只适配 TauriTavern；前缀统一 `seg`

## 知识管理
本项目内：
docs/
├── knowledge/                     # 已验证知识，按需阅读
└── PLAN.md                        # 待实现的计划方向，修改细节时不读

根目录：
- `STATUS.md`                       # 仓库已完成的功能 + 已落地约定 + 技术结论，功能更新时写入
### STATUS.md 写法规约
- 只记「业务结论 / 架构决策 / 踩坑警告 / 落地约定 / 外部接口事实」，不写代码实现细节。
- **不写**：字段映射表（如 `weight → strength`）、读写遍历规则、CSS 类名清单、函数内部逻辑复述、字段级类型改动（如「新增 readonlyInput 字段」）。
- 每个功能段落用一两句话说明「做了什么 + 一个关键取舍/边界」即可；真要改时必然开代码，细节不靠 STATUS 记。
- 函数名/类名最多留一个「入口」用于定位（如 `detectLoraNodeType()`），不展开内部实现。

其他可查：
`D:\TauriTavern\docs`：tt官方接口文档

连了mcp的时候可以MCP实测

## 工程红线
- 不写裸全局（`extension_settings`、`eventSource` 等），统一走 `ctx()`
- 插件内部错误只记日志，不冒泡

### css样式
- 前缀约定：本项目 class/id 统一 `seg-`，日志 `[seg]`
- 动态生成的样式用 `document.createElement('style')` 并限定作用域容器，禁止把 `<style>` 注入正文。

### 视觉
- UI 图标用font awesome免费图标，或者内联 SVG（`stroke` 风格，扁平）
- 配色统一用酒馆主题变量，自动跟随深浅色主题：
  - `var(--SmartThemeBodyColor)` 主要文本色
  - `var(--SmartThemeEmColor)` 次要文本色
  - `var(--SmartThemeQuoteColor)` 着重色
  - `var(--SmartThemeBlurTintColor)` 背景色
- 中灰 rgb(165,165,165)经常配合透明度0.1-0.5做适合黑白双模式的颜色

### 事件委托
给父容器或 `document` 加 `click` 委托，用 `data-*` 属性 + `closest('[data-x]')` 分发。

```ts
root.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-tto-action]');
    if (!target) return;
    const action = target.dataset.ttoAction;
    // 按 action 分发
});
```

## 不越权
- 用户说「给方案」就只给方案，别直接改。
- 用户说「加诊断日志」就只加日志，别顺手重写逻辑。

## 危险操作先报备
删除、覆盖文件，向 GitHub 推送，这些先说明影响，用户确认后再执行。

## 版本管理 / 发布
- 仓库：`https://github.com/Amoi05/SimpleExtraGeneration`
- 长期分支：
  - **`main`**（下载分发用分支）
  - **`alpha`**(测试用分支)
  - **`dev`**（完整源码）
- 版本更新流程：`dev` 上修改 → 本地 `npm run build` 验证 → 改mainfest.version版本号 → commit + push 到 `dev`。
  - 推 `dev` 后，GitHub Actions会自动 build 并同步到 `alpha`，耗时约90s。
- 发布正式版：用户手动GitHub点sync dist to main
- readme和agents.md由用户维护，有更新顺带推送即可
---

# tt-agent-bridge MCP调试
- 构建之后需要`tt_eval` 执行 `location.reload()` 刷新页面才显示。刷新后 bridge 会断几秒，需等扩展自动重连再继续验证。
- 刷新重连后用`tt_status`确认tt连接状态。
- bridge 的 stdout 日志全走 stderr，要看文本内容而不是退出码。
- 请求要有超时。
- LLM生成相关：写完代码之后交给用户调试
- MCP严禁调用会整体覆盖用户数据的接口

## 连接失败超过 15 秒的可能性排查步骤
1. Windows系统下tt窗口被遮盖或最小化，需点开页面
2. 内存爆了，WebView2 渲染进程崩溃，需手动刷新
3. TT 后端未知故障崩溃，需后台退出重启
4. 误操作写入错误数据，快速解决方法：`TauriTavern\data\default-user`目录下，用备份的`settings.json`内容覆盖源文件，刷新后解决。

注意：如果无电脑操作权限，连接失败后直接停住告诉用户。

## 常用第三方扩展名称对应
ST-Prompt-Template 提示词模板
JS-Slash-Runner 酒馆助手