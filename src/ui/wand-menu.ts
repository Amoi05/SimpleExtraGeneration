/**
 * 魔棒菜单（#extensionsMenu）里的「额外生成」入口。
 *
 * 替代原来的扩展设置抽屉（inline-drawer）：那里只留版本号和复位按钮。
 * 现在统一挂到魔棒菜单里：
 *   - 点击一项 = 切换悬浮球显示 / 隐藏（状态存 localStorage，跨刷新保留）；
 *   - 显示时检查悬浮球坐标是否越界，越界就复位（与旧「悬浮球复位」同功能）。
 */

import { FAB_POS_KEY, FAB_RESET_EVENT, readFabPos } from '../core/fab-position';

const WAND_ITEM_ID = 'seg-wand-toggle';
const FAB_VISIBLE_KEY = 'seg.fabVisible';
const POLL_INTERVAL_MS = 300;
const MAX_WAIT_MS = 10000;

/** 悬浮球是否显示（localStorage 记忆，缺省显示）。App.vue 也读这个键。 */
export function isFabVisible(): boolean {
    try {
        const raw = localStorage.getItem(FAB_VISIBLE_KEY);
        return raw !== '0';
    } catch {
        return true;
    }
}

/** 设置悬浮球显隐并存 localStorage。 */
export function setFabVisible(visible: boolean): void {
    try {
        localStorage.setItem(FAB_VISIBLE_KEY, visible ? '1' : '0');
    } catch (err) {
        console.warn('[seg] 保存悬浮球显示状态失败:', err);
    }
}

/** 越界复位：悬浮球坐标超出可视范围就回到默认位（发复位事件，Fab.vue 接住重设）。 */
function resetFabIfOutOfBounds(): void {
    try {
        const pos = readFabPos();
        const w = window.innerWidth || 0;
        const h = window.innerHeight || 0;
        const out = pos.x < 0 || pos.y < 0 || pos.x > w || pos.y > h;
        if (out) {
            // 与旧抽屉复位同结构：写 0,0 再发事件，Fab 按当前视口夹取。
            localStorage.setItem(FAB_POS_KEY, JSON.stringify({ x: 0, y: 0 }));
            window.dispatchEvent(new CustomEvent(FAB_RESET_EVENT));
        }
    } catch (err) {
        console.warn('[seg] 悬浮球越界检查失败:', err);
    }
}

let injected = false;

/** 注入魔棒菜单项。幂等：容器未就绪时轮询等待。 */
export function mountWandMenu(): void {
    if (injected) {
        return;
    }

    const tryInject = (): boolean => {
        const menu = document.getElementById('extensionsMenu');
        if (!menu) {
            return false;
        }
        if (document.getElementById(WAND_ITEM_ID)) {
            injected = true;
            return true;
        }

        const container = document.createElement('div');
        container.className = 'extension_container';
        const item = document.createElement('div');
        item.id = WAND_ITEM_ID;
        item.className = 'list-group-item flex-container flexGap5 interactable';
        item.setAttribute('role', 'button');
        item.setAttribute('tabindex', '0');
        item.title = '显示 / 隐藏悬浮球';
        item.innerHTML =
            '<div class="fa-fw fa-solid fa-eye extensionsMenuExtensionButton"></div>' +
            '<span>SEG悬浮球</span>';
        item.addEventListener('click', () => {
            const next = !isFabVisible();
            setFabVisible(next);
            if (next) {
                resetFabIfOutOfBounds();
            }
            window.dispatchEvent(new CustomEvent('seg:fab-visibility-changed'));
            window.toastr?.info?.(next ? '悬浮球已显示' : '悬浮球已隐藏');
        });
        container.appendChild(item);
        menu.appendChild(container);
        injected = true;
        return true;
    };

    if (tryInject()) {
        return;
    }

    const startedAt = Date.now();
    const timer = window.setInterval(() => {
        if (tryInject() || Date.now() - startedAt > MAX_WAIT_MS) {
            window.clearInterval(timer);
            if (!injected) {
                console.warn('[seg] 等待魔棒菜单容器超时，未注入菜单项');
            }
        }
    }, POLL_INTERVAL_MS);
}
