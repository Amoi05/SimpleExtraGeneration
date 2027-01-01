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

/** 一条图标（悬浮球图形）：形状来源 + 每个图标自己的楼层显隐 / 位移 / 生成动画。 */
export interface CustomGraphic {
    /** 唯一 id。 */
    id: string;
    /** 名字（空串表示未命名；图标行显示名字首字，空则显示序号）。 */
    name: string;
    /** 图形来源。 */
    source: CustomGraphicSource;
    /** 生成动画样式。 */
    fabAnim: FabAnimStyle;
    /** 自定义动画 CSS（fabAnim === 'custom' 时生效，可含 @keyframes）。 */
    fabAnimCss: string;
    /** 是否隐藏楼层数字（只隐藏显示，数值仍保留）。 */
    fabHideFloor: boolean;
    /** 楼层数字相对球中心的横向偏移（px，往右为正）。 */
    fabFloorX: number;
    /** 楼层数字相对球中心的纵向偏移（px，往下为正）。 */
    fabFloorY: number;
}

/** 生成动画样式：变速旋转 / 匀速旋转 / 不旋转 / 弹性缩放 / 呼吸光 / 自定义 CSS。 */
export type FabAnimStyle = 'spin' | 'spin-fix' | 'none' | 'pulse' | 'breath' | 'custom';

/** 阴影位置/模糊参数：和阴影色一起组合成 drop-shadow(x y blur color)。 */
export interface FabGlowShadow {
    /** 水平偏移（px，往右为正）。 */
    fabGlowX: number;
    /** 垂直偏移（px，往下为正）。 */
    fabGlowY: number;
    /** 模糊半径（px）。 */
    fabGlowBlur: number;
}

/** 内置默认图标（骰子 / 毛线球）的稳定 id，fabIcon 与配色组都引用它。 */
export const DEFAULT_GRAPHIC_DICE_ID = 'seg-dice';
export const DEFAULT_GRAPHIC_YARN_ID = 'seg-yarn';

/** 一套配色组：悬浮球四色 + 阴影参数 + 用哪个图标，可多套存进全局 KV。 */
export interface ColorPalette extends AppearanceColors, FabGlowShadow {
    /** 唯一 id。 */
    id: string;
    /** 用哪条图标（CustomGraphic id）。 */
    fabIcon: string;
}

/** 外观设置：悬浮球四色、阴影参数、图标与球尺寸（动画 / 楼层显隐位移都挂在图标自己身上）。 */
export interface AppearanceSettings extends AppearanceColors, FabGlowShadow {
    /** 当前悬浮球图标（CustomGraphic id）。 */
    fabIcon: string;
    /** 悬浮球尺寸（px，球外框边长）。 */
    fabSize: number;
}

/** 楼层数字偏移的可调范围（px）。 */
export const FAB_FLOOR_OFF_MIN = -80;
export const FAB_FLOOR_OFF_MAX = 80;

/** 悬浮球默认尺寸与可调范围（px）。 */
export const DEFAULT_FAB_SIZE = 44;
export const FAB_SIZE_MIN = 28;
export const FAB_SIZE_MAX = 72;

/** 阴影位置/模糊默认值与可调范围。 */
export const DEFAULT_FAB_GLOW_BLUR = 10;
export const FAB_GLOW_OFF_MIN = -40;
export const FAB_GLOW_OFF_MAX = 40;
export const FAB_GLOW_BLUR_MIN = 0;
export const FAB_GLOW_BLUR_MAX = 50;

/** 外观默认值：球三色跟随酒馆主题，阴影色默认空串（不发光），默认用骰子图标。 */
export function defaultAppearance(): AppearanceSettings {
    return {
        fabText: FOLLOW_APPEARANCE_COLORS.fabText,
        fabFrom: FOLLOW_APPEARANCE_COLORS.fabFrom,
        fabTo: FOLLOW_APPEARANCE_COLORS.fabTo,
        fabIcon: DEFAULT_GRAPHIC_DICE_ID,
        fabGlowColor: '',
        fabGlowX: 0,
        fabGlowY: 0,
        fabGlowBlur: DEFAULT_FAB_GLOW_BLUR,
        fabSize: DEFAULT_FAB_SIZE,
    };
}

