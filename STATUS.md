# AMOI-ExtraRoll（SimpleExtraGeneration）

TauriTavern 专属的「额外 API 调用」框架，借用了 agent 相关 API，不适配 SillyTavern。

**目标**：用户只维护酒馆**原生**的预设 / API / 世界书 / 正则；插件只做「选配置 → 把预制回复当最新 user 消息交给宿主 → 现算提示词 → 发送 → 搬结果」。改了原生配置不用回来同步插件。

### 外观页分组 + 自定义动画 CSS + 阴影参数

- **外观页排版**：拆成「尺寸 / 配色 / 图标」三个带标题的区块（`seg-page-title`）；图标区从 `PaletteEditor` 的 `#mid` 插槽挪回设置页，`PaletteEditor` 只管配色组条与选色。
- **阴影参数**：阴影色外发光改为可调 `drop-shadow(x y blur 阴影色)`，三参存进 `AppearanceColors` 同级的 `FabGlowShadow`（随配色组保存 / 切换，默认 0/0/10）；黑色投影保持固定。`Fab.vue` 用 `--seg-fab-glow-x/y/blur` 下发，呼吸光 keyframes 同步读这三参。
- **自定义动画 CSS**：动画第 6 个选项 `custom`，`CustomGraphic.fabAnimCss` 存整段 CSS；`Fab.vue` 生成时把 `@keyframes` 提到顶层、其余声明套到 `.seg-fab-anim-custom .seg-fab-symbol`，经 `document.head` 上的动态 `<style>` 生效（只在生成中 / 播放预览时跑）。

### 外观重构：图标统一为自定义图形，楼层/位移/动画各归图标

- **图标统一**：`CustomGraphic` 成为唯一图标类型，自带 `fabAnim / fabHideFloor / fabFloorX / fabFloorY`；原「几何体 / 毛线球」硬编码预设改成内置默认图形（🎲六面骰 / 🧶毛线球，SVG 源码），首次或列表为空时自动种入，可当普通图形删除 / 编辑。`Fab.vue` 移除两段预设 SVG，统一走 `customGraphics` 解析；渐变坐标随图形实际外接框计算。
- **配色组瘦身**：`ColorPalette` 只存四色 + `fabIcon`（指向图标），动画 / 楼层显隐位移不再随配色组走；顶层 `AppearanceSettings` 只留四色 + `fabIcon` + `fabSize`。
- **设置页**：图标行遍历全部图形；每个图标的折叠块内改自己的名字 / 类型 / 源码与楼层显隐、位移、动画。删除配色组加 `window.confirm` 二次确认。

### 外观「跟随酒馆」勾选项 + 悬浮球不误关抽屉 + 魔棒文案

- **外观**：`PaletteEditor` 四色选行（文字 / 球起色 / 球终色 / 阴影色）每行尾各有一个「跟随酒馆」开关，逐色独立：勾选时该色直接存对应 `var(--SmartTheme*)`，换主题实时生效；取消时把当前主题色落成自定义色。旧数据空串对前三色自动迁成跟随，阴影色空串仍表示不发光。
- **悬浮球**：根按钮上截断 `touchstart` / `mousedown` 冒泡。酒馆「点空白处合上抽屉」挂在 `html` 的 `touchstart mousedown` 上，手机拖球时 `touchstart` 冒泡会误关抽屉。
- **魔棒菜单**：显隐项文案改为 `SEG悬浮球`，图标换 `fa-eye`。
### v0.19.0：单世界书字段 → 多世界书列表 + 复制提示自绘 toast + 设置页背景模糊

**触发原因**：用户希望一条配置能挂多本「额外世界书」，每本各自选读取方式（随机 / 固定 / 跟随酒馆）并可展开勾选固定条目；另两处体验修复——复制成功的提示被插件弹窗压住看不见；电脑端大设置页希望背景模糊+压暗。

- **数据结构**（`src/config.ts`）：新增 `WorldbookRef { name: string; pickMode: 'random'|'fixed'|'tavern'; entryUids: number[] }`；`GenerateConfig.worldbookName/pickMode/entryUids` 合并为 `worldbooks: WorldbookRef[]`。新增 `normalizePickMode / normalizeUids / normalizeWorldbooks`（缺失 `worldbooks` 时把旧单值迁成一条），`createConfig` 默认 `worldbooks: []`。
- **读取与组装**：`worldbook-reader.withWorldbookScope` 的 `specified?: string[]` 改成数组，一次把所有「跟随酒馆」书顶进 `selected_world_info` 事务名单。`features/generate-config.buildEntryContent` 按 `config.worldbooks` 顺序逐本读条目、按各自模式 `pickEntries`（跟随酒馆不抽条目、内容交给宿主激活），内容 `\n\n` 拼接、备注 ` + ` 拼接；`policyOf` 的 `includeActivatedWorldInfo` 改为「存在跟随酒馆书 或 勾了外挂/角色书」。
- **指纹**：`core/context-info.ts` 的 `ContextInfo.worldbook: string` → `worldbooks: string[]`；`canRerollEntries` 改为「存在随机书 且 有命中条目」。
- **设置页 UI**（`SettingsWindow.vue`）：世界书区块重写——整块可收起（点标题行 `世界书` 展开/收起，持久化在 `localStorage` 键 `seg.wbBlockOpen`，映射为 `isWbBlockOpen/toggleWbBlock`）。收起时整块只显示一行：`世界书` + 彩色激活标签（`wbActiveTags(cfg)`：勾了「读取角色卡世界书」→ 列 `characterWorldbooks`，勾了「读取外挂世界书」→ 列 `externalWorldbooks`（这两类与「跟随酒馆」一样都是蓝 `seg-wb-tag-tavern`）；`cfg.worldbooks` 额外书按 `pickMode` 上色：跟随酒馆蓝 `seg-wb-tag-tavern` / 随机绿 `seg-wb-tag-random` / 固定黄 `seg-wb-tag-fixed`；全空显示「（无）」）。展开后：两枚读取开关 + `cfg.worldbooks` 列表（每本一行：书名 + 读取方式下拉 + ✕ 移除；**只有 `pickMode==='fixed'` 的书行可点开**（▸/▾ 按钮 `seg-wb-extra-toggle`），随机/跟随酒馆的书名是纯静态文本 `seg-wb-extra-name-static`，无箭头不可展开；`fixed` 展开后按 `entriesOf(cfg, name)` 列出可勾选条目）+ 底部「+ 添加世界书」下拉（只列未添加过的书）。`fixed` 展开状态 `wbOpenMap`（内存，key=`configId|name`）不落盘。setter 改到 `use-drafts.ts`：`addWorldbook / removeWorldbook / onWorldbookPickModeChange / toggleEntry(cfg, name, uid)`。
- **条目缓存**（`use-worldbooks.ts`）：缓存 key 改为 `configId::worldbookName`；`entriesOf(cfg, name)` / `isEntriesLoading(id, name)` / `loadEntries(cfg, name)` / 新增 `loadAllEntries(cfg)`；`dropEntries(id)` 按 `${id}::` 前缀清。打开配置 / 改书单时统一 `loadAllEntries`。
- **复制提示自绘 toast**（`core/seg-toast.ts` 新增）：根因是宿主 `window.toastr` 的 z-index 低于插件弹窗（`.seg-modal` 2100000 / `.seg-settings-root` 2000001），复制成功提示被压住。新 `showSegToast(text, kind)` 在 `#seg-toast-layer`（z-index 2147483600，底部居中，2.2s 自动消失）显示，`style.css` §2.20。`use-import-export.copyText` 与 `PreGenerateWindow` 的「复制完整提示词」改用它。
- **设置页背景**（`style.css` `.seg-settings-mask`）：改为 `rgba(0,0,0,0.45)` + `backdrop-filter: blur(4px)`（含 `-webkit-` 前缀）；`≤640px` 手机端仍隐藏遮罩（全屏）。
- **样式**（`style.css` §2.21）：`.seg-wb-active-tags / -active-label / -extra-list / -extra / -extra-head / -extra-toggle / -extra-name / -extra-body / -wb-remove`。
- **验证**：`tsc --noEmit` 退出码 0、`npm run build` 成功、`dist/style.css` 确认含 `seg-toast-layer / seg-toast-show / seg-toast-success / backdrop-filter / seg-settings-mask / seg-wb-extra-*` 规则。



### 组装后展开 EJS / `format_message_variable`（世界书正文里的模板语法不再残留）

**触发原因**：小剧场配置读了角色卡世界书，条目正文里带 ST-Prompt-Template 的 EJS（`<%_ if (getvar('stat_data...')) _%>`）和 JS-Slash-Runner 的 `{{format_message_variable::stat_data}}` 宏。headless dry-run 现算组装不经过这两个插件的处理链，预览提示词里这两种语法都原样残留。

- **根因**：① EJS 由 ST-Prompt-Template 处理，只在它自己的 `CHAT_COMPLETION_SETTINGS_READY` 等事件链路里跑；headless 组装故意不触发。② `{{format_message_variable::...}}` 是 JS-Slash-Runner 的自定义宏（`src/function/macro_like.ts`），只在它自己的 `formatAsTavernRegexedString()` 里生效，酒馆原生 `substituteParams` 不认它。两者分属两套宏体系，宿主 dry-run 都不处理。
- **`features/generate-config.ts` 新增 `expandEjs(text)`**：调 `globalThis.EjsTemplate`（ST-Prompt-Template 可选插件），先 `prepareContext({}, latestCharFloor())` 把变量定位钉在最后一个角色楼层（跳过临时 user 消息，`stat_data` 就在该层 `variables[swipe_id]` 里），再 `evalTemplate(text, context)`。不含 `<%` 直接返回；`EjsTemplate` 未安装 / 抛错都原样返回（只 `console.warn('[seg] EJS 展开文本失败…')`）。
- **新增 `expandEjsInMessages(messages)`**：对最终 `result.payload.messages` 每条字符串 `content` 做 EJS 展开（多段 parts 结构跳过）。**放在 `applyAntiTruncation` 插零宽空格之前**（否则零宽空格会打碎 EJS 语法）。
- **新增 `readLatestMessageVariables()`**：找最后一个 `variables[swipe_id]` 是对象的楼层，取该 variables（含 MVU 的 `stat_data`），与 JS-Slash-Runner `getVariableOption(message)` 的定位一致。
- **新增 `expandFormatVariable(text)`**（+ `getByPath` / `formatVariableValue`）：正则匹配 `{{format_(message|chat|character|preset|global)_variable(?:_quoted)?::path}}`，按 lodash 点分路径取值替换。**当前实现简化版**：所有档都从 message 楼层 variables 取；字符串原样输出，其它走 `JSON.stringify`（不是 JS-Slash-Runner 的 YAML 缩进风格）；`_quoted` 变体没做双引号区别。
- **改动落点**：`prepareRun` 里 `const messages = result.payload.messages` 之后、`applyAntiTruncation` 之前调 `await expandEjsInMessages(messages)`。临时消息 / 预制回复 / 世界书条目 / 预设内容都在 `messages` 里，一次统一展开。
- **已知边界**：展开后整条内容可能变空（如条件为假的系统条目），会成为一条空 content 消息，属预期行为。


