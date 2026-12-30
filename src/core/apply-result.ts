/**
 * 生成结果落地：按配置的插入位置写回聊天。
 *
 * 从 App.vue 抽出来：队列执行时需要它，且落地前必须校验聊天身份与目标楼层。
 */

import { ctx } from '../st/context';
import type { GenerateConfig } from '../config';
import type { LockedChatRef, PreparedRun } from '../features/generate-config';
import { isSameChat, lockCurrentChat } from '../features/generate-config';
import { appendToMessage, mountBlocksToFloor, writeChatKv } from './chat-inject';

/**
 * 落地前的校验：聊天还是不是发起时那个，目标楼层是否还在。
 *
 * chatKv 用不到楼层，只校验聊天；其它插入位置要求 targetFloor 仍在数组范围内。
 */
export function checkLanding(
    cfg: GenerateConfig,
    run: PreparedRun,
): { ok: true } | { ok: false; reason: string } {
    if (!isSameChat(run.lockedChat, lockCurrentChat())) {
        return { ok: false, reason: '生成期间切换了聊天，结果未写入。' };
    }
    if (cfg.insertMode === 'chatKv') {
        return { ok: true };
    }
    const chat = ctx()?.chat;
    if (!Array.isArray(chat)) {
        return { ok: false, reason: '聊天数据不可用，结果未写入。' };
    }
    const floor = run.targetFloor;
    if (!Number.isInteger(floor) || floor < 0 || floor >= chat.length) {
        return { ok: false, reason: `目标楼层（第 ${floor} 层）已不存在，结果未写入。` };
    }
    return { ok: true };
}

/**
 * 按配置的插入位置落地结果。
 *
 * 目标楼层用生成时锁定的值，不重新读当前楼层；聊天身份也先校验。
 */
export async function applyResult(
    cfg: GenerateConfig,
    run: PreparedRun,
    text: string,
): Promise<boolean> {
    const check = checkLanding(cfg, run);
    if (!check.ok) {
        window.toastr?.error?.(check.reason);
        console.warn('[seg] 落地校验未通过，跳过写入:', {
            configId: cfg.id,
            targetFloor: run.targetFloor,
            locked: run.lockedChat as LockedChatRef,
            reason: check.reason,
        });
        return false;
    }
    switch (cfg.insertMode) {
        case 'replaceInFloor':
            // 用生成时锁定的目标楼层，生成期间滚动楼层不影响落地位置。
            return mountBlocksToFloor(
                run.targetFloor,
                text,
                cfg.blockKeep,
                cfg.blockFind,
                cfg.blockReplace,
                cfg.mountRegex,
            );
        case 'chatKv':
            return writeChatKv(cfg.kvKey, { text, at: Date.now(), config: cfg.name });
        default:
            // 追加到生成时锁定的最后一条消息，而不是落地时重新取「当前最后一条」。
            return appendToMessage(run.targetFloor, text);
    }
}