/** 生成动画容错：只认六种，否则回默认变速旋转。 */
function normalizeFabAnim(value: unknown): FabAnimStyle {
    return value === 'spin-fix' || value === 'none' || value === 'pulse' || value === 'breath' || value === 'custom'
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

/** 阴影参数容错：缺省回默认值，越界夹回范围。 */
function normalizeFabGlowShadow(value: unknown): FabGlowShadow {
    const raw = (value && typeof value === 'object' ? value : {}) as Partial<FabGlowShadow>;
    return {
        fabGlowX: clampInt(raw.fabGlowX, FAB_GLOW_OFF_MIN, FAB_GLOW_OFF_MAX, 0),
        fabGlowY: clampInt(raw.fabGlowY, FAB_GLOW_OFF_MIN, FAB_GLOW_OFF_MAX, 0),
        fabGlowBlur: clampInt(raw.fabGlowBlur, FAB_GLOW_BLUR_MIN, FAB_GLOW_BLUR_MAX, DEFAULT_FAB_GLOW_BLUR),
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
        ...normalizeFabGlowShadow(raw),
        fabIcon: normalizeFabIcon(raw.fabIcon),
        fabSize: clampInt(raw.fabSize, FAB_SIZE_MIN, FAB_SIZE_MAX, base.fabSize),
    };
}

/** 配色组容错：id 存在即认，四色缺省回退主题，阴影缺省回默认，图标缺省骰子。 */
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
        ...normalizeFabGlowShadow(raw),
        id,
        fabIcon: normalizeFabIcon(raw.fabIcon),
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
    return {
        id,
        name: typeof raw.name === 'string' ? raw.name.trim() : '',
        source,
        fabAnim: normalizeFabAnim(raw.fabAnim),
        fabAnimCss: typeof raw.fabAnimCss === 'string' ? raw.fabAnimCss : '',
        fabHideFloor: raw.fabHideFloor === true,
        fabFloorX: clampInt(raw.fabFloorX, FAB_FLOOR_OFF_MIN, FAB_FLOOR_OFF_MAX, 0),
        fabFloorY: clampInt(raw.fabFloorY, FAB_FLOOR_OFF_MIN, FAB_FLOOR_OFF_MAX, 0),
    };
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
        fabAnim: 'spin',
        fabAnimCss: '',
        fabHideFloor: false,
        fabFloorX: 0,
        fabFloorY: 0,
    };
}

/** 默认骰子图标（原「几何体」）的 SVG 内层形状。 */
const DEFAULT_DICE_SVG = [
    '<path d="M13 175 L295 0 L295 136 Z"/>',
    '<path d="M309 0 L591 175 L309 136 Z"/>',
    '<path d="M0 190 L285 150 L112 436 Z"/>',
    '<path d="M319 150 L604 190 L491 436 Z"/>',
    '<path d="M122 445 L302 148 L481 445 Z"/>',
    '<path d="M1 223 L103 449 L11 527 Z"/>',
    '<path d="M603 223 L501 449 L593 527 Z"/>',
    '<path d="M18 538 L111 461 L277 678 Z"/>',
    '<path d="M493 461 L586 538 L327 678 Z"/>',
    '<path d="M126 459 L478 459 L302 690 Z"/>',
].join('');

