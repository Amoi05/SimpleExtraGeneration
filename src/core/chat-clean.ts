/**
 * 聊天正文清洗：按配置的正则规则处理原文。
 *
 * 语义（按用户约定）：
 *   1. keep（保留）：逐条正则去原文里找匹配，命中的片段按「规则顺序 + 出现顺序」收集起来作为结果；
 *      keep 为空、或填了规则但一条都没命中 → 不做保留，结果就是原文（后面继续剔除）。
 *   2. remove（剔除）：在 keep 结果（或原文）上把匹配到的片段删掉。
 *
 * 例：两层正文原文里，keep = [<content>…</content>, <env_status>…</env_status>]，
 * remove = [<secret>…</secret>]，最终只留下 content 与 env_status 的片段。
 *
 * 正则一律按「不区分大小写 + 多行」编译，单条写错只记日志并跳过，不影响其它规则。
 */

import type { ChatCleanRules } from '../config';
import { ctx } from '../st/context';

/** 拆开一条聊天消息时用到的字段。 */
export interface ChatMessageLike {
    name?: string;
    is_user?: boolean;
    is_system?: boolean;
    mes?: string;
}

/**
 * 把一条正则源码编译成 RegExp。非法正则返回 null（调用方跳过）。
 */
function compileRule(source: string): RegExp | null {
    const text = source.trim();
    if (!text) {
        return null;
    }
    try {
        return new RegExp(text, 'gims');
    } catch (err) {
        console.warn(`[seg] 清洗正则无效，已跳过：${text}`, err);
        return null;
    }
}

/**
 * 按规则清洗单条正文。
 *
 * @param text 原始正文
 * @param rules 保留 / 剔除规则
 */
export function cleanText(text: string, rules: ChatCleanRules | undefined): string {
    if (!text) {
        return '';
    }
    if (!rules) {
        return text;
    }

    // 第 1 步：保留。把所有 keep 命中的片段按「规则顺序 → 出现顺序」拼起来。
    const keepRegexes = (rules.keep ?? [])
        .map(compileRule)
        .filter((re): re is RegExp => re !== null);

    let result = text;
    if (keepRegexes.length > 0) {
        const parts: string[] = [];
        for (const re of keepRegexes) {
            re.lastIndex = 0;
            for (const match of text.matchAll(re)) {
                // 有捕获组就只留第一组内容（<content>(.*?)</content> → 只要正文），
                // 没有捕获组则保留整个匹配片段。
                const piece = match[1] !== undefined ? match[1] : match[0];
                if (piece) {
                    parts.push(piece);
                }
            }
        }
        // 一条都没命中＝这层没有可抽的字段，整层原文继续送去剔除，不清空这层。
        result = parts.length > 0 ? parts.join('\n') : text;
    }

    // 第 2 步：剔除。在保留结果上删掉匹配片段。
    for (const re of (rules.remove ?? []).map(compileRule)) {
        if (re) {
            result = result.replace(re, '');
        }
    }

    // 剔除后可能出现连续空行，收紧一下。
    return result.replace(/\n{3,}/g, '\n\n').trim();
}

/** 单层正文的清洗结果（供测试按钮展示）。 */
export interface ChatCleanPreview {
    /** 清洗后的文本。 */
    text: string;
    /** 原文本长度。 */
    rawLength: number;
    /** 清洗后长度。 */
    cleanLength: number;
    /** 命中的保留片段数。 */
    keptCount: number;
    /** 是否为 user 楼层。 */
    isUser: boolean;
    /** 消息作者名。 */
    name: string;
}

/** 一段文本的清洗结果（返回内容测试用）。 */
export interface CleanResultPreview {
    text: string;
    rawLength: number;
    cleanLength: number;
    keptCount: number;
}

/** 数据层一条消息的角色（宿主 promptInputs.messages 也用 user / assistant / system 这套口径）。 */
export function roleOfChat(msg: ChatMessageLike | undefined): 'user' | 'assistant' | 'system' {
    const anyMsg = msg as { is_system?: unknown } | undefined;
    if (anyMsg?.is_system === true) {
        return 'system';
    }
    return msg?.is_user === true ? 'user' : 'assistant';
}