### UI 微调 + DeepSeek 思维链存运行记录（版本仍 0.16.0）

**触发原因**：用户反馈 4 点——设置页手机全屏关不掉 / 版本号位置 / 配置条头三按钮太挤 / 预览按钮位置 / DeepSeek 思维链被丢。

- **设置页顶栏加关闭按钮**：`SettingsWindow.vue` `.seg-panel-head` 右侧新增 `.seg-icon-btn.seg-close-btn`（`fa-xmark`，`@click="$emit('close')"`）；手机全屏（`≤640px` 遮罩隐藏）也能关。
- **版本号移到右下**：`style.css` `.seg-foot` 的 `justify-content: center` → `flex-end`。
- **配置条头三按钮间距**：`.seg-folder-head` 的 `gap: 2px` → `6px`（改名/删除/导出不再挤在一起）。
- **预览按钮挪到复制按钮左边**：`PreGenerateWindow.vue` 新增 `.seg-full-prompt-actions` 包裹，「预览」（`.seg-mini-btn`，干跑 dry-run，`@click="requestPreview"`）在复制图标左边；底部 `.seg-modal-foot` 删掉「提示词预览」按钮只留「发送」；空提示文案改为「点上方『预览』」。`style.css` 加 `.seg-full-prompt-actions`。
- **DeepSeek 思维链（reasoning_content）存进运行记录**：
  - `api-client.ts` 新增 `export interface SendResult { content; reasoning }`；`extractOpenAiContent` 由返回 `string` 改为 `SendResult`，同时读 `message.reasoning_content`（或 `message.reasoning`）；`sendCustomOpenAi` 返回类型 → `SendResult`；`sendAssembled` 返回 `SendResult`（宿主中转路径 reasoning 恒空串）。
  - `last-run-store.ts`：`LastRun` 加可选 `reasoning?: string`，`normalizeRun` 读入（缺省空串）。
  - `task-queue.ts`：`runTask` 用 `response.content` 做正文清洗 / `applyResult`，`saveLastRun` 传 `response` 与 `reasoning`。
  - `SettingsWindow.vue`：运行历史每条在「AI返回」块后加「思维链（reasoning_content）」折叠块（`v-if="run.reasoning"`，带复制）。
  - 正文回插仍只用 `content`；思维链仅进运行记录供调试。


### 死代码清理（无功能变化，版本仍 0.16.0）

**触发原因**：用户要求排查一趟冗余 / 已失效代码。

- `features/generate-config.ts`：删零调用封装 `sendPreparedRun()`（队列发送实际走 `task-queue.ts` 的 `sendAssembled`）；随之移除未再使用的 `sendAssembled` import。
- `core/api-client.ts`：删零调用 `currentConnectionName()`、`frozenConnectionOf()`。
- `types/st.d.ts`：删未使用类型/字段 —— `StRegexScript`、`StGenerateQuietOptions` 接口与末尾对应 `export type`；`StPresetManager.getSelectedPreset`；`StContext` 里从未读过的字段（`name1`/`name2`/`groups`/`chatMetadata`/`saveMetadataDebounced`/`saveMetadata`/`Popup`/`callPopup`/`getChatCompletionModel`/`extensionPrompts`/`getWorldInfoPrompt`/`substituteParams`/`macros`/`powerUserSettings`/`addOneMessage`/`generateQuietPrompt`）；末尾无 import 的 `export type`（`SillyTavernGlobal`/`ToastrLike`/`TauriTavernGlobal`/`StWorldInfoData`）。全局接口定义保留（被 `Window` / `StContext` 引用）。
- `ui/use-folder-state.ts`：`useRowMenus()` 删 `moreId`/`toggleMore`/`closeMore`（v0.15 已删「⋯更多菜单」，残留未清）。
- 根目录删调试临时文件 `.tmp-runtime-check.mjs`、`.tmp-ui-check.html`。
- 验证：`npx tsc --noEmit` 退出码 0、`npm run build` 成功、产物尾部正常结束、产物内无残留死符号。

### v0.16.0：设置页/预览窗控件对齐 `scu-panel-body`（滑动开关 / 字号收紧）+ 修 bug「打开即运行日志看不到历史」

**触发原因**：用户希望控件视觉对齐 SimpleComfy 的 `scu-panel-body`（输入框/下拉框排版颜色、勾选改成 `scu-lora-switch-track` 那种滑动开关）；内容页字号偏大，要收小；提示词预览窗要对齐设置窗（不要缩小的）；另有 bug：上次停留在运行日志时再打开设置页，历史记录是空的。

**字号/密度收紧（`style.css` `.seg-settings-card` 令牌）**
- `--seg-font: 1em(≈16px)` → `13px`；`--seg-control-h: 32px` → `26px`；`--seg-gap-sm 10→8`、`--seg-gap-md 16→12`；`--seg-radius-sm 6→5`、`--seg-radius 9→7`、`--seg-radius-lg 14→10`；`line-height 1.6→1.5`。

**输入框/下拉框对齐 `scu-input`**
- `.seg-line-select / .seg-line-input / .seg-line-num`：背景 `var(--SmartThemeBlurTintColor)` 实色 → `rgba(165,165,165,0.25)` 半透明灰底（同 `scu-input`）；`border-radius: 6px`、`font-size: 13px`、高随 `--seg-control-h`；focus 仅 `border-color: var(--SmartThemeQuoteColor)`（去掉原来 focus 时换成 EmColor 实底的写法）。
- `.seg-line / .seg-line-num / .seg-line-slot` 的固定 22px 高改为 `var(--seg-control-h)`。

**勾选框 → 滑动开关（对齐 `scu-lora-switch-track`）**
- 结构改为 `<span class="seg-switch"><input type=checkbox><span class="seg-switch-track"><span class="seg-switch-knob"></span></span></span>`（`SettingsWindow.vue` 全部 9 个 checkbox：生成前预览 / 显示说明 / 缓存运行历史 / 自动执行 / 读取角色卡世界书 / 读取外挂世界书 / 世界书条目行 / 抗截断 / 屏幕楼层视为最新）。
- 原生 input `position:absolute;opacity:0;width/height:0` 隐藏；轨道 24×14 圆角 + 10px 圆点，选中时轨道变 `var(--SmartThemeQuoteColor)`、圆点 `translateX(10px)`；轨道背景用 `color-mix(in srgb, currentColor 32%, transparent)`（同 scu）。
- `.seg-entry-row`（世界书条目行）行高 17→20px、gap 提到 `--seg-gap-sm` 容纳更宽的开关。

**提示词预览窗对齐设置窗（`style.css` `.seg-pregenerate-modal`）**
- 尺寸由 `min(680px,92vw)` → `min(900px,92vw) × min(680px,88vh)`（与 `.seg-settings-card` 一致）；覆盖同一套密度令牌（`--seg-font:13px` / `--seg-control-h:26px` 等）；手机（≤640px）全屏。

**Bug 修复：打开就是运行日志看不到历史（`SettingsWindow.vue`）**
- 根因：`refreshHistory()` 只在 `watch(() => props.view)` 变更时才触发；`activeView` 从 localStorage 恢复为 `'log'`，挂载时 `props.view` 已是 `'log'`、无「变化」不触发，`historyRuns` 一直是空数组。
- 修复：`watch(() => props.view, ..., { immediate: true })`，初始即 `log`/`detail` 时也立即拉一次历史。

**版本**：`manifest.version` / `PLUGIN_VERSION` 0.15.0 → 0.16.0。

### v0.15.0：设置页改成 tab 页签（配置列表 / 运行日志 / 更多）+ 去掉配置条头生成按钮

**触发原因**：设置页顶栏原来是图标按钮 toggle 式（点一下进出、再点回主页），改为标准 tab 页签「点哪个开哪个」；配置条头的生成按钮多余，删掉；面板体样式对齐 SimpleComfy 的 `scu-panel-body`。

**顶栏 tab（`SettingsWindow.vue`）**
- 顶栏由「标题 + 三个图标按钮（运行日志/详细设置/关闭）」改为「标题 + `配置列表` / `运行日志` / `更多` 三个文字 tab + 关闭图标」。
- tab 点击直接 `emit('view', 'list' | 'log' | 'detail')`（互斥，不再 toggle）；删除 `toggleLog` / `toggleDetail`，新增 `setView(next)`；删除不再引用的 `listView()`。
- 当前 tab 用 `seg-tab-active` 高亮（`view === 'list' | 'log' | 'detail'`）。
- 视图区：`v-if="view === 'log'"` / `v-else-if="view === 'detail'"` 不变，`v-else` 保持兜底为配置列表主页。

**主页标识 `'list'`（`App.vue`）**
- 引入 `'list'` 作为「配置列表」主页的明确 view 值（此前主页用配置 id 表示）。
- `loadSettingsOnce()`：`activeView` 为空时默认 `'list'`（原 `activeConfigId || 'detail'`）。
- `ensureActiveConfig()`：`'list'` 纳入「非配置 id 视图」分支；记住的旧配置 id 视图遇到时把 `activeView` 归一到 `'list'`。

**删除配置条头生成按钮（`SettingsWindow.vue`）**
- 删掉配置条头的 `fa-play`【用这条配置生成】按钮（`data-seg-action="generate"`）。条头操作剩：展开 / 改名 / 启用 / 更多。

