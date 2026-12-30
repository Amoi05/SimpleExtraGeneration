/**
 * 自动执行：角色回复生成完毕后，按配置的间隔自动入队一次额外生成。
 *
 * 触发口径（用户约定）：
 *   - 只认酒馆原生生成完成：`MESSAGE_RECEIVED`（别的插件改楼层走 `MESSAGE_UPDATED` / `MESSAGE_EDITED`，
 *     不在这里监听 → 天然不触发）；扮演 / 静默生成按 type 排除，其余（下一条回复 / 重新生成 / 继续）都算；
 *   - 角色回复序号 c（从 1 数）满足 `c >= 2 && (c - 2) % n === 0` 才触发（n=1 每条都触发）；
 *   - 最新角色回复正文字数 < 500 视为错误返回，不触发；
 *   - 触发时强制「最后一层＝最新角色楼层」，忽略配置里的「屏幕所在楼层视为最新楼层」。
 *
 * 入队走 task-queue 的 enqueue，落地位置与手动生成一致；本模块只负责判定与提交。
 */

import { ctx, onEvent, eventTypes } from '../st/context';
import type { GenerateConfig, SegSettings } from '../config';
import { enqueue } from './task-queue';
import { latestCharFloor } from './current-floor';

/** 少于这个字数的角色回复视为错误返回，不触发自动执行。 */
const MIN_REPLY_CHARS = 500;

/** 触发自动执行时「不认」的 MESSAGE_RECEIVED type（扮演 / 静默生成等不该自动跟着跑的）。 */
const EXCLUDED_TYPES = new Set(['impersonate', 'quiet', 'first_message']);

interface AutoRunDeps {
    /** 取当前设置（每次触发都现读，配置可能在面板里刚改过）。 */
    getSettings: () => SegSettings;
}

/** 统计 chat 里角色回复（非 user / 非 system）的条数。 */
function countCharReplies(): number {
    const chat = ctx()?.chat;
    if (!Array.isArray(chat)) {
        return 0;
    }
    let count = 0;
    for (const msg of chat) {
        if (msg && msg.is_user !== true && msg.is_system !== true) {
            count += 1;
        }
    }
    return count;
}

/** 最新角色回复正文（去掉首尾空白后）的字数。 */
function latestReplyLength(): number {
    const chat = ctx()?.chat;
    const floor = latestCharFloor();
    if (!Array.isArray(chat) || floor < 0) {
        return 0;
    }
    return (chat[floor]?.mes ?? '').trim().length;
}

/** 自动执行用的配置副本：强制忽略「屏幕所在楼层视为最新楼层」。 */
function toAutoConfig(cfg: GenerateConfig): GenerateConfig {
    if (cfg.useCurrentFloorAsLast === false) {
        return cfg;
    }
    return { ...cfg, useCurrentFloorAsLast: false };
}

/**
 * 判断这条配置这次是否该触发：间隔命中 + 回复够长。
 * 序号 c 从 1 数，只有 c>=2 起算（第 2 条角色回复才开始）。
 */
function shouldTrigger(cfg: GenerateConfig, charCount: number, replyLength: number): boolean {
    if (!cfg.enabled || cfg.autoExecuteEvery <= 0) {
        return false;
    }
    if (charCount < 2) {
        return false;
    }
    if ((charCount - 2) % cfg.autoExecuteEvery !== 0) {
        return false;
    }
    if (replyLength < MIN_REPLY_CHARS) {
        return false;
    }
    return true;
}

/**
 * 启动自动执行监听。返回取消函数。
 *
 * 事件可能在上下文未就绪时就注册失败，这里用 onEvent 自带兜底；
 * 触发时再取一次 ctx，避免拿不到聊天数据。
 */
export function startAutoRun(deps: AutoRunDeps): () => void {
    const bus = ctx()?.eventSource;
    if (!bus) {
        console.warn('[seg] 事件总线不可用，自动执行未启动');
        return () => {};
    }
    const types = eventTypes();
    const eventName = types?.MESSAGE_RECEIVED;
    if (!eventName) {
        console.warn('[seg] 找不到 MESSAGE_RECEIVED 事件名，自动执行未启动');
        return () => {};
    }

    const handler = (...args: unknown[]): void => {
        try {
            const type = String(args[1] ?? '');
            // 只认原生生成完成；别的插件改楼层不走本事件，扮演 / 静默生成按 type 排除。
            if (type && EXCLUDED_TYPES.has(type)) {
                return;
            }
            if (!ctx()) {
                return;
            }
            const settings = deps.getSettings();
            const charCount = countCharReplies();
            const replyLength = latestReplyLength();
            for (const cfg of settings.configList) {
                if (!shouldTrigger(cfg, charCount, replyLength)) {
                    continue;
                }
                const autoCfg = toAutoConfig(cfg);
                const result = enqueue({ config: autoCfg });
                if (!result.ok) {
                    // 已在生成 / 排队 / 目标楼层异常等：自动执行静默跳过，不打扰用户。
                    console.warn(`[seg] 自动执行跳过（${cfg.name || '未命名'}）：${result.reason ?? '无法入队'}`);
                } else {
                    window.toastr?.info?.(`自动执行已入队（${cfg.name || '未命名'}）`);
                }
            }
        } catch (err) {
            console.warn('[seg] 自动执行判定失败:', err);
        }
    };

    return onEvent(eventName, handler);
}
