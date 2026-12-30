import { onBeforeUnmount } from 'vue';

const TIP_BUBBLE_MS = 4000;

let tipButton: HTMLElement | null = null;
let tipBubble: HTMLElement | null = null;
let tipWrap: HTMLElement | null = null;
let tipTimer: number | null = null;

function hideTip(): void {
    if (tipTimer !== null) {
        window.clearTimeout(tipTimer);
        tipTimer = null;
    }
    tipButton?.classList.remove('seg-tip-on');
    // 定位在外层 wrap 上，要连 wrap 一起摘掉
    tipWrap?.remove();
    tipBubble?.remove();
    tipButton = null;
    tipBubble = null;
    tipWrap = null;
}

function showTip(button: HTMLElement, text: string): void {
    hideTip();
    // 外层只负责 fixed 定位与变量作用域，量尺寸看内层气泡本身
    const wrap = document.createElement('div');
    wrap.className = 'seg-tip-bubble-wrap';
    const bubble = document.createElement('div');
    bubble.className = 'seg-tip-bubble';
    const body = document.createElement('span');
    body.className = 'seg-tip-bubble-text';
    body.textContent = text;
    bubble.appendChild(body);
    wrap.appendChild(bubble);
    document.body.appendChild(wrap);
    button.classList.add('seg-tip-on');
    // 气泡挂在 body 上用 fixed 定位：不受面板 overflow 裁剪，也不会被更高层遮住
    const br = bubble.getBoundingClientRect();
    const btnRect = button.getBoundingClientRect();
    const margin = 6;
    let left = btnRect.left + btnRect.width / 2 - br.width / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - br.width - margin));
    let top = btnRect.top - br.height - 8;
    let below = false;
    if (top < margin) {
        top = btnRect.bottom + 8;
        below = true;
    }
    wrap.style.left = `${Math.round(left)}px`;
    wrap.style.top = `${Math.round(top)}px`;
    if (below) {
        bubble.classList.add('seg-tip-bubble-below');
    }
    // 箭头指向按钮中心
    const arrow = document.createElement('span');
    arrow.className = 'seg-tip-bubble-arrow';
    arrow.style.left = `${Math.round(btnRect.left + btnRect.width / 2 - left)}px`;
    bubble.appendChild(arrow);
    tipButton = button;
    tipBubble = bubble;
    tipWrap = wrap;
    tipTimer = window.setTimeout(hideTip, TIP_BUBBLE_MS);
}

/** 「？」点击后在上方弹气泡，几秒后自己收起；挂载时自动在卸载阶段清理。 */
export function useTipBubble() {
    /** 面板点击委托：「？」开合气泡，点别处收起。 */
    function onPanelClick(e: MouseEvent): void {
        const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-seg-action="tip"]');
        if (!target) {
            hideTip();
            return;
        }
        const text = target.dataset.segTip ?? '';
        if (tipButton === target) {
            hideTip();
            return;
        }
        showTip(target, text);
    }

    onBeforeUnmount(hideTip);

    return { onPanelClick, hideTip };
}