**CSS（`style.css`）**
- 新增 `.seg-tab-bar` / `.seg-tab` / `.seg-tab-active`（下划线高亮，跟随主题四色变量）。
- `.seg-detail-page` 与 `.seg-folder-list` 的 padding 改为 `8px 12px`（对齐 `scu-panel-body` 的 `padding: 8px 12px; overflow-y: auto; flex: 1 1 auto`）。
- 删除已无引用的 `.seg-ghost-btn-on`；`.seg-panel-head .seg-ghost-btn`（关闭按钮）保留。

**颜色直连主题四色（去掉 --seg- 颜色转接层）**
- 删除全部颜色转接 / 派生令牌：`--seg-body` / `--seg-em` / `--seg-quote` / `--seg-blur` / `--seg-surface` / `--seg-surface-soft` / `--seg-surface-solid` / `--seg-control` / `--seg-control-hover` / `--seg-accent-soft`（及 3 个「取色容器」选择器块）。
- 使用处一律直接写酒馆主题变量：`var(--SmartThemeBodyColor)` / `var(--SmartThemeEmColor)` / `var(--SmartThemeQuoteColor)` / `var(--SmartThemeBlurTintColor)`。
- 颜色相关的 `color-mix` 半透明叠色也去掉，统一落成四色纯色（`--seg-danger` 的混色保留）。
- 保留的 `--seg-*` 令牌只剩与颜色无关的排版类（`--seg-font` / `gap-*` / `radius*` / `--seg-control-h` / `--seg-shadow`）+ `--seg-danger`（写死 `#af1818`，危险语义保留）+ 悬浮球自定义配色 `--seg-fab-*`。

**版本**：`manifest.version` / `PLUGIN_VERSION` 0.14.0 → 0.15.0。

**验证**：`npx tsc --noEmit`、`npm run build` 通过；TT 实测：三个 tab 互斥切换、高亮正确、每个 tab 内容区正确（配置列表/运行日志/更多）；配置条头已无生成按钮（剩 toggle/rename/toggle-enabled/more）；`.seg-folder-list` padding 计算值 `8px 12px`；无 `[seg]` 报错。

### v0.14.0：外观区重排（球尺寸数字框 / 配色组含图标光效 / 图标行 / 三色）+ 删除窗口尺寸

**触发原因**：窗口尺寸已固定（大小尺寸不再可调），删掉；外观区顺序与控件按使用频次重排；配色组扩容为「球图标 + 外发光 + 三色」。

**删除窗口尺寸**
- `config.ts`：`AppearanceSettings` 去掉 `windowWidth`/`windowHeight`；删除常量 `DEFAULT_WINDOW_WIDTH`/`DEFAULT_WINDOW_HEIGHT`；`defaultAppearance()`、`normalizeAppearance()` 同步去掉。
- `SettingsWindow.vue`：删「窗口尺寸」整行 + `onWindowWidthInput`/`onWindowHeightInput` 两个函数。

**外观区重排（`SettingsWindow.vue`）**
- 顺序改为：**① 球尺寸 → ② 配色组条 → ③ 图标行 → ④ 三色选行**。
- ① 球尺寸：由 range 滑杆改成 `type="number"` 数字框，额外类 `seg-fab-size-num`；`style.css` 里用 `appearance:none` + 宽高 0 把上下箭头彻底隐藏（区别于 `.seg-line-num` 是悬停才显箭头）。
- 配色组条与三色选行仍在 `PaletteEditor.vue` 内；`PaletteEditor` 模板在配色条之后、三色选行之前新增 `<slot name="mid">`，SettingsWindow 把「图标行」插进去（图标块从旧位置搬到插槽内）。

**配色组扩容：球图标 + 外发光 + 三色（`config.ts` / `PaletteEditor.vue`）**
- `ColorPalette extends AppearanceColors` 增加 `fabIcon: FabIconStyle`、`fabGlow: boolean`；`normalizePalette` 给缺省值（geometry / false）；`createPalette(palette: Omit<ColorPalette,'id'>)` 接收完整配色组。
- `PaletteEditor`：`usePalette` 同步设置 `app.fabIcon`/`app.fabGlow`；`saveAsNew` 带上当前 `fabIcon`/`fabGlow`；`writeBackActive` 写回 `fabIcon`/`fabGlow`；新增 watch 监听 `app.fabIcon`/`fabGlow` 变化 → 若当前选中了配色组则写回该组（在图标行改图标/光效也会存进该组）。

**验证**：`npx tsc --noEmit`、`npm run build` 通过；产物 `dist/index.js` 已无 `windowWidth/windowHeight`，`dist/style.css` 含 `.seg-fab-size-num` 隐藏箭头规则。

### v0.13.0：弹窗去毛玻璃 + 纯色底直连主题变量；配色组只管悬浮球三色

**触发原因**：弹窗/设置页的毛玻璃（半透明 + blur）与配色组四色跟主题联动太绕，改为纯色不透明底 + 酒馆主题变量直连；配色组只保留悬浮球三色。

**弹窗改纯色不透明底（`src/style.css`）**
- 删掉 `.seg-settings-card`、`.seg-modal-card`、`.seg-quick-panel` 的 `backdrop-filter: blur(...) saturate(...)`（含 `-webkit-`）；阴影里的 `inset 0 1px 0 rgba(255,255,255,.05)` 白色高光一并删掉（浅色主题下不该写死白）。
- `--seg-surface` / `--seg-surface-soft` / `--seg-surface-solid` 全部改成 `var(--seg-blur)`（不透明，即酒馆 UI 背景色 `--SmartThemeBlurTintColor`）。
- 令牌区不再走 `-ov` 覆盖：`--seg-body/em/quote/blur` 直接 = `--SmartThemeBodyColor/EmColor/QuoteColor/BlurTintColor`。

**配色组只管悬浮球三色（`src/config.ts` / `PaletteEditor.vue` / `App.vue`）**
- `AppearanceColors` 改为 `{ fabText, fabFrom, fabTo }`（球文字 / 球起色 / 球终色）；`ColorPalette` 只多一个 `id`。`normalizeAppearanceColors` → `normalizeFabColors`（空串＝跟随主题）；`createPalette(colors)` 单参数。
- `AppearanceSettings` 删 `colorMode` / `customColors`，改为直接存 `fabText` / `fabFrom` / `fabTo`（空串＝跟随主题）。`normalizeAppearance` 同步改。
- `App.vue` 的 `appearanceVarsStyle` 只下发 `--seg-fab-from/to/text` 三个变量给悬浮球；不再下发 `--seg-*-ov` 面板四色覆盖。
- `PaletteEditor.vue` 的 `colorRows` 由 6 项缩为 3 项：**球文字 / 球起色 / 球终色**；配色组方块渐变用 `fabFrom → fabTo`；「跟随主题」= 清空三色（`followingTheme` computed 判断三色是否全空）；`readThemeColors()` 返回三色兜底（Body / Quote / Em）。
- `.seg-fab-floor`（+.seg-fab-floor-dim）颜色由 `--seg-body` / `--seg-em` 改为 `var(--seg-fab-text, var(--SmartThemeBodyColor))`，让楼层数字跟随「球文字」选色。

**验证**：`npx tsc --noEmit` 通过、`npm run build` 通过；产物 `dist/style.css` 已无 `backdrop-filter`。

### v0.12.0：UI 拆分（悬浮球弹层＝用 / 独立大设置页＝改）+ 启用禁用 + 魔棒菜单入口

**触发原因**：原「修改/使用共用同一窗口」——修改嫌小、用嫌大。核心把「改」与「用」彻底拆开。

**悬浮球弹层（用）** — 新 `src/ui/QuickPanel.vue`
- 点球 → 球下方弹窄菜单：只列**已启用**配置（点击=生成），末尾「⚙ 设置」入口 + 「一键生图」（`v-if` 检测到 SimpleComfy 才显示，复用 `clickFloorGenButtons`）。
- 无启用配置时显示引导文案；点外部收起（复用 `onOutsidePointer*`，`isInsideUi` 已加 `.seg-quick-panel`）。
- 位置 `quickStyle` 钉在球下方、与球右缘对齐（不再用旧的 `settingsStyle` 大面板定位）。

**独立大设置页（改）** — `SettingsWindow.vue` 最外层改为 `.seg-settings-root`（fixed 居中）+ `.seg-settings-mask`（透明遮罩，点它关闭，委托 `App.vue` 的 outside 逻辑）+ `.seg-settings-card` 居中卡片。
- 电脑：`width: min(900px, 92vw); height: min(680px, 88vh)` 自适应；手机（`max-width:640px`）：`100vw × 100vh` 全屏、无遮罩无圆角。
- **重写宽松排版**：`.seg-settings-card` 覆盖令牌——`--seg-font:1em`、`--seg-control-h:32px`、`--seg-gap-sm:10px / -md:16px`、`--seg-radius*` 放大、`line-height:1.6`，控件/顶栏（28×28 图标按钮）都放大，区别于旧的紧凑 `0.8em/20px` 面板。
- 顶栏新增「关闭」(`fa-xmark`，`.seg-close-btn`)；移除顶栏「一键生图」按钮（移到用弹层），相关 `comfyAvailable`/`onComfyGenerate`/`isComfyAvailable`/`clickFloorGenButtons` 从 SettingsWindow 删除。
- 三个视图（配置列表 / 运行日志 / 详细设置）逻辑不变，只换容器与排版。

**启用/禁用** — 配置条头 `fa-play` 前新增开关 `.seg-enable-btn`（`fa-circle-check` 启用 / `fa-circle-xmark` 禁用，`.seg-enable-off` 半透明）。
- `toggleEnabled(cfg)` 翻转 `cfg.enabled` 并 `notifyChange()` 落盘。
- 禁用 = 不出现在用弹层（App `enabledConfigs` 过 `enabled`）+ 不参与自动执行（`auto-run.ts` 的 `shouldTrigger` 已检查 `cfg.enabled`，无需改）。

