/**
 * 酒馆上下文统一入口。
 *
 * 铁律（见项目交底文档）：
 *   1. 不假设任何全局一定存在，全部 try/catch + 可选链兜底；
 *   2. 不直接写 window.extension_settings / window.eventSource 等裸全局——
 *      TauriTavern 实测这些在 window 上是 undefined，只有 getContext() 里有；
 *   3. 初始化 = APP_READY + 轮询兜底 + 幂等，任一步出错都只记日志，绝不抛给酒馆。
 */

import type { StContext, StEventSource } from '../types/st';

/** 初始化超时：超过这个时间仍拿不到上下文，就放弃等待（不阻塞界面）。 */
const READY_TIMEOUT_MS = 3500;
/** 轮询间隔。 */
const POLL_INTERVAL_MS = 250;

/**
 * 取酒馆上下文。任何情况下都不抛异常，拿不到返回 null。
 */
export function ctx(): StContext | null {
    try {
        const st = window.SillyTavern;
        if (!st || typeof st.getContext !== 'function') {
            return null;
        }
        return st.getContext() ?? null;
    } catch (err) {
        console.warn('[seg] 获取酒馆上下文失败:', err);
        return null;
    }
}

/** 取事件总线；拿不到返回 null。 */
export function eventSource(): StEventSource | null {
    return ctx()?.eventSource ?? null;
}

/**
 * 取事件名表。不同版本字段名可能是 eventTypes 或 event_types，两者都试。
 */
export function eventTypes(): Record<string, string> | null {
    const c = ctx();
    return c?.eventTypes ?? c?.event_types ?? null;
}

/**
 * 订阅酒馆事件。事件总线或事件名不存在时静默跳过，返回取消订阅函数。
 */
export function onEvent(type: string, handler: (...args: unknown[]) => void): () => void {
    const bus = eventSource();
    if (!bus) {
        console.warn(`[seg] 事件总线不可用，无法订阅 ${type}`);
        return () => {};
    }
    try {
        if (typeof bus.on === 'function') {
            bus.on(type, handler);
        } else {
            return () => {};
        }
        return () => {
            try {
                // 实测事件总线没有 off，只有 removeListener；两者都试一遍。
                if (typeof bus.removeListener === 'function') {
                    bus.removeListener(type, handler);
                } else if (typeof bus.off === 'function') {
                    bus.off(type, handler);
                }
            } catch {
                /* 取消订阅失败不影响主流程 */
            }
        };
    } catch (err) {
        console.warn(`[seg] 订阅 ${type} 失败:`, err);
        return () => {};
    }
}

let started = false;

/**
 * 插件初始化入口：幂等，只会执行一次。
 *
 * 触发方式（三路兜底，谁先到用谁）：
 *   1. APP_READY 事件；
 *   2. 轮询等待上下文可用；
 *   3. 超时后强制执行一次（让插件在异常环境下也能挂上 UI，而不是彻底消失）。
 */
export function onReady(init: () => void): void {
    const fire = (): void => {
        if (started) {
            return;
        }
        started = true;
        try {
            init();
        } catch (err) {
            // 插件内部错误只记录，绝不让异常冒泡拖垮酒馆。
            console.error('[seg] 初始化失败:', err);
        }
    };

    // 路径 1：APP_READY
    try {
        const types = eventTypes();
        const appReady = types?.APP_READY;
        if (appReady) {
            onEvent(appReady, fire);
        }
    } catch (err) {
        console.warn('[seg] 注册 APP_READY 失败:', err);
    }

    // 路径 2：轮询兜底
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
        if (started) {
            window.clearInterval(timer);
            return;
        }
        // 上下文已可用，或已超时 → 执行
        if (ctx() !== null || Date.now() - startedAt > READY_TIMEOUT_MS) {
            window.clearInterval(timer);
            fire();
        }
    }, POLL_INTERVAL_MS);
}
