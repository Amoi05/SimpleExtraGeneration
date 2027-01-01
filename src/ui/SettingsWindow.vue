<template>
    <div class="seg-settings-root" role="dialog" aria-modal="true" aria-label="额外生成设置">
        <div class="seg-settings-mask" @click="$emit('close')"></div>
        <div class="seg-settings-card" @click="onPanelClick">
            <div class="seg-panel-head">
                <div class="seg-tab-bar">
                    <button
                        type="button"
                        class="seg-tab"
                        :class="{ 'seg-tab-active': view === 'list' }"
                        aria-label="配置列表"
                        data-seg-action="tab-list"
                        @click="setView('list')"
                    >配置列表</button>
                    <button
                        type="button"
                        class="seg-tab"
                        :class="{ 'seg-tab-active': view === 'log' }"
                        aria-label="运行日志"
                        data-seg-action="tab-log"
                        @click="setView('log')"
                    >运行日志</button>
                    <button
                        type="button"
                        class="seg-tab"
                        :class="{ 'seg-tab-active': view === 'detail' }"
                        aria-label="更多"
                        data-seg-action="tab-detail"
                        @click="setView('detail')"
                    >更多</button>
                    <button
                        type="button"
                        class="seg-tab"
                        :class="{ 'seg-tab-active': view === 'appearance' }"
                        aria-label="外观"
                        data-seg-action="tab-appearance"
                        @click="setView('appearance')"
                    >外观</button>
                </div>
                <button
                    type="button"
                    class="seg-icon-btn seg-close-btn"
                    title="关闭"
                    aria-label="关闭"
                    @click="$emit('close')"
                >
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>

        <div v-if="view === 'log'" class="seg-detail-page">
            <div class="seg-panel-page-head">
                <span class="seg-section-label">● 生成队列</span>
                <span class="seg-history-meta">
                    生成中 {{ runningCount }} · 排队中 {{ queuedCount }}
                </span>
            </div>
            <div class="seg-io-row">
                <button
                    type="button"
                    class="seg-btn seg-btn-sm seg-btn-danger"
                    :disabled="!activeCount"
                    @click="onCancelAll"
                >取消全部</button>
                <button
                    type="button"
                    class="seg-btn seg-btn-sm"
                    :disabled="!queuedCount"
                    @click="onCancelQueued"
                >清空排队</button>
                <button
                    type="button"
                    class="seg-mini-btn"
                    :disabled="!finishedCount"
                    @click="onClearFinished"
                >清空记录</button>
            </div>
            <div v-for="task in queueItems" :key="task.id" class="seg-history-item seg-queue-item">
                <div class="seg-queue-row">
                    <span class="seg-queue-name">{{ task.configName }}</span>
                    <span class="seg-queue-floor">FLOOR No.{{ task.targetFloor >= 0 ? task.targetFloor : '—' }}</span>
                    <span class="seg-queue-status" :class="`seg-queue-status-${task.status}`">{{ statusLabel(task.status) }}</span>
                    <span class="seg-queue-time">{{ elapsedLabel(task) }}</span>
                    <button
                        v-if="task.status === 'queued' || task.status === 'assembling' || task.status === 'running'"
                        type="button"
                        class="seg-mini-btn seg-mini-btn-danger"
                        title="取消这个任务"
                        @click="onCancelOne(task.id)"
                    >取消</button>
                </div>
                <div v-if="task.error" class="seg-wb-hint seg-hint-warn">{{ task.error }}</div>
            </div>

            <div class="seg-panel-page-head">
                <span class="seg-section-label">● 运行历史</span>
                <button
                    type="button"
                    class="seg-mini-btn seg-mini-btn-danger"
                    :disabled="!historyRuns.length"
                    title="清空全部运行记录"
                    @click="askClearHistory"
                >删除缓存</button>
            </div>
            <p v-if="!settings.cacheHistory" class="seg-hint">缓存运行历史已关闭，LLM请求记录会在页面刷新后清空。</p>
            <p v-if="!historyRuns.length" class="seg-hint">LLM请求记录会在此显示。</p>
            <div v-else class="seg-history-list">
                <details v-for="run in historyRuns" :key="run.key" class="seg-history-item">
                    <summary>
                        <span class="seg-history-title">{{ run.configName }}</span>
                        <span class="seg-history-meta">{{ run.preset || '?' }}+{{ run.connection || '?' }}</span>
                        <CopyButton @copy="copyRun(run)" />
                    </summary>
                    <div class="seg-history-body">
                        <details class="seg-details seg-history-block">
                            <summary>
                                <span class="seg-result-head">
                                    <span class="seg-section-label">USER消息</span>
                                    <CopyButton title="复制 user 消息" @copy="copyText(run.prefabReply)" />
                                </span>
                            </summary>
                            <pre class="seg-pre">{{ run.prefabReply }}</pre>
                        </details>
                        <details v-if="run.fullPrompt" class="seg-details seg-history-block">
                            <summary>
                                <span class="seg-result-head">
                                    <span class="seg-section-label">完整提示词({{ run.messageCount }} 条消息)</span>
                                    <CopyButton title="复制完整提示词" @copy="copyText(run.fullPrompt)" />
                                </span>
                            </summary>
                            <pre class="seg-pre">{{ run.fullPrompt }}</pre>
                        </details>
                        <details class="seg-details seg-history-block">
                            <summary>
                                <span class="seg-result-head">
                                    <span class="seg-section-label">AI返回（原始全文-未清洗）</span>
                                    <CopyButton title="复制 AI 返回" @copy="copyText(run.response)" />
                                </span>
                            </summary>
                            <pre class="seg-pre">{{ run.response }}</pre>
                        </details>
                        <details v-if="run.reasoning" class="seg-details seg-history-block">
                            <summary>
                                <span class="seg-result-head">
                                    <span class="seg-section-label">思维链（reasoning_content）</span>
                                    <CopyButton title="复制思维链" @copy="copyText(run.reasoning)" />
                                </span>
                            </summary>
                            <pre class="seg-pre">{{ run.reasoning }}</pre>
                        </details>
                    </div>
                </details>
            </div>
        </div>
        <div v-else-if="view === 'detail'" class="seg-detail-page">
            <div class="seg-page-title">基础设置</div>
            <label class="seg-check-row">
                <span class="seg-switch">
                    <input type="checkbox" v-model="settings.confirmBeforeGenerate" @change="notifyChange" />
                    <span class="seg-switch-track"><span class="seg-switch-knob"></span></span>
                </span>
                <span>生成前预览</span>
            </label>
            <label class="seg-check-row">
                <span class="seg-switch">
                    <input type="checkbox" :checked="showTips" data-seg-action="toggle-tips" @change="toggleTips" />
                    <span class="seg-switch-track"><span class="seg-switch-knob"></span></span>
                </span>
                <span>显示说明<i class="fa-regular fa-circle-question seg-check-icon"></i></span>
            </label>
            <label class="seg-check-row" title="勾选就把每次运行的提示词 / 返回缓存到本地（最多 20 条）；不勾选不写缓存、也不显示运行历史页">
                <span class="seg-switch">
                    <input type="checkbox" :checked="settings.cacheHistory" @change="onCacheHistoryToggle" />
                    <span class="seg-switch-track"><span class="seg-switch-knob"></span></span>
                </span>
                <span>缓存运行历史</span>
            </label>
            <p v-if="contractIssue" class="seg-hint seg-hint-warn">{{ contractIssue }}</p>

            <!-- API 并发：同一连接同时最多几个请求在跑，超过排队等待 -->
            <div class="seg-section">
                <div class="seg-page-title">API 并发</div>
                <p class="seg-hint">同一连接并发请求数，超出的排队等待；默认 1 = 逐条请求</p>
                <div v-for="conn in concurrencyRows" :key="conn.key" class="seg-line">
                    <span class="seg-line-label seg-line-label-auto">{{ conn.label }}</span>
                    <input
                        class="seg-line-num"
                        type="number"
                        min="1"
                        step="1"
                        :value="concurrencyOf(conn.key)"
                        aria-label="并发上限"
                        @change="onConcurrencyInput(conn.key, $event)"
                    />
                </div>
            </div>

            <!-- 副 API：openai 兼容直连（多条可增删改，每条默认折叠） -->
            <div class="seg-section">
                <div class="seg-section-head">
                    <span class="seg-sub-title">副 API</span>
                    <span class="seg-section-meta">{{ settings.customApis.length }} 个</span>
                </div>
                <p class="seg-hint">OpenAI 兼容：发送时自动拼 /chat/completions；思考强度留空不发。</p>
                <div v-for="api in settings.customApis" :key="api.id" class="seg-foldblock">
                    <button
                        type="button"
                        class="seg-foldblock-head"
                        :aria-expanded="isCustomApiOpen(api.id)"
                        @click="toggleCustomApiFold(api.id)"
                    >
                        <span class="seg-custom-api-fold-name">{{ api.name || api.url || '（未命名）' }}</span>
                    </button>
                    <div v-if="isCustomApiOpen(api.id)" class="seg-foldblock-body">
                        <div class="seg-line">
                            <input class="seg-line-input seg-line-grow" type="text" placeholder="命名" :value="api.name" @input="onCustomApiField(api, 'name', $event)" />
                            <button type="button" class="seg-mini-btn seg-mini-btn-danger" title="删除这份副 API" aria-label="删除这份副 API" @click="removeCustomApi(api.id)">
                                <i class="fa-solid fa-trash-can"></i>
                            </button>
                        </div>
                        <div class="seg-line">
                            <span class="seg-line-label seg-line-label-wide">url</span>
                            <input class="seg-line-input seg-line-grow" type="text" placeholder="https://xxx/v1" :value="api.url" @input="onCustomApiField(api, 'url', $event)" />
                        </div>
                        <div class="seg-line">
                            <span class="seg-line-label seg-line-label-wide">密钥</span>
                            <input class="seg-line-input seg-line-grow" type="password" placeholder="sk-..." :value="api.apiKey" @input="onCustomApiField(api, 'apiKey', $event)" />
                        </div>
                        <div class="seg-line">
                            <span class="seg-line-label seg-line-label-wide">模型</span>
                            <input
                                class="seg-line-input seg-line-grow"
                                type="text"
                                :list="`seg-model-list-${api.id}`"
                                placeholder="点右侧 ↻ 拉取，或手动填写"
                                :value="api.model"
                                @input="onCustomApiField(api, 'model', $event)"
                            />
                            <datalist :id="`seg-model-list-${api.id}`">
                                <option v-for="name in modelsOf(api.id)" :key="name" :value="name"></option>
                            </datalist>
                            <button
                                type="button"
                                class="seg-mini-btn"
                                :class="{ 'seg-mini-btn-spin': isModelsLoading(api.id) }"
                                :disabled="isModelsLoading(api.id)"
                                title="拉取模型列表"
                                aria-label="拉取模型列表"
                                @click="refreshCustomApiModels(api)"
                            ><i class="fa-solid fa-arrows-rotate"></i></button>
                        </div>
                        <div class="seg-line">
                            <span class="seg-line-label seg-line-label-wide">思考强度</span>
                            <input class="seg-line-input seg-line-grow" type="text" placeholder="low / medium / high（可留空）" :value="api.reasoningEffort" @input="onCustomApiField(api, 'reasoningEffort', $event)" />
                        </div>
                    </div>
                </div>
                <button type="button" class="seg-btn seg-btn-sm" @click="addCustomApi">＋ 新增副 API</button>
            </div>
        </div>
        <div v-else-if="view === 'appearance'" class="seg-detail-page">
            <!-- 尺寸 -->
            <div class="seg-section">
                <div class="seg-page-title">尺寸</div>
                <div class="seg-line">
                    <span class="seg-line-label seg-line-label-wide">尺寸</span>
                    <input
                        class="seg-line-num seg-fab-size-num"
                        type="number"
                        :min="FAB_SIZE_MIN"
                        :max="FAB_SIZE_MAX"
                        step="2"
                        :value="appearance.fabSize"
                        aria-label="悬浮球尺寸"
                        @input="onFabSizeInput($event)"
                    />
                    <span class="seg-line-unit">px</span>
                </div>
            </div>

            <!-- 配色：配色组条 + 四色 + 阴影参数 -->
            <div class="seg-section">
                <div class="seg-page-title">配色</div>
                <PaletteEditor
                    :appearance="appearance"
                    :palette-state="props.paletteState ?? { palettes: [], activeId: '' }"
                    @change="notifyChange"
                    @palettes-change="$emit('palettes-change', $event)"
                ></PaletteEditor>
            </div>

            <!-- 图标：图标行 + 自定义图形编辑 -->
            <div class="seg-section">
                <div class="seg-page-title">图标</div>
                            <!-- 图标行：所有图标（含默认骰子/毛线球）点选切换 + 新增 + 播放预览 -->
                            <div class="seg-line">
                                <span class="seg-line-label seg-line-label-wide">选择</span>
                                <button
                                    v-for="(g, gi) in settings.customGraphics"
                                    :key="g.id"
                                    type="button"
                                    class="seg-ico-toggle seg-ico-toggle-num"
                                    :class="{ 'seg-ico-toggle-on': isActiveIcon(g.id) }"
                                    :title="g.name || `自定义图形 ${gi + 1}`"
                                    :aria-label="g.name || `自定义图形 ${gi + 1}`"
                                    @click="setFabIcon(g.id)"
                                >{{ gfxButtonLabel(g, gi) }}</button>
                                <button
                                    type="button"
                                    class="seg-ico-toggle"
                                    title="新增自定义图形"
                                    aria-label="新增自定义图形"
                                    @click="addCustomGraphic"
                                ><i class="fa-solid fa-plus"></i></button>
                                <button
                                    type="button"
                                    class="seg-btn seg-btn-sm"
                                    :class="{ 'seg-ico-toggle-on': previewingFab }"
                                    title="模拟生成中的动画"
                                    aria-label="模拟生成中动画"
                                    @click="togglePreviewFab"
                                >播放</button>
                            </div>
                            <!-- 自定义图形编辑：每项按序号折叠，可改类型/内容/图片模式、可删 -->
                            <div v-if="settings.customGraphics.length" class="seg-gfx-list">
                                <div v-for="(g, gi) in settings.customGraphics" :key="g.id" class="seg-gfx-item">
                                    <div class="seg-gfx-item-head">
                                        <button
                                            type="button"
                                            class="seg-subfolder-head seg-gfx-fold-btn"
                                            :aria-expanded="isGfxOpen(g.id)"
                                            @click="toggleGfxFold(g.id)"
                                        >
                                            <span class="seg-folder-arrow">{{ isGfxOpen(g.id) ? '▾' : '▸' }}</span>
                                            <span class="seg-gfx-item-name">#{{ gi + 1 }} {{ g.name || '自定义图形' }}</span>
                                            <span class="seg-gfx-item-kind">{{ g.source.kind === 'svg' ? 'SVG' : '图片' }}</span>
                                        </button>
                                        <button
                                            type="button"
                                            class="seg-mini-btn seg-mini-btn-danger"
                                            title="删除这个自定义图形"
                                            aria-label="删除自定义图形"
                                            @click="removeCustomGraphic(g.id)"
                                        ><i class="fa-solid fa-trash-can"></i></button>
                                    </div>
                                    <div v-if="isGfxOpen(g.id)" class="seg-gfx-item-body">
                                        <div class="seg-line">
                                            <span class="seg-line-label seg-line-label-wide">名字</span>
                                            <input
                                                class="seg-line-input seg-line-grow"
                                                type="text"
                                                placeholder="图标行显示名字首字（留空显示序号）"
                                                :value="g.name"
                                                aria-label="图形名字"
                                                @input="onGfxNameInput(g, $event)"
                                            />
                                        </div>
                                        <div class="seg-line">
                                            <span class="seg-line-label seg-line-label-wide">类型</span>
                                            <select
                                                class="seg-line-select seg-line-grow"
                                                :value="g.source.kind"
                                                aria-label="图形类型"
                                                @change="onGfxKindChange(g, $event)"
                                            >
                                                <option value="svg">SVG 源码</option>
                                                <option value="image">外链图片</option>
                                            </select>
                                        </div>
                                        <label v-if="g.source.kind === 'svg'" class="seg-field seg-field-full">
                                            <span>SVG 源码（贴完整 &lt;svg&gt; 或只贴 path/polygon 等形状；颜色会被渐变替换）</span>
                                            <textarea
                                                rows="3"
                                                class="seg-regex-input"
                                                :value="g.source.svg"
                                                aria-label="SVG 源码"
                                                @input="onGfxSvgInput(g, $event)"
                                            ></textarea>
                                        </label>
                                        <template v-else>
                                            <div class="seg-line">
                                                <span class="seg-line-label seg-line-label-wide">图片</span>
                                                <input
                                                    class="seg-line-input seg-line-grow"
                                                    type="text"
                                                    placeholder="https://图片链接.png"
                                                    :value="g.source.url"
                                                    aria-label="图片链接"
                                                    @input="onGfxUrlInput(g, $event)"
                                                />
                                            </div>
                                        </template>
                                        <!-- 楼层数：这个图标自己的显隐 + 位移 -->
                                        <div class="seg-line">
                                            <span class="seg-line-label seg-line-label-wide">楼层数</span>
                                            <button
                                                type="button"
                                                class="seg-ico-toggle"
                                                :class="{ 'seg-ico-toggle-on': !g.fabHideFloor }"
                                                :title="g.fabHideFloor ? '已隐藏（点击显示）' : '显示中（点击隐藏）'"
                                                :aria-label="g.fabHideFloor ? '显示楼层数字' : '隐藏楼层数字'"
                                                @click="toggleGfxHideFloor(g)"
                                            ><i :class="g.fabHideFloor ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye'"></i></button>
                                            <input
                                                class="seg-line-num seg-fab-size-num"
                                                type="number"
                                                :min="FAB_FLOOR_OFF_MIN"
                                                :max="FAB_FLOOR_OFF_MAX"
                                                step="1"
                                                :value="g.fabFloorX"
                                                aria-label="楼层数横向偏移"
                                                @input="onGfxFloorInput(g, 'x', $event)"
                                            />
                                            <span class="seg-line-unit">px</span>
                                            <input
                                                class="seg-line-num seg-fab-size-num"
                                                type="number"
                                                :min="FAB_FLOOR_OFF_MIN"
                                                :max="FAB_FLOOR_OFF_MAX"
                                                step="1"
                                                :value="g.fabFloorY"
                                                aria-label="楼层数纵向偏移"
                                                @input="onGfxFloorInput(g, 'y', $event)"
                                            />
                                            <span class="seg-line-unit">px</span>
                                            <button
                                                type="button"
                                                class="seg-btn seg-btn-sm"
                                                title="位置复原到居中"
                                                aria-label="位置复原"
                                                @click="resetGfxFloorPos(g)"
                                            >复原</button>
                                        </div>
                                        <!-- 动画：这个图标自己的生成动画，5 选 1 -->
                                        <div class="seg-line">
                                            <span class="seg-line-label seg-line-label-wide">动画</span>
                                            <button
                                                type="button"
                                                class="seg-ico-toggle"
                                                :class="{ 'seg-ico-toggle-on': g.fabAnim === 'spin' }"
                                                title="变速旋转（原来的回弹式旋转）"
                                                aria-label="变速旋转"
                                                @click="setGfxAnim(g, 'spin')"
                                            ><i class="fa-solid fa-arrows-rotate"></i></button>
                                            <button
                                                type="button"
                                                class="seg-ico-toggle"
                                                :class="{ 'seg-ico-toggle-on': g.fabAnim === 'spin-fix' }"
                                                title="匀速旋转"
                                                aria-label="匀速旋转"
                                                @click="setGfxAnim(g, 'spin-fix')"
                                            ><i class="fa-solid fa-rotate"></i></button>
                                            <button
                                                type="button"
                                                class="seg-ico-toggle"
                                                :class="{ 'seg-ico-toggle-on': g.fabAnim === 'none' }"
                                                title="不旋转"
                                                aria-label="不旋转"
                                                @click="setGfxAnim(g, 'none')"
                                            ><i class="fa-solid fa-ban"></i></button>
                                            <button
                                                type="button"
                                                class="seg-ico-toggle"
                                                :class="{ 'seg-ico-toggle-on': g.fabAnim === 'pulse' }"
                                                title="弹性缩放（心跳）"
                                                aria-label="弹性缩放"
                                                @click="setGfxAnim(g, 'pulse')"
                                            ><i class="fa-solid fa-heart-pulse"></i></button>
                                            <button
                                                type="button"
                                                class="seg-ico-toggle"
                                                :class="{ 'seg-ico-toggle-on': g.fabAnim === 'breath' }"
                                                title="呼吸光（阴影缩放）"
                                                aria-label="呼吸光"
                                                @click="setGfxAnim(g, 'breath')"
                                            ><i class="fa-solid fa-fire"></i></button>
                                            <button
                                                type="button"
                                                class="seg-ico-toggle"
                                                :class="{ 'seg-ico-toggle-on': g.fabAnim === 'custom' }"
                                                title="自定义动画 CSS"
                                                aria-label="自定义动画 CSS"
                                                @click="setGfxAnim(g, 'custom')"
                                            ><i class="fa-solid fa-code"></i></button>
                                        </div>
                                        <!-- 自定义动画 CSS：可含 @keyframes；@keyframes 放顶层，其余声明作用到图标 -->
                                        <div v-if="g.fabAnim === 'custom'" class="seg-field seg-field-full">
                                            <span>自定义动画 CSS（可含 @keyframes，@keyframes 放顶层，其余声明作用到图标）</span>
                                            <textarea
                                                rows="4"
                                                class="seg-regex-input"
                                                :value="g.fabAnimCss"
                                                aria-label="自定义动画 CSS"
                                                placeholder="animation: my-spin 1s linear infinite;&#10;@keyframes my-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }"
                                                @input="onGfxAnimCssInput(g, $event)"
                                            ></textarea>
                                        </div>
                                    </div>
                                </div>
                            </div>
            </div>
        </div>
        <div v-else class="seg-folder-list">
            <div v-if="!settings.configList.length" class="seg-empty">还没有配置，点击「＋ 新增」建一条。</div>
            <div
                v-for="cfg in settings.configList"
                :key="cfg.id"
                class="seg-folder"
                :class="{ 'seg-folder-open': isOpen(cfg.id), 'seg-folder-off': !cfg.enabled }"
            >
                <div class="seg-folder-head">
                    <label
                        class="seg-switch seg-enable-switch"
                        :title="cfg.enabled ? '已启用（点击禁用）' : '已禁用（点击启用）'"
                    >
                        <input
                            type="checkbox"
                            :checked="cfg.enabled"
                            :aria-label="cfg.enabled ? '禁用配置' : '启用配置'"
                            data-seg-action="toggle-enabled"
                            :data-seg-id="cfg.id"
                            @change="toggleEnabled(cfg)"
                        />
                        <span class="seg-switch-track"><span class="seg-switch-knob"></span></span>
                    </label>
                    <button
                        type="button"
                        class="seg-folder-toggle"
                        :class="{ 'seg-folder-toggle-on': cfg.id === activeId, 'seg-folder-toggle-drag': renamingId !== cfg.id }"
                        :aria-expanded="isOpen(cfg.id)"
                        :title="isOpen(cfg.id) ? '收起' : '展开'"
                        data-seg-action="toggle"
                        :data-seg-id="cfg.id"
                        :data-seg-drag="renamingId !== cfg.id ? cfg.id : undefined"
                        @click="toggleFolder(cfg.id)"
                    >
                        <input
                            v-if="renamingId === cfg.id"
                            :ref="(el) => setRenameRef(cfg.id, el)"
                            class="seg-rename-input"
                            type="text"
                            v-model="renameDraft"
                            aria-label="配置名"
                            @click.stop
                            @keydown.enter.prevent="commitRename(cfg)"
                            @keydown.esc.prevent="cancelRename"
                            @blur="commitRename(cfg)"
                        />
                        <span v-else class="seg-folder-name">{{ cfg.name || '未命名' }}</span>
                    </button>
                    <button
                        v-if="renamingId !== cfg.id"
                        type="button"
                        class="seg-ico-btn seg-row-ico"
                        title="改名"
                        aria-label="改名"
                        data-seg-action="rename"
                        :data-seg-id="cfg.id"
                        @click="startRename(cfg)"
                    ><i class="fa-solid fa-pen"></i></button>
                    <button
                        type="button"
                        class="seg-ico-btn seg-row-ico"
                        title="删除配置"
                        aria-label="删除"
                        data-seg-action="remove"
                        :data-seg-id="cfg.id"
                        @click="askRemove(cfg)"
                    ><i class="fa-solid fa-trash-can"></i></button>
                    <button
                        type="button"
                        class="seg-ico-btn seg-row-ico"
                        title="导出配置"
                        aria-label="导出"
                        data-seg-action="export"
                        :data-seg-id="cfg.id"
                        @click="exportOne(cfg)"
                    ><i class="fa-solid fa-file-export"></i></button>
                </div>

                <div v-if="isOpen(cfg.id)" class="seg-folder-body">
                    <!-- 自动执行：从第2条角色回复起每 n 条触发一次 -->
                    <div class="seg-line">
                        <label class="seg-mini-check" title="从第2条角色回复开始，每 n 条角色回复自动生成一次；回复少于500字视为错误返回，不触发">
                            <span class="seg-switch">
                                <input
                                    type="checkbox"
                                    :checked="cfg.autoExecuteEvery > 0"
                                    aria-label="自动执行"
                                    @change="onAutoExecuteToggle(cfg, $event)"
                                />
                                <span class="seg-switch-track"><span class="seg-switch-knob"></span></span>
                            </span>
                            <span>自动执行</span>
                        </label>
                        <span class="seg-line-text">-</span>
                        <input
                            class="seg-line-num"
                            type="number"
                            min="1"
                            max="99"
                            step="1"
                            aria-label="自动执行间隔层数"
                            :disabled="cfg.autoExecuteEvery <= 0"
                            :value="cfg.autoExecuteEvery > 0 ? cfg.autoExecuteEvery : 1"
                            @change="onAutoExecuteIntervalInput(cfg, $event)"
                        />
                        <span class="seg-line-text">层触发一次</span>
                    </div>

                    <!-- 抗截断：dry-run 之后、发送之前插零宽空格 -->
                    <div class="seg-line seg-line-sub">
                        <label class="seg-mini-check" :title="ANTI_TRUNCATION_HINT">
                            <span class="seg-switch">
                                <input
                                    type="checkbox"
                                    :checked="cfg.antiTruncation"
                                    aria-label="抗截断"
                                    @change="onAntiTruncationToggle(cfg, $event)"
                                />
                                <span class="seg-switch-track"><span class="seg-switch-knob"></span></span>
                            </span>
                            <span>抗截断</span>
                        </label>
                    </div>
                    <!-- 屏幕所在楼层视为最新楼层：跟随酒馆时不读正文，无意义故隐藏 -->
                    <div v-if="cfg.readContextMode === 'fullClean'" class="seg-line seg-line-sub">
                        <label class="seg-mini-check" :title="CURRENT_FLOOR_HINT">
                            <span class="seg-switch">
                                <input type="checkbox" v-model="cfg.useCurrentFloorAsLast" @change="notifyChange" />
                                <span class="seg-switch-track"><span class="seg-switch-knob"></span></span>
                            </span>
                            <span>屏幕所在楼层视为最新楼层</span>
                        </label>
                    </div>

                    <!-- API：跟随主 API / 用副 API 直连 -->
                    <div class="seg-line">
                        <span class="seg-line-label">API</span>
                        <TipButton :text="API_HINT" label="API 说明" :visible="showTips" />
                        <select class="seg-line-select seg-line-select-wide" :value="cfg.apiMode" aria-label="API 模式" @change="onApiModeChange(cfg, $event)">
                            <option value="follow">跟随酒馆</option>
                            <option value="custom">副API</option>
                        </select>
                        <select
                            v-if="cfg.apiMode === 'custom'"
                            class="seg-line-select seg-line-grow"
                            :class="{ 'seg-line-alert': customApiAlert(cfg) }"
                            :value="cfg.customApiId"
                            aria-label="副API"
                            @change="onCustomApiChange(cfg, $event)"
                        >
                            <option value="">（未选副API）</option>
                            <option v-for="api in customApiListOf(cfg.customApiId)" :key="api.id" :value="api.id">
                                {{ api.alive ? (api.name || api.url || api.id) : `已删除：${api.name || api.id}` }}
                            </option>
                        </select>
                        <!-- 跟随主 API 时留空位但不显示「-」，避免右侧控件被挤过来 -->
                        <span v-else class="seg-line-slot seg-line-slot-empty" aria-hidden="true"></span>
                    </div>

                    <!-- 预设 -->
                    <div class="seg-line">
                        <span class="seg-line-label">预设</span>
                        <TipButton :text="PRESET_HINT" label="预设说明" :visible="showTips" />
                        <select class="seg-line-select seg-line-select-wide" :value="cfg.presetMode" aria-label="预设模式" @change="onPresetModeChange(cfg, $event)">
                            <option value="follow">跟随酒馆</option>
                            <option value="specific">指定预设</option>
                        </select>
                        <select
                            v-if="cfg.presetMode === 'specific'"
                            class="seg-line-select seg-line-grow"
                            :class="{ 'seg-line-alert': !cfg.presetName.trim() }"
                            :value="cfg.presetName"
                            aria-label="预设"
                            @change="onPresetChange(cfg, $event)"
                        >
                            <option value="">（未选预设）</option>
                            <option v-for="name in presetNames" :key="name" :value="name">{{ name }}</option>
                        </select>
                        <span v-else class="seg-line-slot seg-line-slot-empty" aria-hidden="true"></span>
                    </div>
                    <!-- 世界书 -->
                    <div class="seg-wb-block">
                        <div class="seg-wb-block-head">
                            <button
                                type="button"
                                class="seg-wb-block-toggle"
                                :aria-expanded="isWbBlockOpen(cfg.id)"
                                @click="toggleWbBlock(cfg.id)"
                            >
                                <span class="seg-line-label">世界书</span>
                                <span class="seg-wb-active-tags">
                                    <span v-for="t in wbActiveTags(cfg)" :key="t.key" class="seg-wb-tag" :class="'seg-wb-tag-' + t.kind">{{ t.name }}</span>
                                    <span v-if="wbActiveTags(cfg).length === 0" class="seg-wb-tag seg-wb-tag-plain">（无）</span>
                                </span>
                            </button>
                            <TipButton :text="WORLDBOOK_HINT" label="世界书说明" :visible="showTips" />
                        </div>
                        <div v-if="isWbBlockOpen(cfg.id)" class="seg-wb-block-body">
                            <div class="seg-line seg-line-sub">
                                <label class="seg-mini-check" title="读取当前角色卡连接的世界书（主要+附加）">
                                    <span class="seg-switch">
                                        <input type="checkbox" v-model="cfg.includeCharacterWorldInfo" @change="notifyChange" />
                                        <span class="seg-switch-track"><span class="seg-switch-knob"></span></span>
                                    </span>
                                    <span>读取角色卡世界书</span>
                                </label>
                                <label class="seg-mini-check" title="读取酒馆全局勾选的世界书">
                                    <span class="seg-switch">
                                        <input type="checkbox" v-model="cfg.includeExternalWorldInfo" @change="notifyChange" />
                                        <span class="seg-switch-track"><span class="seg-switch-knob"></span></span>
                                    </span>
                                    <span>读取外挂世界书</span>
                                </label>
                            </div>
                            <div class="seg-wb-extra-list">
                                <div v-for="ref in cfg.worldbooks" :key="'wb-' + ref.name" class="seg-wb-extra">
                                    <div class="seg-wb-extra-head">
                                        <button
                                            v-if="ref.pickMode === 'fixed'"
                                            type="button"
                                            class="seg-wb-extra-toggle"
                                            :aria-expanded="isWbOpen(cfg, ref.name)"
                                            @click="toggleWbOpen(cfg, ref.name)"
                                        >
                                            <span class="seg-wb-extra-name">{{ ref.name }}</span>
                                        </button>
                                        <span v-else class="seg-wb-extra-name seg-wb-extra-name-static">{{ ref.name }}</span>
                                        <select
                                            class="seg-line-select seg-line-select-wide"
                                            :value="ref.pickMode"
                                            aria-label="读取方式"
                                            @change="onWorldbookPickModeChange(cfg, ref.name, $event)"
                                        >
                                            <option value="random">随机条目</option>
                                            <option value="fixed">固定条目</option>
                                            <option value="tavern">跟随酒馆</option>
                                        </select>
                                        <button
                                            type="button"
                                            class="seg-icon-btn seg-wb-remove"
                                            title="移除这本书"
                                            aria-label="移除"
                                            @click="removeWorldbook(cfg, ref.name)"
                                        >
                                            <i class="fa-solid fa-xmark"></i>
                                        </button>
                                    </div>
                                    <div v-if="ref.pickMode === 'fixed' && isWbOpen(cfg, ref.name)" class="seg-wb-extra-body">
                                        <div v-if="isEntriesLoading(cfg.id, ref.name)" class="seg-wb-hint">条目读取中…</div>
                                        <div v-else-if="entriesOf(cfg, ref.name).length === 0" class="seg-wb-hint">*这本书里没有可用条目</div>
                                        <div v-else class="seg-entry-list">
                                            <label
                                                v-for="entry in entriesOf(cfg, ref.name)"
                                                :key="entry.uid"
                                                class="seg-entry-row"
                                                :class="{ 'seg-entry-row-on': ref.entryUids.includes(entry.uid) }"
                                            >
                                                <span class="seg-switch">
                                                    <input type="checkbox" :checked="ref.entryUids.includes(entry.uid)" @change="toggleEntry(cfg, ref.name, entry.uid)" />
                                                    <span class="seg-switch-track"><span class="seg-switch-knob"></span></span>
                                                </span>
                                                <span class="seg-entry-name">{{ entry.comment || ('uid:' + entry.uid) }}</span>
                                            </label>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <div class="seg-line seg-line-sub">
                                <select
                                    class="seg-line-select seg-line-grow"
                                    :value="addBookPick[cfg.id] || ''"
                                    aria-label="添加世界书"
                                    @change="onAddBookSelect(cfg, $event)"
                                >
                                    <option value="">+ 添加世界书</option>
                                    <option v-for="name in addableWorldbooks(cfg)" :key="name" :value="name">{{ name }}</option>
                                </select>
                            </div>
                        </div>
                    </div>
                    <!-- 正文读取 -->
                    <div class="seg-line">
                        <span class="seg-line-label">正文读取</span>
                        <TipButton :text="READ_HINT" label="正文读取说明" :visible="showTips" />
                        <select
                            class="seg-line-select seg-line-select-wide"
                            :value="cfg.readContextMode"
                            aria-label="正文读取"
                            @change="onReadModeChange(cfg, $event)"
                        >
                            <option value="tavernDefault">跟随酒馆</option>
                            <option value="fullClean">自定义</option>
                        </select>
                        <template v-if="cfg.readContextMode === 'fullClean'">
                            <input
                                class="seg-line-num"
                                type="number"
                                min="1"
                                step="1"
                                aria-label="读取楼层数"
                                v-model.number="cfg.readContextFloors"
                                @change="normalizeFloors(cfg)"
                            />
                            <span class="seg-line-text">层</span>
                        </template>
                        <span v-else class="seg-line-slot seg-line-slot-empty" aria-hidden="true"></span>
                    </div>

                    <!-- 预制回复 -->
                    <div class="seg-field seg-field-full">
                        <span class="seg-field-title">预制回复</span>
                        <span class="seg-field-cap" v-pre>可用宏：{{content}}=世界书随机/固定条目</span>
                        <textarea rows="5" v-model="cfg.prefabReply" @input="notifyChange"></textarea>
                    </div>

                    <!-- 插入位置 -->
                    <div class="seg-line">
                        <span class="seg-line-label">插入位置</span>
                        <select
                            class="seg-line-select seg-line-grow"
                            :value="cfg.insertMode"
                            aria-label="插入位置"
                            @change="onInsertModeChange(cfg, $event)"
                        >
                            <option value="appendLast">最新回复尾部</option>
                            <option value="replaceInFloor">某层正文特定位置</option>
                            <option value="chatKv">提取变量存聊天 KV</option>
                        </select>
                        <span
                            v-if="cfg.insertMode === 'replaceInFloor'"
                            class="seg-line-slot"
                            title="回插目标层：勾了「当前楼层为最后一层」写当前楼层，否则写最新角色楼层"
                        >x</span>
                        <input
                            v-else-if="cfg.insertMode === 'chatKv'"
                            class="seg-line-input seg-line-grow"
                            type="text"
                            aria-label="KV 键名"
                            placeholder="KV 键名"
                            v-model="cfg.kvKey"
                            @input="notifyChange"
                        />
                        <span v-else class="seg-line-slot">-</span>
                    </div>
                    <!-- 发送正文清洗：显隐跟随正文读取（自定义清洗才显示）；清洗先于回插执行 -->
                    <div v-if="cfg.readContextMode === 'fullClean'" class="seg-foldblock">
                        <button
                            type="button"
                            class="seg-foldblock-head"
                            :aria-expanded="isSubOpen(cfg.id, 'chat')"
                            data-seg-action="sub-toggle"
                            :data-seg-id="`${cfg.id}|chat`"
                            @click="toggleSub(cfg.id, 'chat')"
                        >
                            <span>发送正文清洗</span>
                        </button>
                        <div v-if="isSubOpen(cfg.id, 'chat')" class="seg-foldblock-body">
                            <p v-if="showTips" class="seg-hint">{{ CHAT_CLEAN_HINT }}</p>
                            <label class="seg-field seg-field-full">
                                <span>保留（每行一条正则，有捕获组只取第一组）</span>
                                <textarea
                                    rows="3"
                                    class="seg-regex-input"
                                    v-model="draftsOf(cfg).chatKeep"
                                    @input="commitDrafts(cfg)"
                                ></textarea>
                            </label>
                            <label class="seg-field seg-field-full">
                                <span>剔除（每行一条正则）</span>
                                <textarea
                                    rows="3"
                                    class="seg-regex-input"
                                    v-model="draftsOf(cfg).chatRemove"
                                    @input="commitDrafts(cfg)"
                                ></textarea>
                            </label>
                            <button type="button" class="seg-btn seg-btn-sm" @click="runCleanTest(cfg)">测试最新一层清洗结果</button>
                            <details v-if="cleanTestOf(cfg)" class="seg-details seg-clean-test">
                                <summary>
                                    <span class="seg-result-head">
                                        <span>{{ cleanSummaryOf(cfg) }}</span>
                                        <CopyButton @copy="copyText(cleanTestOf(cfg)?.text || '（清洗后为空）')" />
                                    </span>
                                </summary>
                                <pre class="seg-pre">{{ cleanTestOf(cfg)?.text || '（清洗后为空）' }}</pre>
                            </details>
                            <div v-else-if="cleanTestRanOf(cfg)" class="seg-wb-hint">没找到可用的角色楼层。</div>
                        </div>
                    </div>
                    <!-- 返回正文清洗：所有插入位置都显示；清洗先于回插执行 -->
                    <div class="seg-foldblock">
                        <button
                            type="button"
                            class="seg-foldblock-head"
                            :aria-expanded="isSubOpen(cfg.id, 'response')"
                            data-seg-action="sub-toggle"
                            :data-seg-id="`${cfg.id}|response`"
                            @click="toggleSub(cfg.id, 'response')"
                        >
                            <span>返回正文清洗</span>
                        </button>
                        <div v-if="isSubOpen(cfg.id, 'response')" class="seg-foldblock-body">
                            <label class="seg-field seg-field-full">
                                <span>保留（每行一条正则，只取第一组）</span>
                                <textarea
                                    rows="3"
                                    class="seg-regex-input"
                                    v-model="draftsOf(cfg).responseKeep"
                                    @input="commitResponseDrafts(cfg)"
                                ></textarea>
                            </label>
                            <label class="seg-field seg-field-full">
                                <span>剔除（每行一条正则）</span>
                                <textarea
                                    rows="3"
                                    class="seg-regex-input"
                                    v-model="draftsOf(cfg).responseRemove"
                                    @input="commitResponseDrafts(cfg)"
                                ></textarea>
                            </label>
                            <button type="button" class="seg-btn seg-btn-sm" @click="runResponseCleanTest(cfg)">测试上次返回清洗结果</button>
                            <details v-if="responseCleanTestOf(cfg)" class="seg-details seg-clean-test">
                                <summary>
                                    <span class="seg-result-head">
                                        <span>{{ responseCleanSummaryOf(cfg) }}</span>
                                        <CopyButton @copy="copyText(responseCleanTestOf(cfg)?.text || '（清洗后为空）')" />
                                    </span>
                                </summary>
                                <pre class="seg-pre">{{ responseCleanTestOf(cfg)?.text || '（清洗后为空）' }}</pre>
                            </details>
                            <div v-else-if="responseCleanTestRanOf(cfg) && !lastRunOf(cfg)?.response" class="seg-wb-hint">
                                还没有返回内容记录，先生成一次再来测试。
                            </div>
                        </div>
                    </div>

                    <!-- 正文挂载点提取与格式化输出：只在「某层正文特定位置」档显示 -->
                    <div v-if="cfg.insertMode === 'replaceInFloor'" class="seg-foldblock">
                        <button
                            type="button"
                            class="seg-foldblock-head"
                            :aria-expanded="isSubOpen(cfg.id, 'inject')"
                            data-seg-action="sub-toggle"
                            :data-seg-id="`${cfg.id}|inject`"
                            @click="toggleSub(cfg.id, 'inject')"
                        >
                            <span>正文挂载点提取与格式化输出</span>
                        </button>
                        <div v-if="isSubOpen(cfg.id, 'inject')" class="seg-foldblock-body">
                            <p v-if="showTips" class="seg-hint">{{ INJECT_HINT }}</p>
                            <label class="seg-field seg-field-full">
                                <span>总标签提取正则</span>
                                <textarea
                                    rows="2"
                                    class="seg-regex-input"
                                    v-model="draftsOf(cfg).blockKeep"
                                    @input="commitBlockDrafts(cfg)"
                                ></textarea>
                            </label>
                            <label class="seg-field seg-field-full">
                                <span>锚点提取正则</span>
                                <input
                                    class="seg-line-input seg-line-grow"
                                    type="text"
                                    v-model="cfg.mountRegex"
                                    @input="notifyChange"
                                />
                            </label>
                            <label class="seg-field seg-field-full">
                                <span>输出查找正则（类酒馆正则，留空＝原样输出）</span>
                                <input
                                    class="seg-line-input seg-line-grow"
                                    type="text"
                                    v-model="cfg.blockFind"
                                    @input="notifyChange"
                                />
                            </label>
                            <label class="seg-field seg-field-full">
                                <span>输出替换（类酒馆正则，留空＝原样输出；可换行）</span>
                                <textarea
                                    rows="2"
                                    class="seg-regex-input"
                                    v-model="cfg.blockReplace"
                                    @input="notifyChange"
                                ></textarea>
                            </label>
                            <button type="button" class="seg-btn seg-btn-sm" @click="runInjectTest(cfg)">用上次返回预演回插</button>
                            <details v-if="injectTestOf(cfg)" class="seg-details seg-clean-test">
                                <summary>
                                    <span class="seg-result-head">
                                        <span>预演结果</span>
                                        <CopyButton @copy="copyText(injectTestOf(cfg))" />
                                    </span>
                                </summary>
                                <pre class="seg-pre">{{ injectTestOf(cfg) }}</pre>
                            </details>
                            <div v-else-if="injectTestRanOf(cfg)" class="seg-wb-hint">
                                没预演出结果：先跑一条生成，再看这里的提示。
                            </div>
                        </div>
                    </div>

                    <details v-if="lastRunOf(cfg)" class="seg-details">
                        <summary>上一次发送(预设: {{ lastRunOf(cfg)?.preset }}｜API: {{ lastRunOf(cfg)?.connection }})</summary>
                        <div class="seg-section-label">user消息</div>
                        <pre class="seg-pre">{{ lastRunOf(cfg)?.prefabReply }}</pre>
                        <div v-if="lastRunOf(cfg)?.fullPrompt">
                            <div class="seg-section-label">完整提示词({{ lastRunOf(cfg)?.messageCount }} 条消息)</div>
                            <pre class="seg-pre">{{ lastRunOf(cfg)?.fullPrompt }}</pre>
                        </div>
                    </details>
                    <details v-if="lastRunOf(cfg)" class="seg-details">
                        <summary>上一次返回（原始全文）</summary>
                        <pre class="seg-pre">{{ lastRunOf(cfg)?.response }}</pre>
                    </details>

                </div>
            </div>
            <div class="seg-list-actions">
                <button
                    type="button"
                    class="seg-btn seg-btn-sm"
                    title="新增配置"
                    @click="addItem"
                ><i class="fa-solid fa-plus"></i> 新增</button>
                <button
                    type="button"
                    class="seg-btn seg-btn-sm"
                    title="导入配置（支持单条/整组，同名跳过）"
                    @click="pickImportFile"
                ><i class="fa-solid fa-file-import"></i> 导入</button>
                <button
                    type="button"
                    class="seg-btn seg-btn-sm"
                    title="导出全部配置"
                    @click="exportAll"
                ><i class="fa-solid fa-file-export"></i> 导出</button>
                <input
                    ref="importInput"
                    class="seg-io-file"
                    type="file"
                    accept="application/json,.json"
                    @change="onImportFile"
                />
            </div>
        </div>
        <div class="seg-foot">ExtraRoll v{{ PLUGIN_VERSION }}</div>
    </div>
    </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import {
    createConfig,
    createCustomApi,
    createCustomGraphic,
    DEFAULT_CONCURRENCY,
    FAB_FLOOR_OFF_MAX,
    FAB_FLOOR_OFF_MIN,
    FAB_SIZE_MAX,
    FAB_SIZE_MIN,
    type AppearanceSettings,
    type CustomApiProfile,
    type CustomGraphic,
    type FabAnimStyle,
    type GenerateConfig,
    type SegSettings,
} from '../config';
import { PLUGIN_VERSION } from '../version';
import TipButton from './TipButton.vue';
import CopyButton from './CopyButton.vue';
import PaletteEditor from './PaletteEditor.vue';
import type { PaletteState } from '../core/palette-store';

