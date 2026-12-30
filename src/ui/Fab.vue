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
            <!-- 几何体 / 毛线球，两个图标共用同一块渐变 -->
            <svg
                v-if="resolved.kind === 'preset' || resolved.kind === 'svg'"
                class="seg-fab-icon"
                :viewBox="resolved.kind === 'svg' ? resolved.viewBox : '0 0 604 690'"
                preserveAspectRatio="xMidYMid meet"
            >
                <defs>
                    <!-- userSpaceOnUse：渐变坐标直接覆盖整个 604×690，所有面共用同一段渐变 -->
                    <linearGradient
                        id="seg-fab-geo-grad"
                        gradientUnits="userSpaceOnUse"
                        x1="0"
                        y1="0"
                        x2="604"
                        y2="690"
                    >
                        <stop offset="0" style="stop-color: var(--seg-fab-grad-from)" />
                        <stop offset="1" style="stop-color: var(--seg-fab-grad-to)" />
                    </linearGradient>
                </defs>
                <g
                    v-if="resolved.kind === 'preset' && resolved.preset === 'yarn'"
                    class="seg-fab-symbol"
                    fill="url(#seg-fab-geo-grad)"
                >
                    <!-- 毛线球 -->
                    <path d="M 388 77 Q 386 74 367.5 68 Q 349 62 329.5 74.5 Q 310 87 287 114.5 Q 264 142 252.5 161 Q 241 180 228.5 211.5 Q 216 243 217.5 285.5 Q 219 328 209.5 317.5 Q 200 307 198 286 Q 196 265 202.5 240.5 Q 209 216 223 180 Q 237 144 245 133.5 Q 253 123 273.5 103.5 Q 294 84 296 75 Q 298 66 294 63.5 Q 290 61 263.5 70.5 Q 237 80 231 84.5 Q 225 89 213 105 Q 201 121 196 130.5 Q 191 140 174 191.5 Q 157 243 156 271 Q 155 299 150.5 292 Q 146 285 147 250.5 Q 148 216 154 202 Q 160 188 163 173.5 Q 166 159 177 141 Q 188 123 199 113 Q 210 103 214 92 Q 218 81 213.5 79 Q 209 77 195 81 Q 181 85 162 99.5 Q 143 114 133.5 130.5 Q 124 147 123 156.5 Q 122 166 112.5 195.5 Q 103 225 103 257.5 Q 103 290 111.5 306.5 Q 120 323 125 326.5 Q 130 330 135.5 330.5 Q 141 331 146 328.5 Q 151 326 154.5 321 Q 158 316 165.5 330.5 Q 173 345 182.5 351 Q 192 357 202.5 355 Q 213 353 217.5 343.5 Q 222 334 231 351 Q 240 368 244.5 372.5 Q 249 377 255 379.5 Q 261 382 270 379.5 Q 279 377 282.5 367.5 Q 286 358 278 346.5 Q 270 335 264 321 Q 258 307 258 279.5 Q 258 252 262.5 238.5 Q 267 225 287.5 190 Q 308 155 323.5 137 Q 339 119 363.5 103 Q 388 87 389 83.5 Q 390 80 388 77 Z" />
                    <path d="M 398.5 106.5 Q 393 113 395 123 Q 397 133 403.5 136.5 Q 410 140 422.5 140 Q 435 140 450.5 145 Q 466 150 473 144 Q 480 138 472 126 Q 464 114 448 106 Q 432 98 418 99 Q 404 100 398.5 106.5 Z" />
                    <path d="M 339.5 154.5 Q 323 163 319.5 168 Q 316 173 315.5 178.5 Q 315 184 317.5 189 Q 320 194 325 197.5 Q 330 201 315.5 208.5 Q 301 216 295 225.5 Q 289 235 291 245.5 Q 293 256 302.5 260.5 Q 312 265 296 273.5 Q 280 282 274 287.5 Q 268 293 266 301.5 Q 264 310 266.5 316 Q 269 322 276 325.5 Q 283 329 287 328.5 Q 291 328 301 320.5 Q 311 313 325 307 Q 339 301 367 301 Q 395 301 408 305.5 Q 421 310 456 330.5 Q 491 351 509.5 367 Q 528 383 543 406.5 Q 558 430 564.5 430.5 Q 571 431 577.5 412 Q 584 393 583 389.5 Q 582 386 570.5 369.5 Q 559 353 531.5 330 Q 504 307 485 295.5 Q 466 284 434.5 271.5 Q 403 259 360.5 260.5 Q 318 262 327.5 253 Q 337 244 349 241.5 Q 361 239 371 239 Q 381 239 405.5 245.5 Q 430 252 466 266 Q 502 280 512.5 288 Q 523 296 542 316 Q 561 336 570.5 338.5 Q 580 341 582.5 337 Q 585 333 575 305.5 Q 565 278 545 261 Q 525 244 515.5 239 Q 506 234 453 216.5 Q 400 199 373.5 198.5 Q 347 198 354 193.5 Q 361 189 395.5 190 Q 430 191 444 197 Q 458 203 472.5 206 Q 487 209 505 220 Q 523 231 533 242 Q 543 253 554 257 Q 565 261 567 256.5 Q 569 252 565.5 239 Q 562 226 547 206 Q 532 186 515.5 176.5 Q 499 167 489.5 166 Q 480 165 450.5 155.5 Q 421 146 388.5 146 Q 356 146 339.5 154.5 Z" />
                    <path d="M 101 173 Q 95 166 83 174 Q 71 182 63 198 Q 55 214 56 228 Q 57 242 65 248 Q 73 254 81.5 251.5 Q 90 249 93.5 242.5 Q 97 236 97 223.5 Q 97 211 102 195.5 Q 107 180 101 173 Z" />
                    <path d="M 38.5 258.5 Q 32 258 25.5 277 Q 19 296 31 315.5 Q 43 335 69.5 357.5 Q 96 380 116.5 392.5 Q 137 405 168.5 417.5 Q 200 430 242.5 428.5 Q 285 427 275.5 436 Q 266 445 254 447.5 Q 242 450 232 450 Q 222 450 197.5 443.5 Q 173 437 137 423 Q 101 409 90.5 401 Q 80 393 61 373 Q 42 353 32.5 350.5 Q 23 348 20.5 352 Q 18 356 28 383.5 Q 38 411 58 428 Q 78 445 87.5 450 Q 97 455 150 472.5 Q 203 490 229.5 490.5 Q 256 491 249 495.5 Q 242 500 207.5 499 Q 173 498 144.5 489 Q 116 480 98 469 Q 80 458 70 447 Q 60 436 49 432 Q 38 428 36 432.5 Q 34 437 37.5 450 Q 41 463 56 483 Q 71 503 87.5 512.5 Q 104 522 113.5 523 Q 123 524 152.5 533.5 Q 182 543 214.5 543 Q 247 543 263.5 534.5 Q 280 526 283.5 521 Q 287 516 287.5 510.5 Q 288 505 285.5 500 Q 283 495 278 491.5 Q 273 488 287.5 480.5 Q 302 473 308 463.5 Q 314 454 312 443.5 Q 310 433 300.5 428.5 Q 291 424 312.5 410.5 Q 334 397 336.5 391 Q 339 385 336.5 376 Q 334 367 324.5 363.5 Q 315 360 303.5 368 Q 292 376 278 382 Q 264 388 236 388 Q 208 388 195 383.5 Q 182 379 147 358.5 Q 112 338 93.5 322 Q 75 306 60 282.5 Q 45 259 38.5 258.5 Z" />
                    <path d="M 486 371 Q 479 362 469 360.5 Q 459 359 452 366.5 Q 445 374 437.5 359 Q 430 344 420.5 338 Q 411 332 400.5 334 Q 390 336 385.5 345.5 Q 381 355 367.5 333.5 Q 354 312 347.5 309.5 Q 341 307 333 309 Q 325 311 321 321 Q 317 331 325 342.5 Q 333 354 339 368 Q 345 382 345 409.5 Q 345 437 340.5 450.5 Q 336 464 315.5 499 Q 295 534 279.5 552 Q 264 570 240 585.5 Q 216 601 215.5 607.5 Q 215 614 234.5 620.5 Q 254 627 273.5 614.5 Q 293 602 316 574.5 Q 339 547 350.5 528 Q 362 509 374.5 477.5 Q 387 446 385.5 403.5 Q 384 361 393.5 371.5 Q 403 382 405 403 Q 407 424 400.5 448.5 Q 394 473 380 509 Q 366 545 358 555.5 Q 350 566 330 585 Q 310 604 307.5 613.5 Q 305 623 309 625.5 Q 313 628 340.5 618 Q 368 608 385 588 Q 402 568 407 558.5 Q 412 549 429 497.5 Q 446 446 447 418 Q 448 390 452.5 397 Q 457 404 456 438.5 Q 455 473 446 501.5 Q 437 530 426 548 Q 415 566 404 576 Q 393 586 389 597 Q 385 608 389.5 610 Q 394 612 408 608 Q 422 604 440.5 590 Q 459 576 469 559 Q 479 542 480 532.5 Q 481 523 490.5 493.5 Q 500 464 500 431.5 Q 500 399 496.5 389.5 Q 493 380 486 371 Z" />
                    <path d="M 538 441 Q 530 435 521.5 437.5 Q 513 440 509.5 446.5 Q 506 453 506 465.5 Q 506 478 501 493.5 Q 496 509 502 516 Q 508 523 520 515 Q 532 507 540 491 Q 548 475 547 461 Q 546 447 538 441 Z" />
                    <path d="M 129 544 Q 124 548 124.5 553.5 Q 125 559 132 567 Q 139 575 155 583 Q 171 591 185 590 Q 199 589 205 581 Q 211 573 208.5 564.5 Q 206 556 199.5 552.5 Q 193 549 180.5 549 Q 168 549 156.5 544 Q 145 539 139.5 539.5 Q 134 540 129 544 Z" />
                </g>
                <g
                    v-else-if="resolved.kind === 'preset'"
                    class="seg-fab-symbol"
                    fill="url(#seg-fab-geo-grad)"
                >
                    <!-- 顶部左右三角形 -->
                    <path d="M13 175 L295 0 L295 136 Z" />
                    <path d="M309 0 L591 175 L309 136 Z" />
                    <!-- 左右上方三角面 -->
                    <path d="M0 190 L285 150 L112 436 Z" />
                    <path d="M319 150 L604 190 L491 436 Z" />
                    <!-- 中央三角形 -->
                    <path d="M122 445 L302 148 L481 445 Z" />
                    <!-- 左右侧面 -->
                    <path d="M1 223 L103 449 L11 527 Z" />
                    <path d="M603 223 L501 449 L593 527 Z" />
                    <!-- 底部左右三角形 -->
                    <path d="M18 538 L111 461 L277 678 Z" />
                    <path d="M493 461 L586 538 L327 678 Z" />
                    <!-- 底部倒三角形 -->
                    <path d="M126 459 L478 459 L302 690 Z" />
                </g>
                <!-- 自定义 SVG：形状代码吃同一块渐变，外发光 / 旋转动画照旧 -->
                <g
                    v-else
                    class="seg-fab-symbol seg-fab-symbol-custom"
                    fill="url(#seg-fab-geo-grad)"
                    v-html="resolved.kind === 'svg' ? resolved.inner : ''"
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
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { CustomGraphic, FabAnimStyle, FabIconStyle } from '../config';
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
    /** 图标样式：几何体 / 毛线球 / 指向某条自定义图形。 */
    icon?: FabIconStyle;
    /** 自定义图形列表（icon 指向 custom 时从这里找）。 */
    customGraphics?: CustomGraphic[];
    /** 阴影（外发光）色；带 alpha，透明度 0＝不发光（空串＝默认不发光）。 */
    glowColor?: string;
    /** 生成动画样式。 */
    anim?: FabAnimStyle;
    /** 球外框边长（px）。 */
    size?: number;
    /** 是否隐藏楼层数字（只 display:none，数值仍在 DOM 里）。 */
    hideFloor?: boolean;
    /** 楼层数字相对球中心偏移（px）。 */
    floorX?: number;
    floorY?: number;
}>();
const emit = defineEmits<{
    (e: 'click-fab'): void;
    (e: 'move', pos: FabPos): void;
}>();

