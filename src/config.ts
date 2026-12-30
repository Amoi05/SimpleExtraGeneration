/**
 * 插件配置：每条配置是一组「六维度选择 + 预制回复 + 插入位置」。
 *
 * 核心原则：插件不存任何预设参数、API 参数、酒馆正则副本。
 *   - 预设 / API 只存「引用名」；
 *   - 世界书只存书名与条目 uid；
 *   - 自定义清洗正则是明确的自维护例外，且「全量读正文」与「返回内容」各存一套。
 */

import type { StContext } from './types/st';
import { readGlobalJson, writeGlobalJson } from './core/global-store';

/** 扩展设置命名空间（与 manifest / CSS 前缀一致）。 */
export const SETTINGS_KEY = 'seg';

/** 全局 KV 里的键名：配置列表与外观配色组各一份。 */
export const KV_KEY_CONFIG_LIST = 'configList';
export const KV_KEY_APPEARANCE = 'appearance';
export const KV_KEY_PALETTES = 'palettes';
export const KV_KEY_ACTIVE_PALETTE = 'activePaletteId';
export const KV_KEY_CUSTOM_APIS = 'customApis';
export const KV_KEY_CUSTOM_GRAPHICS = 'customGraphics';

/** 指定世界书的读取方式：随机 1 条 / 固定多条 / 跟随酒馆自己的激活规则。 */
export type PickMode = 'random' | 'fixed' | 'tavern';

/** 一条额外世界书配置：书名 + 各自读取方式 + 固定模式下的候选条目 uid。 */
export interface WorldbookRef {
    /** 世界书名。 */
    name: string;
    /** 读取方式：随机条目 / 固定条目 / 跟随酒馆。 */
    pickMode: PickMode;
    /** 固定抽取时的候选条目 uid 列表（书内唯一）。 */
    entryUids: number[];
}

/** 模板里世界书条目内容的占位符。 */
export const CONTENT_PLACEHOLDER = '{{content}}';

/** 读正文方式：跟随酒馆正则（默认） / 自定义（特殊需求）。 */
export type ReadContextMode = 'tavernDefault' | 'fullClean';

/** 插入位置：最新回复尾部 / 某层正文特定位置 / 提取变量存聊天 KV。 */
export type InsertMode = 'appendLast' | 'replaceInFloor' | 'chatKv';

/** 自定义正则清洗规则（每条一行正则源码，不带定界符）。 */
export interface ChatCleanRules {
    /** 保留规则：从原文本里抽出匹配到的片段，按抽取顺序拼接。 */
    keep: string[];
    /** 剔除规则：在保留结果上删掉匹配到的片段。 */
    remove: string[];
}

/** 一份副 API 配置（openai 兼容，直连）。 */
export interface CustomApiProfile {
    /** 唯一 id。 */
    id: string;
    /** 命名（下拉显示 / 运行记录标签）。 */
    name: string;
    /** base url，如 https://xxx/v1（发送时自动拼 /chat/completions）。 */
    url: string;
    /** 密钥（Bearer）。 */
    apiKey: string;
    /** 模型名（必填；为空时组装阶段直接报错，不跟随宿主模型）。 */
    model: string;
    /** 思考强度（reasoning_effort，留空不发）。 */
    reasoningEffort: string;
}

/** 一份配置实例。 */
export interface GenerateConfig {
    /** 唯一 id。 */
    id: string;
    /** 显示名（按钮/书签里展示）。 */
    name: string;
    /** 是否启用。 */
    enabled: boolean;

    /** 预设：跟随当前 / 指定另一份原生预设。 */
    presetMode: 'follow' | 'specific';
    /** presetMode === 'specific' 时的预设名。 */
    presetName: string;

    /** API：跟随主 API（当前酒馆 API） / 用副 API（openai 直连）。 */
    apiMode: 'follow' | 'custom';
    /** apiMode === 'custom' 时的副 API id（settings.customApis）。 */
    customApiId: string;

