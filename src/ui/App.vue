<template>
    <div class="seg-app-root" :style="appearanceVarsStyle">
        <!-- 「用」的弹层：悬浮球下方的小菜单，只列启用配置 + 设置入口 + 一键生图 -->
        <div v-if="fabVisible && expanded" class="seg-fab-layer">
            <QuickPanel
                :style="quickStyle"
                :configs="enabledConfigs"
                :comfy-available="comfyAvailable"
                @generate="onQuickGenerate"
                @open-settings="openSettings"
                @comfy-generate="onComfyGenerate"
            />
        </div>
        <!-- 「改」的大设置页：独立居中弹窗，点外部关闭 -->
        <SettingsWindow
            v-if="showSettings"
            :settings="settings"
            :active-id="activeConfigId"
            :view="activeView"
            :queue-tasks="queueTasks"
            :palette-state="paletteState"
            @activate="onActivateConfig"
            @view="onViewChange"
            @change="persist"
            @generate="onRequest"
            @queue-concurrency="onConcurrencyChange"
            @palettes-change="onPalettesChange"
            @close="closeSettings"
        />
        <Fab
            v-if="fabVisible"
            :expanded="expanded"
            :floor="currentFloor"
            :busy="queueBusy"
            :icon="settings.appearance.fabIcon"
            :custom-graphics="settings.customGraphics"
            :glow-color="settings.appearance.fabGlowColor"
            :anim="settings.appearance.fabAnim"
            :size="settings.appearance.fabSize"
            :hide-floor="settings.appearance.fabHideFloor"
            :floor-x="settings.appearance.fabFloorX"
            :floor-y="settings.appearance.fabFloorY"
            @click-fab="toggleFab"
            @move="onFabMove"
        />
        <PreGenerateWindow
            v-if="showPreGen"
            :info="preGenInfo"
            :prefab-reply="preGenReply"
            :messages="preGenMessages"
            :previewing="previewing"
            :sending="false"
            :preview-error="previewError"
            @send="onPreGenSend"
            @preview="onPreGenPreview"
            @reroll="onPreGenReroll"
            @close="showPreGen = false"
        />
    </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import Fab from './Fab.vue';
import QuickPanel from './QuickPanel.vue';
import SettingsWindow from './SettingsWindow.vue';
import PreGenerateWindow from './PreGenerateWindow.vue';
import { ctx } from '../st/context';
import { isFabVisible } from './wand-menu';
import { clickFloorGenButtons, isComfyAvailable } from '../core/comfy-link';
import {
    loadSettings,
    saveSettings,
    defaultAppearance,
    type GenerateConfig,
    type SegSettings,
} from '../config';
import {
    buildEntryContent,
    fillTemplate,
    prepareRun,
    type SelectedWorldbookEntries,
} from '../features/generate-config';
import { currentCharFloor, currentFloorIndex } from '../core/current-floor';
import { getContextInfo, type ContextInfo } from '../core/context-info';
import {
    currentModelName,
    getCurrentPresetName,
    guessFollowModelName,
} from '../core/api-client';
import { setCacheEnabled } from '../core/last-run-store';
import { listCharacterWorldbooks } from '../core/worldbook-reader';
import { readFabPos, type FabPos } from '../core/fab-position';
import { startAutoRun } from '../core/auto-run';
import {
    loadPalettes,
    saveActivePalette,
    savePalettes,
    type PaletteState,
} from '../core/palette-store';
import {
    enqueue,
    loadConcurrency,
    setConcurrency,
    subscribeQueue,
    type QueueTask,
} from '../core/task-queue';

/** 弹层与悬浮球的间距（px）：留出空隙让球的投影透出来，不贴着面板。 */
const SETTINGS_GAP = 8;
/** 用弹层固定宽度（px，窄菜单）。 */
const QUICK_WIDTH = 200;
const EDGE_MARGIN = 4;

const settings = reactive<SegSettings>({
    configList: [],
    confirmBeforeGenerate: true,
    connectionConcurrency: {},
    appearance: defaultAppearance(),
    cacheHistory: true,
    customApis: [],
    customGraphics: [],
});