import { useFolderState, useRowMenus } from './use-folder-state';
import { useTipBubble } from './use-tip-bubble';
import { useDrafts, useConfigSetters } from './use-drafts';
import { useTestResults } from './use-test-results';
import { useImportExport } from './use-import-export';
import { useWorldbooksData } from './use-worldbooks';
import { listCustomApiModels } from '../core/api-client';
import { clearAllRuns, getLastRun, listAllRuns, setCacheEnabled } from '../core/last-run-store';
import {
    cancel,
    cancelAll,
    cancelQueued,
    clearFinished,
    FOLLOW_BUCKET,
    type QueueTask,
} from '../core/task-queue';

const props = defineProps<{
    settings: SegSettings;
    activeId: string;
    view: string;
    /** 队列快照（由 App.vue 从 task-queue 推送）。 */
    queueTasks?: QueueTask[];
    /** 配色组列表与当前选中项（存全局 KV）。 */
    paletteState?: PaletteState;
}>();
const emit = defineEmits<{
    (e: 'activate', id: string): void;
    (e: 'view', view: string): void;
    (e: 'change'): void;
    (e: 'generate', id: string): void;
    /** 改了某连接桶的并发上限。 */
    (e: 'queue-concurrency', payload: { key: string; value: number }): void;
    /** 配色组列表 / 选中项变了，交给 App.vue 写全局 KV。 */
    (e: 'palettes-change', next: PaletteState): void;
    /** 关闭大设置页。 */
    (e: 'close'): void;
}>();

