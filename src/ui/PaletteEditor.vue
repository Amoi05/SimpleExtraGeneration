<template>
    <div class="seg-palette">
        <!-- 配色组条：跟随主题 + 配色方块（纯渐变填充，无文字无边框）+ 保存 -->
        <div class="seg-palette-bar">
            <button
                type="button"
                class="seg-palette-square seg-palette-square-theme"
                :class="{ 'seg-palette-square-on': followingTheme }"
                title="跟随当前主题"
                aria-label="跟随当前主题"
                @click="useTheme"
            ><i class="fa-solid fa-wand-magic-sparkles"></i></button>
            <div
                v-for="pal in palettes"
                :key="pal.id"
                class="seg-palette-cell"
                :class="{ 'seg-palette-square-on': pal.id === activeId }"
            >
                <button
                    type="button"
                    class="seg-palette-square seg-palette-square-fill"
                    :style="swatchStyle(pal)"
                    title="使用这套配色"
                    aria-label="使用配色"
                    @click="usePalette(pal)"
                ></button>
                <button
                    type="button"
                    class="seg-palette-square-del"
                    title="删除配色"
                    aria-label="删除配色"
                    @click.stop="removePalette(pal.id)"
                ><i class="fa-solid fa-xmark"></i></button>
            </div>
            <button
                type="button"
                class="seg-palette-square seg-palette-square-add"
                title="把当前颜色保存为新配色组"
                aria-label="保存为新配色组"
                @click="saveAsNew"
            ><i class="fa-solid fa-plus"></i></button>
        </div>

        <!-- 中间插槽：给设置页把「球图标 / 光效 / 预览」行插在配色组条与三色选行之间 -->
        <slot name="mid"></slot>

        <!-- 颜色编辑：球三色（文字 / 球起色 / 球终色，点色块开 / 关拾色器） -->
        <div v-for="(row, rowIdx) in colorRows" :key="row.key" class="seg-line seg-color-line">
            <span class="seg-line-label seg-line-label-wide">{{ row.label }}</span>
            <span
                class="seg-color-swatch"
                role="button"
                tabindex="0"
                :title="`${row.label}：点击选色`"
                :aria-label="row.label"
                @click="togglePicker(rowIdx)"
                @keydown.enter.prevent="togglePicker(rowIdx)"
                @keydown.space.prevent="togglePicker(rowIdx)"
            >
                <span class="seg-color-swatch-face"></span>
                <span class="seg-color-swatch-solid" :style="{ background: paletteDraft[row.key] }"></span>
                <input
                    ref="colorInputs"
                    class="seg-color-native"
                    type="color"
                    :value="toHex(paletteDraft[row.key])"
                    :aria-label="row.label"
                    @input="onColorInput(row.key, $event)"
                    @blur="openIndex = -1"
                />
            </span>
            <input
                class="seg-color-alpha"
                type="range"
                min="0"
                max="100"
                :value="alphaOf(paletteDraft[row.key])"
                :aria-label="`${row.label}透明度`"
                @input="onAlphaInput(row.key, $event)"
            />
            <label class="seg-mini-check seg-color-follow" :title="`${row.label}跟随酒馆`">
                <span class="seg-switch">
                    <input
                        type="checkbox"
                        :checked="followingColor[row.key]"
                        :aria-label="`${row.label}跟随酒馆`"
                        @change="onFollowColorChange(row.key, $event)"
                    />
                    <span class="seg-switch-track"><span class="seg-switch-knob"></span></span>
                </span>
                <span>跟随酒馆</span>
            </label>
        </div>
    </div>
</template>


<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import {
    createPalette,
    FOLLOW_APPEARANCE_COLORS,
    type AppearanceColors,
    type AppearanceSettings,
    type ColorPalette,
} from '../config';
import type { PaletteState } from '../core/palette-store';

type ColorKey = keyof AppearanceColors;

const props = defineProps<{
    appearance: AppearanceSettings;
    paletteState: PaletteState;
}>();
const emit = defineEmits<{
    (e: 'change'): void;
    (e: 'palettes-change', next: PaletteState): void;
}>();

const palettes = computed(() => props.paletteState.palettes);
const activeId = computed(() => props.paletteState.activeId);