const fabPos = ref<FabPos>(readFabPos());
/** 悬浮球是否显示（魔棒菜单切换，localStorage 记忆）。 */
const fabVisible = ref(isFabVisible());
const expanded = ref(false);
/** 大设置页是否打开（独立居中弹窗）。 */
const showSettings = ref(false);
/** 是否检测到 SimpleComfy（一键生图入口，挂只在用到时判断）。 */
const comfyAvailable = ref(false);
const showPreGen = ref(false);
const preGenInfo = ref<ContextInfo>({
    preset: '（未知）',
    connection: '',
    connectionFollow: true,
    worldbooks: [],
    entryComment: '',
    canRerollEntries: false,
    includeExternalWorldInfo: false,
    includeCharacterWorldInfo: true,
    characterWorldbooks: [],
});
const preGenReply = ref('');
/** 按需 dry-run 出来的消息数组；空数组＝还没预览。 */
const preGenMessages = ref<Array<{ role?: string; content?: unknown; [k: string]: unknown }>>([]);
const previewing = ref(false);
const previewError = ref('');
/** 当前预览对应的配置与组装结果（发送时复用其判定信息）。 */
const preGenConfig = ref<GenerateConfig | null>(null);
/** 打开预览窗时锁定的本次世界书条目，预览 / 发送都复用，只有点重刷才换。 */
const preGenEntries = ref<SelectedWorldbookEntries | null>(null);
/** 队列快照：任务状态由 task-queue 推送过来，供队列页与「生成中」态展示。 */
const queueTasks = ref<QueueTask[]>([]);
/** 有任务在排或在生成 → 悬浮球显示流动动画。 */
const queueBusy = computed(() => queueTasks.value.some(
    (t) => t.status === 'assembling' || t.status === 'queued' || t.status === 'running',
));
let unsubscribeQueue: (() => void) | null = null;
let unsubscribeAutoRun: (() => void) | null = null;
let autoRunTimer: number | null = null;
const viewportVersion = ref(0);
/** 悬浮球显示的物理楼层（视口最上面那层，不退角色，不 +1）。 */
const currentFloor = ref(-1);
/** 一键生图定位用的角色楼层（往前退到最近角色层，同「屏幕所在楼层视为最新楼层」口径）。 */
const charFloor = ref(-1);
let floorTimer: number | null = null;

/** 设置页里上次停留的配置 id，重开时恢复。 */
const activeConfigId = ref('');
/** 设置页里上次停留的书签页（配置 id 或 'detail'），跨收起/刷新都记住。 */
const VIEW_KEY = 'seg.settingsView';
const activeView = ref<string>(readView());

function readView(): string {
    try {
        return window.localStorage.getItem(VIEW_KEY) ?? '';
    } catch {
        return '';
    }
}

function writeView(value: string): void {
    try {
        window.localStorage.setItem(VIEW_KEY, value);
    } catch {
        /* 存储不可用时只影响记忆，不影响功能 */
    }
}

function onViewChange(value: string): void {
    activeView.value = value;
    writeView(value);
}

const enabledConfigs = computed(() => settings.configList.filter((cfg) => cfg.enabled));

/** 配色组列表与当前选中项（存全局 KV）。 */
const paletteState = ref<PaletteState>({ palettes: [], activeId: '' });

async function loadPaletteState(): Promise<void> {
    try {
        paletteState.value = await loadPalettes();
    } catch (err) {
        console.warn('[seg] 读取配色组失败:', err);
    }
}

async function onPalettesChange(next: PaletteState): Promise<void> {
    paletteState.value = { palettes: next.palettes, activeId: next.activeId };
    await Promise.all([
        savePalettes(next.palettes),
        saveActivePalette(next.activeId),
    ]);
}

const fabTop = computed(() => fabPos.value.y);
const fabRight = computed(() => fabPos.value.x);

/** 球外框边长（px）：直接取外观设置，面板贴球的间距据此计算，不依赖 DOM 测量。 */
const fabHeight = computed(() => settings.appearance.fabSize);

