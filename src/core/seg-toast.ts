/**
 * 插件自绘轻量 toast：挂在最高 z-index，不会被插件弹窗（2100000）压住。
 * 跟随酒馆主题四色变量；只做一次性提示，不落盘、不依赖宿主 toastr。
 */

export type SegToastKind = 'info' | 'success' | 'warning' | 'error';

const CONTAINER_ID = 'seg-toast-layer';
const AUTO_DISMISS_MS = 2200;

function ensureContainer(): HTMLElement {
    let el = document.getElementById(CONTAINER_ID);
    if (!el) {
        el = document.createElement('div');
        el.id = CONTAINER_ID;
        el.className = 'seg-toast-layer';
        document.body.appendChild(el);
    }
    return el;
}

/** 显示一条 toast（底部居中，自动消失）。 */
export function showSegToast(text: string, kind: SegToastKind = 'info'): void {
    try {
        const container = ensureContainer();
        const item = document.createElement('div');
        item.className = `seg-toast seg-toast-${kind}`;
        item.textContent = text;
        container.appendChild(item);
        // 强制回流后再加显隐 class，触发过渡动画。
        void item.offsetWidth;
        item.classList.add('seg-toast-show');
        window.setTimeout(() => {
            item.classList.remove('seg-toast-show');
            window.setTimeout(() => item.remove(), 220);
        }, AUTO_DISMISS_MS);
    } catch (err) {
        console.warn('[seg] 显示 toast 失败:', err);
    }
}
