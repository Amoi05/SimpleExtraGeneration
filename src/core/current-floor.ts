/**
 * 当前楼层 = 聊天区视口里可见的楼层（user / system 也算），取**最上面那一层**；
 * 如果停的是 user / system 层，就往前退到最近一个角色楼层
 * （例如停在 user 第 3 层 → 取 2 层的角色消息）。
 *
 * 宿主 getContext() 与 __TAURITAVERN__.api 都没有「当前楼层」字段（实测），
 * 只能读 #chat 里 .mes 的 DOM 位置；一层都看不见时退回最新一层角色楼层。
 */

import { ctx } from '../st/context';

function isCharMessage(msg: { is_user?: boolean; is_system?: boolean } | undefined): boolean {
    return !!msg && msg.is_user !== true && msg.is_system !== true;
}

/** 最新一层角色楼层的下标；没有返回 -1。 */
export function latestCharFloor(): number {
    const chat = ctx()?.chat;
    if (!Array.isArray(chat)) {
        return -1;
    }
    for (let i = chat.length - 1; i >= 0; i -= 1) {
        if (isCharMessage(chat[i])) {
            return i;
        }
    }
    return -1;
}

/** 视口内可见的楼层（不分角色），从上到下排序；拿不到 DOM 时返回空数组。 */
function visibleFloors(): number[] {
    const chat = ctx()?.chat;
    if (!Array.isArray(chat)) {
        return [];
    }
    const container = document.querySelector<HTMLElement>('#chat');
    if (!container) {
        return [];
    }
    const box = container.getBoundingClientRect();
    const hits: number[] = [];
    const nodes = container.querySelectorAll<HTMLElement>('.mes[mesid]');
    nodes.forEach((el) => {
        const mesid = Number(el.getAttribute('mesid'));
        if (!Number.isInteger(mesid) || !chat[mesid]) {
            return;
        }
        const rect = el.getBoundingClientRect();
        if (rect.height <= 0) {
            return;
        }
        // 视口内露出至少 2px 才算「看着它」。
        if (rect.bottom > box.top + 2 && rect.top < box.bottom - 2) {
            hits.push(mesid);
        }
    });
    return hits.sort((a, b) => a - b);
}

/** 从 from 往前走，找最近的角色楼层；找不到退回最新角色楼层。 */
function nearestCharFloorAtOrBefore(from: number): number {
    const chat = ctx()?.chat;
    if (Array.isArray(chat) && from >= 0) {
        for (let i = Math.min(from, chat.length - 1); i >= 0; i -= 1) {
            if (isCharMessage(chat[i])) {
                return i;
            }
        }
    }
    return latestCharFloor();
}

/** 当前楼层：视口最上面那层；停的是 user / system 就退到上一个角色楼层。 */
export function currentCharFloor(): number {
    const top = visibleFloors()[0];
    if (top === undefined) {
        return latestCharFloor();
    }
    return nearestCharFloorAtOrBefore(top);
}

/**
 * 当前物理楼层：视口最上面那层（user / system 也算，不退到角色层）；
 * 一层都看不见时退回最新一层，聊天为空返回 -1。悬浮球楼层数字用这个。
 */
export function currentFloorIndex(): number {
    const chat = ctx()?.chat;
    if (!Array.isArray(chat) || chat.length === 0) {
        return -1;
    }
    const top = visibleFloors()[0];
    if (top === undefined) {
        return chat.length - 1;
    }
    return top;
}