/** 外观变量（悬浮球三色），由根容器统一下发给悬浮球；面板与弹窗一律跟随酒馆主题。 */
const appearanceVarsStyle = computed<Record<string, string>>(() => {
    const app = settings.appearance;
    const style: Record<string, string> = {};
    if (app.fabFrom) {
        style['--seg-fab-from'] = app.fabFrom;
    }
    if (app.fabTo) {
        style['--seg-fab-to'] = app.fabTo;
    }
    if (app.fabText) {
        style['--seg-fab-text'] = app.fabText;
    }
    return style;
});

/**
 * 用弹层钉在球下方、与球右边缘对齐；上方放不下就翻到球上方。
 * 尺寸固定，只夹到屏幕内。
 */
const quickStyle = computed(() => {
    void viewportVersion.value;
    const width = Math.min(QUICK_WIDTH, Math.max(160, window.innerWidth - EDGE_MARGIN * 2));
    const right = Math.max(EDGE_MARGIN, fabRight.value);
    const below = fabTop.value + fabHeight.value + SETTINGS_GAP;
    const style: Record<string, string> = {
        right: `${right}px`,
        top: `${below}px`,
        width: `${width}px`,
        ...appearanceVarsStyle.value,
    };
    return style;
});

let settingsLoaded = false;
let settingsLoading = false;

/** 只在酒馆上下文就绪后读一次，避免挂上空配置或重复覆盖用户数据。 */
async function loadSettingsOnce(): Promise<boolean> {
    if (settingsLoaded) {
        return true;
    }
    if (settingsLoading) {
        return false;
    }
    const boot = ctx();
    if (!boot) {
        return false;
    }
    settingsLoading = true;
    try {
        const loaded = await loadSettings(boot);
        settings.configList = loaded.configList;
        settings.confirmBeforeGenerate = loaded.confirmBeforeGenerate;
        settings.connectionConcurrency = loaded.connectionConcurrency;
        settings.appearance = loaded.appearance;
        settings.cacheHistory = loaded.cacheHistory;
        settings.customApis = loaded.customApis;
        settings.customGraphics = loaded.customGraphics;
        settingsLoaded = true;
        // 运行记录缓存开关：关掉就不写 localStorage（内存里仍留一份给「上一次返回」类测试用）。
        setCacheEnabled(loaded.cacheHistory);
        // 并发上限交给队列；规范化后的值写回，保证未设置项的默认值也能被看到。
        settings.connectionConcurrency = loadConcurrency(loaded);
        void saveSettings(boot, settings);
        if (!activeConfigId.value) {
            activeConfigId.value = settings.configList[0]?.id ?? '';
        }
        if (!activeView.value) {
            activeView.value = 'list';
        }
        return true;
    } catch (err) {
        console.warn('[seg] 读取设置失败:', err);
        return false;
    } finally {
        settingsLoading = false;
    }
}

function persist(): void {
    const c = ctx();
    if (c) {
        void saveSettings(c, settings);
    }
}

function toggleFab(): void {
    expanded.value = !expanded.value;
    if (!expanded.value) {
        return;
    }
    // ComfyUI 扩展可能晚于本插件加载：每次打开弹层现算一次，避免挂载那一刻的旧结果。
    comfyAvailable.value = isComfyAvailable();
    ensureActiveConfig();
}

/** 打开设置页前保证有一个有效页面可展示（记住的配置已不存在时回退第一个）。 */
function ensureActiveConfig(): void {
    const list = settings.configList;
    if (activeView.value === 'detail' || activeView.value === 'log' || activeView.value === 'list' || activeView.value === 'appearance') {
        if (list.some((cfg) => cfg.id === activeConfigId.value)) {
            return;
        }
        activeConfigId.value = list[0]?.id ?? '';
        return;
    }
    // 记住的配置页还在 → 保持 activeConfigId，视图统一归到配置列表主页。
    if (activeView.value && list.some((cfg) => cfg.id === activeView.value)) {
        activeConfigId.value = activeView.value;
        activeView.value = 'list';
        return;
    }
    const first = list[0]?.id ?? '';
    activeConfigId.value = first;
    activeView.value = 'list';
}

function onActivateConfig(id: string): void {
    activeConfigId.value = id;
}

function onFabMove(pos: FabPos): void {
    fabPos.value = pos;
}