const followingColor = computed<Record<ColorKey, boolean>>(() => {
    const app = props.appearance;
    return {
        fabText: app.fabText === FOLLOW_APPEARANCE_COLORS.fabText,
        fabFrom: app.fabFrom === FOLLOW_APPEARANCE_COLORS.fabFrom,
        fabTo: app.fabTo === FOLLOW_APPEARANCE_COLORS.fabTo,
        fabGlowColor: app.fabGlowColor === FOLLOW_APPEARANCE_COLORS.fabGlowColor,
    };
});

/** 是否整套都在跟随酒馆（阴影色空串旧态也算跟随，用于顶部主题方块高亮）。 */
const followingTheme = computed(() => {
    const app = props.appearance;
    return (followingColor.value.fabText || app.fabText === '')
        && (followingColor.value.fabFrom || app.fabFrom === '')
        && (followingColor.value.fabTo || app.fabTo === '')
        && (followingColor.value.fabGlowColor || app.fabGlowColor === '');
});

/** 设置页四个选色：文字、球起色、球终色、阴影色。 */
const colorRows: Array<{ key: ColorKey; label: string }> = [
    { key: 'fabText', label: '文字' },
    { key: 'fabFrom', label: '球起色' },
    { key: 'fabTo', label: '球终色' },
    { key: 'fabGlowColor', label: '阴影色' },
];

/** 编辑区草稿：球四色，统一存 rgba 字符串（空串＝跟随主题）。 */
const paletteDraft = reactive<Record<ColorKey, string>>({
    fabText: '',
    fabFrom: '',
    fabTo: '',
    fabGlowColor: '',
});

/** 原生取色 input 的引用：点色块时手动 open / close。 */
const colorInputs = ref<HTMLInputElement[]>([]);

/** rgba/hex → hex（给原生 color 控件用，丢透明度）。 */
function toHex(value: string): string {
    const m = /^#([0-9a-f]{6})$/i.exec((value ?? '').trim());
    if (m) {
        return `#${m[1].toLowerCase()}`;
    }
    const rgb = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec((value ?? '').trim());
    if (rgb) {
        const hex = [rgb[1], rgb[2], rgb[3]]
            .map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0'))
            .join('');
        return `#${hex}`;
    }
    return '#000000';
}