    /** 额外世界书列表（可增删，每条各自模式与固定条目）。 */
    worldbooks: WorldbookRef[];
    /** 是否读取酒馆「外挂世界书」（全局勾选，selected_world_info）。 */
    includeExternalWorldInfo: boolean;
    /** 是否读取角色卡自带的世界书（主要 + 本卡附加）。 */
    includeCharacterWorldInfo: boolean;

    /** 读正文方式。 */
    readContextMode: ReadContextMode;
    /** 全量读模式读取的楼层数（从最新一层往前数）。 */
    readContextFloors: number;
    /** 全量读 n 层后按 chatClean 自行清洗的规则。 */
    chatClean: ChatCleanRules;
    /** 生成返回内容的清洗规则（与 chatClean 各自独立）。 */
    responseClean: ChatCleanRules;

    /** 预制回复模板（{{content}} = 指定世界书条目内容）。 */
    prefabReply: string;

    /** 插入位置。 */
    insertMode: InsertMode;
    /** 自动执行间隔：0＝关闭；>0＝从第 2 条角色回复起每 n 条角色回复自动触发一次。 */
    autoExecuteEvery: number;
    /** 是否把「当前屏幕上停着的角色楼层」当作最后一层（与 readContextMode='tavernDefault' 互斥）。 */
    useCurrentFloorAsLast: boolean;
    /** 抗截断：是否给相邻中文字符之间插零宽空格（dry-run 之后、发送之前处理历史楼层正文）。 */
    antiTruncation: boolean;

    /** replaceInFloor：总标签提取正则（每行一条，可提取多个块）。 */
    blockKeep: string[];
    /** replaceInFloor：每个块输出的查找正则，留空＝原样输出（通用版）。 */
    blockFind: string;
    /** replaceInFloor：每个块输出的替换串，配合 blockFind，留空＝原样输出。 */
    blockReplace: string;
    /** replaceInFloor：锚点提取正则，在块内部取第一组＝锚点句子，拿去正文里定位插入位置。 */
    mountRegex: string;

    /** chatKv：KV 键名。 */
    kvKey: string;
}

/** 悬浮球四色：球文字 / 球起色 / 球终色 / 阴影（特效）色（空串表示跟随酒馆主题）。 */
export interface AppearanceColors {
    /** 球文字色（对应 --SmartThemeBodyColor 兜底）。 */
    fabText: string;
    /** 悬浮球渐变起始色（对应 --SmartThemeQuoteColor 兜底）。 */
    fabFrom: string;
    /** 悬浮球渐变结束色（对应 --SmartThemeEmColor 兜底）。 */
    fabTo: string;
    /** 阴影（外发光）色；透明度调到 0 即等于关闭特效。 */
    fabGlowColor: string;
}

/** 「跟随酒馆」时四色直接引用的主题变量（换主题实时生效）。 */
export const FOLLOW_APPEARANCE_COLORS: AppearanceColors = {
    fabText: 'var(--SmartThemeBodyColor)',
    fabFrom: 'var(--SmartThemeQuoteColor)',
    fabTo: 'var(--SmartThemeEmColor)',
    fabGlowColor: 'var(--SmartThemeQuoteColor)',
};

/** 自定义图形来源：贴 SVG 源码，或外链图片（原图显示）。 */
export type CustomGraphicSource =
    | { kind: 'svg'; svg: string }
    | { kind: 'image'; url: string };

/** 一条自定义图形（按保存顺序编号 1、2、3…，可增删改）。 */
export interface CustomGraphic {
    /** 唯一 id。 */
    id: string;
    /** 名字（空串表示未命名；图标行显示名字首字，空则显示序号）。 */
    name: string;
    /** 图形来源。 */
    source: CustomGraphicSource;
}

/** 生成动画样式：变速旋转 / 匀速旋转 / 不旋转 / 弹性缩放 / 呼吸光。 */
export type FabAnimStyle = 'spin' | 'spin-fix' | 'none' | 'pulse' | 'breath';