function notifyChange(): void {
    emit('change');
    window.dispatchEvent(new CustomEvent('seg:config-changed'));
}

/** 切换这条配置的启用/禁用（禁用后不出现在用弹层、不参与自动执行）。 */
function toggleEnabled(cfg: GenerateConfig): void {
    cfg.enabled = !cfg.enabled;
    notifyChange();
}

// ─────────────────── 自动执行 ───────────────────

/** 勾选/取消自动执行：勾上默认每 2 层一次，取消归 0。 */
function onAutoExecuteToggle(cfg: GenerateConfig, event: Event): void {
    const checked = (event.target as HTMLInputElement | null)?.checked === true;
    if (checked) {
        cfg.autoExecuteEvery = cfg.autoExecuteEvery > 0 ? cfg.autoExecuteEvery : 2;
    } else {
        cfg.autoExecuteEvery = 0;
    }
    notifyChange();
}

/** 间隔层数只允许 1~99 的整数；输入非法时纠正回 1。 */
function onAutoExecuteIntervalInput(cfg: GenerateConfig, event: Event): void {
    const target = event.target as HTMLInputElement | null;
    const n = Math.floor(Number(target?.value));
    cfg.autoExecuteEvery = Number.isFinite(n) ? Math.min(99, Math.max(1, n)) : 1;
    if (target) {
        target.value = String(cfg.autoExecuteEvery);
    }
    notifyChange();
}

