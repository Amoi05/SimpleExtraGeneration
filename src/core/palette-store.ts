/**
 * 外观配色组：多套配色存全局 KV，可新增 / 切换 / 删除。
 *
 * 一套配色 = 面板四色（body/em/quote/blur）+ 悬浮球两个渐变端。
 * 球渐变端一般调顺就不动，所以跟四色绑在同一组里一起存档。
 */

import { deleteGlobalJson, readGlobalJson, writeGlobalJson } from './global-store';
import {
    KV_KEY_ACTIVE_PALETTE,
    KV_KEY_PALETTES,
    normalizePalettes,
    type ColorPalette,
} from '../config';

export interface PaletteState {
    palettes: ColorPalette[];
    /** 当前选中的配色 id，空串表示没选。 */
    activeId: string;
}

/** 读取全部配色组与当前选中项。 */
export async function loadPalettes(): Promise<PaletteState> {
    const [rawList, rawActive] = await Promise.all([
        readGlobalJson(KV_KEY_PALETTES),
        readGlobalJson(KV_KEY_ACTIVE_PALETTE),
    ]);
    const palettes = normalizePalettes(rawList);
    const activeId = typeof rawActive === 'string' ? rawActive : '';
    return {
        palettes,
        activeId: palettes.some((p) => p.id === activeId) ? activeId : (palettes[0]?.id ?? ''),
    };
}

/** 写入全部配色组。 */
export async function savePalettes(palettes: ColorPalette[]): Promise<boolean> {
    return writeGlobalJson(KV_KEY_PALETTES, palettes);
}

/** 写入当前选中配色 id。 */
export async function saveActivePalette(id: string): Promise<boolean> {
    if (!id) {
        return deleteGlobalJson(KV_KEY_ACTIVE_PALETTE);
    }
    return writeGlobalJson(KV_KEY_ACTIVE_PALETTE, id);
}