**魔棒菜单入口（替代扩展设置抽屉）** — 新 `src/ui/wand-menu.ts`
- `index.ts` 改调 `mountWandMenu()`（原 `mountSettingsCard` 停用，`settings-mount.ts` 保留文件但不再 import）。
- 在 `#extensionsMenu` 里注入「额外生成」项（`#seg-wand-toggle`，`fa-font`，`.extension_container > .list-group-item.flex-container.flexGap5.interactable`，与原生魔棒项同构）。
- 点击 = 切换悬浮球显隐（`localStorage['seg.fabVisible']`，`'0'` 隐藏 / 缺省显示，跨刷新保留）；显示时检查悬浮球坐标是否越界（`x/y < 0` 或 `> 视口宽/高`），越界则写 `fabPosition={0,0}` + 发 `FAB_RESET_EVENT`（与旧抽屉「悬浮球复位」同功能）。
- 显隐变化发 `seg:fab-visibility-changed`，`App.vue` 监听同步 `fabVisible`（隐藏时收起弹层并关设置页）。
- `App.vue`：`fabVisible`/`showSettings` 状态；`openSettings()`（先收起弹层）、`closeSettings()`、`onQuickGenerate()`、`onComfyGenerate()`；`Fab` 与弹层用 `v-if="fabVisible"` 控制显隐。

**版本**：`manifest.version` / `PLUGIN_VERSION` 0.11.4 → 0.12.0。

**实测（tt bridge）**：魔棒项注入 ✓；点球出弹层（列启用配置 + 设置 + 分隔线）✓；点设置→大页居中 `900×566` + 弹层收起 ✓；启用开关点击翻转 `aria-pressed`/图标/class 并恢复 ✓；点遮罩关闭设置页 ✓；魔棒项切换球显隐 + localStorage 记忆 ✓；详细设置/运行日志两页在大容器正常渲染 ✓；无 `[seg]` 报错。

**修（一键生图没显示）**：`isComfyAvailable()` 只在 `onMounted` 算一次，而 `ComfyUI简化 @AMOI`（`#Backgrounds[data-scu-embedded="1"]`）比本插件**晚加载**，挂载那刻拿到 false 之后不更新 → 现在改为**每次打开弹层（`toggleFab`）现算**；实测点球后「一键生图」出现（当前环境有 AMOI-ComfyUI，楼层 2 有 4 个未出图空闲槽位会被点到、楼层 3 已出图会跳过）。

### v0.11.4：副 API 模型字段 + 拉取模型列表 + 删除改图标

**副 API 增加「模型」**

- `CustomApiProfile` 新增 `model: string`（`config.ts` 的 `normalizeCustomApi` / `createCustomApi` 同步；旧数据缺字段补空串）。
- 组装阶段（`features/generate-config.ts`）副 API 的 model 为空直接报错，**不跟随宿主模型**；`sendCustomOpenAi` 也会校验并把请求体 `model` 覆写成副 API 自己的模型名。
- 详细设置页副 API 行新增「模型」：`input` + `datalist`（既能选列表项也能手填），`list` id 按 api.id 唯一；为空不加高亮。
- 右边 `fa-arrows-rotate` 刷新按钮（拉取中禁用并转圈 `.seg-mini-btn-spin`）：调 `core/api-client.ts` 的 `listCustomApiModels`（`GET {base}/models`，Bearer），url 末尾带 `/chat/completions` 时先截回 base（`stripCompletionsSuffix`，与 `customEndpoint` 同口径）。结果只记在当前面板生命周期 `customApiModels`（不落盘）；成功/空/失败走 `toastr`。
- 删除按钮「删」字改为 `fa-solid fa-trash-can` 图标，保留 `title` / 二次确认。

### v0.11.3：修一键生图（SimpleComfy 三卡片形态适配）+ 图标换 fa-images

**一键生图点错 / 多点 / 点到取消（`core/comfy-link.ts`）**

- 根因：SimpleComfy 的一个槽位（`.scu-img-slot`）会**一次渲染 3 种卡片形态**（full / compact / button）的 DOM，靠 `data-scu-card` + CSS `display` 只显示其一，但三种形态的 `[data-scu-action="gen-slot"]` 元素都留在 DOM 里。
  - 旧选择器 `.scu-img-slot [data-scu-action="gen-slot"]` 一个槽位能匹配到 **3 个**（full 的 empty-bar 生成按钮 + compact 整个卡片热区 + button 的 GENERATE），逐个 `.click()` 就会**多点**；
  - 同一槽位第 1 次点击即进入 `scu-img-loading`（排队/生成中），后续点击被 SimpleComfy 的 `startSlotGeneration` 当成**取消**（`stopSlot`），于是表现为「又点生成又点取消」；
  - 已出图的槽位（`scu-img-has`）也会被点到，用旧提示词**意外重新生成**。
- 修复：
  - 新增 `pickGenButton(slot)`：按 `slot.dataset.scuCard` 只取**当前可见形态**的那一个生图按钮（`compact → .scu-card-compact`、`button → .scu-card-button`、其余 → `.scu-img-empty-bar [data-scu-action="gen-slot"]`）。
  - `clickFloorGenButtons` 改为遍历 `.scu-img-slot`，**跳过 `scu-img-has`（已出图）和 `scu-img-loading`（排队/生成中）**，只点未出图且空闲槽位的那一个按钮；按钮带 `disabled` 属性也跳过。
  - 已用 tt bridge 实测确认：每个 slot 确有 3 个 gen-slot 元素、仅 1 个 `visible`；已出图 slot 三个全 `visible:false`。

**一键生图图标**

- 顶栏一键生图图标从内联四角星 SVG（`.seg-comfy-star`）换回 Font Awesome `fa-solid fa-images`，删除 `.seg-comfy-star` 样式，尺寸复用 `.seg-panel-head .seg-ghost-btn i { font-size: 12px }`。

### v0.11.2：悬浮球物理楼层 + 面板布局重排 + ComfyUI 检测修复

**悬浮球楼层改物理下标**

- 起因：异常聊天里第 0 层是 user、或中间连发两次 user 层时，旧口径「往前退到最近角色层」会让悬浮球数字和眼睛看到的那层错位。
- `core/current-floor.ts` 新增 `currentFloorIndex()`：取视口最上面那层（user / system 也算，**不退角色**）；一层都看不见时退回最新一层 `chat.length - 1`；空聊天返回 -1。
- `App.vue` 的 `refreshFloor()` 同时刷两个值：`currentFloor`（物理下标，传给悬浮球）与 `charFloor`（`currentCharFloor()`，传给面板）。
- `Fab.vue` 的 `floorLabel` 去掉 `+1`，直接显示物理下标（第 0 层显示「0」）。

**面板左上角标题**

- 顶栏左侧由「配置主页」按钮换成纯文本 `ExtraRoll v{{版本号}} · char {{charFloorLabel}}`；`char` 后面跟的是 `currentCharFloor()`（往前退到最近角色层，同「屏幕所在楼层视为最新楼层」口径），无可用角色层时显示 `-`。与悬浮球口径**不同步**。
- 删除 `seg-panel-foot` 底栏与 `goHome()`、`.seg-foot-ver` / `.seg-panel-foot` / `.seg-head-group-center` / `.seg-panel-title` 样式。

### 删除面板标题（楼层只留悬浮球）

- 顶栏 `ExtraRoll · char {{ charFloorLabel }}` 标题（`.seg-panel-head-title`）整块删除，样式同步删；`SettingsWindow` 的 `charFloor` prop 与 `charFloorLabel` computed 一并移除，`App.vue` 不再向面板传 `:char-floor`。
- `App.vue` 的 `charFloor` ref 与 `refreshFloor()` 里的 `currentCharFloor()` 刷新保留：一键生图 `onComfyGenerate` 仍靠它定位。
- 楼层判断逻辑（`current-floor.ts`、`generate-config.ts`、`task-queue.ts`、`auto-run.ts`、`use-test-results.ts`）未动，与标题删除无冲突。

**顶栏右侧三按钮**

- 右侧一组只留：运行日志（`fa-list-ul`）/ 详细设置（`fa-gear`）/ 一键生图（comfy 星星）。一键生图从原「中间组」移到右侧；删除中间组与「左右各占一半居中」的布局规则。
- 布局改为：左标题 `flex: 1 1 auto` 占满，右按钮组 `flex: 0 0 auto` 靠右。

**配置列表底部三按钮**

- 主页列表末尾新增 `.seg-list-actions` 一行：新增 / 导入 / 导出三个等宽 `seg-btn-sm`（复用 `addItem` / `pickImportFile` / `exportAll`）；隐藏的 `importInput` file input 也挪进这一行。

**修 ComfyUI 一键生图（SimpleComfy 升级后检测失效）**

- 新版 SimpleComfy 不再注入 `#scu-settings-drawer`，改为把设置面板嵌进背景抽屉 `#Backgrounds`，标记 `data-scu-embedded="1"`。
- `isComfyAvailable()` 改为检测 `#Backgrounds[data-scu-embedded="1"], #scu-settings-drawer, .scu-settings-view`（兼容旧版）。
- 生图按钮选择器 `COMFY_GEN_BTN` 改为 `.scu-img-slot [data-scu-action="gen-slot"]`（新版槽位容器是 `.scu-img-slot`）。
- 一键生图按 `charFloor`（角色楼层）定位，与面板 `char` 同口径。

### v0.11.1：ComfyUI 图标与检测修正 + 悬浮球发光 + 配色方块化

**一键生图按钮**

- 图标从 `fa-images` 换成**单个实心四角星 ✦**（内联 SVG `path`，`fill: currentColor`，随按钮颜色变）。
- **修「关掉 SimpleComfy 后按钮还在」**：原来的检测读了 `ctx().extensionSettings['SimpleComfy']`，而扩展被禁用后这个配置对象仍留在 `settings.json` 里，所以一直判定为可用。现在**只认 `#scu-settings-drawer`（SimpleComfy 初始化时才注入的 DOM）**，关掉扩展即消失。设置面板每次打开都会重新检测。

**悬浮球外发光**

- 外观新增字段 `appearance.fabGlow`（默认 `false`）。外观行「球图标」右侧加了个 `fa-sun` 开关，**仅几何体可用**（四角星时按钮 disabled，发光也不生效）。
- 实现：`.seg-fab-glow` 在原有投影上再叠两层 `drop-shadow`（4px / 12px，颜色取 `--seg-fab-grad-from` 同色系），跟着三角面轮廓走，比 `blur` 贴合。

**配色选择项改成纯方块**

- 去掉序号文字与外框，改成 **20×20 的渐变正方形**，填充用该套配色的**文本色系**（`body → em` 线性渐变）。选中态用外圈着重色光晕（`box-shadow` 双环），不额外画描边。
- 删除叉改为常驻元素（`opacity: 0` → 悬停/聚焦 `1`），不再用 `display:none`：旧写法的 13px 叉挂在 `-5px` 负偏移上、隐藏时连 `.click()` 都点不到，是「删除出错」的一个来源。