// ─────────────────── 组合式逻辑 ───────────────────

const { openIds, showTips, isOpen, isSubOpen, toggleSub, persistOpen, dropConfigState, toggleTips } =
    useFolderState();

const { onPanelClick } = useTipBubble();

const {
    draftsOf,
    dropDrafts,
    commitDrafts,
    commitResponseDrafts,
    commitBlockDrafts,
    normalizeFloors,
} = useDrafts(notifyChange);

const {
    worldbooks,
    externalWorldbooks,
    characterWorldbooks,
    presetNames,
    contractIssue,
    customApiListOf,
    customApiAlert,
    entriesOf,
    isEntriesLoading,
    loadEntries,
    loadAllEntries,
    dropEntries,
    loadHostData,
} = useWorldbooksData(() => props.settings.customApis);

const { importInput, exportOne, exportAll, pickImportFile, ingestFile, copyText } = useImportExport(
    () => props.settings.configList,
);

// ─────────────────── 运行历史页 ───────────────────

/** localStorage 里每种记录带配置名后的展示条目（key 保证同一配置的多条记录不互相顶掉）。 */
type HistoryItem = ReturnType<typeof listAllRuns>[number] & {
    configName: string;
    key: string;
};

/** 读记录（缓存开 = localStorage，缓存关 = 插件内存）并补上配置名。 */
function readHistory(): HistoryItem[] {
    const nameById = new Map(props.settings.configList.map((cfg) => [cfg.id, cfg.name || '未命名']));
    return listAllRuns().map((run, index) => {
        const name = nameById.get(run.configId);
        // 旧版本记录只存了 api / prompt，这里兜底映射成新字段，避免历史里一片空白。
        const legacy = run as unknown as { api?: string; prompt?: string };
        const prefabReply = run.prefabReply || legacy.prompt || '';
        const fullPrompt = run.fullPrompt || '';
        return {
            ...run,
            preset: run.preset || '',
            connection: run.connection || legacy.api || '',
            prefabReply,
            fullPrompt,
            configName: name ?? `已删除的配置 (${run.configId.slice(0, 10)})`,
            key: `${run.at}-${index}-${run.configId}`,
        };
    });
}