/** 悬浮球图标样式：几何体 / 毛线球预设，或指向某条自定义图形。 */
export type FabIconStyle = 'geometry' | 'yarn' | { custom: string };

/** 一套配色组：除球尺寸与楼层数字偏移外的全部悬浮球设置，可多套存进全局 KV。 */
export interface ColorPalette extends AppearanceColors {
    /** 唯一 id。 */
    id: string;
    /** 悬浮球图标样式。 */
    fabIcon: FabIconStyle;
    /** 生成动画样式。 */
    fabAnim: FabAnimStyle;
    /** 是否隐藏楼层数字。 */
    fabHideFloor: boolean;
}

/** 外观设置：悬浮球四色、图标、动画、尺寸与楼层数（面板配色一律跟随酒馆主题）。 */
export interface AppearanceSettings extends AppearanceColors {
    /** 悬浮球图标样式。 */
    fabIcon: FabIconStyle;
    /** 生成动画样式。 */
    fabAnim: FabAnimStyle;
    /** 悬浮球尺寸（px，球外框边长）。 */
    fabSize: number;
    /** 是否隐藏楼层数字（只隐藏显示，数值仍保留）。 */
    fabHideFloor: boolean;
    /** 楼层数字相对球中心的横向偏移（px，往右为正）。 */
    fabFloorX: number;
    /** 楼层数字相对球中心的纵向偏移（px，往下为正）。 */
    fabFloorY: number;
}

/** 楼层数字偏移的可调范围（px）。 */
export const FAB_FLOOR_OFF_MIN = -80;
export const FAB_FLOOR_OFF_MAX = 80;

/** 悬浮球默认尺寸与可调范围（px）。 */
export const DEFAULT_FAB_SIZE = 44;
export const FAB_SIZE_MIN = 28;
export const FAB_SIZE_MAX = 72;

/** 外观默认值：球三色跟随酒馆主题，阴影色默认空串（不发光）。 */
export function defaultAppearance(): AppearanceSettings {
    return {
        fabText: FOLLOW_APPEARANCE_COLORS.fabText,
        fabFrom: FOLLOW_APPEARANCE_COLORS.fabFrom,
        fabTo: FOLLOW_APPEARANCE_COLORS.fabTo,
        fabIcon: 'geometry',
        fabGlowColor: '',
        fabAnim: 'spin',
        fabSize: DEFAULT_FAB_SIZE,
        fabHideFloor: false,
        fabFloorX: 0,
        fabFloorY: 0,
    };
}

/** 生成动画容错：只认五种，否则回默认变速旋转。 */
function normalizeFabAnim(value: unknown): FabAnimStyle {
    return value === 'spin-fix' || value === 'none' || value === 'pulse' || value === 'breath'
        ? value
        : 'spin';
}

/** 插件全局设置（只放极少量，避免撑爆 settings.json）。 */
export interface SegSettings {
    /** 配置列表（可自由增减）。 */
    configList: GenerateConfig[];
    /** 生成前是否弹出提示词预览窗。 */
    confirmBeforeGenerate: boolean;
    /**
     * 连接并发上限：key = `custom:<customApiId>` 或 `__follow__`（跟随主 API），值 = 并发数。
     * 缺失的 key 视为 1（串行）。
     */
    connectionConcurrency: Record<string, number>;
    /** 外观（悬浮球配色 / 图标 / 尺寸）。 */
    appearance: AppearanceSettings;
    /** 是否把运行记录缓存到 localStorage（关掉就不写、也不显示运行历史页）。 */
    cacheHistory: boolean;
    /** 副 API 列表（全局 KV，跨聊天一份）。 */
    customApis: CustomApiProfile[];
    /** 自定义悬浮球图形列表（全局 KV，跨聊天一份，按顺序编号）。 */
    customGraphics: CustomGraphic[];
}

