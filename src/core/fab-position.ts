/**
 * 悬浮球位置：每设备一份，放在 localStorage，不写入 extensionSettings。
 * x = 距视口右侧距离，y = 距视口顶部距离。
 */

export interface FabPos {
    x: number;
    y: number;
}

export const FAB_POS_KEY = 'seg:fabPos';
export const FAB_RESET_EVENT = 'seg:reset-fab';

export function defaultFabPos(): FabPos {
    return {
        x: 12,
        y: Math.round(window.innerHeight * 0.35),
    };
}

function isFabPos(value: unknown): value is FabPos {
    if (!value || typeof value !== 'object') {
        return false;
    }
    const pos = value as Partial<FabPos>;
    return typeof pos.x === 'number' && Number.isFinite(pos.x)
        && typeof pos.y === 'number' && Number.isFinite(pos.y);
}

export function readFabPos(): FabPos {
    try {
        const raw = localStorage.getItem(FAB_POS_KEY);
        if (raw) {
            const parsed: unknown = JSON.parse(raw);
            if (isFabPos(parsed)) {
                return { x: parsed.x, y: parsed.y };
            }
        }
    } catch (err) {
        console.warn('[seg] 读取悬浮球位置失败:', err);
    }
    return defaultFabPos();
}

export function writeFabPos(pos: FabPos): void {
    try {
        localStorage.setItem(FAB_POS_KEY, JSON.stringify(pos));
    } catch (err) {
        console.warn('[seg] 保存悬浮球位置失败:', err);
    }
}

/** 按距右/距上定位；清掉 left/bottom，避免 fixed 元素被两边同时拉伸。 */
export function placeFabAt(el: HTMLElement, x: number, y: number): void {
    el.style.left = 'auto';
    el.style.bottom = 'auto';
    el.style.right = `${x}px`;
    el.style.top = `${y}px`;
}

function viewportIsUsable(): boolean {
    return typeof window !== 'undefined'
        && Number.isFinite(window.innerWidth)
        && Number.isFinite(window.innerHeight)
        && window.innerWidth > 0
        && window.innerHeight > 0;
}

/** 悬浮球可停放范围 */
const FAB_EDGE_MARGIN = 0;

export function clampFabPos(pos: FabPos, el: HTMLElement): FabPos {
    if (!viewportIsUsable()) {
        return { x: Math.max(0, pos.x), y: Math.max(0, pos.y) };
    }
    const maxX = Math.max(FAB_EDGE_MARGIN, window.innerWidth - el.offsetWidth - FAB_EDGE_MARGIN);
    const maxY = Math.max(FAB_EDGE_MARGIN, window.innerHeight - el.offsetHeight - FAB_EDGE_MARGIN);
    return {
        x: Math.min(Math.max(pos.x, FAB_EDGE_MARGIN), maxX),
        y: Math.min(Math.max(pos.y, FAB_EDGE_MARGIN), maxY),
    };
}
