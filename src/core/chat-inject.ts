/**
 * 结果落地：追加正文尾 / 替换某层特定位置 / 写入每聊天 KV。
 *
 * 全部走数据层（改 chat 数据并 saveChat，或走 handle.store），与预设 / 提示词完全解耦。
 */

import { ctx } from '../st/context';
import { extractBlocks, mountBlocks } from './block-inject';

/** 楼层号 → 数组下标：负数从末尾数（-1 最新），越界返回 -1。 */
function resolveFloorIndex(floor: number): number {
    const chat = ctx()?.chat;
    if (!Array.isArray(chat) || chat.length === 0) {
        return -1;
    }
    const n = Number.isFinite(floor) ? Math.floor(floor) : -1;
    const idx = n < 0 ? chat.length + n : n;
    return idx >= 0 && idx < chat.length ? idx : -1;
}

/** 把文本追加到某条消息正文末尾并保存；返回是否成功。 */
export async function appendToMessage(mesId: number, text: string): Promise<boolean> {
    const c = ctx();
    const chat = c?.chat;
    if (!c || !Array.isArray(chat)) {
        return false;
    }
    const msg = chat[mesId];
    if (!msg) {
        return false;
    }
    msg.mes = `${msg.mes ?? ''}\n\n${text}`;
    try {
        await c.saveChat?.();
    } catch (err) {
        console.warn('[seg] 保存聊天失败:', err);
        return false;
    }
    try {
        c.updateMessageBlock?.(mesId, msg);
    } catch {
        /* 渲染失败不影响数据写入 */
    }
    return true;
}

/**
 * 把结果里的块按锚点句子定位进指定楼层正文的段尾（见 block-inject.mountBlocks）。
 *
 * 只写这一层：锚点全部定位不到时块会兜底追加到正文末尾；正文完全没变化才返回 false。
 */
export async function mountBlocksToFloor(
    floor: number,
    text: string,
    blockKeep: string[],
    blockFind: string,
    blockReplace: string,
    mountRegex: string,
): Promise<boolean> {
    const c = ctx();
    const chat = c?.chat;
    if (!c || !Array.isArray(chat) || chat.length === 0) {
        return false;
    }
    const idx = resolveFloorIndex(floor);
    const msg = chat[idx];
    if (!msg) {
        return false;
    }
    const blocks = extractBlocks(text, blockKeep);
    if (blocks.length === 0) {
        console.warn('[seg] 返回里没有抽到任何块，跳过回插');
        return false;
    }
    const { text: next, mounted } = mountBlocks(
        msg.mes ?? '',
        mountRegex,
        blocks,
        blockFind,
        blockReplace,
    );
    if (next === (msg.mes ?? '')) {
        console.warn('[seg] 锚点与正文都没匹配上，正文未变化，跳过回插');
        return false;
    }
    if (mounted === 0) {
        console.warn(`[seg] ${blocks.length} 块锚点都没在正文里定位到，已按顺序追加到正文末尾`);
    } else if (mounted < blocks.length) {
        console.warn(`[seg] ${blocks.length - mounted} 块锚点未定位到，已追加到正文末尾`);
    }
    msg.mes = next;
    try {
        await c.saveChat?.();
    } catch (err) {
        console.warn('[seg] 保存聊天失败:', err);
        return false;
    }
    try {
        c.updateMessageBlock?.(idx, msg);
    } catch {
        /* 渲染失败不影响数据写入 */
    }
    return true;
}

/** 把结果写进当前聊天的 KV（每聊天独立，不膨胀聊天文件）。 */
export async function writeChatKv(key: string, value: unknown): Promise<boolean> {
    try {
        const api = (window.__TAURITAVERN__?.api as Record<string, unknown> | undefined)?.chat as
            | { current?: { handle?: () => { store?: { setJson?: (input: Record<string, unknown>) => Promise<unknown> } } } }
            | undefined;
        const handle = api?.current?.handle?.();
        const setJson = handle?.store?.setJson;
        if (typeof setJson !== 'function') {
            throw new Error('当前环境不支持 store.setJson');
        }
        await setJson({ namespace: 'seg', key: (key ?? '').trim() || 'record', value });
        return true;
    } catch (err) {
        console.warn('[seg] 写入聊天 KV 失败:', err);
        return false;
    }
}