**修「删除配色报错」**

- `deleteGlobalJson` 遇到底层 `Not found: ...` 现在按成功处理：清空 `activePaletteId` 这类幂等删除原本每次都会刷一条 warn。
- `removePalette` 删除当前选中组时，**一次 emit 同时发出新列表 + 空 activeId**；旧写法先 `emitPalettes` 再 `useTheme()`，后一次带的是旧列表，会把刚删掉的组写回去。

**待用户实测**

- SimpleComfy 启用 / 停用的即时切换（本次只在「已停用」状态与「注入抽屉节点」两种条件下验证）。
- 外发光的强度和颜色是否合口味（目前取球渐变起色，4px + 12px 两层）。

### v0.11.0：自动执行 + ComfyUI 联动 + 角标/动画微调

**自动执行**（`core/auto-run.ts`，`App.vue` 挂载时 `startAutoRun` 启动）

- 配置新增字段 `autoExecuteEvery: number`（0＝关闭，>0＝从第 2 条角色回复起每 n 条触发一次）。配置页「API」区块**上方**一行：`[ ] 自动执行 - [n] 层触发一次`，未勾选时数字框禁用、勾上默认 2。
- 触发口径：订阅 `MESSAGE_RECEIVED(messageId, type)`，`type` 命中 `EXCLUDED_TYPES`（`impersonate` / `quiet` / `first_message`）跳过，其余（下一条回复 / 重新生成 / 继续）都算。**别的插件改楼层走 `MESSAGE_UPDATED`/`MESSAGE_EDITED`，不监听 → 天然不触发**。
- 计数规则：角色回复序号 c 从 1 数，`c >= 2 && (c - 2) % n === 0` 才触发（n=1 从第 2 条起每条都触发；n=3 是第 2、5、8…条）。用 `countCharReplies`（chat 里非 user/非 system 的条数）。
- 回复过短不触发：最新角色回复 `trim()` 后字数 `< MIN_REPLY_CHARS(500)` 视为错误返回。
- 强制最新楼层：入队用配置副本 `{ ...cfg, useCurrentFloorAsLast: false }`，忽略「屏幕所在楼层视为最新楼层」；落地位置与手动生成一致。
- 事件总线在挂载时可能未就绪：`App.vue` 的 `ensureAutoRun` 每 500ms 重试、最多 ~10s，拿到 `eventSource` 才认订阅成功。
- 入队走 `enqueue`；重复 / 已在跑时静默跳过（只 warn），成功时 toast「自动执行已入队」。

**联动 ComfyUI**（`core/comfy-link.ts`）

- 检测：`ctx().extensionSettings['SimpleComfy']` 存在，或 `#scu-settings-drawer` 已注入 → 视为 SimpleComfy 已加载启用。
- 配置页顶栏**居中**加一个按钮（`fa-images`，`data-seg-action="comfy-generate"`，仅检测到 SimpleComfy 时显示）。
- 点击：`clickFloorGenButtons(currentCharFloor())` → 在 `#chat .mes[mesid]` 内对 `[data-scu-action="gen-slot"], .scu-img-empty-bar .scu-btn.scu-btn-primary` 按钮逐个 `.click()`，由 SimpleComfy 自己的全局 click 委托接住触发生图。跳过 disabled 的；0 个可点时 toast 提示。
- 顶栏居中实现：`.seg-panel-head` 三个 `seg-head-group`，左右两组 `flex: 1 1 0`（内容靠边），中间 `flex: 0 0 auto`，实测中间按钮偏移 0px。
- 注意：不直接调 SimpleComfy 内部函数（它没导出），按钮点击是唯一稳定入口。

**微调**

- 底部版本号角标 `.seg-foot-ver` 从左侧移到**右下**：`flex: 0 0 auto` + `margin-left: auto` + `text-align: right`（原 `flex: 1 1 auto` 会撑满把版本号顶到最左）。
- 悬浮球生成中旋转改成「弹一点」：`@keyframes seg-fab-spin` 从匀速 `0→360deg` 改成 `0%→50%(360deg)→62%(324deg 回弹)→100%(720deg)`，起止都是整圈倍数保证循环不跳；两个图标时长不变（几何 1s / 四角星 0.5s），缓动改 `cubic-bezier(0.34,1.2,0.64,1)`。

**待用户实测**

- `MESSAGE_RECEIVED` 在「重新生成（swipe）」时是否也触发、`type` 实际值（已放宽为黑名单，理论上覆盖）。
- 自动执行需真实 LLM 生成才能端到端验证（本机只验证了判定逻辑 + 入队链路的前置部分）。
- 悬浮球动画回弹手感（角度 / 时间点）可按喜好再调。

### v0.10.0：存储迁全局 KV + 悬浮球外观自定义

**存储（破坏性，不兼容旧数据）**

| 数据 | 落点 |
|---|---|
| `configList` 配置列表 | `api.extension.store` 全局 KV，key `configList` |
| 外观设置 `appearance` | 全局 KV，key `appearance` |
| 配色组列表 | 全局 KV，key `palettes` |
| 当前选中配色 id | 全局 KV，key `activePaletteId` |
| `confirmBeforeGenerate` / `connectionConcurrency` / `cacheHistory` | 仍留 `extensionSettings['seg']` |
| 球位置 / 运行记录 / 折叠状态等设备态 | 仍留 `localStorage` |

- 新增 `core/global-store.ts`：封装 `readGlobalJson` / `writeGlobalJson` / `deleteGlobalJson`，统一 namespace `seg`，读取用 `tryGetJson`（返回 `{found, value}`），写入前做 JSON 深拷贝切断 Vue 代理。
- 新增 `core/palette-store.ts`：配色组的读 / 写 / 选中项。**一套配色 = 面板四色（body/em/quote/blur）+ 悬浮球两个渐变端（fabFrom/fabTo）**。
- `config.ts` 的 `loadSettings` / `saveSettings` 改为 **async**，内部同时读写 KV 与 extensionSettings。

**外观设置（详细设置页 → 外观）**

- 球图标二选一：`geometry`（几何方块，默认）/ `star`（旧四角星）。
- 球尺寸滑杆：`FAB_SIZE_MIN 28` ~ `FAB_SIZE_MAX 72`，默认 `44`。
- 「模拟生成中」按钮（`fa-play`）：通过 `window` 自定义事件 `seg:preview-fab` 让悬浮球跑一遍生成动画。

**配色组（`ui/PaletteEditor.vue`）**

- 一条横向色轨：`[跟随主题] [配色1] [配色2] … [+]`，第 1 格是跟随主题，后面是自定义配色组，最后一格加号是保存。
- 配色组**不命名**，按顺序显示 1、2、3……
- **在配色组里改颜色 = 直接写回该组**（自动保存，无需额外确认）。
- **跟随主题**时：改色是临时态，不落组；点主题格或换酒馆主题会**清空临时改动**回到新主题色；喜欢就点 `+` 存成新组。
- 删除：悬停色块时右上角出现 `×`，点击删除；删掉当前组会退回「跟随主题」。
- 拾色器：自写色块（棋盘格垫底 + 纯色层）+ 透明度滑杆，**不显示 RGBA 数值**；点色块开、再点同一格收起。
- 主题变化靠 `MutationObserver` 盯 `html/body` 的 `style`/`class`，只在「跟随主题」态才刷新。

**悬浮球**

- 平时就是**渐变色**（两个渐变端，未自定义时回落 `--SmartThemeQuoteColor` / `--SmartThemeEmColor`）。几何图标用 `gradientUnits="userSpaceOnUse"` 让十个面共用**一整块连续渐变**（不是每面各一段）。
- 生成中：几何图标做色带宽移、四角星做旋转呼吸，两个动画都挂在 SVG 内的形状上（不占球本身的 `transform`）。
- 球尺寸由 Vue 内联 style 下发，楼层数字字号按球尺寸等比缩放（`--seg-fab-floor-size`），颜色取 `--seg-body`（主文本色，跟随配色组）。
- `.seg-fab-root` 自己也定义了 `--seg-body/em/quote/blur` 一份：球是 fixed 独立层，不在面板取色容器里。
- **修复**：面板贴球距离不再依赖 DOM 测量，改为直接读 `appearance.fabSize`；旧代码用 `#seg-app > .seg-fab-root` 直选（球实际在 `.seg-app-root` 下），导致高度一直是错的初值 → 第二次打开面板会「吸」到球上。
- **注意**：酒馆会把样式里的 `:hover` 改写成 `:focus-visible`，球上不能用 CSS `:hover` 做交互。

### v0.8.2 新增：「当前楼层为最后一层」+ 块式回插

- **当前楼层探测**：DOM：`#chat` 里 `.mes[mesid]` 的 `getBoundingClientRect()` 与 `#chat` 视口求交，取**最上面那层（user / system 也算）**；若那层是 user / system，就往前退到最近的角色楼层（停在 user 第 3 层 → 取 2 层）；

### 块式回插（锚点定位）语义

`mountRegex` 是**锚点提取正则**，作用在**返回的图片块内部**（不是正文），取第一组＝锚点句子（模型引用的正文原句）：

1. 每个 `<image>…</image>` 块先**从原始块**用 `mountRegex` 取锚点句子（**剥离零宽空格** U+200B~U+200D / U+FEFF 后拿去正文定位）；锚点必须在格式化之前取，否则格式化丢掉 `<regex>` 标签后就取不到锚点；
2. 再按 `blockFind` / `blockReplace` 转写块：**匹配到 → 整个块只输出替换结果**（块内 `<regex>` / `<title_styled>` / `<Tag_think>` 等其余内容全部丢弃）；`blockFind` 为空 / 没匹配到 → 原样保留整个块；
3. 命中后把「转写后的内容」插到锚点句**所在段落的段尾**（段落按单个换行符切分，锚点句保留在正文里）；
4. 锚点定位不到的块，把「转写后的内容」按返回顺序追加到正文末尾；
5. 同段落多块按**返回顺序**依次排在段尾；多块插入按正文位置**从后往前**落地，避免偏移。


### 生成管线