/** 默认并发上限。 */
export const DEFAULT_CONCURRENCY = 1;

/** 并发设置容错：只保留正整数，其它忽略。 */
function normalizeConcurrency(value: unknown): Record<string, number> {
    const out: Record<string, number> = {};
    if (!value || typeof value !== 'object') {
        return out;
    }
    for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
        const n = Math.floor(Number(raw));
        if (typeof key === 'string' && key.trim() && Number.isFinite(n) && n >= 1) {
            out[key] = n;
        }
    }
    return out;
}

/** 正整数夹取（用于球尺寸等数值字段）。 */
function clampInt(value: unknown, min: number, max: number, fallback: number): number {
    const n = Math.floor(Number(value));
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

/** 球四色容错：每个色值独立；空串旧态对前三色迁成跟随酒馆的 smart 变量，阴影色空串仍表示不发光。 */
function normalizeFabColors(value: unknown): AppearanceColors {
    if (!value || typeof value !== 'object') {
        return {
            fabText: FOLLOW_APPEARANCE_COLORS.fabText,
            fabFrom: FOLLOW_APPEARANCE_COLORS.fabFrom,
            fabTo: FOLLOW_APPEARANCE_COLORS.fabTo,
            fabGlowColor: '',
        };
    }
    const raw = value as Partial<AppearanceColors>;
    const pick = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
    return {
        fabText: pick(raw.fabText) || FOLLOW_APPEARANCE_COLORS.fabText,
        fabFrom: pick(raw.fabFrom) || FOLLOW_APPEARANCE_COLORS.fabFrom,
        fabTo: pick(raw.fabTo) || FOLLOW_APPEARANCE_COLORS.fabTo,
        fabGlowColor: pick(raw.fabGlowColor),
    };
}

/** 外观容错：缺失字段回退默认值。 */
function normalizeAppearance(value: unknown): AppearanceSettings {
    const base = defaultAppearance();
    if (!value || typeof value !== 'object') {
        return base;
    }
    const raw = value as Partial<AppearanceSettings>;
    const colors = normalizeFabColors(raw);
    return {
        fabText: colors.fabText,
        fabFrom: colors.fabFrom,
        fabTo: colors.fabTo,
        fabGlowColor: colors.fabGlowColor,
        fabIcon: normalizeFabIcon(raw.fabIcon),
        fabAnim: normalizeFabAnim(raw.fabAnim),
        fabSize: clampInt(raw.fabSize, FAB_SIZE_MIN, FAB_SIZE_MAX, base.fabSize),
        fabHideFloor: raw.fabHideFloor === true,
        fabFloorX: clampInt(raw.fabFloorX, FAB_FLOOR_OFF_MIN, FAB_FLOOR_OFF_MAX, 0),
        fabFloorY: clampInt(raw.fabFloorY, FAB_FLOOR_OFF_MIN, FAB_FLOOR_OFF_MAX, 0),
    };
}

/** 配色组容错：id 存在即认，四色缺省留空串（＝跟随主题），图标缺省几何体。 */
function normalizePalette(value: unknown): ColorPalette | null {
    if (!value || typeof value !== 'object') {
        return null;
    }
    const raw = value as Partial<ColorPalette>;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!id) {
        return null;
    }
    return {
        ...normalizeFabColors(raw),
        id,
        fabIcon: normalizeFabIcon(raw.fabIcon),
        fabAnim: normalizeFabAnim(raw.fabAnim),
        fabHideFloor: raw.fabHideFloor === true,
    };
}

/** 配色组列表容错。 */
export function normalizePalettes(value: unknown): ColorPalette[] {
    if (!Array.isArray(value)) {
        return [];
    }
    return value
        .map(normalizePalette)
        .filter((p): p is ColorPalette => p !== null);
}

