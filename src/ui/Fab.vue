<template>
    <button
        ref="rootEl"
        type="button"
        class="seg-fab-root"
        :class="{ 'seg-fab-dragging': dragging }"
        :aria-expanded="expanded"
        :style="rootStyle"
        @pointerdown="onDown"
        @touchstart.stop="stopPropagation"
        @mousedown.stop="stopPropagation"
        @click="onClick"
    >
        <span
            class="seg-fab"
            :class="{ 'seg-fab-expanded': expanded, 'seg-fab-busy': busy || previewBusy, [`seg-fab-anim-${anim}`]: busy || previewBusy }"
            aria-hidden="true"
        >
            <!-- SVG 图标：形状走同一块渐变；外发光 / 旋转动画照旧 -->
            <svg
                v-if="resolved.kind === 'svg'"
                class="seg-fab-icon"
                :viewBox="resolved.viewBox"
                preserveAspectRatio="xMidYMid meet"
            >
                <defs>
                    <linearGradient
                        id="seg-fab-grad"
                        gradientUnits="userSpaceOnUse"
                        :x1="grad.x1"
                        :y1="grad.y1"
                        :x2="grad.x2"
                        :y2="grad.y2"
                    >
                        <stop offset="0" style="stop-color: var(--seg-fab-grad-from)" />
                        <stop offset="1" style="stop-color: var(--seg-fab-grad-to)" />
                    </linearGradient>
                </defs>
                <g
                    class="seg-fab-symbol seg-fab-symbol-custom"
                    fill="url(#seg-fab-grad)"
                    v-html="resolved.inner"
                ></g>
            </svg>
            <!-- 自定义外链图片：原图直显 -->
            <span
                v-else-if="resolved.kind === 'image'"
                class="seg-fab-symbol seg-fab-img"
                :style="imageStyle"
            ></span>
            <span
                v-show="!hideFloor"
                class="seg-fab-floor"
                :class="{ 'seg-fab-floor-dim': !cinzelReady }"
                :style="floorStyle"
            >{{ floorLabel }}</span>
        </span>
    </button>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { CustomGraphic } from '../config';
import {
    clampFabPos,
    defaultFabPos,
    FAB_RESET_EVENT,
    FAB_POS_KEY,
    placeFabAt,
    readFabPos,
    writeFabPos,
    type FabPos,
} from '../core/fab-position';

/** 楼层数字浮层的字体：Google Fonts 拉 Cinzel，拿不到就退回系统衬线。 */
const CINZEL_URL = 'https://fonts.googleapis.com/css2?family=Cinzel:wght@600&display=swap';
const FLOOR_FONT_FAMILY = 'Cinzel, "Times New Roman", "Songti SC", SimSun, serif';
/** 字体探测文案：加载成功与兜底字体的宽度差不到 0.5px 就当作没加载上。 */
const FONT_PROBE = '0123456789';

const props = defineProps<{
    expanded: boolean;
    floor?: number;
    busy?: boolean;
    /** 当前悬浮球图标（CustomGraphic id）。 */
    icon?: string;
    /** 图标列表（icon 指向这里某一条）。 */
    customGraphics?: CustomGraphic[];
    /** 阴影（外发光）色；带 alpha，透明度 0＝不发光（空串＝默认不发光）。 */
    glowColor?: string;
    /** 阴影横向偏移（px）。 */
    glowX?: number;
    /** 阴影纵向偏移（px）。 */
    glowY?: number;
    /** 阴影模糊半径（px）。 */
    glowBlur?: number;
    /** 球外框边长（px）。 */
    size?: number;
}>();
const emit = defineEmits<{
    (e: 'click-fab'): void;
    (e: 'move', pos: FabPos): void;
}>();

/** 解析后的图形形态：SVG / 外链图片 / 空（无图标）。 */
type ResolvedGraphic =
    | { kind: 'svg'; inner: string; viewBox: string }
    | { kind: 'image'; url: string }
    | { kind: 'empty' };