const historyRuns = ref<HistoryItem[]>([]);

function refreshHistory(): void {
    historyRuns.value = readHistory();
}

/**
 * 某条配置「上一次运行」的记录。
 *
 * 缓存开 → 直接读 localStorage；缓存关 → localStorage 里不会有新记录，
 * 改读历史页手里的内存记录，让返回清洗测试 / 回插预演在本次会话内照常可用。
 *
 * 注意：这里会在模板渲染期间被调用，**只能读、不能写响应式状态**——写 ref 会触发重渲染，
 * 再读再写就是死循环。historyRuns 已在切页 / 改开关时刷过，读取不会过期。
 */
function lastRunForTests(cfg: GenerateConfig): HistoryItem | null {
    if (props.settings.cacheHistory) {
        return getLastRun(cfg.id);
    }
    return historyRuns.value.find((run) => run.configId === cfg.id) ?? null;
}

// 测试结果依赖要在「读历史」与 lastRunForTests 都就绪后再建（工厂函数内是延迟调用，这里传引用）。
const testResults = useTestResults({
    commitDrafts,
    commitResponseDrafts,
    commitBlockDrafts,
    lastRunOf: lastRunForTests,
});
const {
    cleanTestOf,
    cleanTestRanOf,
    cleanSummaryOf,
    responseCleanTestOf,
    responseCleanTestRanOf,
    responseCleanSummaryOf,
    injectTestOf,
    injectTestRanOf,
    clearTestResults,
    runInjectTest,
    runCleanTest,
    runResponseCleanTest,
} = testResults;