/** 生成一套新配色组（球图标 + 外发光 + 三色）。 */
export function createPalette(palette: Omit<ColorPalette, 'id'>): ColorPalette {
    return {
        ...palette,
        id: `pal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    };
}

/** 自定义图形来源容错：类型不对直接丢弃（返回 null）。 */
function normalizeGraphicSource(value: unknown): CustomGraphicSource | null {
    if (!value || typeof value !== 'object') {
        return null;
    }
    const raw = value as Record<string, unknown>;
    if (raw.kind === 'svg') {
        const svg = typeof raw.svg === 'string' ? raw.svg : '';
        return { kind: 'svg', svg };
    }
    if (raw.kind === 'image') {
        const url = typeof raw.url === 'string' ? raw.url.trim() : '';
        return { kind: 'image', url };
    }
    return null;
}

/** 自定义图形容错：id 与来源齐全才认。 */
function normalizeCustomGraphic(value: unknown): CustomGraphic | null {
    if (!value || typeof value !== 'object') {
        return null;
    }
    const raw = value as Partial<CustomGraphic>;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const source = normalizeGraphicSource(raw.source);
    if (!id || !source) {
        return null;
    }
    return { id, name: typeof raw.name === 'string' ? raw.name.trim() : '', source };
}

/** 自定义图形列表容错。 */
export function normalizeCustomGraphics(value: unknown): CustomGraphic[] {
    if (!Array.isArray(value)) {
        return [];
    }
    return value
        .map(normalizeCustomGraphic)
        .filter((g): g is CustomGraphic => g !== null);
}

/** 生成一条新的自定义图形（默认空 SVG 来源，等用户填）。 */
export function createCustomGraphic(): CustomGraphic {
    return {
        id: `gfx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: '',
        source: { kind: 'svg', svg: '' },
    };
}

/** 图标样式容错：预设字符串认，或带 custom 的对象认（指向自定义图形 id）。 */
function normalizeFabIcon(value: unknown): FabIconStyle {
    if (value === 'yarn') {
        return 'yarn';
    }
    if (value && typeof value === 'object') {
        const custom = (value as { custom?: unknown }).custom;
        if (typeof custom === 'string' && custom.trim()) {
            return { custom: custom.trim() };
        }
    }
    return 'geometry';
}

/** 默认预制回复模板。 */
export const DEFAULT_PREFAB_REPLY =
    `本轮不进行正文输出，专注于输出指定内容！\n\n【额外生成】\n${CONTENT_PLACEHOLDER}`;

/** 全量读模式的默认楼层数。 */
export const DEFAULT_READ_FLOORS = 2;


function str(value: unknown, fallback: string): string {
    return typeof value === 'string' ? value : fallback;
}

/** 清洗规则容错：元素只保留非空字符串。 */
function normalizeCleanRules(value: unknown): ChatCleanRules {
    if (!value || typeof value !== 'object') {
        return { keep: [], remove: [] };
    }
    const raw = value as Partial<ChatCleanRules>;
    const pick = (list: unknown): string[] =>
        Array.isArray(list)
            ? list.filter(
                (item): item is string => typeof item === 'string' && item.trim().length > 0,
            )
            : [];
    return { keep: pick(raw.keep), remove: pick(raw.remove) };
}

/** 抗截断容错：旧版分级存成字符串，只有 heavy 算开，其余一律当关。 */
function normalizeAntiTruncation(value: unknown): boolean {
    return value === true || value === 'heavy';
}

function normalizeFloors(value: unknown): number {
    const n = Number(value);
    if (!Number.isFinite(n)) return DEFAULT_READ_FLOORS;
    return Math.min(500, Math.max(1, Math.floor(n)));
}

/** 自动执行间隔容错：0 / 非正数 = 关闭；正整数夹到 1~99。 */
function normalizeAutoExecute(value: unknown): number {
    const n = Math.floor(Number(value));
    if (!Number.isFinite(n) || n <= 0) {
        return 0;
    }
    return Math.min(99, n);
}