```
预制回复模板 + 指定世界书条目（随机 / 固定抽，或跟随酒馆档留空）
  → 作为临时最新 user 消息 push 进 chat（只在内存，不保存不渲染）
  → withWorldbookScope：按「读取外挂世界书 / 读取角色卡世界书」两个开关临时改宿主绑定（selected_world_info / 角色主要书 / 本卡 charLore.extraBooks）+ 跟随酒馆档的指定书，算完 finally 还原
  → buildAgentPromptSnapshotSeed(...) 跑宿主 dry-run，现算 frozenRunInputSnapshot
       （酒馆正则 / 世界书激活 / 包含组 / D3 深度槽 customDepthWI_<d>_<r> / 宏 / 预算 全由宿主完成）
  → [自定义读正文档] patchFrozen：从 frozen.promptInputs.messages **末尾往前**定位（末尾是刚 push 的临时预制回复），
       把真实倒数 n 层的 content 换成 cleanText(chat[i].mes, chatClean) 的保存原文清洗结果，**原顺序 user/assistant 一层不删**；
       更老的层从头部 splice 掉，临时预制回复层跳过不洗
  → 连接：指定 → connectionManager.modelTargets 里那条（URL / 模型名 / 密钥取自己的）；跟随当前 → 冻结的当前连接
  → applyCurrentModelConnectionSnapshot 把目标连接覆盖到目标预设 settings
  → buildPromptAssemblyPayload(...) 独立组装，得到最终 payload.messages（D3 由组装器自己插到 n-3）
  → 剔除插件占位 Agent 系统提示（按 promptComponent 标记）
  → 预览 / 发送（fetch直连，POST /api/backends/chat-completions/generate, stream:false）
  → finally: pop 掉临时消息；withWorldbookScope 也 finally 还原世界书绑定
  → 返回内容按 responseClean 规则清洗（先提取再剔除，与 chatClean 各自独立）
  → 按配置插入位置落地结果
```

> 接口实测结论、被否决路线与宿主原生能力摸底统一见 `knowledge/LLM生成接口.md`；

### 六维度配置（每条配置独立）

| 维度 | 选项 | 落点 |
|---|---|---|
| 预设 | 跟随当前 / 其他预设 | `frozen.currentPreset.settings` 或 `getCompletionPresetByName(name)` |
| API | 跟随当前 / 指定连接 | 指定连接存 `connectionId`，读 `extensionSettings.connectionManager.modelTargets`（物化 id `model-target-<id>`，端点 / 模型名 / 密钥取 Target 自己）；跟随当前用冻结的当前连接 |
| | 世界书 | 指定书 + 随机 / 固定 1-N / **跟随酒馆** + `[ ] 读取外挂世界书`（默认不勾）+ `[x] 读取角色卡世界书`（默认勾选） | 随机 / 固定照旧抽条目填 `{{content}}`；**跟随酒馆档不抽条目、`{{content}}` 留空**，把指定书临时顶进 `selected_world_info`。两个开关统一落点在 `core/worldbook-reader.ts` 的 `withWorldbookScope`：**外挂书** = `selected_world_info`（勾选就保留原值再并指定书，不勾只留指定书）；**角色卡书** = 角色 `data.extensions.world`（没有置空）+ `world_info.charLore` 里本卡文件名命中的 `extraBooks`（没有置空）。不走宿主策略开关的原因：`agentContextPolicy.includeActivatedWorldInfo` 官方明确只裁初始提示词、**挡不住 dry-run 扫描**；策略开关仍保留（跟随酒馆档或任一开关为真时 true），因为它决定 `customDepthWI_*` 深度槽在不在 |
| | 读正文 | 跟随酒馆 / 自定义（只洗倒数 n 层真实层、原样保序） | 前者由宿主现算 frozen 原样用；后者在 `captureFrozenSnapshot` 之后、`buildPromptAssemblyPayload` 之前，把 `frozen.promptInputs.messages` 里**真实倒数 n 层**（user / assistant 全算，按真实楼层数不按 AI 层数）的 `content` 换成 `cleanText(chat[i].mes, chatClean)` 的结果（保存原文、不经酒馆 prompt 正则），比这更老的层从头部 splice 掉；临时预制回复层跳过不洗 |
| 预制回复 | 模板（`{{content}}`） | 作为临时最新 user 消息 |
| 插入位置 | 最新回复尾部 / 某层正文特定位置 / 提取变量存聊天 KV | `appendToMessage(锁定楼层)` / `mountBlocksToFloor(锁定楼层)` / `store.setJson({namespace:'seg'})` |
| 落地锁定 | 生成时锁定「目标楼层 + 聊天身份」 | `prepareRun` 里算 `targetFloor`（物理下标）+ `lockedChat`（chatId / ChatRef）存进 `PreparedRun`；落地时 `applyResult` 用锁定的 `targetFloor`，**不重读当前楼层**；落地前 `isSameChat` 校验聊天是否被切走，**切走就拒绝写入并 toast 报错**（结果仍留在「上次运行」记录里）。解决「生成期间滚动楼层 / 切换聊天导致内容灌错地方」 |
| 返回内容清洗 | 独立的 `responseClean` 正则 | 先清洗再落地（`replaceInFloor` 即拿清洗结果去抽块）；留空＝原样保留 |

### 文件分工

- `core/api-client.ts`：**唯一**接触宿主 Project Contract 的地方（模块路径、请求头、取文本、连接快照），TT 升级只改这里
- `features/generate-config.ts`：预制回复组装、随机/固定抽条目、跟随酒馆事务 + `patchFrozen` 编排、`prepareRun` / `sendPreparedRun`
- `core/worldbook-reader.ts`：读指定世界书 / 随机固定抽取 / 外挂书名 / 角色卡书名（主要 + 本卡附加）/ `withWorldbookScope` 临时作用域事务
- `core/chat-clean.ts`：`cleanText` 单条清洗 + `cleanRecentFloors` 按真实层索引返回倒数 n 层清洗结果；`chatClean` 与 `responseClean` 各存各的规则
- `core/chat-inject.ts`：三种插入位置（数据层）
- `core/context-info.ts`：预览窗配置指纹
- `core/last-run-store.ts`：`localStorage['seg:lastRuns']` 运行记录
- `ui/App.vue` / `ui/SettingsWindow.vue` / `ui/PreGenerateWindow.vue`：两形态 + 文件夹式配置列表 + 提示词预览窗
- `config.ts`：`GenerateConfig` / `SegSettings` 与读写（白名单写入）

## 生成流程（用户视角）

1. 点操作列某个启用配置 → 锁定本次指定世界书条目并填进预制回复 → 弹「提示词预览」窗；右下「提示词预览」才本地组装一次（不调模型）
2. 预览窗可改预制回复，点「提示词预览」重算；点「发送」会**按最新预设 / 正则重新组装**再请求，但本次随机世界书词条保持不变，只有点标签后的 SVG 重刷按钮才换词条
3. 拿回文本 → 按配置插入位置落地 → 同时记录到 `localStorage['seg:lastRuns']`

## 数据存放

- 薄壳配置：`extensionSettings['seg']`（只有 `configList` + `confirmBeforeGenerate` 两个字段，白名单写入）
- 预设 / 连接 / 正则 / 世界书条目正文：**全在酒馆原生**，插件零副本
- 记忆档案等结果：`handle.store.setJson({ namespace: 'seg', ... })`（每聊天 KV）
- 运行记录 / 悬浮球位置 / 设置页停留 / 折叠展开状态（`seg.folderOpen`、`seg.subOpen`）/ 提示开关（`seg.showTips`）：`localStorage`
- dry-run 快照 / 最终 payload / 临时 user 消息：**纯内存，用完即弃**

## 硬边界

- **只支持 chat-completion 源**（`main_api === 'openai'`）；非该源时设置页会提示并禁用生成
- 依赖 TT 内部模块属 **Project Contract（实验性）**，TT 升级可能需跟着改 `core/api-client.ts`
- 独立组装是 headless PromptManager：**依赖 `CHAT_COMPLETION_PROMPT_READY` 改写提示词的扩展不参与**；但**酒馆正则仍然生效**（捕获在正则之后）
- v1 强制 `stream: false`，暂不支持流式
- MVU 只把结果追加正文尾，不接 `Mvu.parseMessage/replaceMvuData`

## 工程约定

- 不写裸全局，一切走 `ctx()`；插件内部错误只记日志，不冒泡
- `saveSettings` 只写 `confirmBeforeGenerate` / `configList` 白名单字段，且 `configList` 必须写**深拷贝快照**（`JSON.parse(JSON.stringify(...))`）。宿主的 `saveSettingsDebounced` 是防抖的，直接塞 Vue 响应式代理的话，后续输入会反向改到待落盘副本，多配置交替编辑时最后落盘内容会串
- **配置列表允许同时展开多条，所以任何「每条配置各自的编辑态」都必须按 `cfg.id` 分桶，禁止用组件级共享 ref**
  - 编辑草稿：`drafts: Record<string, ConfigDrafts>` + `draftsOf(cfg)`（首次访问用配置现存数组 `join('\n')` 初始化）
  - 测试/预演结果：`cleanTests` / `responseCleanTests` / `injectTests` 等同样按 id 存
  - 世界书条目缓存：`entriesByConfig[cfg.id]`
  - 新增多行编辑框的步骤：往 `ConfigDrafts` 加字段 → 模板绑 `draftsOf(cfg).xxx` → `commit*` 里读 `draftsOf(cfg)`。**不要**再引入 `draftConfigId` + `syncDraftsFromConfig` 这类「手动同步当前配置」的写法
  - 删配置时同步删草稿、条目缓存、测试结果（`removeConfig` 里已做）