/** 离屏 svg 测量：返回图形实际外接框的 viewBox；量不到就返回 fallback。 */
function measureBBox(inner: string, fallback: string): string {
    try {
        const NS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(NS, 'svg');
        svg.setAttribute('width', '100');
        svg.setAttribute('height', '100');
        svg.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:100px;height:100px;visibility:hidden;pointer-events:none;';
        svg.innerHTML = inner;
        document.body.appendChild(svg);
        try {
            const bbox = (svg as unknown as { getBBox?: () => DOMRect }).getBBox?.();
            if (bbox && bbox.width > 0 && bbox.height > 0) {
                return `${bbox.x} ${bbox.y} ${bbox.width} ${bbox.height}`;
            }
        } finally {
            svg.remove();
        }
    } catch {
        // 量不到就用原 viewBox
    }
    return fallback;
}

function parseSvgSource(source: string): { inner: string; viewBox: string } {
    const raw = (source ?? '').trim();
    if (!raw) {
        return { inner: '', viewBox: '0 0 100 100' };
    }
    try {
        // 只贴形状：不是以 <svg 开头，整体当内层内容。
        if (!/^<svg[\s>]/i.test(raw)) {
            const inner = sanitizeSvgInner(raw);
            return { inner, viewBox: measureBBox(inner, '0 0 100 100') };
        }
        const doc = new DOMParser().parseFromString(raw, 'image/svg+xml');
        const root = doc.querySelector('svg');
        if (!root || doc.querySelector('parsererror')) {
            return { inner: '', viewBox: '0 0 100 100' };
        }
        const inner = sanitizeSvgInner(root.innerHTML);
        const fallback = root.getAttribute('viewBox') || '0 0 100 100';
        // 用实际外接框撑满并居中，避免用户 viewBox 比例 / 位置导致图形偏小偏一边。
        return { inner, viewBox: measureBBox(inner, fallback) };
    } catch {
        return { inner: '', viewBox: '0 0 100 100' };
    }
}

/**
 * 清洗用户贴的 SVG 内层代码，让图形吃 `<g fill=url(#grad)>` 的渐变：
 * - 去掉 <script> / <style> / <foreignObject>（防止脚本与全局样式污染）；
 * - 去掉 on* 事件属性；
 * - 去掉 fill / stroke / style 里的硬编码颜色（保留结构，颜色交给渐变）。
 */
function sanitizeSvgInner(inner: string): string {
    const raw = (inner ?? '').trim();
    if (!raw) {
        return '';
    }
    try {
        // 用通用 XML 解析（外层已有 svg 时再包一层 svg 命名空间，保证 path 等被正确识别）。
        const doc = new DOMParser().parseFromString(
            `<svg xmlns="http://www.w3.org/2000/svg">${raw}</svg>`,
            'image/svg+xml',
        );
        if (doc.querySelector('parsererror')) {
            return '';
        }
        const root = doc.querySelector('svg');
        if (!root) {
            return '';
        }
        const forbidden = root.querySelectorAll('script,style,foreignObject');
        forbidden.forEach((node) => node.remove());
        root.querySelectorAll('*').forEach((el) => {
            for (const attr of Array.from(el.attributes)) {
                const name = attr.name.toLowerCase();
                if (name.startsWith('on')) {
                    el.removeAttribute(attr.name);
                } else if (name === 'fill' || name === 'stroke' || name === 'style') {
                    // 颜色统一交给外层 <g fill=url(#grad)>，去掉用户自带的颜色写法。
                    el.removeAttribute(attr.name);
                }
            }
        });
        return root.innerHTML;
    } catch {
        return '';
    }
}
/** 当前选中的图标（找不到就是 null）。 */
const activeGraphic = computed<CustomGraphic | null>(() => {
    const id = props.icon;
    if (!id) {
        return null;
    }
    return props.customGraphics?.find((g) => g.id === id) ?? null;
});

/** 把选中的图标解析成实际要画的图形：SVG / 外链图片 / 空。 */
const resolved = computed<ResolvedGraphic>(() => {
    const g = activeGraphic.value;
    if (!g) {
        return { kind: 'empty' };
    }
    if (g.source.kind === 'svg') {
        const { inner, viewBox } = parseSvgSource(g.source.svg);
        if (!inner.trim()) {
            return { kind: 'empty' };
        }
        return { kind: 'svg', inner, viewBox };
    }
    const url = g.source.url;
    if (!url) {
        return { kind: 'empty' };
    }
    return { kind: 'image', url };
});