/** hex + 透明度 → rgba 字符串。 */
function toRgba(hex: string, alpha: number): string {
    const h = toHex(hex).slice(1);
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${(alpha / 100).toFixed(2)})`;
}

/** 取当前透明度 0~100（解析不了按 100）。 */
function alphaOf(value: string): number {
    const m = /rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([\d.]+)\s*\)/i.exec((value ?? '').trim());
    if (!m) {
        return 100;
    }
    const a = Number(m[1]);
    return Number.isFinite(a) ? Math.round(Math.min(1, Math.max(0, a)) * 100) : 100;
}

/** 读当前酒馆主题的球三色兜底值（文字=主文本色 / 球起色=着重色 / 球终色=次要色）。 */
function readThemeColors(): AppearanceColors {
    const read = (name: string): string => {
        try {
            const root = getComputedStyle(document.documentElement);
            const body = getComputedStyle(document.body);
            return root.getPropertyValue(name).trim() || body.getPropertyValue(name).trim();
        } catch {
            return '';
        }
    };
    return {
        fabText: read('--SmartThemeBodyColor') || '#dddddd',
        fabFrom: read('--SmartThemeQuoteColor') || '#cc99aa',
        fabTo: read('--SmartThemeEmColor') || '#999999',
        fabGlowColor: read('--SmartThemeQuoteColor') || '#cc99aa',
    };
}

const colorKeys: ColorKey[] = ['fabText', 'fabFrom', 'fabTo', 'fabGlowColor'];
/** 阴影色没选过（空串）时草稿显示为全透明，对应实际不发光。 */
const GLOW_NONE = 'rgba(0, 0, 0, 0)';

/** 把外观设置 / 选中配色同步进编辑区（每个颜色独立判断是否跟随）。 */
function syncDraft(): void {
    const app = props.appearance;
    const active = palettes.value.find((p) => p.id === activeId.value);
    const theme = readThemeColors();
    for (const key of colorKeys) {
        const value = app[key] || active?.[key] || '';
        if (value === FOLLOW_APPEARANCE_COLORS[key]) {
            paletteDraft[key] = theme[key];
        } else if (value) {
            paletteDraft[key] = value;
        } else {
            paletteDraft[key] = key === 'fabGlowColor' ? GLOW_NONE : theme[key];
        }
    }
}

watch(
    () => [
        props.appearance.fabText,
        props.appearance.fabFrom,
        props.appearance.fabTo,
        props.appearance.fabGlowColor,
        activeId.value,
    ],
    syncDraft,
    { immediate: true, deep: true },
);

/** 球图标 / 动画 / 楼层数显隐在设置页其它行改了：若当前在某个配色组里，把这些改动也写回该组。 */
watch(
    () => [
        props.appearance.fabIcon,
        props.appearance.fabAnim,
        props.appearance.fabHideFloor,
    ],
    () => writeBackActive(),
);

function emitPalettes(next: ColorPalette[], nextActive: string): void {
    emit('palettes-change', { palettes: next, activeId: nextActive });
}

/** 把当前生效的四色写回当前选中的配色组（在配色组里改色 / 改图标 / 切跟随 = 直接存）。 */
function writeBackActive(): void {
    const id = activeId.value;
    if (!id) {
        return;
    }
    const app = props.appearance;
    const next = palettes.value.map((p) => (p.id === id
        ? {
            ...p,
            fabText: app.fabText,
            fabFrom: app.fabFrom,
            fabTo: app.fabTo,
            fabGlowColor: app.fabGlowColor,
            fabIcon: app.fabIcon,
            fabAnim: app.fabAnim,
            fabHideFloor: app.fabHideFloor,
        }
        : p));
    emitPalettes(next, id);
}

/** 单个颜色改动落盘：写生效值（自动脱离跟随）并同步当前配色组。 */
function commitColor(key: ColorKey, value: string): void {
    paletteDraft[key] = value;
    props.appearance[key] = value;
    writeBackActive();
    emit('change');
}

function onColorInput(key: ColorKey, e: Event): void {
    const raw = (e.target as HTMLInputElement).value;
    if (!raw) {
        return;
    }
    const next = raw.trim().startsWith('#') ? toRgba(raw, alphaOf(paletteDraft[key])) : raw.trim();
    commitColor(key, next);
}

function onAlphaInput(key: ColorKey, e: Event): void {
    const alpha = Number((e.target as HTMLInputElement).value);
    commitColor(key, toRgba(paletteDraft[key], Number.isFinite(alpha) ? alpha : 100));
}

/**
 * 酒馆换主题时把跟随态的颜色重新读一遍。
 *
 * 每个颜色独立判断：还在「跟随酒馆」才更新，自定义过的颜色不被主题覆盖。
 * 酒馆换主题改的是 CSS 变量，没有专门事件，靠 MutationObserver 盯 html/body 的 style 与 class。
 */
let themeObserver: MutationObserver | null = null;

function refreshThemeColors(): void {
    const app = props.appearance;
    const theme = readThemeColors();
    for (const key of colorKeys) {
        if (app[key] === FOLLOW_APPEARANCE_COLORS[key]) {
            paletteDraft[key] = theme[key];
        }
    }
}

onMounted(() => {
    try {
        themeObserver = new MutationObserver(() => refreshThemeColors());
        const options: MutationObserverInit = { attributes: true, attributeFilter: ['style', 'class'] };
        themeObserver.observe(document.documentElement, options);
        themeObserver.observe(document.body, options);
    } catch (err) {
        console.warn('[seg] 监听主题变化失败:', err);
    }
});

onBeforeUnmount(() => {
    themeObserver?.disconnect();
    themeObserver = null;
});

/** 点色块开 / 关拾色器。
 *
 * 原生 input[type=color] 没法用 API 关闭，这里靠「先失焦再点」把弹层收起来：
 * 已经打开过的那一格再点一次，就把焦点移开，弹层随之关闭。
 */
const openIndex = ref(-1);

function togglePicker(idx: number): void {
    const input = colorInputs.value[idx];
    if (!input) {
        return;
    }
    if (openIndex.value === idx) {
        input.blur();
        openIndex.value = -1;
        return;
    }
    openIndex.value = idx;
    input.focus();
    input.click();
}

/** 切换到「跟随酒馆」：四色直接引用 smart 主题变量，换主题也跟着变。 */
function useTheme(): void {
    const app = props.appearance;
    const theme = readThemeColors();
    app.fabText = FOLLOW_APPEARANCE_COLORS.fabText;
    app.fabFrom = FOLLOW_APPEARANCE_COLORS.fabFrom;
    app.fabTo = FOLLOW_APPEARANCE_COLORS.fabTo;
    app.fabGlowColor = FOLLOW_APPEARANCE_COLORS.fabGlowColor;
    paletteDraft.fabText = theme.fabText;
    paletteDraft.fabFrom = theme.fabFrom;
    paletteDraft.fabTo = theme.fabTo;
    paletteDraft.fabGlowColor = theme.fabGlowColor;
    emitPalettes(palettes.value, '');
    emit('change');
}

/** 单个颜色勾 / 取消跟随酒馆：勾上直接用对应 smart 变量，取消就把当前主题色落成自定义色。 */
function onFollowColorChange(key: ColorKey, e: Event): void {
    const checked = (e.target as HTMLInputElement).checked;
    if (checked) {
        props.appearance[key] = FOLLOW_APPEARANCE_COLORS[key];
        paletteDraft[key] = readThemeColors()[key];
    } else {
        const next = paletteDraft[key] || readThemeColors()[key];
        paletteDraft[key] = next;
        props.appearance[key] = next;
    }
    writeBackActive();
    emit('change');
}

/** 选中一个配色组：把它的球四色（逐色判断是否跟随）+ 图标 + 动画 + 楼层数显隐铺进生效值与编辑区。 */
function usePalette(pal: ColorPalette): void {
    const app = props.appearance;
    const theme = readThemeColors();
    for (const key of colorKeys) {
        const value = pal[key];
        if (value === FOLLOW_APPEARANCE_COLORS[key]) {
            app[key] = value;
            paletteDraft[key] = theme[key];
        } else if (value) {
            app[key] = value;
            paletteDraft[key] = value;
        } else if (key === 'fabGlowColor') {
            app[key] = '';
            paletteDraft[key] = GLOW_NONE;
        } else {
            app[key] = FOLLOW_APPEARANCE_COLORS[key];
            paletteDraft[key] = theme[key];
        }
    }
    app.fabIcon = pal.fabIcon;
    app.fabAnim = pal.fabAnim;
    app.fabHideFloor = pal.fabHideFloor;
    emitPalettes(palettes.value, pal.id);
    emit('change');
}

/** 配色方块：用该组球渐变的起色 → 终色做填充，一眼看出这套配色长什么样。 */
function swatchStyle(pal: ColorPalette): Record<string, string> {
    return { background: `linear-gradient(135deg, ${pal.fabFrom} 0%, ${pal.fabTo} 100%)` };
}

/** 把当前外观（除尺寸、楼层数偏移外的全部）存成一组新配色；跟随中的颜色保留跟随。 */
function saveAsNew(): void {
    const app = props.appearance;
    const created = createPalette({
        fabText: app.fabText || paletteDraft.fabText,
        fabFrom: app.fabFrom || paletteDraft.fabFrom,
        fabTo: app.fabTo || paletteDraft.fabTo,
        fabGlowColor: app.fabGlowColor || paletteDraft.fabGlowColor,
        fabIcon: app.fabIcon,
        fabAnim: app.fabAnim,
        fabHideFloor: app.fabHideFloor,
    });
    emitPalettes([...palettes.value, created], created.id);
    emit('change');
}

/**
 * 删除一组配色。
 *
 * 删掉的是当前选中组时退到「跟随主题」，但必须一次性把新列表和空 activeId 一起发出去：
 * 分两次 emit 会让后一次的旧列表把刚删掉的组又写回去。
 */
function removePalette(id: string): void {
    const next = palettes.value.filter((p) => p.id !== id);
    if (activeId.value !== id) {
        emitPalettes(next, activeId.value);
        return;
    }
    const app = props.appearance;
    const theme = readThemeColors();
    app.fabText = FOLLOW_APPEARANCE_COLORS.fabText;
    app.fabFrom = FOLLOW_APPEARANCE_COLORS.fabFrom;
    app.fabTo = FOLLOW_APPEARANCE_COLORS.fabTo;
    app.fabGlowColor = FOLLOW_APPEARANCE_COLORS.fabGlowColor;
    paletteDraft.fabText = theme.fabText;
    paletteDraft.fabFrom = theme.fabFrom;
    paletteDraft.fabTo = theme.fabTo;
    paletteDraft.fabGlowColor = theme.fabGlowColor;
    emitPalettes(next, '');
    emit('change');
}
</script>