/** 默认毛线球图标的 SVG 内层形状。 */
const DEFAULT_YARN_SVG = [
    '<path d="M 388 77 Q 386 74 367.5 68 Q 349 62 329.5 74.5 Q 310 87 287 114.5 Q 264 142 252.5 161 Q 241 180 228.5 211.5 Q 216 243 217.5 285.5 Q 219 328 209.5 317.5 Q 200 307 198 286 Q 196 265 202.5 240.5 Q 209 216 223 180 Q 237 144 245 133.5 Q 253 123 273.5 103.5 Q 294 84 296 75 Q 298 66 294 63.5 Q 290 61 263.5 70.5 Q 237 80 231 84.5 Q 225 89 213 105 Q 201 121 196 130.5 Q 191 140 174 191.5 Q 157 243 156 271 Q 155 299 150.5 292 Q 146 285 147 250.5 Q 148 216 154 202 Q 160 188 163 173.5 Q 166 159 177 141 Q 188 123 199 113 Q 210 103 214 92 Q 218 81 213.5 79 Q 209 77 195 81 Q 181 85 162 99.5 Q 143 114 133.5 130.5 Q 124 147 123 156.5 Q 122 166 112.5 195.5 Q 103 225 103 257.5 Q 103 290 111.5 306.5 Q 120 323 125 326.5 Q 130 330 135.5 330.5 Q 141 331 146 328.5 Q 151 326 154.5 321 Q 158 316 165.5 330.5 Q 173 345 182.5 351 Q 192 357 202.5 355 Q 213 353 217.5 343.5 Q 222 334 231 351 Q 240 368 244.5 372.5 Q 249 377 255 379.5 Q 261 382 270 379.5 Q 279 377 282.5 367.5 Q 286 358 278 346.5 Q 270 335 264 321 Q 258 307 258 279.5 Q 258 252 262.5 238.5 Q 267 225 287.5 190 Q 308 155 323.5 137 Q 339 119 363.5 103 Q 388 87 389 83.5 Q 390 80 388 77 Z"/>',
    '<path d="M 398.5 106.5 Q 393 113 395 123 Q 397 133 403.5 136.5 Q 410 140 422.5 140 Q 435 140 450.5 145 Q 466 150 473 144 Q 480 138 472 126 Q 464 114 448 106 Q 432 98 418 99 Q 404 100 398.5 106.5 Z"/>',
    '<path d="M 339.5 154.5 Q 323 163 319.5 168 Q 316 173 315.5 178.5 Q 315 184 317.5 189 Q 320 194 325 197.5 Q 330 201 315.5 208.5 Q 301 216 295 225.5 Q 289 235 291 245.5 Q 293 256 302.5 260.5 Q 312 265 296 273.5 Q 280 282 274 287.5 Q 268 293 266 301.5 Q 264 310 266.5 316 Q 269 322 276 325.5 Q 283 329 287 328.5 Q 291 328 301 320.5 Q 311 313 325 307 Q 339 301 367 301 Q 395 301 408 305.5 Q 421 310 456 330.5 Q 491 351 509.5 367 Q 528 383 543 406.5 Q 558 430 564.5 430.5 Q 571 431 577.5 412 Q 584 393 583 389.5 Q 582 386 570.5 369.5 Q 559 353 531.5 330 Q 504 307 485 295.5 Q 466 284 434.5 271.5 Q 403 259 360.5 260.5 Q 318 262 327.5 253 Q 337 244 349 241.5 Q 361 239 371 239 Q 381 239 405.5 245.5 Q 430 252 466 266 Q 502 280 512.5 288 Q 523 296 542 316 Q 561 336 570.5 338.5 Q 580 341 582.5 337 Q 585 333 575 305.5 Q 565 278 545 261 Q 525 244 515.5 239 Q 506 234 453 216.5 Q 400 199 373.5 198.5 Q 347 198 354 193.5 Q 361 189 395.5 190 Q 430 191 444 197 Q 458 203 472.5 206 Q 487 209 505 220 Q 523 231 533 242 Q 543 253 554 257 Q 565 261 567 256.5 Q 569 252 565.5 239 Q 562 226 547 206 Q 532 186 515.5 176.5 Q 499 167 489.5 166 Q 480 165 450.5 155.5 Q 421 146 388.5 146 Q 356 146 339.5 154.5 Z"/>',
    '<path d="M 101 173 Q 95 166 83 174 Q 71 182 63 198 Q 55 214 56 228 Q 57 242 65 248 Q 73 254 81.5 251.5 Q 90 249 93.5 242.5 Q 97 236 97 223.5 Q 97 211 102 195.5 Q 107 180 101 173 Z"/>',
    '<path d="M 38.5 258.5 Q 32 258 25.5 277 Q 19 296 31 315.5 Q 43 335 69.5 357.5 Q 96 380 116.5 392.5 Q 137 405 168.5 417.5 Q 200 430 242.5 428.5 Q 285 427 275.5 436 Q 266 445 254 447.5 Q 242 450 232 450 Q 222 450 197.5 443.5 Q 173 437 137 423 Q 101 409 90.5 401 Q 80 393 61 373 Q 42 353 32.5 350.5 Q 23 348 20.5 352 Q 18 356 28 383.5 Q 38 411 58 428 Q 78 445 87.5 450 Q 97 455 150 472.5 Q 203 490 229.5 490.5 Q 256 491 249 495.5 Q 242 500 207.5 499 Q 173 498 144.5 489 Q 116 480 98 469 Q 80 458 70 447 Q 60 436 49 432 Q 38 428 36 432.5 Q 34 437 37.5 450 Q 41 463 56 483 Q 71 503 87.5 512.5 Q 104 522 113.5 523 Q 123 524 152.5 533.5 Q 182 543 214.5 543 Q 247 543 263.5 534.5 Q 280 526 283.5 521 Q 287 516 287.5 510.5 Q 288 505 285.5 500 Q 283 495 278 491.5 Q 273 488 287.5 480.5 Q 302 473 308 463.5 Q 314 454 312 443.5 Q 310 433 300.5 428.5 Q 291 424 312.5 410.5 Q 334 397 336.5 391 Q 339 385 336.5 376 Q 334 367 324.5 363.5 Q 315 360 303.5 368 Q 292 376 278 382 Q 264 388 236 388 Q 208 388 195 383.5 Q 182 379 147 358.5 Q 112 338 93.5 322 Q 75 306 60 282.5 Q 45 259 38.5 258.5 Z"/>',
    '<path d="M 486 371 Q 479 362 469 360.5 Q 459 359 452 366.5 Q 445 374 437.5 359 Q 430 344 420.5 338 Q 411 332 400.5 334 Q 390 336 385.5 345.5 Q 381 355 367.5 333.5 Q 354 312 347.5 309.5 Q 341 307 333 309 Q 325 311 321 321 Q 317 331 325 342.5 Q 333 354 339 368 Q 345 382 345 409.5 Q 345 437 340.5 450.5 Q 336 464 315.5 499 Q 295 534 279.5 552 Q 264 570 240 585.5 Q 216 601 215.5 607.5 Q 215 614 234.5 620.5 Q 254 627 273.5 614.5 Q 293 602 316 574.5 Q 339 547 350.5 528 Q 362 509 374.5 477.5 Q 387 446 385.5 403.5 Q 384 361 393.5 371.5 Q 403 382 405 403 Q 407 424 400.5 448.5 Q 394 473 380 509 Q 366 545 358 555.5 Q 350 566 330 585 Q 310 604 307.5 613.5 Q 305 623 309 625.5 Q 313 628 340.5 618 Q 368 608 385 588 Q 402 568 407 558.5 Q 412 549 429 497.5 Q 446 446 447 418 Q 448 390 452.5 397 Q 457 404 456 438.5 Q 455 473 446 501.5 Q 437 530 426 548 Q 415 566 404 576 Q 393 586 389 597 Q 385 608 389.5 610 Q 394 612 408 608 Q 422 604 440.5 590 Q 459 576 469 559 Q 479 542 480 532.5 Q 481 523 490.5 493.5 Q 500 464 500 431.5 Q 500 399 496.5 389.5 Q 493 380 486 371 Z"/>',
    '<path d="M 538 441 Q 530 435 521.5 437.5 Q 513 440 509.5 446.5 Q 506 453 506 465.5 Q 506 478 501 493.5 Q 496 509 502 516 Q 508 523 520 515 Q 532 507 540 491 Q 548 475 547 461 Q 546 447 538 441 Z"/>',
    '<path d="M 129 544 Q 124 548 124.5 553.5 Q 125 559 132 567 Q 139 575 155 583 Q 171 591 185 590 Q 199 589 205 581 Q 211 573 208.5 564.5 Q 206 556 199.5 552.5 Q 193 549 180.5 549 Q 168 549 156.5 544 Q 145 539 139.5 539.5 Q 134 540 129 544 Z"/>',
].join('');