/** 详情页两条「上一次…」折叠块用；缓存关时取内存记录。 */
function lastRunOf(cfg: GenerateConfig): HistoryItem | null {
    return lastRunForTests(cfg);
}

/** 复制一条记录的完整内容。 */
function copyRun(run: HistoryItem): void {
    const parts = [
        `【配置】${run.configName}`,
        `【预设】${run.preset || '（空）'}`,
        `【API】${run.connection || '（空）'}`,
        `【user发送消息】\n${run.prefabReply}`,
    ];
    if (run.fullPrompt) {
        parts.push(`【完整提示词(${run.messageCount} 条消息)】\n${run.fullPrompt}`);
    }
    parts.push(`【AI返回(原始全文)】\n${run.response}`);
    void copyText(parts.join('\n\n'));
}

/** 清空全部运行记录，需确认（不可恢复）。 */
function askClearHistory(): void {
    if (!historyRuns.value.length) {
        return;
    }
    if (!window.confirm('确定删除全部运行记录吗？删除后无法恢复。')) {
        return;
    }
    clearAllRuns();
    refreshHistory();
    window.toastr?.success?.('已删除运行记录缓存');
}

/** 详细设置页「缓存运行历史」开关：关掉立刻清掉已落盘记录，并同步给记录模块。 */
function onCacheHistoryToggle(event: Event): void {
    const enabled = (event.target as HTMLInputElement | null)?.checked === true;
    props.settings.cacheHistory = enabled;
    setCacheEnabled(enabled);
    refreshHistory();
    notifyChange();
}

// 切到运行日志页时重新读一次（生成可能刚写入新记录）。
// 打开时若初始 view 就是 log/detail（上次停留被记住），watch 无变化不触发，故 immediate 立即拉一次。
watch(
    () => props.view,
    (v) => {
        if (v === 'log') {
            refreshHistory();
        } else if (v === 'detail') {
            // 详情页里有「上一次返回」类测试，缓存关掉时靠历史页的内存记录兜底。
            refreshHistory();
        }
    },
    { immediate: true },
);

const {
    onApiModeChange,
    onCustomApiChange,
    onPresetModeChange,
    onPresetChange,
    onReadModeChange,
    onAntiTruncationToggle,
    onInsertModeChange,
    addWorldbook,
    removeWorldbook,
    onWorldbookPickModeChange,
    toggleEntry,
} = useConfigSetters(notifyChange, (cfg) => {
    // 换书 / 增删书后结果不能留，清掉这条配置的测试 / 预演缓存。
    clearTestResults(cfg.id);
    void loadAllEntries(cfg);
});

// ─────────────────── 额外世界书折叠状态（内存，按 configId|name） ───────────────────

const wbOpenMap = reactive<Record<string, boolean>>({});

function wbKey(cfg: GenerateConfig, name: string): string {
    return `${cfg.id}|${name}`;
}

function isWbOpen(cfg: GenerateConfig, name: string): boolean {
    return wbOpenMap[wbKey(cfg, name)] === true;
}

function toggleWbOpen(cfg: GenerateConfig, name: string): void {
    const key = wbKey(cfg, name);
    wbOpenMap[key] = !wbOpenMap[key];
}

// ─────────────────── 世界书整块收起状态（localStorage：seg.wbBlockOpen） ───────────────────

const WB_BLOCK_KEY = 'seg.wbBlockOpen';

function readWbBlockOpen(): string[] {
    try {
        const raw = window.localStorage.getItem(WB_BLOCK_KEY);
        const list: unknown = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
    } catch {
        return [];
    }
}

const wbBlockOpenIds = ref<string[]>(readWbBlockOpen());

function isWbBlockOpen(id: string): boolean {
    return wbBlockOpenIds.value.includes(id);
}

function toggleWbBlock(id: string): void {
    wbBlockOpenIds.value = wbBlockOpenIds.value.includes(id)
        ? wbBlockOpenIds.value.filter((x) => x !== id)
        : [...wbBlockOpenIds.value, id];
    try {
        window.localStorage.setItem(WB_BLOCK_KEY, JSON.stringify(wbBlockOpenIds.value));
    } catch {
        /* 存储不可用只影响记忆，不影响功能 */
    }
}

type WbTagKind = 'plain' | 'tavern' | 'random' | 'fixed';
interface WbActiveTag { key: string; name: string; kind: WbTagKind; }

/** 世界书标题后展示的「已激活世界书」标签：角色卡/外挂 + 跟随酒馆 都是蓝底；随机绿；固定黄。 */
function wbActiveTags(cfg: GenerateConfig): WbActiveTag[] {
    const out: WbActiveTag[] = [];
    if (cfg.includeCharacterWorldInfo) {
        for (const name of characterWorldbooks.value) {
            out.push({ key: `char-${name}`, name, kind: 'tavern' });
        }
    }
    if (cfg.includeExternalWorldInfo) {
        for (const name of externalWorldbooks.value) {
            out.push({ key: `ext-${name}`, name, kind: 'tavern' });
        }
    }
    for (const ref of (cfg.worldbooks ?? [])) {
        if (!ref.name) {
            continue;
        }
        const kind: WbTagKind = ref.pickMode === 'tavern' ? 'tavern' : ref.pickMode === 'fixed' ? 'fixed' : 'random';
        out.push({ key: `wb-${ref.name}`, name: ref.name, kind });
    }
    return out;
}

/** 尚未添加过的世界书候选（添加下拉用）。 */
function addableWorldbooks(cfg: GenerateConfig): string[] {
    const used = new Set((cfg.worldbooks ?? []).map((r) => r.name));
    return worldbooks.value.filter((name) => !used.has(name));
}

const addBookPick = reactive<Record<string, string>>({});

/** 选中某本书后立即加进额外世界书列表。 */
function onAddBookSelect(cfg: GenerateConfig, event: Event): void {
    const name = selectValueOf(event);
    if (!name) {
        return;
    }
    addWorldbook(cfg, name);
    addBookPick[cfg.id] = '';
    void loadEntries(cfg, name);
}

function selectValueOf(event: Event): string {
    return String((event.target as HTMLSelectElement | null)?.value ?? '');
}

// ─────────────────── 说明文案 ───────────────────