/** 真实聊天里最后一个「角色（非 user / 非 system）」楼层下标；没有返回 -1。 */
export function lastCharacterFloorIndex(chat: ChatMessageLike[] | undefined): number {
    if (!Array.isArray(chat)) {
        return -1;
    }
    for (let i = chat.length - 1; i >= 0; i -= 1) {
        if (roleOfChat(chat[i]) === 'assistant') {
            return i;
        }
    }
    return -1;
}

/**
 * 读从 anchor 往前数 N 层的**保存原文**（没经过酒馆 prompt 正则），逐层按自有规则清洗。
 *
 * @param anchor 作为「最后一层」的真实 chat 下标（默认取最后一个角色楼层）
 *
 * 「最后一层」永远对齐角色楼层：从锚点继续往前的 user / system / assistant 都按真实楼层数算，
 * 所以 n=3 读的是 user → assistant → user 这种尾巴，而不是被 system 气泡顶掉一层。
 *
 * 返回的是「真实 chat 索引 → 清洗后文本」，调用方据此覆写 frozen.promptInputs.messages 里对应层。
 */
export function cleanRecentFloors(
    rules: ChatCleanRules | undefined,
    floors: number,
    anchor?: number,
): Map<number, string> {
    const out = new Map<number, string>();
    const chat = ctx()?.chat as ChatMessageLike[] | undefined;
    if (!Array.isArray(chat) || chat.length === 0) {
        return out;
    }
    let end = -1;
    if (typeof anchor === 'number' && Number.isFinite(anchor)) {
        end = Math.min(chat.length - 1, Math.max(0, Math.floor(anchor)));
        while (end >= 0 && roleOfChat(chat[end]) !== 'assistant') {
            end -= 1;
        }
    }
    if (end < 0) {
        end = lastCharacterFloorIndex(chat);
    }
    if (end < 0) {
        return out;
    }
    const count = Math.max(1, Math.floor(Number(floors) || 1));
    const start = Math.max(0, end - count + 1);
    for (let i = start; i <= end; i += 1) {
        out.set(i, cleanText(chat[i]?.mes ?? '', rules));
    }
    return out;
}

/** 清洗一段外部文本（生成返回内容），规则与生成前完全一致。 */
export function previewCleanedText(
    text: string,
    rules: ChatCleanRules | undefined,
): CleanResultPreview {
    const raw = text ?? '';
    const cleaned = cleanText(raw, rules);
    return {
        text: cleaned,
        rawLength: raw.length,
        cleanLength: cleaned.length,
        keptCount: countKept(raw, rules),
    };
}

/**
 * 取出最新一层「角色（非 user）」消息，按规则清洗后返回。
 * 没有可用楼层时返回 null。
 */
export function previewLatestCleaned(rules: ChatCleanRules | undefined): ChatCleanPreview | null {
    const chat = ctx()?.chat;
    if (!Array.isArray(chat) || chat.length === 0) {
        return null;
    }
    // 从后往前找第一条非 user 且有正文的消息。
    for (let i = chat.length - 1; i >= 0; i -= 1) {
        const msg = chat[i] as ChatMessageLike | undefined;
        if (!msg || msg.is_user || typeof msg.mes !== 'string' || !msg.mes.trim()) {
            continue;
        }
        const raw = msg.mes;
        const text = cleanText(raw, rules);
        return {
            text,
            rawLength: raw.length,
            cleanLength: text.length,
            keptCount: countKept(raw, rules),
            isUser: false,
            name: msg.name ?? 'AI',
        };
    }
    return null;
}

/** 统计保留规则在该文本里共命中多少片段（用于测试面板提示）。 */
function countKept(text: string, rules: ChatCleanRules | undefined): number {
    if (!rules || (rules.keep ?? []).length === 0) {
        return 0;
    }
    let total = 0;
    for (const re of (rules.keep ?? []).map(compileRule)) {
        if (!re) {
            continue;
        }
        for (const match of text.matchAll(re)) {
            if (match[0]) {
                total += 1;
            }
        }
    }
    return total;
}