- 动态 import 宿主模块用 `new Function('path','return import(path)')` 包装，避免 webpack 把宿主绝对路径当本地依赖
- `cleanText` 保留规则语义：`keep` 一行都没填、**或填了但一条都没命中** → 该层退化为「原文」再跑 `remove`，不会把这层抽空；`chatClean` 与 `responseClean` 共用这套语义
- 自定义清洗读的是**真实楼层数**（user / assistant 一起数），**「最后一层」永远对齐角色楼层**（从当前楼层往前退、或取最新角色楼层）
- `frozen.promptInputs.messages` 实测是**新 → 旧**排列（下标 0 最新），宿主再反转成对话顺序；且宿主把 user / system 气泡的 role 改写成 system、空正文楼层直接不进数组
- 因此 `patchFrozen` 会**整个重建** `frozen.promptInputs.messages`：`[预制回复(user)] + 读到的 n 层（新→旧）`。角色层用快照里原有的那条消息（保住 metadata，只换 content），user / system 层在快照里对不上就自己造一条 `{role, content}`。更老的楼层与残留气泡一律丢弃
- 例：自定义 3 层 = assistant / user / assistant，最终历史是 `assistant(倒数第2角色楼) → user → assistant(最后角色楼) → user(预制回复)`，即 **n 层 user 层保留、不额外多出一条**
- 预制回复模板只认 `{{content}}`
- 模板事件里不写 TS 类型断言（`as HTMLSelectElement` 会导致模板解析失败），改为在方法内收窄
- `.vue` 里 `defineProps` 泛型不受 `tsc --noEmit` 检查（tsconfig 只 include `.ts`），类型安全靠构建 + 实测
- `.vue` 里用到的 Vue API（如 `reactive`）`tsc` 不会报缺失，改完要 grep 一次 import 列表

---
# 历史更新

## 重构：SettingsWindow.vue 拆分（逻辑 + 模板）

- `SettingsWindow.vue` 从 1393 行降到 779 行，逻辑与重复模板抽成独立模块：
  - `use-folder-state.ts`：展开/收起 + localStorage 记忆、显示说明开关、改名/更多菜单状态
  - `use-tip-bubble.ts`：「？」气泡（挂 body fixed 定位），点击委托 `onPanelClick`
  - `use-drafts.ts`：按配置 id 分桶的编辑草稿 + 各类下拉/输入写回（`useConfigSetters`）
  - `use-test-results.ts`：清洗测试/返回清洗测试/回插预演的结果分桶与执行
  - `use-import-export.ts`：导入导出、剪贴板复制
  - `use-worldbooks.ts`：世界书/预设/连接名列表 + 条目读取 + 契约自检
  - `TipButton.vue` / `CopyButton.vue` / `ConfirmModal.vue`：抽掉重复的内联 SVG 与删除确认弹窗
- composable 一律用工厂函数 `useX()` 返回对象，主组件解构使用
- **踩坑记录**：用 insert_line 分批追加 script 时漏了一行 `useRowMenus();`，导致后面函数声明掉出 setup 作用域，编译成 `_ctx.toggleDetail`（点击无反应、`tsc` 也不报）。判断方法：构建后 grep 产物中 `data-seg-action":"detail",onClick:` 后面应是短变量名而非 `t.xxx`。改完务必在 TT 里实测交互。

## v0.9.0：生成任务队列（串行组装 + 按连接并发 + 取消）

### 新增 `src/core/task-queue.ts`（队列核心，单例）
- 任务结构 `QueueTask`：`id / configId / lockKey / chatId / targetFloor / lockedChat / connectionKey / prepared / status / error / createdAt / finishedAt`。
- 状态机：`assembling`（准备中）→ `queued`（排队中）→ `running`（生成中）→ `done` / `cancelled`。
- **组装串行**：`assemblingBusy` 互斥，同一时刻只跑一个 dry-run；每个任务自持 `prepared`，从根上消灭共享 ref 覆盖。
- **按连接分桶并发**：桶 key = `conn:<connectionId>`（指定连接）或 `FOLLOW_BUCKET='__follow__'`（跟随酒馆，统一一个桶）。桶上限默认 1，超过排队，跑完一个补一个。
- **去重**：`lockKey = chatId|targetFloor|configId`；同 key 已在 `assembling/queued/running` 就拒绝入队并 toast「同一楼层、同一配置已在生成或排队中」。
- **取消**：`cancel(id)`（单个）/ `cancelQueued()`（全部排队+准备中）/ `cancelAll()`（含生成中）/ `clearFinished()`（清记录）。生成中的走 `AbortController.abort()` **真正中断 fetch**。
- 导出：`enqueue` / `subscribeQueue` / `snapshot` / `setConcurrency` / `getConcurrency` / `loadConcurrency` / `cancel*`。

### 新增 `src/core/apply-result.ts`
- 从 `App.vue` 抽出 `applyResult`（按插入位置落地）与 `checkLanding`（落地前校验聊天身份 + 目标楼层是否还在），队列执行时调用。

### 楼层锁定的两处修正
- `prepareRun` 新增 `lockedTargetFloor` / `lockedChatRef` 可选入参：队列在**入队时**就锁定楼层与聊天身份，组装时直接用，不再按当前 `chat.length` 重算——避免排队期间别人的临时消息把长度顶变化，导致同一次点击算到不同楼层。
- `resolveTargetFloor` 的 `appendLast` 改为「**真实最后一层**」：跳过 `extra.segTemp === true` 的临时消息（`makeTempMessage` 现在打这个标记），否则并发时会把别人的临时预制回复当成目标楼层。

### `lockCurrentChat` 修 TT 兼容缺陷
- TT 的 `getContext()` 里 **`chatId` 字段实测是 `undefined`**（`characterId` 同理），只能用 `getCurrentChatId()` 兜底。原先只读 `ctx().chatId`，导致 `isSameChat` 恒 false、结果永远写不进去。现在先读 `chatId`，空则退 `getCurrentChatId()`。

### 发送层
- `sendAssembled` 把 `fetch` 抛出的 `AbortError`（或 `signal.aborted`）归一成带 `isAborted` 标记的「已取消」错误，调用方据此区分「用户取消」与「真失败」，取消不弹错误 toast。

### 配置与存储
- `SegSettings` 新增 `connectionConcurrency: Record<string, number>`（key = `conn:<id>` 或 `__follow__`），默认 `{}`，缺失按 1 处理；已进 `saveSettings` 白名单。
- `last-run-store.ts` 从 `Record<configId, LastRun>` 改为**数组 + 最多 20 条**（`MAX_RUNS`）：
  - `saveLastRun(run)` 签名改为只传一条记录（记录内自带 `configId`），`unshift` 后裁剪；
  - `readAll` 读到旧对象结构会**一次性迁移**成数组；
  - `getLastRun(configId)` 取该配置最近一条，`listAllRuns()` 返回全部（时间倒序）。

### UI
- **顶栏改成左右两组图标**（Font Awesome，去掉原来的 `Floor N` 标题）：
  - 左：`fa-house` 主页 / `fa-list-ul` 运行日志 / `fa-gear` 详细设置；当前页按钮用 `seg-ghost-btn-on` 高亮，主页在「非日志非详情」时高亮。
  - 右：`fa-plus` 新增配置 / `fa-file-import` 导入 / `fa-file-export` 导出全部。导入 / 导出从详细设置页搬到了这里，详情页只留一句「已移到顶栏右上角」的提示。
- **生成队列 + 运行历史合并成「运行日志」一页**：`view === 'queue'` 与 `'history'` 统一为 `view === 'log'`，同一页里先队列区后历史区。旧的底部 ⚙️ / 队列 / 历史三个按钮已删除，`toggleQueue` / `toggleHistory` / `floorLabel` 一并删除，`SettingsWindow` 不再接收 `floor` prop。
- 队列页：头部显示「生成中 N · 排队 M」；列表每行 = 配置名 / FLOOR No. / 状态徽章 / 已耗时 / 取消按钮；操作按钮 = 取消全部排队、取消全部（确认后含生成中）、清空记录。未结束的排前面，已结束按时间倒序。
- **图标统一 Font Awesome**（酒馆全局已加载 FA，不额外引入）：顶栏 6 个、配置卡片（`fa-grip-lines` 拖拽 / `fa-pen` 改名 / `fa-play` 生成 / `fa-ellipsis` 更多 / `fa-file-export` 导出 / `fa-trash-can` 删除）、`TipButton`（`fa-regular fa-circle-question`）、`CopyButton`（`fa-regular fa-copy`）、`PreGenerateWindow`（`fa-xmark` / `fa-shuffle` / `fa-copy`）。仅保留悬浮球本体两个内联 SVG（那是图标造型本身）。图标尺寸从原来的 `width/height` 改为 `font-size`。
- 详细设置页**「运行历史」上方新增「API 并发」区块**：列出「跟随酒馆」+ 所有原生连接，每条一个数字输入（min 1，默认 1）；改动走 `@queue-concurrency` 事件 → `App.vue` 写队列 + 落盘。
- `App.vue` 改为 `subscribeQueue` 订阅队列快照并透传给 `SettingsWindow`；删除 `prepared` / `sending` 共享 ref 与旧的 `runGenerate` / `applyResult`；`onGenerate` / `onPreGenSend` 统一走 `enqueue`。
- 预览窗「发送」把用户改过的草稿显式作为 `overrideReply` 传入队列，不再依赖 `watch(prefabReply)` 同步，两条配置模板相同时也不会串草稿。

### 已验证（本轮实测）
- 队列页 / 队列按钮 / 并发设置区块渲染正常，并发值能落盘到 `extensionSettings.seg.connectionConcurrency`。
- 连点两次同配置同楼层 → 只入队 1 个，第二次被拒。
- 目标楼层计算正确（`appendLast` 落在真实最后一层）。
- 完整链路跑通：入队 → 组装 → 发送 → 落地，聊天该层尾部追加到 AI 返回内容，状态变「已完成」。
- 取消生成中的任务 → 状态变「已取消」，LLM 侧没有完成记录（请求被真中断）。

### 待用户实测确认
- 同连接多条任务超过并发上限时是否按序排队、跑完自动补位（并发数 >1 的多任务场景）。
- 「取消全部」对多个正在生成任务的批量中断。
- 排队期间切聊天 / 删楼层 → 任务被取消。



### 拖动排序
- 配置名左侧的折叠箭头（`▾/▸`）换成**抓手图标**（三条横线内联 SVG，`.seg-folder-grip`，`cursor: grab`）
- 展开/收起没丢：抓手在 `.seg-folder-toggle` 按钮里，纯点击照常展开；只有按住纵移 >4px 才判定为拖动
- 拖动实现：`mousedown`（document 委托，只认 `[data-seg-drag]`）→ 设 `draggingId`；`mousemove` 用 `targetIndexAt(y)` 按各 `.seg-folder` 中线算插入下标 → `splice` 移动 + `notifyChange()`；`mouseup` 置 `swallowNextClick`，用捕获阶段 `click` 监听吞掉松手那次 click，避免误触展开
- 顺序就是 `configList` 数组顺序，拖动后走 `saveSettings` 白名单落盘到 `extensionSettings['seg'].configList`
- `e.preventDefault()` 只加在 `mousedown`（挡选中文字），不挡 click，所以纯点击仍能展开