/** 渐变坐标覆盖图形实际外接框：viewBox 形如 "minX minY width height"。 */
const grad = computed<{ x1: number; y1: number; x2: number; y2: number }>(() => {
    const raw = resolved.value.kind === 'svg' ? resolved.value.viewBox : '';
    const parts = raw.trim().split(/\s+/).map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
        return { x1: 0, y1: 0, x2: 100, y2: 100 };
    }
    const [x, y, w, h] = parts;
    return { x1: x, y1: y, x2: x + w, y2: y + h };
});

/** 当前图标的生成动画 / 楼层显隐，都挂在图标自己身上。 */
const anim = computed(() => activeGraphic.value?.fabAnim ?? 'spin');
const hideFloor = computed(() => activeGraphic.value?.fabHideFloor ?? false);

/** 自定义动画 CSS：把 @keyframes 提到顶层，其余声明套到图标元素上。 */
const customAnimCss = computed(() => activeGraphic.value?.fabAnimCss ?? '');

function buildCustomAnimStyle(css: string): string {
    const keyframes: string[] = [];
    const rest = css.replace(/@(?:-webkit-)?keyframes\s+[\w-]+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, (block) => {
        keyframes.push(block);
        return '';
    }).trim();
    const parts: string[] = [];
    if (rest) {
        parts.push(`.seg-fab-anim-custom .seg-fab-symbol { ${rest} }`);
    }
    if (keyframes.length) {
        parts.push(...keyframes);
    }
    return parts.join('\n');
}

let customAnimStyleEl: HTMLStyleElement | null = null;

function syncCustomAnimStyle(): void {
    const css = anim.value === 'custom' ? customAnimCss.value.trim() : '';
    if (!css) {
        customAnimStyleEl?.remove();
        customAnimStyleEl = null;
        return;
    }
    if (!customAnimStyleEl) {
        const el = document.createElement('style');
        el.setAttribute('data-seg-fab-custom', '');
        document.head.appendChild(el);
        customAnimStyleEl = el;
    }
    customAnimStyleEl.textContent = buildCustomAnimStyle(css);
}

watch([anim, customAnimCss], syncCustomAnimStyle, { immediate: true });

/** 图片图标样式：background 直接放 url，按比例 contain（跨域图无法做 mask，故只做原图）。 */
const imageStyle = computed<Record<string, string>>(() => {
    if (resolved.value.kind !== 'image') {
        return {};
    }
    const { url } = resolved.value;
    const safe = `url("${url.replace(/"/g, '\\"')}")`;
    return {
        backgroundImage: safe,
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'center',
        backgroundSize: 'contain',
    };
});

/** 球外框尺寸：内部图标按比例缩小留出边距；楼层数字字号跟着球尺寸走。 */
const rootStyle = computed<Record<string, string>>(() => {
    const size = Math.min(96, Math.max(24, props.size ?? 44));
    const style: Record<string, string> = {
        width: `${size}px`,
        height: `${size}px`,
        '--seg-fab-floor-size': `${Math.round(size * 0.36)}px`,
        '--seg-fab-floor-x': `${activeGraphic.value?.fabFloorX ?? 0}px`,
        '--seg-fab-floor-y': `${activeGraphic.value?.fabFloorY ?? 0}px`,
    };
    style['--seg-fab-glow-x'] = `${props.glowX ?? 0}px`;
    style['--seg-fab-glow-y'] = `${props.glowY ?? 0}px`;
    style['--seg-fab-glow-blur'] = `${Math.max(0, props.glowBlur ?? 10)}px`;
    if (props.glowColor) {
        style['--seg-fab-glow-color'] = props.glowColor;
    }
    return style;
});

const rootEl = ref<HTMLElement | null>(null);
const dragging = ref(false);
/** Cinzel 是否真的加载成功；失败就只有浏览器衬线兜底，那时数字要用主题色补足可读性。 */
const cinzelReady = ref(false);
const DRAG_THRESHOLD = 5;
const SAVE_THROTTLE_MS = 200;

let pos: FabPos = defaultFabPos();
let startX = 0;
let startY = 0;
let startLeft = 0;
let startTop = 0;
let pendingLeft = 0;
let pendingTop = 0;
let activePointer: number | null = null;
let moved = false;
let frame: number | null = null;
let saveTimer: number | null = null;
let suppressClick = false;
let mounted = false;
let observer: ResizeObserver | null = null;