/** 自定义读正文清洗块的提示。 */
const CHAT_CLEAN_HINT = '正文读取选「自定义清洗」时生效：以「最后一层」为锚往前只取指定层数（user / assistant 都算一层，最后一层总能对齐到角色楼层），逐层按下面规则清洗保存原文，再按原顺序替换回提示词；比这更老的层直接抛弃。user 层会原样留在它本来的位置，不会混成 assistant 也不会多出一条。';
/** 块式回插提示（字面标签用 &lt; 转义写在模板里）。 */
const INJECT_HINT = '先从每个块里按「锚点提取正则」取第一组当作锚点句子（模型引用的正文原句）；再按「输出查找/替换」转写块：匹配到就整个块只输出替换结果（其余标签全丢弃），没匹配到就原样保留。最后拿锚点句去目标楼层正文里定位，把转写后的内容插到该句所在段落的段尾（锚点句保留）；定位不到的块按顺序追加到正文末尾。';
/** 「当前楼层为最后一层」提示（只在自定义清洗下出现）。 */
const CURRENT_FLOOR_HINT = '发给AI的最后一层跟随当前屏幕停留位置变化，可见上方FLOOR No.层数。';
/** 说明提示文案（？ 悬停 / 长按显示，可在页头隐藏）。 */
const API_HINT = '跟随酒馆＝用酒馆当前连通的主 API；用副API＝从设置中的「副 API」里选中的那条，提示词仍由酒馆组装。';
const PRESET_HINT = '跟随酒馆＝用主聊天当前预设；指定预设＝用选中的那份原生预设，改了原生预设不用回来同步。';
const WORLDBOOK_HINT = '额外世界书用来给预制回复的 {{content}} 供词条；可加多本，每本各自随机/固定/跟随酒馆。不选就只靠酒馆已激活的世界书。';
const READ_HINT = '跟随酒馆＝正文按酒馆正则读取；自定义清洗＝只取最新 n 层并按「发送正文清洗」过滤原文。';
/** 「抗截断」提示：勾选后 dry-run 之后、发送之前，给历史楼层相邻中文字符之间插零宽空格。 */
const ANTI_TRUNCATION_HINT = '勾选后：聊天内容中的相邻中文字符之间都插零宽空格，英文、数字、标点不动。';

// ─────────────────── 打开面板时读一次宿主数据 ───────────────────

void loadHostData();

// ─────────────────── 当前配置 / 楼层 / 联动 ───────────────────

const current = computed<GenerateConfig | null>(
    () => props.settings.configList.find((cfg) => cfg.id === props.activeId) ?? null,
);

watch(
    () => current.value?.id,
    () => {
        void loadAllEntries(current.value);
    },
    { immediate: true },
);

watch(
    () => (current.value?.worldbooks ?? []).map((r) => r.name).join('|'),
    () => {
        void loadAllEntries(current.value);
    },
);


const { renamingId, renameDraft, beginRename, finishRename, cancelRename } =
    useRowMenus();

// ─────────────────── 页面切换（tab 互斥） ───────────────────

/** 顶栏 tab：直接切到对应视图（互斥，不再 toggle）。 */
function setView(next: string): void {
    emit('view', next);
}

// ─────────────────── 详情页 / 列表切换 ───────────────────

// ─────────────────── 外观（球尺寸 / 配色组 / 球图标） ───────────────────

/** 外观设置对象（直接读写 settings.appearance，改动后 notifyChange 落盘）。 */
const appearance = computed<AppearanceSettings>(() => props.settings.appearance);

/** 「模拟生成中」预览开关：只影响本地面板的动画演示。 */
const previewingFab = ref(false);

function togglePreviewFab(): void {
    previewingFab.value = !previewingFab.value;
    window.dispatchEvent(new CustomEvent('seg:preview-fab', { detail: previewingFab.value }));
}

function setFabIcon(icon: string): void {
    if (appearance.value.fabIcon === icon) {
        return;
    }
    appearance.value.fabIcon = icon;
    notifyChange();
}

/** 切换某个图标的楼层数显示/隐藏（隐藏只改显示，数值仍保留）。 */
function toggleGfxHideFloor(g: CustomGraphic): void {
    g.fabHideFloor = !g.fabHideFloor;
    notifyChange();
}

/** 某个图标的楼层数偏移输入（x 横向 / y 纵向），夹在可调范围内。 */
function onGfxFloorInput(g: CustomGraphic, axis: 'x' | 'y', e: Event): void {
    const n = Math.floor(Number((e.target as HTMLInputElement).value));
    if (!Number.isFinite(n)) {
        return;
    }
    const clamped = Math.min(FAB_FLOOR_OFF_MAX, Math.max(FAB_FLOOR_OFF_MIN, n));
    if (axis === 'x') {
        g.fabFloorX = clamped;
    } else {
        g.fabFloorY = clamped;
    }
    notifyChange();
}

/** 某个图标的楼层数位置复原到居中（0,0）。 */
function resetGfxFloorPos(g: CustomGraphic): void {
    if (g.fabFloorX === 0 && g.fabFloorY === 0) {
        return;
    }
    g.fabFloorX = 0;
    g.fabFloorY = 0;
    notifyChange();
}

/** 设置某个图标的生成动画样式。 */
function setGfxAnim(g: CustomGraphic, anim: FabAnimStyle): void {
    if (g.fabAnim === anim) {
        return;
    }
    g.fabAnim = anim;
    notifyChange();
}

// ─────────────────── 自定义图形（悬浮球） ───────────────────

/** 当前图标是不是这条图形。 */
function isActiveIcon(id: string): boolean {
    return appearance.value.fabIcon === id;
}

/** 自定义图形折叠块的展开状态（本地、不持久化，默认全收起）。 */
const gfxOpenIds = ref<string[]>([]);

function isGfxOpen(id: string): boolean {
    return gfxOpenIds.value.includes(id);
}

function toggleGfxFold(id: string): void {
    gfxOpenIds.value = isGfxOpen(id)
        ? gfxOpenIds.value.filter((item) => item !== id)
        : [...gfxOpenIds.value, id];
}

/** 新增一条自定义图形并直接展开、选为当前图标，方便马上填内容。 */
function addCustomGraphic(): void {
    const g = createCustomGraphic();
    props.settings.customGraphics.push(g);
    gfxOpenIds.value = [...gfxOpenIds.value, g.id];
    appearance.value.fabIcon = g.id;
    notifyChange();
}

/** 删除一条自定义图形；若它是当前图标则回落到列表首条。 */
function removeCustomGraphic(id: string): void {
    const idx = props.settings.customGraphics.findIndex((g) => g.id === id);
    if (idx < 0) {
        return;
    }
    if (!window.confirm('确定删除这个图标吗？')) {
        return;
    }
    props.settings.customGraphics.splice(idx, 1);
    gfxOpenIds.value = gfxOpenIds.value.filter((item) => item !== id);
    if (isActiveIcon(id)) {
        appearance.value.fabIcon = props.settings.customGraphics[0]?.id ?? '';
    }
    notifyChange();
}

/** 切换某条图形的来源类型（svg / image）。 */
function onGfxKindChange(g: CustomGraphic, e: Event): void {
    const kind = (e.target as HTMLSelectElement | null)?.value === 'image' ? 'image' : 'svg';
    if (kind === 'image') {
        g.source = { kind: 'image', url: '' };
    } else {
        g.source = { kind: 'svg', svg: '' };
    }
    notifyChange();
}

function onGfxSvgInput(g: CustomGraphic, e: Event): void {
    if (g.source.kind !== 'svg') {
        return;
    }
    g.source.svg = String((e.target as HTMLTextAreaElement | null)?.value ?? '');
    notifyChange();
}

function onGfxAnimCssInput(g: CustomGraphic, e: Event): void {
    g.fabAnimCss = String((e.target as HTMLTextAreaElement | null)?.value ?? '');
    notifyChange();
}

function onGfxUrlInput(g: CustomGraphic, e: Event): void {
    if (g.source.kind !== 'image') {
        return;
    }
    g.source.url = String((e.target as HTMLInputElement | null)?.value ?? '');
    notifyChange();
}

/** 图标行自定义图形按钮显示：有名字显示名字首字，空名显示序号。 */
function gfxButtonLabel(g: CustomGraphic, index: number): string {
    const name = (g.name ?? '').trim();
    if (name) {
        // Array.from 按字符拆，避免 emoji/复合字符被截半。
        return Array.from(name)[0] ?? name;
    }
    return String(index + 1);
}

function onGfxNameInput(g: CustomGraphic, e: Event): void {
    g.name = String((e.target as HTMLInputElement | null)?.value ?? '');
    notifyChange();
}

function onFabSizeInput(e: Event): void {
    const n = Math.floor(Number((e.target as HTMLInputElement).value));
    if (!Number.isFinite(n)) {
        return;
    }
    appearance.value.fabSize = Math.min(FAB_SIZE_MAX, Math.max(FAB_SIZE_MIN, n));
    notifyChange();
}

// ─────────────────── 生成队列（队列页） ───────────────────

const queueItems = computed<QueueTask[]>(() => {
    const list = props.queueTasks ?? [];
    // 未结束的排前面，结束的按时间倒序放后面，方便先看正在跑的。
    const active = list.filter((t) => t.status !== 'done' && t.status !== 'cancelled');
    const finished = list
        .filter((t) => t.status === 'done' || t.status === 'cancelled')
        .sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0));
    return [...active, ...finished];
});
const runningCount = computed(() => (props.queueTasks ?? []).filter((t) => t.status === 'running').length);
const queuedCount = computed(
    () => (props.queueTasks ?? []).filter((t) => t.status === 'queued' || t.status === 'assembling').length,
);
const activeCount = computed(() => runningCount.value + queuedCount.value);
const finishedCount = computed(
    () => (props.queueTasks ?? []).filter((t) => t.status === 'done' || t.status === 'cancelled').length,
);

const STATUS_LABEL: Record<string, string> = {
    assembling: '准备中',
    queued: '排队中',
    running: '生成中',
    done: '已完成',
    cancelled: '已取消',
};

function statusLabel(status: string): string {
    return STATUS_LABEL[status] ?? status;
}

/** 已耗时：未结束的算到现在，结束的算到 finishedAt。 */
function elapsedLabel(task: QueueTask): string {
    const end = task.finishedAt || Date.now();
    const ms = Math.max(0, end - task.createdAt);
    if (ms < 1000) {
        return '0s';
    }
    const sec = Math.floor(ms / 1000);
    if (sec < 60) {
        return `${sec}s`;
    }
    return `${Math.floor(sec / 60)}m${sec % 60}s`;
}

function onCancelOne(id: string): void {
    cancel(id);
}

function onCancelQueued(): void {
    cancelQueued();
}

function onCancelAll(): void {
    // 只有一个入口，队列里派发时就已把 abort 发出去，顺手多点一次也不会重复弹窗。
    cancelAll();
}

function onClearFinished(): void {
    clearFinished();
}

// ─────────────────── API 并发设置（详细页） ───────────────────

