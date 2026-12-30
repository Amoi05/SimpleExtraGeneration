/**
 * 世界书读取：按名字读全量条目，支持随机/固定抽取；另读当前绑定的世界书名。
 *
 * loadWorldInfo 来自 getContext()，按名字返回世界书数据（走 /api/worldinfo/get）。
 * selected_world_info 来自 /scripts/world-info.js，是全局勾选（界面叫「外挂世界书」）的列表。
 * 角色卡自带两类书：主要 = characters[chid].data.extensions.world；
 * 附加 = world_info.charLore 里按角色文件名命中的那条的 extraBooks（别的卡的条目不能动）。
 */

import { ctx } from '../st/context';
import type { StWorldInfoEntry } from '../types/st';
import type { PickMode } from '../config';

export interface WorldbookEntry {
    uid: number;
    comment: string;
    content: string;
}

/** 当前角色（拿不到返回 null）。 */
function currentCharacter(): Record<string, unknown> | null {
    const c = ctx();
    const chid = Number(c?.characterId);
    const list = c?.characters;
    if (!Number.isFinite(chid) || chid < 0 || !Array.isArray(list)) {
        return null;
    }
    const ch = list[chid];
    return ch && typeof ch === 'object' ? (ch as Record<string, unknown>) : null;
}

/** 当前角色文件名（avatar 去扩展名），charLore 按它索引；拿不到返回 ''。 */
function currentCharacterFile(): string {
    const avatar = currentCharacter()?.avatar;
    if (typeof avatar !== 'string') {
        return '';
    }
    return avatar.replace(/\.[^./\\]+$/, '');
}

/** 宿主 world-info 模块（new Function 包装，避免 webpack 把绝对路径当本地依赖）。 */
async function hostWorldInfoModule(): Promise<Record<string, unknown>> {
    const importer = new Function('path', 'return import(path)') as (
        path: string,
    ) => Promise<Record<string, unknown>>;
    return importer('/scripts/world-info.js');
}

/** 角色卡主要世界书名（没绑定返回 ''）。 */
function primaryCharacterWorld(): string {
    const data = currentCharacter()?.data as Record<string, unknown> | undefined;
    const ext = data?.extensions as Record<string, unknown> | undefined;
    const world = ext?.world;
    return typeof world === 'string' ? world.trim() : '';
}

/** 角色卡附加世界书名（只认本卡那条 charLore，没有返回 []）。 */
function extraCharacterWorlds(mod: Record<string, unknown>): string[] {
    const file = currentCharacterFile();
    if (!file) {
        return [];
    }
    const charLore = (mod.world_info as Record<string, unknown> | undefined)?.charLore;
    if (!Array.isArray(charLore)) {
        return [];
    }
    const own = charLore.find(
        (e) => e && typeof e === 'object' && (e as Record<string, unknown>).name === file,
    ) as Record<string, unknown> | undefined;
    const books = own?.extraBooks;
    return Array.isArray(books) ? books.filter((b): b is string => typeof b === 'string') : [];
}

/** 列出酒馆里所有世界书名（接口不可用时返回空数组）。 */
export async function listWorldbooks(): Promise<string[]> {
    const c = ctx();
    if (!c || typeof c.getWorldInfoNames !== 'function') {
        return [];
    }
    try {
        const names = await c.getWorldInfoNames();
        return Array.isArray(names) ? names.filter((n): n is string => typeof n === 'string') : [];
    } catch (err) {
        console.warn('[seg] 读取世界书列表失败:', err);
        return [];
    }
}

/** 外挂世界书名列表（全局勾选，相当于酒馆界面的「外挂世界书」）。 */
export async function listExternalWorldbooks(): Promise<string[]> {
    try {
        const mod = await hostWorldInfoModule();
        const names = mod.selected_world_info;
        return Array.isArray(names) ? names.filter((n): n is string => typeof n === 'string') : [];
    } catch (err) {
        console.warn('[seg] 读取外挂世界书失败:', err);
        return [];
    }
}

/** 角色卡自带世界书名：主要 + 本卡附加。 */
export async function listCharacterWorldbooks(): Promise<string[]> {
    const primary = primaryCharacterWorld();
    try {
        const mod = await hostWorldInfoModule();
        return [primary, ...extraCharacterWorlds(mod)].filter(Boolean);
    } catch (err) {
        console.warn('[seg] 读取角色卡世界书失败:', err);
        return primary ? [primary] : [];
    }
}

/** 读取指定世界书的可用条目（过滤禁用 / 空内容）。 */
export async function readWorldbookEntries(worldbookName: string): Promise<WorldbookEntry[]> {
    const name = (worldbookName ?? '').trim();
    if (!name) {
        throw new Error('未配置世界书名');
    }
    const c = ctx();
    if (!c) {
        throw new Error('酒馆上下文不可用');
    }
    if (typeof c.loadWorldInfo !== 'function') {
        throw new Error('当前环境不支持 loadWorldInfo');
    }
    const data = await c.loadWorldInfo(name);
    if (!data || !data.entries) {
        return [];
    }
    return Object.values(data.entries)
        .filter(
            (e): e is StWorldInfoEntry =>
                !!e &&
                !e.disable &&
                typeof e.content === 'string' &&
                e.content.trim().length > 0,
        )
        .map((e) => ({
            uid: Number(e.uid),
            comment: String(e.comment ?? ''),
            content: String(e.content ?? ''),
        }));
}