/** 主动收起（点外部 / 点生成按钮）。 */
function collapse(): void {
    expanded.value = false;
}

function currentConfig(id: string): GenerateConfig | null {
    return settings.configList.find((cfg) => cfg.id === id) ?? null;
}

/** 详细设置页里改了某连接桶的并发上限：写队列 + 落盘。 */
function onConcurrencyChange(payload: { key: string; value: number }): void {
    const key = (payload?.key ?? '').trim();
    if (!key) {
        return;
    }
    const value = Math.max(1, Math.floor(Number(payload.value) || 1));
    setConcurrency(key, value);
    settings.connectionConcurrency = { ...settings.connectionConcurrency, [key]: value };
    persist();
}

async function onRequest(id: string): Promise<void> {
    collapse();
    await onGenerate(id);
}

/** 用弹层里点某条配置名：收起弹层后生成。 */
async function onQuickGenerate(id: string): Promise<void> {
    collapse();
    await onGenerate(id);
}

/** 打开大设置页（先收起弹层）。 */
function openSettings(): void {
    collapse();
    showSettings.value = true;
    ensureActiveConfig();
}

/** 关闭大设置页。 */
function closeSettings(): void {
    showSettings.value = false;
}

/** 用弹层里点「一键生图」：点击当前角色楼层所有生图按钮（复用 SimpleComfy 逻辑）。 */
function onComfyGenerate(): void {
    const floor = charFloor.value;
    if (floor < 0) {
        window.toastr?.warning?.('没有可用的角色楼层');
        return;
    }
    const count = clickFloorGenButtons(floor);
    if (count === 0) {
        window.toastr?.warning?.('当前楼层没有可点的生图按钮（可能已生成或正文没有图片标记）');
    } else {
        window.toastr?.info?.(`已点击 ${count} 个生图按钮`);
    }
}

/** 把一次生成交给队列（去重 / 并发 / 取消都由队列管）。 */
function submitToQueue(cfg: GenerateConfig, options?: {
    overrideReply?: string;
    selectedEntries?: SelectedWorldbookEntries;
    skipEntryAppend?: boolean;
}): boolean {
    const result = enqueue({ config: cfg, ...options });
    if (!result.ok) {
        window.toastr?.warning?.(result.reason ?? '无法加入生成队列');
        return false;
    }
    window.toastr?.info?.(`已加入生成队列（${cfg.name || '未命名'}）`);
    return true;
}

async function onGenerate(id?: string): Promise<void> {
    const c = ctx();
    if (!c) {
        return;
    }
    if (!(await loadSettingsOnce())) {
        return;
    }
    const cfg = id ? currentConfig(id) : enabledConfigs.value[0];
    if (!cfg) {
        window.toastr?.warning?.('还没有启用的配置，先在设置里新增或启用一条');
        return;
    }
    try {
        if (!settings.confirmBeforeGenerate) {
            preGenEntries.value = null;
            submitToQueue(cfg);
            return;
        }
        // 打开窗：先按配置把标签摆对（指定预设 / 指定连接当场就能显示），再抽本次世界书条目。
        preGenConfig.value = cfg;
        preGenEntries.value = { content: '', comment: '', entries: [] };
        preGenReply.value = fillPrefabPreview(cfg, preGenEntries.value);
        preGenMessages.value = [];
        previewError.value = '';
        preGenInfo.value = await idleContextInfo(cfg, preGenEntries.value);
        showPreGen.value = true;
        preGenEntries.value = await buildEntryContent(cfg);
        preGenReply.value = fillPrefabPreview(cfg, preGenEntries.value);
        preGenInfo.value = await idleContextInfo(cfg, preGenEntries.value);
    } catch (err) {
        handleError(err);
    }
}

/** 开窗时就把本次选中的条目填进 {{content}}；正文清洗在 dry-run 后替换历史层。 */
function fillPrefabPreview(cfg: GenerateConfig, entry: SelectedWorldbookEntries): string {
    return fillTemplate(cfg.prefabReply ?? '', entry.content);
}