function normalizePickMode(value: unknown): PickMode {
    return value === 'fixed' || value === 'tavern' ? value : 'random';
}

/** 世界书条目 uid 列表容错：只保留有限数字。 */
function normalizeUids(value: unknown): number[] {
    return Array.isArray(value)
        ? value.map((uid) => Number(uid)).filter((uid) => Number.isFinite(uid))
        : [];
}

/**
 * 额外世界书列表容错。
 * 优先读新结构 `worldbooks`；缺失时把旧单值 `worldbookName / pickMode / entryUids` 迁成一条。
 */
function normalizeWorldbooks(cfg: Partial<GenerateConfig> & Record<string, unknown>): WorldbookRef[] {
    const rawList = cfg.worldbooks;
    if (Array.isArray(rawList)) {
        const out: WorldbookRef[] = [];
        for (const item of rawList) {
            if (!item || typeof item !== 'object') {
                continue;
            }
            const raw = item as Partial<WorldbookRef>;
            const name = str(raw.name, '').trim();
            if (!name) {
                continue;
            }
            out.push({
                name,
                pickMode: normalizePickMode(raw.pickMode),
                entryUids: normalizeUids(raw.entryUids),
            });
        }
        return out;
    }
    // 旧结构迁移：单书名 + 单一模式 + 固定条目。
    const legacyName = str(cfg.worldbookName, '').trim();
    if (!legacyName) {
        return [];
    }
    return [
        {
            name: legacyName,
            pickMode: normalizePickMode(cfg.pickMode),
            entryUids: normalizeUids(cfg.entryUids),
        },
    ];
}

function normalizeConfig(value: unknown): GenerateConfig | null {
    if (!value || typeof value !== 'object') {
        return null;
    }
    const cfg = value as Partial<GenerateConfig> & Record<string, unknown>;
    const fallback = createConfig();
    // 旧版把模板存在 quietPrompt 里；未分发版本，直接就地迁移到 prefabReply。
    const legacyTemplate = typeof cfg.quietPrompt === 'string' ? cfg.quietPrompt : '';
    const useCurrentFloorAsLast = cfg.useCurrentFloorAsLast === true;
    return {
        id: str(cfg.id, fallback.id) || fallback.id,
        name: str(cfg.name, fallback.name),
        enabled: typeof cfg.enabled === 'boolean' ? cfg.enabled : true,
        presetMode: cfg.presetMode === 'specific' ? 'specific' : 'follow',
        presetName: str(cfg.presetName, ''),
        apiMode: cfg.apiMode === 'custom' ? 'custom' : 'follow',
        customApiId: str(cfg.customApiId, ''),
        worldbooks: normalizeWorldbooks(cfg),
        includeExternalWorldInfo: cfg.includeExternalWorldInfo === true,
        includeCharacterWorldInfo: cfg.includeCharacterWorldInfo !== false,
        // 勾了「当前楼层为最后一层」就只能自定义清洗：跟随酒馆由宿主按物理尾层现算，不能指定最后一层。
        readContextMode: useCurrentFloorAsLast
            ? 'fullClean'
            : cfg.readContextMode === 'fullClean' ? 'fullClean' : 'tavernDefault',
        readContextFloors: normalizeFloors(cfg.readContextFloors),
        chatClean: normalizeCleanRules(cfg.chatClean),
        responseClean: normalizeCleanRules(cfg.responseClean),
        prefabReply: str(cfg.prefabReply, legacyTemplate || fallback.prefabReply),
        insertMode:
            cfg.insertMode === 'replaceInFloor' || cfg.insertMode === 'chatKv'
                ? cfg.insertMode
                : 'appendLast',
        autoExecuteEvery: normalizeAutoExecute(cfg.autoExecuteEvery),
        useCurrentFloorAsLast,
        antiTruncation: normalizeAntiTruncation(cfg.antiTruncation),
        blockKeep: Array.isArray(cfg.blockKeep)
            ? cfg.blockKeep.filter(
                (item): item is string => typeof item === 'string' && item.trim().length > 0,
            )
            : [],
        blockFind: str(cfg.blockFind, ''),
        blockReplace: str(cfg.blockReplace, ''),
        mountRegex: str(cfg.mountRegex, ''),
        kvKey: str(cfg.kvKey, fallback.kvKey),
    };
}