/**
 * 临时把世界书绑定改成「本次该读的那几本」，跑完回调后无条件还原。
 *
 * 宿主扫描器（checkWorldInfo → 角色书 / 外挂书 / charLore 附加书）是直接读运行时变量，
 * 而 `agentContextPolicy.includeActivatedWorldInfo` 只能裁初始提示词、挡不住 dry-run 扫描，
 * 所以「不读」只能靠临时改绑定再还原：
 *   - selected_world_info：splice 成 keepExternal ? 原外挂书 + 指定书 : 仅指定书；
 *   - 角色主要书（data.extensions.world）：keepCharacter ? 原值 : 空串；
 *   - charLore 里**本卡那条**的 extraBooks：keepCharacter ? 原值 : 空数组。
 * 别的卡的 charLore 条目、persona 书、聊天绑定书一律不碰。
 * ESM 导出绑定只读，只能改数组内容，不能重新赋值。
 */
export async function withWorldbookScope<T>(
    options: { keepExternal: boolean; keepCharacter: boolean; specified?: string[] },
    fn: () => Promise<T>,
): Promise<T> {
    const mod = await hostWorldInfoModule();
    const selected = mod.selected_world_info;
    if (!Array.isArray(selected)) {
        throw new Error('宿主未提供 selected_world_info 数组');
    }
    const specifiedList = Array.isArray(options.specified)
        ? options.specified.map((n) => String(n ?? '').trim()).filter(Boolean)
        : [];

    // 事务名单：勾了外挂书就带上原勾选，再把所有指定书并进去；没勾就只留指定书。
    const wanted: string[] = [];
    if (options.keepExternal) {
        for (const name of selected) {
            if (typeof name === 'string' && name.trim()) {
                wanted.push(name.trim());
            }
        }
    }
    for (const name of specifiedList) {
        wanted.push(name);
    }
    const finalSelected = [...new Set(wanted)];
    for (const name of finalSelected) {
        await (mod.loadWorldInfo as (n: string) => Promise<unknown>)(name);
    }

    const originalSelected = [...selected];
    const ch = currentCharacter();
    const data = ch?.data as Record<string, unknown> | undefined;
    const ext = data?.extensions as Record<string, unknown> | undefined;
    const hadPrimary = typeof ext?.world === 'string' && ext.world !== '';
    const originalPrimary = typeof ext?.world === 'string' ? ext.world : '';

    const file = currentCharacterFile();
    const charLore = (mod.world_info as Record<string, unknown> | undefined)?.charLore;
    const ownLore = file && Array.isArray(charLore)
        ? (charLore.find(
            (e) => e && typeof e === 'object' && (e as Record<string, unknown>).name === file,
        ) as Record<string, unknown> | undefined)
        : undefined;
    const originalExtras = Array.isArray(ownLore?.extraBooks)
        ? [...(ownLore!.extraBooks as unknown[])]
        : null;

    let selectedSpliced = false;
    let primaryCleared = false;
    let extraCleared = false;
    try {
        selected.splice(0, selected.length, ...finalSelected);
        selectedSpliced = true;
        if (ext && !options.keepCharacter && hadPrimary) {
            // 就地置空：角色对象是宿主共用引用，dry-run 会读它。
            ext.world = '';
            primaryCleared = true;
        }
        if (ownLore && !options.keepCharacter && originalExtras) {
            ownLore.extraBooks = [];
            extraCleared = true;
        }
        return await fn();
    } finally {
        if (selectedSpliced) {
            selected.splice(0, selected.length, ...originalSelected);
        }
        if (ext && primaryCleared) {
            ext.world = originalPrimary;
        }
        if (ownLore && extraCleared) {
            ownLore.extraBooks = originalExtras;
        }
    }
}

/**
 * 按配置取出要用的条目。
 *
 * - random：全库可用条目里随机抽 1 条
 * - fixed：取 entryUids 命中的**全部**条目（多选即多条一起进 {{content}}）
 * - tavern：交给酒馆自己的激活规则，插件不抽条目（{{content}} 留空）
 *
 * 返回空数组表示没取到任何可用条目。
 */
export function pickEntries(
    entries: WorldbookEntry[],
    pickMode: PickMode,
    entryUids: number[],
): WorldbookEntry[] {
    if (pickMode === 'tavern' || entries.length === 0) {
        return [];
    }
    if (pickMode === 'fixed') {
        const wanted = new Set(entryUids.map((uid) => Number(uid)));
        // 按世界书里的原始顺序输出，保证每次拼出的文本顺序稳定。
        return entries.filter((e) => wanted.has(e.uid));
    }
    const idx = Math.floor(Math.random() * entries.length);
    const one = entries[idx];
    return one ? [one] : [];
}