/** 不开 dry-run 时能拿到的标签信息（预设名 / 当前模型名 / 本次条目名）。 */
async function idleContextInfo(
    cfg: GenerateConfig,
    entry: SelectedWorldbookEntries,
): Promise<ContextInfo> {
    // 指定预设就直接显示这条配置选的预设；跟随酒馆才去读当前预设。
    const preset = (cfg.presetMode === 'specific' ? cfg.presetName.trim() : '')
        || getCurrentPresetName()
        || '（未知）';
    let connection = '';
    if (cfg.apiMode === 'custom') {
        const hit = settings.customApis.find((p) => p.id === cfg.customApiId);
        connection = hit ? (hit.name || hit.url || hit.id) : '（未选择）';
    } else {
        connection = currentModelName() || guessFollowModelName();
    }
    return getContextInfo(
        cfg,
        preset,
        connection,
        entry.comment,
        entry.entries.length > 0,
        await listCharacterWorldbooks(),
    );
}

/** 组装一次并把结果填进预览窗（不发送）。只用于预览，不参与队列。 */
async function buildPreview(cfg: GenerateConfig, overrideReply?: string): Promise<void> {
    const run = await prepareRun(cfg, {
        overrideReply,
        selectedEntries: preGenEntries.value ?? undefined,
        skipEntryAppend: !!preGenEntries.value?.content,
    });
    preGenReply.value = run.prefabReply;
    preGenMessages.value = run.messages;
    previewError.value = '';
    preGenInfo.value = getContextInfo(
        cfg,
        run.result.presetName,
        run.result.connectionName,
        run.entryComment,
        (preGenEntries.value?.entries.length ?? 0) > 0,
        await listCharacterWorldbooks(),
    );
}

/** 预览窗里点重刷按钮：重新抽一次指定世界书条目，并同步刷新预制回复。 */
async function onPreGenReroll(): Promise<void> {
    const cfg = preGenConfig.value;
    if (!cfg || previewing.value) {
        return;
    }
    previewing.value = true;
    previewError.value = '';
    try {
        preGenEntries.value = await buildEntryContent(cfg);
        preGenReply.value = fillPrefabPreview(cfg, preGenEntries.value);
        preGenInfo.value = await idleContextInfo(cfg, preGenEntries.value);
        preGenMessages.value = [];
    } catch (err) {
        console.error('[seg] 重刷世界书条目失败:', err);
        previewError.value = err instanceof Error ? err.message : String(err);
    } finally {
        previewing.value = false;
    }
}

/** 预览窗里点「提示词预览」：按最新草稿跑一次 dry-run。 */
async function onPreGenPreview(editedReply: string): Promise<void> {
    const cfg = preGenConfig.value;
    if (!cfg || previewing.value) {
        return;
    }
    previewing.value = true;
    previewError.value = '';
    try {
        await buildPreview(cfg, editedReply);
    } catch (err) {
        console.error('[seg] 提示词预览失败:', err);
        previewError.value = err instanceof Error ? err.message : String(err);
    } finally {
        previewing.value = false;
    }
}

/** 预览窗里点「发送」：带着本次草稿与锁定的条目入队（组装/发送/落地都交给队列）。 */
async function onPreGenSend(editedReply: string): Promise<void> {
    const cfg = preGenConfig.value;
    if (!cfg) {
        showPreGen.value = false;
        return;
    }
    const entries = preGenEntries.value;
    // 先关窗再入队：队列组装是异步的，窗口不必等。
    showPreGen.value = false;
    submitToQueue(cfg, {
        overrideReply: editedReply,
        selectedEntries: entries ?? undefined,
        skipEntryAppend: !!entries?.content,
    });
}

function handleError(err: unknown): void {
    console.error('[seg] 额外生成失败:', err);
    const msg = err instanceof Error ? err.message : String(err);
    window.toastr?.error?.(`额外生成失败：${msg}`);
}

let outsideDown = false;
let outsideStartX = 0;
let outsideStartY = 0;

function isInsideUi(target: EventTarget | null): boolean {
    try {
        return target instanceof Element
            && Boolean(target.closest('#seg-app, .seg-modal, .seg-quick-panel, .seg-settings-card, .seg-settings-mask'));
    } catch {
        return false;
    }
}

