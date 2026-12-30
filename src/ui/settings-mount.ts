/**
 * 扩展设置区（#extensions_settings）里的 inline-drawer 入口。
 *
 * 抽屉里只放版本号和「复位悬浮球」按钮，真正的设置 UI 在悬浮面板里（SettingsWindow.vue）。
 * 容器可能尚未渲染，轮询等待，最多 ~10s；幂等。
 */

import { FAB_POS_KEY, FAB_RESET_EVENT } from '../core/fab-position';
import { PLUGIN_VERSION } from '../version';

const DRAWER_ID = 'seg-settings-card';
const POLL_INTERVAL_MS = 300;
const MAX_WAIT_MS = 10000;

let injected = false;

function resetFab(): void {
    localStorage.setItem(FAB_POS_KEY, JSON.stringify({ x: 0, y: 0 }));
    window.dispatchEvent(new CustomEvent(FAB_RESET_EVENT));
}

/** 注入设置区入口。幂等：容器未就绪时轮询等待。 */
export function mountSettingsCard(): void {
    if (injected) {
        return;
    }

    const tryInject = (): boolean => {
        const container = document.getElementById('extensions_settings');
        if (!container) {
            return false;
        }
        if (document.getElementById(DRAWER_ID)) {
            injected = true;
            return true;
        }

        const wrap = document.createElement('div');
        wrap.id = DRAWER_ID;
        wrap.className = 'extension_container';
        wrap.innerHTML = `
            <div class="inline-drawer">
                <div class="inline-drawer-toggle inline-drawer-header">
                    <b>AMOI-额外生成</b>
                    <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
                </div>
                <div class="inline-drawer-content">
                    <p class="seg-drawer-desc">v${PLUGIN_VERSION}</p>
                    <button type="button" class="seg-drawer-btn" data-seg-action="reset-fab">
                        <i class="fa-solid fa-arrows-rotate"></i> 悬浮球复位
                    </button>
                    <div class="seg-drawer-version"></div>
                </div>
            </div>
        `;
        wrap.querySelector('[data-seg-action="reset-fab"]')?.addEventListener('click', (e) => {
            e.preventDefault();
            try {
                resetFab();
            } catch (err) {
                console.warn('[seg] 复位悬浮球失败:', err);
            }
        });
        container.appendChild(wrap);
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
                console.warn('[seg] 等待扩展设置区容器超时，未注入 inline-drawer');
            }
        }
    }, POLL_INTERVAL_MS);
}
