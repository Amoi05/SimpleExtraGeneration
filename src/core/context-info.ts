/**
 * 收集「本次生成」的配置指纹，供提示词预览窗展示。
 *
 * 这里只描述「插件这次按哪套配置组装」，不代表真实激活的世界书条目
 * （真实激活结果由宿主在 dry-run 时算出）。
 */

import type { GenerateConfig } from '../config';

export interface ContextInfo {
    /** 目标预设名（跟随当前时就是当前预设名）。 */
    preset: string;
    /** 连接别名：指定连接为连接显示名，跟随当前为当前实际连接显示名。 */
    connection: string;
    /** 连接是否为「跟随当前」（预览窗据此加后缀）。 */
    connectionFollow: boolean;
    /** 指定世界书名列表（未指定为空数组）。 */
    worldbooks: string[];
    /** 命中的世界书条目备注名。 */
    entryComment: string;
    /** 是否可手动重刷本次随机世界书词条。 */
    canRerollEntries: boolean;
    /** 是否读取外挂世界书（全局勾选）。 */
    includeExternalWorldInfo: boolean;
    /** 是否读取角色卡世界书（主要 + 本卡附加）。 */
    includeCharacterWorldInfo: boolean;
    /** 本卡世界书名（主要 + 附加），展示用。 */
    characterWorldbooks: string[];
}

/** 按配置 + 实际命中的预设 / 连接 / 条目信息组装展示用指纹。 */
export function getContextInfo(
    config: GenerateConfig,
    actualPreset: string,
    actualConnection: string,
    entryComment: string,
    hasSelectedEntries = !!entryComment,
    characterWorldbooks: string[] = [],
): ContextInfo {
    return {
        preset: actualPreset || '（未知）',
        connection: actualConnection || '（未识别）',
        connectionFollow: config.apiMode === 'follow',
        worldbooks: Array.isArray(config.worldbooks)
            ? config.worldbooks.map((r) => r.name).filter((n) => !!n)
            : [],
        entryComment,
        canRerollEntries:
            (config.worldbooks ?? []).some((r) => r.pickMode === 'random') && hasSelectedEntries,
        includeExternalWorldInfo: config.includeExternalWorldInfo === true,
        includeCharacterWorldInfo: config.includeCharacterWorldInfo === true,
        characterWorldbooks,
    };
}