function defaults(): SegSettings {
    return {
        configList: [],
        confirmBeforeGenerate: true,
        connectionConcurrency: {},
        appearance: defaultAppearance(),
        cacheHistory: true,
        customApis: [],
        customGraphics: [],
    };
}

/** 副 API 容错：id / 其余字段缺失补空；id 缺失视为无效跳过。 */
function normalizeCustomApi(value: unknown): CustomApiProfile | null {
    if (!value || typeof value !== 'object') {
        return null;
    }
    const raw = value as Partial<CustomApiProfile>;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!id) {
        return null;
    }
    return {
        id,
        name: str(raw.name, ''),
        url: str(raw.url, '').trim(),
        apiKey: str(raw.apiKey, '').trim(),
        model: str(raw.model, '').trim(),
        reasoningEffort: str(raw.reasoningEffort, '').trim(),
    };
}

/** 副 API 列表容错。 */
export function normalizeCustomApis(value: unknown): CustomApiProfile[] {
    if (!Array.isArray(value)) {
        return [];
    }
    return value
        .map(normalizeCustomApi)
        .filter((p): p is CustomApiProfile => p !== null);
}

/** 生成一份新副 API。 */
export function createCustomApi(): CustomApiProfile {
    return {
        id: `api-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: '新副API',
        url: '',
        apiKey: '',
        model: '',
        reasoningEffort: '',
    };
}

/**
 * 读取设置。
 *
 * 配置列表 / 外观配色组走全局 KV（跨聊天一份）；
 * 生成前预览、并发上限这类小开关仍留在 extensionSettings。
 */
export async function loadSettings(c: StContext): Promise<SegSettings> {
    const base = defaults();
    try {
        const raw = c.extensionSettings?.[SETTINGS_KEY] as Partial<SegSettings> | undefined;
        if (raw && typeof raw === 'object') {
            base.confirmBeforeGenerate =
                typeof raw.confirmBeforeGenerate === 'boolean' ? raw.confirmBeforeGenerate : true;
            base.connectionConcurrency = normalizeConcurrency(raw.connectionConcurrency);
            base.cacheHistory = typeof raw.cacheHistory === 'boolean' ? raw.cacheHistory : true;
        }
    } catch (err) {
        console.warn('[seg] 读取 extensionSettings 失败:', err);
    }

    const [rawList, rawAppearance, rawCustomApis, rawCustomGraphics] = await Promise.all([
        readGlobalJson(KV_KEY_CONFIG_LIST),
        readGlobalJson(KV_KEY_APPEARANCE),
        readGlobalJson(KV_KEY_CUSTOM_APIS),
        readGlobalJson(KV_KEY_CUSTOM_GRAPHICS),
    ]);
    if (Array.isArray(rawList)) {
        base.configList = rawList
            .map(normalizeConfig)
            .filter((cfg): cfg is GenerateConfig => cfg !== null);
    }
    base.appearance = normalizeAppearance(rawAppearance);
    base.customApis = normalizeCustomApis(rawCustomApis);
    base.customGraphics = normalizeCustomGraphics(rawCustomGraphics);
    return base;
}

/**
 * 保存设置。
 *
 * 配置列表 / 外观写全局 KV（深拷贝快照，切断 Vue 响应式代理与落盘副本的联系）；
 * 小开关仍写 extensionSettings 并触发宿主保存。
 */
export async function saveSettings(c: StContext, s: SegSettings): Promise<void> {
    try {
        if (!c.extensionSettings) {
            c.extensionSettings = {};
        }
        c.extensionSettings[SETTINGS_KEY] = {
            confirmBeforeGenerate: s.confirmBeforeGenerate,
            connectionConcurrency: { ...s.connectionConcurrency },
            cacheHistory: s.cacheHistory,
        };
        c.saveSettingsDebounced?.();
    } catch (err) {
        console.warn('[seg] 保存 extensionSettings 失败:', err);
    }
    await Promise.all([
        writeGlobalJson(KV_KEY_CONFIG_LIST, s.configList),
        writeGlobalJson(KV_KEY_APPEARANCE, s.appearance),
        writeGlobalJson(KV_KEY_CUSTOM_APIS, s.customApis),
        writeGlobalJson(KV_KEY_CUSTOM_GRAPHICS, s.customGraphics),
    ]);
}

/** 导入结果。 */
export interface ImportResult {
    /** 新增的配置名。 */
    added: string[];
    /** 因同名被跳过的配置名。 */
    skipped: string[];
}

/** 导出文件的标识与版本。 */
export const EXPORT_FORMAT = 'tauritavern.seg.configGroup';
export const EXPORT_VERSION = 1;

/** 导出配置组：单条也可以，统一包成组，便于互相导入。 */
export function buildExportPayload(configs: GenerateConfig[]): Record<string, unknown> {
    return {
        format: EXPORT_FORMAT,
        version: EXPORT_VERSION,
        exportedAt: new Date().toISOString(),
        configList: configs.map((cfg) => ({ ...cfg })),
    };
}

/** 从导入数据里取出配置数组（兼容「单条配置」和「配置组」两种）。 */
function extractConfigList(raw: unknown): unknown[] {
    if (Array.isArray(raw)) {
        return raw;
    }
    if (!raw || typeof raw !== 'object') {
        return [];
    }
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.configList)) {
        return obj.configList as unknown[];
    }
    if (Array.isArray(obj.configs)) {
        return obj.configs as unknown[];
    }
    // 单条配置：有 name 之类字段就当成一条。
    return 'name' in obj || 'prefabReply' in obj ? [obj] : [];
}

/**
 * 导入配置（可以是单条，也可以是配置组），按名字去重。
 *
 * 同名视为同一条配置，直接跳过；不同名一律新增并换新 id，避免覆盖已有配置。
 */
export function importConfigs(existing: GenerateConfig[], raw: unknown): ImportResult {
    const added: string[] = [];
    const skipped: string[] = [];
    const usedNames = new Set(
        existing.map((cfg) => (cfg.name ?? '').trim()).filter((name) => name.length > 0),
    );
    for (const item of extractConfigList(raw)) {
        const parsed = normalizeConfig(item);
        if (!parsed) {
            continue;
        }
        const name = (parsed.name ?? '').trim() || '未命名';
        if (usedNames.has(name)) {
            skipped.push(name);
            continue;
        }
        usedNames.add(name);
        const fresh = createConfig();
        existing.push({ ...parsed, id: fresh.id, name });
        added.push(name);
    }
    return { added, skipped };
}

/** 生成一条新配置。 */
export function createConfig(): GenerateConfig {
    return {
        id: `cfg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: '新配置',
        enabled: true,
        presetMode: 'follow',
        presetName: '',
        apiMode: 'follow',
        customApiId: '',
        worldbooks: [],
        includeExternalWorldInfo: false,
        includeCharacterWorldInfo: true,
        readContextMode: 'tavernDefault',
        readContextFloors: DEFAULT_READ_FLOORS,
        chatClean: { keep: [], remove: [] },
        responseClean: { keep: [], remove: [] },
        prefabReply: DEFAULT_PREFAB_REPLY,
        insertMode: 'appendLast',
        autoExecuteEvery: 0,
        useCurrentFloorAsLast: false,
        antiTruncation: false,
        blockKeep: [],
        blockFind: '',
        blockReplace: '',
        mountRegex: '',
        kvKey: 'seg-record',
    };
}