/** 下载后默认给的两条图标：骰子与毛线球（可按普通图标删除 / 编辑）。 */
export function createDefaultGraphics(): CustomGraphic[] {
    return [
        {
            id: DEFAULT_GRAPHIC_DICE_ID,
            name: '🎲六面骰',
            source: { kind: 'svg', svg: DEFAULT_DICE_SVG },
            fabAnim: 'spin',
            fabAnimCss: '',
            fabHideFloor: false,
            fabFloorX: 0,
            fabFloorY: 0,
        },
        {
            id: DEFAULT_GRAPHIC_YARN_ID,
            name: '🧶毛线球',
            source: { kind: 'svg', svg: DEFAULT_YARN_SVG },
            fabAnim: 'spin',
            fabAnimCss: '',
            fabHideFloor: false,
            fabFloorX: 0,
            fabFloorY: 0,
        },
    ];
}

/** 图标容错：返回自定义图形 id；旧预设字符串映射到内置默认图形。 */
function normalizeFabIcon(value: unknown): string {
    if (value === 'yarn') {
        return DEFAULT_GRAPHIC_YARN_ID;
    }
    if (value === 'geometry') {
        return DEFAULT_GRAPHIC_DICE_ID;
    }
    if (value && typeof value === 'object') {
        const custom = (value as { custom?: unknown }).custom;
        if (typeof custom === 'string' && custom.trim()) {
            return custom.trim();
        }
    }
    return DEFAULT_GRAPHIC_DICE_ID;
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
    // 首次（或列表被删空）时给两条内置图标，之后可自由删除。
    if (base.customGraphics.length === 0) {
        base.customGraphics = createDefaultGraphics();
    }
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