/**
 * 数字是一个盖在图标上的浮层：固定居中，只按位数调字号，
 * 不参与符号定位，位数再多也不会把球撑变形。
 */
const floorLabel = computed(() => {
    const floor = props.floor ?? -1;
    return floor >= 0 ? String(floor) : '';
});

const floorStyle = computed<Record<string, string>>(() => {
    const len = floorLabel.value.length;
    const base = Math.min(96, Math.max(24, props.size ?? 44)) * 0.36;
    const scale = len >= 4 ? 0.72 : len === 3 ? 0.86 : 1;
    return { fontSize: `${Math.round(base * scale)}px` };
});

/** 外观面板「模拟生成中」按下的预览态：让球跑一遍生成动画。 */
const previewBusy = ref(false);

function onPreviewFab(e: Event): void {
    previewBusy.value = Boolean((e as CustomEvent).detail);
}

let probeCtx: CanvasRenderingContext2D | null = null;

function probeWidth(font: string): number {
    probeCtx ??= document.createElement('canvas').getContext('2d');
    if (!probeCtx) {
        return 0;
    }
    probeCtx.font = font;
    return probeCtx.measureText(FONT_PROBE).width;
}

/** 数字颜色直接用渐变里的主题色，所以确认字体真的加载上了再切，没加载就用衬线兜底。 */
async function loadCinzel(): Promise<void> {
    try {
        if (!document.querySelector('link[data-seg-cinzel]')) {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = CINZEL_URL;
            link.dataset.segCinzel = '1';
            document.head.appendChild(link);
        }
        await Promise.race([
            document.fonts.load('600 16px Cinzel', FONT_PROBE),
            new Promise((resolve) => window.setTimeout(resolve, 4000)),
        ]);
        await document.fonts.ready;
        const fallback = probeWidth('600 16px serif');
        const loaded = probeWidth('600 16px Cinzel');
        cinzelReady.value = loaded > 0 && Math.abs(loaded - fallback) > 0.5;
    } catch (err) {
        console.warn('[seg] Cinzel 字体加载失败，改用衬线兜底:', err);
        cinzelReady.value = false;
    }
}


function currentViewportPos(el: HTMLElement): FabPos {
    const rect = el.getBoundingClientRect();
    return { x: window.innerWidth - rect.right, y: rect.top };
}

function reportPosition(): void {
    const el = rootEl.value;
    if (el) {
        emit('move', currentViewportPos(el));
    }
}

function applyPosition(): void {
    const el = rootEl.value;
    if (!el || !mounted) {
        return;
    }
    placeFabAt(el, pos.x, pos.y);
    reportPosition();
}

function scheduleClamp(): void {
    const el = rootEl.value;
    if (!el || !mounted) {
        return;
    }
    pos = clampFabPos(pos, el);
    applyPosition();
}

function flushPosition(): void {
    if (saveTimer !== null) {
        window.clearTimeout(saveTimer);
        saveTimer = null;
    }
    writeFabPos(pos);
}

function scheduleSave(): void {
    if (saveTimer !== null) {
        return;
    }
    saveTimer = window.setTimeout(() => {
        saveTimer = null;
        writeFabPos(pos);
    }, SAVE_THROTTLE_MS);
}

function writeDragFrame(): void {
    frame = null;
    const el = rootEl.value;
    if (!el || !dragging.value) {
        return;
    }
    const clamped = clampFabPos(
        { x: window.innerWidth - pendingLeft - el.offsetWidth, y: pendingTop },
        el,
    );
    pendingLeft = window.innerWidth - clamped.x - el.offsetWidth;
    pendingTop = clamped.y;
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    el.style.left = `${pendingLeft}px`;
    el.style.top = `${pendingTop}px`;
    pos = clamped;
    reportPosition();
    scheduleSave();
}

// 酒馆「点空白处合上抽屉」挂在 html 的 touchstart / mousedown 上；手机拖球时 touchstart 会冒泡过去把抽屉关掉，这里截住。
function stopPropagation(e: Event): void {
    e.stopPropagation();
}