/** 解析后的图形形态：预设 / 自定义 SVG / 自定义图片。 */
type ResolvedGraphic =
    | { kind: 'preset'; preset: 'geometry' | 'yarn' }
    | { kind: 'svg'; inner: string; viewBox: string }
    | { kind: 'image'; url: string };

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
/** 把 icon 解析成实际要画的图形：预设 / 自定义 SVG / 自定义图片。 */
const resolved = computed<ResolvedGraphic>(() => {
    const icon = props.icon;
    if (!icon || icon === 'geometry' || icon === 'yarn') {
        return { kind: 'preset', preset: icon === 'yarn' ? 'yarn' : 'geometry' };
    }
    const target = props.customGraphics?.find((g) => g.id === icon.custom);
    if (!target) {
        return { kind: 'preset', preset: 'geometry' };
    }
    if (target.source.kind === 'svg') {
        const { inner, viewBox } = parseSvgSource(target.source.svg);
        if (!inner.trim()) {
            return { kind: 'preset', preset: 'geometry' };
        }
        return { kind: 'svg', inner, viewBox };
    }
    const url = target.source.url;
    if (!url) {
        return { kind: 'preset', preset: 'geometry' };
    }
    return { kind: 'image', url };
});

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
        '--seg-fab-floor-x': `${props.floorX ?? 0}px`,
        '--seg-fab-floor-y': `${props.floorY ?? 0}px`,
    };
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