function onOutsidePointerDown(e: PointerEvent): void {
    if (!expanded.value && !showSettings.value) {
        outsideDown = false;
        return;
    }
    outsideDown = !isInsideUi(e.target);
    outsideStartX = e.clientX;
    outsideStartY = e.clientY;
}

function onOutsidePointerUp(e: PointerEvent): void {
    if (!outsideDown) {
        return;
    }
    outsideDown = false;
    const distance = Math.hypot(e.clientX - outsideStartX, e.clientY - outsideStartY);
    if (!isInsideUi(e.target) && distance <= 5) {
        collapse();
        if (showSettings.value) {
            closeSettings();
        }
    }
}

function onViewportChange(): void {
    viewportVersion.value += 1;
}

/**
 * 启动自动执行监听。事件总线在挂载时可能还没就绪，拿不到就 500ms 后重试，
 * 最多等 ~10s；拿到后清掉定时器。
 */
function ensureAutoRun(): void {
    if (unsubscribeAutoRun) {
        return;
    }
    const startedAt = Date.now();
    const tryStart = (): boolean => {
        const stop = startAutoRun({ getSettings: () => settings });
        // startAutoRun 在事件总线不可用时会返回空函数；用事件总线是否可用判断是否真正订阅上。
        if (ctx()?.eventSource) {
            unsubscribeAutoRun = stop;
            return true;
        }
        return false;
    };
    if (tryStart()) {
        return;
    }
    autoRunTimer = window.setInterval(() => {
        if (tryStart() || Date.now() - startedAt > 10000) {
            if (autoRunTimer !== null) {
                window.clearInterval(autoRunTimer);
                autoRunTimer = null;
            }
        }
    }, 500);
}

/** 楼层随滚动 / 消息渲染变化，节流刷新一次，避免高频重排 DOM。 */
function refreshFloor(): void {
    if (floorTimer !== null) {
        return;
    }
    floorTimer = window.setTimeout(() => {
        floorTimer = null;
        const nextFloor = currentFloorIndex();
        if (nextFloor !== currentFloor.value) {
            currentFloor.value = nextFloor;
        }
        const nextChar = currentCharFloor();
        if (nextChar !== charFloor.value) {
            charFloor.value = nextChar;
        }
    }, 120);
}

function onFabVisibilityChange(): void {
    fabVisible.value = isFabVisible();
    if (!fabVisible.value) {
        expanded.value = false;
        showSettings.value = false;
    }
}

onMounted(() => {
    // 酒馆可能晚一点才把上下文准备好；这里再试一次，没就绪就等首次生成时补读。
    void loadSettingsOnce();
    void loadPaletteState();
    comfyAvailable.value = isComfyAvailable();
    unsubscribeQueue = subscribeQueue((list) => {
        queueTasks.value = list;
    });
    document.addEventListener('pointerdown', onOutsidePointerDown, true);
    document.addEventListener('pointerup', onOutsidePointerUp, true);
    window.addEventListener('resize', onViewportChange);
    document.addEventListener('scroll', refreshFloor, true);
    window.addEventListener('seg:config-changed', refreshFloor);
    window.addEventListener('seg:fab-visibility-changed', onFabVisibilityChange);
    refreshFloor();
    ensureAutoRun();
});

onBeforeUnmount(() => {
    unsubscribeQueue?.();
    unsubscribeQueue = null;
    document.removeEventListener('pointerdown', onOutsidePointerDown, true);
    document.removeEventListener('pointerup', onOutsidePointerUp, true);
    window.removeEventListener('resize', onViewportChange);
    document.removeEventListener('scroll', refreshFloor, true);
    window.removeEventListener('seg:config-changed', refreshFloor);
    window.removeEventListener('seg:fab-visibility-changed', onFabVisibilityChange);
    if (floorTimer !== null) {
        window.clearTimeout(floorTimer);
        floorTimer = null;
    }
    unsubscribeAutoRun?.();
    unsubscribeAutoRun = null;
    if (autoRunTimer !== null) {
        window.clearInterval(autoRunTimer);
        autoRunTimer = null;
    }
});
</script>