### 运行历史（⚙️ 详细设置页）
- `core/last-run-store.ts` 新增 `listAllRuns()`（全部记录，按 `at` 倒序）与 `clearAllRuns()`（`localStorage.removeItem('seg:lastRuns')`）
- 详细设置页底部「运行历史」区块：每条 `.seg-history-item`（`<details>` 折叠块），头部 = 配置名 + `预设-xxx｜API：xxx` + `CopyButton`；展开显示 user 发送 / 完整提示词 / AI 原始返回
- 配置名靠 `configList` 反查 id→name，查不到（配置已删）显示「已删除的配置 (id 前 10 位)」
- 「删除缓存」按钮：`window.confirm` 确认后只清 `seg:lastRuns`，不动 `seg:fabPos` / `seg.folderOpen` 等其它键；无记录时按钮 disabled
- 列表用 `ref<HistoryItem[]>` 缓存，切到详细页时（`watch(props.view)==='detail'`）才 `refreshHistory()` 重读 localStorage；停留在详细页期间后台新生成的记录不会自动刷进来（切页刷新，已知限制）
- 兼容旧数据：历史里现存老记录是 `{api, prompt, response, at}` 结构，读取时把 `api→connection`、`prompt→prefabReply` 兜底映射，避免头部一片空白
- 注意：`type HistoryItem = ReturnType<typeof X>[number] & {...}` 只能用 `type`，不能写 `interface ... extends ReturnType<...>`（Babel parser 解析失败，webpack 报 `Cannot read properties of null (reading 'content')`）
### 运行历史独立成页 + 外观设置（2026-11）
- **运行历史移出详细设置**：底部栏在「生成队列」与「详细设置」之间新增「运行历史」图标（内联 SVG 时钟箭头），`view === 'history'`，复用 `.seg-detail-page` 结构；「详细设置」图标也从 emoji `⚙️` 换成内联 SVG 齿轮。`App.vue` 的 `ensureActiveConfig` 把 `'history'` 与 `'detail' / 'queue'` 一并当特殊视图处理。
- 运行历史条目去掉 `<details>` 默认三角：`summary { list-style:none }` + `::-webkit-details-marker / ::marker { display:none }`，头部三列 flex = 配置名（按内容，`max-width:45%`）/ 预设+API（`flex:1 1 0` 固定中间宽度，溢出省略号）/ CopyButton（右侧固定）。

- **外观设置**（详细设置页新增「外观」区块）：
  - 数据结构：`SegSettings.appearance = { colorMode:'follow'|'saved', savedColors:{body,em,quote,blur}|null, fontSize, windowWidth, windowHeight }`，默认 `follow` / `null` / 13 / 280 / 450（`defaultAppearance()`，常量 `DEFAULT_FONT_SIZE/WINDOW_WIDTH/WINDOW_HEIGHT`）。`loadSettings` 经 `normalizeAppearance` 兜底（`saved` 必须有快照才认，否则回落 `follow`），`saveSettings` 显式白名单写入。
  - 配色 UI 只有两个按钮：**自动**（`colorMode='follow'`）/ **保存当前配色**（抓当前主题 4 色存快照并切到 `saved`，之后一直用这份，换主题也不变）。
  - **CSS 套层**：全文件不再直接引用 `--SmartTheme*`，统一走中间变量 `--seg-body/em/quote/blur = var(--seg-*-ov, 主题值)`。`saved` 模式由 `App.vue` 在面板 / modal / Fab 上内联写 `--seg-*-ov`，`-ov` 兜底设计保证多层容器重复定义也能吃到外层覆盖。
  - 字号：`--seg-font: var(--seg-font-size, 0.74em)`，`App.vue` 内联 `--seg-font-size: {fontSize}px`。
  - 窗口尺寸：`App.vue` 的 `settingsStyle` 用 `appearance.windowWidth/Height`，仍夹到屏幕内。
  - 悬浮球星星（`.seg-fab-root` 的 `--seg-fab-from/to`）也走 `--seg-*-ov`，跟随保存的配色。
- **持久化修复**：`App.vue` 的 `loadSettingsOnce` 之前漏赋 `settings.appearance`，导致每次加载用默认值 + 立刻 `saveSettings` 把磁盘值覆盖回默认（改了不生效）。补上 `settings.appearance = loaded.appearance` 后实测字号 / 配色 / 尺寸都能跨刷新保留。
- 说明：`extensionSettings` 在 TauriTavern 里不经 settings.json 的 `extensionSettings` 存（settings.json 里为 null），宿主另有存储；插件仍按 `saveSettingsDebounced` 的既有机制持久化，无需关心落地位置。


### CSS 整合 + 去掉字号设置（2026-11）
- **字号设置移除**：`AppearanceSettings` 去掉 `fontSize`（`DEFAULT_FONT_SIZE` 一并删），详细设置页「外观」只剩配色 + 窗口尺寸。字号固定 `--seg-font: 0.8em`，即面板 / 弹窗文字 = 宿主正文 0.8 倍（实测宿主 15px → 12px）。悬浮球用 `font-size: 0.8rem`，避免 fixed 层里 em 跟着继承的行高漂移。
- **配色变量改挂到「中间层」**：`.seg-fab-layer` / `.seg-settings-panel` / `.seg-modal-card` / `.seg-tip-bubble-wrap` 各自定义 `--seg-*` 全套令牌。`.seg-modal` 是 fixed 全屏层、本身没有内容，不要再往里挂令牌（曾经挂过但不生效，弹窗里按钮 / 标签全部透明）。
- **App.vue 结构**：最外层包一层 `.seg-app-root` 承载 `--seg-*-ov` 内联变量，用 DOM 继承下发给面板 / 弹窗 / 悬浮球；不再给各子组件逐个绑 `:style`。`--seg-font` 不能再放在 root 上（emoji 会把它算成 0，导致整个 root 的 font-size 失效）。
- **气泡结构**：`use-tip-bubble` 改成「外层 `.seg-tip-bubble-wrap` 定位 + 内层 `.seg-tip-bubble` 量尺寸」，`hideTip` 必须同时 remove wrap，否则每点一次「？」残留一个空 div。
- **`seg-drawer-btn` hover 不显示**：原来是写死的 `rgba(255,255,255,0.06 → 0.12)`，浅色主题上根本看不出来；改成 `color-mix(in srgb, var(--SmartThemeBodyColor) 8% → 18%, transparent)`，并把 `:focus-visible` 合并进 hover 规则。
- **style.css 重排**：按 0 抽屉 → 1 设计令牌 → 2.1~2.18 组件分节，删掉重复定义的 `.seg-settings-panel`、重复 4 遍的滚动条规则、无用的 `.seg-fab-glyph` / `.seg-settings-holder` / `.seg-chevron`，补齐 `.seg-btn` / `.seg-check-row` / `.seg-icon-btn` 等原来漏在产物里的基类规则（`icon-btn` / `cookie-btn` 等按钮样式合并成一组）。
- **坑（重要）**：css-loader 处理内联写法的规则时，若规则里夹着 `/* */` 注释，会把注释吞掉并把**整条规则丢掉**；多个选择器一行写、末尾接注释也会丢。所以整个文件禁止写「选择器 + 内联声明 + 注释」这种形式，注释一律独立成行。构建后要抽查 `dist/style.css` 里 `.seg-btn {`、`.seg-panel-foot {` 之类的基类是否还在。

### API 改为「跟随主 API / 用副 API」（2026-12）

- 需求：不再用旧的「指定连接（宿主 Model Target）」，改为每条配置在「跟随主 API（当前酒馆 API）+ 宿主中转」与「用副 API（openai 兼容直连）」二选一。
- 数据：`GenerateConfig.apiMode: 'follow' | 'custom'`、`customApiId: string`（旧 `apiMode:'specific'` / `connectionId` 已删；`normalizeConfig` 只认 `'custom'` 否则 `'follow'`）。
- 副 API 存 **全局 KV**（`api.extension.store`，key `customApis`，与 configList 同体系；`SegSettings.customApis: CustomApiProfile[]`）：
  `{ id, name(命名), url(base，如 https://xxx/v1), apiKey(密钥), reasoningEffort(思考强度) }`。`createCustomApi()` / `normalizeCustomApis()` 在 `config.ts`。
- 发送分派（`core/api-client.ts`）：`AssemblyResult.customApi` 非空 → `sendCustomOpenAi`（`POST {url}/chat/completions`，`Authorization: Bearer <apiKey>`，body=`{...payload, stream:false, reasoning_effort?}`，取 `choices[0].message.content`）；空 → 原宿主中转（`/api/backends/chat-completions/generate`）。`httpError` / `normalizeSendError` 抽成公共函数复用（AbortError→isAborted）。`customEndpoint` 兼容 url 已带 `/chat/completions`。
- 组装（`assembleOnce`）：跟随主 API / 用副 API 都用冻结的 `currentModelConnection` 快照走宿主同步组装（提示词仍宿主算），只是发送端换；`params.customApi` 透传进 `AssemblyResult`。`resolveCustomApi(id)` 在 `generate-config.ts` 读全局 KV 现查。
- 并发桶：`custom:<customApiId>`（副 API 各自一桶）/ `FOLLOW_BUCKET`（跟随主 API），`task-queue.ts` 的 `connectionKeyOf` 同步改；详细设置页「API 并发」行也按 `settings.customApis` 列。
- UI：配置行 API 下拉改「跟随主API / 用副API」+ 副 API 下拉（`customApiListOf` / `customApiAlert`，在 `use-worldbooks.ts`，`useWorldbooksData(() => props.settings.customApis)`）；详细设置页新增「副 API」区块（增删改四字段，`.seg-custom-api-row`）；`use-drafts.ts` 的 `onConnectionChange → onCustomApiChange`。
- 删掉旧死代码：`api-client.ts` 的 `toTargetSnapshot` / `connectionOptions` / `findModelTarget` / `connectionDisplayName` / `isConnectionAlive`（`listModelTargets` / `guessFollowModelName` 仍留作「跟随主 API」显示模型名用）。
- 提醒：副 API 密钥明文存全局 KV，未加密；`reasoning_effort` 留空不发该字段；待用户实测直连（本机未连真实副 API 端点）。