function onDown(e: PointerEvent): void {
    const el = rootEl.value;
    if (!el || activePointer !== null || (e.button !== 0 && e.pointerType === 'mouse')) {
        return;
    }
    e.preventDefault();
    activePointer = e.pointerId;
    moved = false;
    suppressClick = false;
    dragging.value = true;
    try {
        el.setPointerCapture(e.pointerId);
    } catch {
        /* 合成事件可能不支持捕获；窗口监听仍然兜底 */
    }
    const rect = el.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    startLeft = rect.left;
    startTop = rect.top;
    pendingLeft = startLeft;
    pendingTop = startTop;
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    el.style.left = `${startLeft}px`;
    el.style.top = `${startTop}px`;
}

function onMove(e: PointerEvent): void {
    if (activePointer !== e.pointerId) {
        return;
    }
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!moved && Math.hypot(dx, dy) <= DRAG_THRESHOLD) {
        return;
    }
    moved = true;
    suppressClick = true;
    pendingLeft = startLeft + dx;
    pendingTop = startTop + dy;
    if (frame === null) {
        frame = window.requestAnimationFrame(writeDragFrame);
    }
}

function finishDrag(pointerId: number | null, cancelled = false): void {
    const el = rootEl.value;
    if (!el) {
        return;
    }
    if (frame !== null) {
        window.cancelAnimationFrame(frame);
        frame = null;
        writeDragFrame();
    }
    if (pointerId !== null) {
        try {
            el.releasePointerCapture(pointerId);
        } catch {
            /* 已经释放 */
        }
    }
    activePointer = null;
    dragging.value = false;
    if (!moved && !cancelled) {
        return;
    }
    pos = clampFabPos(currentViewportPos(el), el);
    placeFabAt(el, pos.x, pos.y);
    reportPosition();
    flushPosition();
}

function onUp(e: PointerEvent): void {
    if (activePointer === e.pointerId) {
        finishDrag(e.pointerId);
    }
}

function onCancel(e: PointerEvent): void {
    if (activePointer === e.pointerId) {
        finishDrag(e.pointerId, true);
    }
}

function onLostCapture(e: PointerEvent): void {
    if (activePointer === e.pointerId) {
        finishDrag(null);
    }
}

function onClick(): void {
    if (suppressClick) {
        // 拖拽结束浏览器仍可能补发 click，这里吞掉，避免误开合。
        suppressClick = false;
        return;
    }
    emit('click-fab');
}

function onReset(): void {
    try {
        const el = rootEl.value;
        pos = { x: 0, y: 0 };
        if (el) {
            placeFabAt(el, 0, 0);
        }
        writeFabPos(pos);
        applyPosition();
    } catch (err) {
        console.warn('[seg] 应用悬浮球复位失败:', err);
    }
}

function onStorage(e: StorageEvent): void {
    if (e.key === FAB_POS_KEY) {
        pos = readFabPos();
        applyPosition();
    }
}

function onVisibilityChange(): void {
    if (document.visibilityState === 'hidden') {
        flushPosition();
    }
}

function onWindowBlur(): void {
    // 页内滚动条拖拽时浏览器可能不派发 pointerup，失焦时按指针取消收尾。
    if (activePointer !== null) {
        finishDrag(null, true);
    }
}

onMounted(() => {
    mounted = true;
    void loadCinzel();
    const el = rootEl.value;
    if (!el) {
        return;
    }
    pos = clampFabPos(readFabPos(), el);
    placeFabAt(el, pos.x, pos.y);
    reportPosition();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    el.addEventListener('lostpointercapture', onLostCapture);
    window.addEventListener(FAB_RESET_EVENT, onReset);
    window.addEventListener('storage', onStorage);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('beforeunload', flushPosition);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('resize', scheduleClamp);
    window.addEventListener('seg:preview-fab', onPreviewFab);
    if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(scheduleClamp);
        observer.observe(el, { box: 'border-box' });
    }
});

onBeforeUnmount(() => {
    mounted = false;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    rootEl.value?.removeEventListener('lostpointercapture', onLostCapture);
    window.removeEventListener(FAB_RESET_EVENT, onReset);
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('blur', onWindowBlur);
    window.removeEventListener('beforeunload', flushPosition);
    window.removeEventListener('resize', scheduleClamp);
    window.removeEventListener('seg:preview-fab', onPreviewFab);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    customAnimStyleEl?.remove();
    customAnimStyleEl = null;
    observer?.disconnect();
    observer = null;
    if (frame !== null) {
        window.cancelAnimationFrame(frame);
    }
    if (saveTimer !== null) {
        window.clearTimeout(saveTimer);
    }
});
</script>
