/**
 * 联动 AMOI-ComfyUI（SimpleComfy）。
 *
 * 只做两件事：
 *   1. 检测 SimpleComfy 是否已加载启用（新版把设置面板嵌进背景抽屉 #Backgrounds，标记 data-scu-embedded="1"）；
 *   2. 一键点击当前楼层里所有「未出图且空闲」槽位的生图按钮（走它自己的全局 click 委托触发生图）。
 *
 * 不直接调用 SimpleComfy 内部函数——它没有对外导出，按钮点击是它自己绑定的唯一稳定入口。
 */

/**
 * SimpleComfy 初始化时才会把设置面板嵌进背景抽屉并打上 data-scu-embedded 标记，
 * 扩展被关掉后这些 DOM 不复存在。不能用 extensionSettings 判断：那个配置对象关掉扩展后仍然留在 settings.json 里。
 * 旧版挂过 #scu-settings-drawer，这里一并兼容。
 */
const COMFY_EMBED_SELECTOR = '#Backgrounds[data-scu-embedded="1"], #scu-settings-drawer, .scu-settings-view';

/** SimpleComfy 是否已加载启用。 */
export function isComfyAvailable(): boolean {
    try {
        return Boolean(document.querySelector(COMFY_EMBED_SELECTOR));
    } catch {
        return false;
    }
}

/**
 * 取一个槽位里「当前可见形态」对应的唯一生图按钮。
 *
 * SimpleComfy 的槽位会一次渲染 3 种卡片形态（full / compact / button），靠 data-scu-card + CSS display 只显示其一，
 * 但三种的 gen-slot 元素都留在 DOM 里。若按 [data-scu-action="gen-slot"] 全抓会一次点到 3 个，
 * 且同一个槽位第 1 次点击就进入 scu-img-loading，后续点击会被 SimpleComfy 当成「取消」，必须按形态精确选一个。
 */
function pickGenButton(slot: HTMLElement): HTMLElement | null {
    const card = slot.dataset.scuCard ?? 'full';
    if (card === 'compact') {
        return slot.querySelector<HTMLElement>('.scu-card-compact');
    }
    if (card === 'button') {
        return slot.querySelector<HTMLElement>('.scu-card-button');
    }
    return slot.querySelector<HTMLElement>('.scu-img-empty-bar [data-scu-action="gen-slot"]');
}

/**
 * 点击指定楼层里所有「未出图且空闲」槽位的生图按钮，返回点击数量。
 *
 * - 已出图（scu-img-has）跳过：否则会用旧提示词意外重新生成。
 * - 排队 / 生成中（scu-img-loading）跳过：否则点进去会变成「取消」。
 * 楼层元素用 `.mes[mesid]`；只点当前已渲染出来的槽位，未渲染的楼层自然点不到。
 */
export function clickFloorGenButtons(mesId: number): number {
    if (!Number.isInteger(mesId) || mesId < 0) {
        return 0;
    }
    const mes = document.querySelector<HTMLElement>(`#chat .mes[mesid="${mesId}"]`)
        ?? document.querySelector<HTMLElement>(`.mes[mesid="${mesId}"]`);
    if (!mes) {
        return 0;
    }
    const slots = Array.from(mes.querySelectorAll<HTMLElement>('.scu-img-slot'));
    let clicked = 0;
    for (const slot of slots) {
        if (slot.classList.contains('scu-img-has') || slot.classList.contains('scu-img-loading')) {
            continue;
        }
        const btn = pickGenButton(slot);
        if (!btn || btn.hasAttribute('disabled')) {
            continue;
        }
        btn.click();
        clicked += 1;
    }
    return clicked;
}