interface ConcurrencyRow {
    key: string;
    label: string;
}

/** 可设置并发的桶：所有副 API + 「酒馆主API」一项。 */
const concurrencyRows = computed<ConcurrencyRow[]>(() => {
    const rows: ConcurrencyRow[] = [{ key: FOLLOW_BUCKET, label: '酒馆主API' }];
    for (const api of props.settings.customApis) {
        rows.push({ key: `custom:${api.id}`, label: api.name || api.url || api.id });
    }
    return rows;
});

function concurrencyOf(key: string): number {
    const value = props.settings.connectionConcurrency?.[key];
    return Number.isFinite(Number(value)) && Number(value) >= 1 ? Number(value) : DEFAULT_CONCURRENCY;
}

function onConcurrencyInput(key: string, event: Event): void {
    const target = event.target as HTMLInputElement | null;
    const value = Math.max(1, Math.floor(Number(target?.value) || 1));
    if (target) {
        target.value = String(value);
    }
    emit('queue-concurrency', { key, value });
}

function toggleFolder(id: string): void {
    openIds.value = isOpen(id) ? openIds.value.filter((item) => item !== id) : [...openIds.value, id];
    persistOpen();
    emit('activate', id);
    // emit('activate') 后父组件的 activeId 不会同步生效，这里按 id 直接取那条配置。
    void loadEntries(props.settings.configList.find((cfg) => cfg.id === id) ?? null);
}

// ─────────────────── 条头：改名 / 更多菜单 ───────────────────

const renameInput = ref<HTMLInputElement | null>(null);

/** v-for 里的同名 ref 会收集成数组，这里只接住正在改名那条的输入框。 */
function setRenameRef(id: string, el: unknown): void {
    if (id === renamingId.value) {
        renameInput.value = (el as HTMLInputElement | null) ?? null;
    }
}

function startRename(cfg: GenerateConfig): void {
    beginRename(cfg);
    void nextTick(() => {
        renameInput.value?.focus();
        renameInput.value?.select();
    });
}

function commitRename(cfg: GenerateConfig): void {
    if (finishRename(cfg)) {
        notifyChange();
    }
}

function addItem(): void {
    const cfg = createConfig();
    props.settings.configList.push(cfg);
    // 新建后直接展开它，省一次点击；其它展开的配置不受影响。
    openIds.value = [...openIds.value, cfg.id];
    persistOpen();
    emit('view', cfg.id);
    emit('activate', cfg.id);
    notifyChange();
}

// ─────────────────── 副 API 管理（详细页） ───────────────────

/** 副 API 折叠块的展开状态（本地、不持久化；刷新/重开默认全收起）。 */
const customApiOpenIds = ref<string[]>([]);

function isCustomApiOpen(id: string): boolean {
    return customApiOpenIds.value.includes(id);
}

function toggleCustomApiFold(id: string): void {
    customApiOpenIds.value = isCustomApiOpen(id)
        ? customApiOpenIds.value.filter((item) => item !== id)
        : [...customApiOpenIds.value, id];
}

/** 每条副 API 拉取到的模型名列表（只在本次面板生命周期内记住，不落盘）。 */
const customApiModels = ref<Record<string, string[]>>({});
/** 正在拉取模型列表的副 API id。 */
const customApiModelsLoading = ref<string[]>([]);

function modelsOf(id: string): string[] {
    return customApiModels.value[id] ?? [];
}

function isModelsLoading(id: string): boolean {
    return customApiModelsLoading.value.includes(id);
}

async function refreshCustomApiModels(api: CustomApiProfile): Promise<void> {
    if (isModelsLoading(api.id)) {
        return;
    }
    customApiModelsLoading.value = [...customApiModelsLoading.value, api.id];
    try {
        const names = await listCustomApiModels(api);
        customApiModels.value = { ...customApiModels.value, [api.id]: names };
        if (names.length === 0) {
            window.toastr?.warning?.('接口返回的模型列表为空');
        } else {
            window.toastr?.success?.(`已拉取 ${names.length} 个模型`);
        }
    } catch (err) {
        console.warn('[seg] 拉取副 API 模型列表失败:', err);
        window.toastr?.warning?.(err instanceof Error ? err.message : String(err));
    } finally {
        customApiModelsLoading.value = customApiModelsLoading.value.filter((id) => id !== api.id);
    }
}

function onCustomApiField(api: CustomApiProfile, field: 'name' | 'url' | 'apiKey' | 'model' | 'reasoningEffort', event: Event): void {
    const value = String((event.target as HTMLInputElement | null)?.value ?? '');
    api[field] = value;
    notifyChange();
}

function addCustomApi(): void {
    props.settings.customApis.push(createCustomApi());
    notifyChange();
}

function removeCustomApi(id: string): void {
    const idx = props.settings.customApis.findIndex((p) => p.id === id);
    if (idx < 0) {
        return;
    }
    if (!window.confirm(`确定删除副 API「${props.settings.customApis[idx].name || id}」吗？`)) {
        return;
    }
    props.settings.customApis.splice(idx, 1);
    customApiOpenIds.value = customApiOpenIds.value.filter((item) => item !== id);
    notifyChange();
}

// ─────────────────── 启用 / 删除确认 ───────────────────

/** 删除前弹浏览器原生确认框，确认后直接删。 */
function askRemove(cfg: GenerateConfig): void {
    if (!window.confirm(`确定删除配置「${cfg.name || '未命名'}」吗？删除后无法恢复。`)) {
        return;
    }
    removeConfig(cfg.id);
}

/** 删除一条配置，并把它从展开状态里摘掉。 */
function removeConfig(id: string): void {
    const idx = props.settings.configList.findIndex((cfg) => cfg.id === id);
    if (idx < 0) {
        return;
    }
    props.settings.configList.splice(idx, 1);
    dropConfigState(id);
    // 配置没了，它的草稿与测试结果也一起清掉，别留在内存里。
    dropDrafts(id);
    dropEntries(id);
    clearTestResults(id);
    const next = props.settings.configList[Math.min(idx, props.settings.configList.length - 1)];
    emit('view', next ? next.id : '');
    emit('activate', next ? next.id : '');
    notifyChange();
}

// ─────────────────── 导入 ───────────────────

/** 读文件并并入当前配置列表。 */
async function onImportFile(event: Event): Promise<void> {
    const outcome = await ingestFile(event);
    if (!outcome) {
        return;
    }
    notifyChange();
    if (outcome.firstAddedId) {
        emit('view', outcome.firstAddedId);
        emit('activate', outcome.firstAddedId);
    }
}

// ─────────────────── 拖动排序 ───────────────────

/** 当前正在拖动的配置 id（空串＝没在拖）。 */
const draggingId = ref('');

/** 按下抓手的屏幕坐标，用来区分「点击」和「拖动」。 */
let dragStartY = 0;
let dragMoved = false;
/** 拖动结束后紧跟的那次 click 要吞掉。 */
let swallowNextClick = false;

/** 把 configList 里 from→to 移动，顺序变了才保存。 */
function moveConfig(fromIdx: number, toIdx: number): boolean {
    const list = props.settings.configList;
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx || fromIdx >= list.length) {
        return false;
    }
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    return true;
}

/** 按在拖拽区（配置名）时开始拖动（click 仍会冒泡到按钮，纯点击照常展开/收起）。 */
function onDragStart(e: PointerEvent): void {
    const grip = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-seg-drag]');
    if (!grip || (e.pointerType === 'mouse' && e.button !== 0)) {
        return;
    }
    draggingId.value = grip.dataset.segDrag ?? '';
    if (!draggingId.value) {
        return;
    }
    dragStartY = e.clientY;
    dragMoved = false;
    // 阻止按住拖动时选中文字 / 拖出图片幽灵。
    e.preventDefault();
}

/** 鼠标 y 落在哪个目标索引（按各条中线判断，返回应插入到的下标）。 */
function targetIndexAt(y: number): number {
    const folders = Array.from(document.querySelectorAll<HTMLElement>('.seg-folder'));
    const ids = folders.map(
        (folder) => folder.querySelector<HTMLElement>('[data-seg-drag]')?.dataset.segDrag ?? '',
    );
    const list = props.settings.configList;
    for (let i = 0; i < folders.length; i += 1) {
        const rect = folders[i].getBoundingClientRect();
        if (y < rect.top + rect.height / 2) {
            return list.findIndex((cfg) => cfg.id === ids[i]);
        }
    }
    return list.length - 1;
}

function onDragMove(e: PointerEvent): void {
    if (!draggingId.value) {
        return;
    }
    if (!dragMoved && Math.abs(e.clientY - dragStartY) < 4) {
        return;
    }
    dragMoved = true;
    const list = props.settings.configList;
    const fromIdx = list.findIndex((cfg) => cfg.id === draggingId.value);
    if (fromIdx < 0) {
        return;
    }
    const toIdx = targetIndexAt(e.clientY);
    if (toIdx >= 0 && moveConfig(fromIdx, toIdx)) {
        notifyChange();
    }
}

function onDragEnd(): void {
    if (!draggingId.value) {
        return;
    }
    const dragged = dragMoved;
    draggingId.value = '';
    dragMoved = false;
    // 真拖动过就吃掉这次 click，避免松手又展开 / 收起。
    if (dragged) {
        swallowNextClick = true;
    }
}

function onGripClickCapture(e: MouseEvent): void {
    if (swallowNextClick) {
        swallowNextClick = false;
        e.stopPropagation();
        e.preventDefault();
    }
}

onMounted(() => {
    document.addEventListener('pointerdown', onDragStart);
    document.addEventListener('pointermove', onDragMove);
    document.addEventListener('pointerup', onDragEnd);
    document.addEventListener('pointercancel', onDragEnd);
    document.addEventListener('click', onGripClickCapture, true);
});

onBeforeUnmount(() => {
    document.removeEventListener('pointerdown', onDragStart);
    document.removeEventListener('pointermove', onDragMove);
    document.removeEventListener('pointerup', onDragEnd);
    document.removeEventListener('pointercancel', onDragEnd);
    document.removeEventListener('click', onGripClickCapture, true);
});
</script>

