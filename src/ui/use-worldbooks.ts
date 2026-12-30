import { ref } from 'vue';
import type { CustomApiProfile, GenerateConfig } from '../config';
import {
    listCharacterWorldbooks,
    listExternalWorldbooks,
    listWorldbooks,
    readWorldbookEntries,
    type WorldbookEntry,
} from '../core/worldbook-reader';
import { checkHostContract, listPresetNames } from '../core/api-client';

export function useWorldbooksData(getCustomApis: () => CustomApiProfile[] = () => []) {
    /** 世界书名列表（打开面板时读一次）。 */
    const worldbooks = ref<string[]>([]);
    /** 外挂世界书名（全局勾选，「读取外挂世界书」勾了才显示）。 */
    const externalWorldbooks = ref<string[]>([]);
    /** 本卡自带世界书名（主要 + 附加，「读取角色卡世界书」勾了才显示）。 */
    const characterWorldbooks = ref<string[]>([]);
    /** 原生预设名列表。 */
    const presetNames = ref<string[]>([]);
    /** 每条配置各自指定世界书的可用条目，按 `configId::worldbookName` 存（多条配置、多本书互不串）。 */
    const entriesByConfig = ref<Record<string, WorldbookEntry[]>>({});
    /** 正在读取条目的 key（`configId::worldbookName`）。 */
    const loadingConfigIds = ref<string[]>([]);
    /** 宿主契约自检结果（null 表示正常）。 */
    const contractIssue = ref<string | null>(null);

    /** 条目缓存 key：配置 id + 世界书名。 */
    function entryKey(configId: string, worldbookName: string): string {
        return `${configId}::${worldbookName}`;
    }

    /** 副 API 列表（API 下拉用），按配置里已选的 id 现取，保证已删除项也能显示。 */
    function customApiListOf(customApiId: string): Array<CustomApiProfile & { alive: boolean }> {
        const list = getCustomApis().map((p) => ({ ...p, alive: true }));
        const wanted = (customApiId ?? '').trim();
        if (!wanted || list.some((p) => p.id === wanted)) {
            return list;
        }
        return [...list, { id: wanted, name: wanted, url: '', apiKey: '', model: '', reasoningEffort: '', alive: false }];
    }

    /** 用副 API 但没选、或选的副 API 已被删除 → 高亮提示重选。 */
    function customApiAlert(cfg: GenerateConfig): boolean {
        if (cfg.apiMode !== 'custom') {
            return false;
        }
        const id = cfg.customApiId.trim();
        if (!id) {
            return true;
        }
        return !getCustomApis().some((p) => p.id === id);
    }

    /** 取某条配置某本书的条目列表。 */
    function entriesOf(cfg: GenerateConfig, worldbookName: string): WorldbookEntry[] {
        return entriesByConfig.value[entryKey(cfg.id, worldbookName)] ?? [];
    }

    /** 某条配置某本书的条目是否正在读取。 */
    function isEntriesLoading(id: string, worldbookName: string): boolean {
        return loadingConfigIds.value.includes(entryKey(id, worldbookName));
    }

    /** 读某条配置某几本书的条目（固定条目多选用，按 config×book 各存一份）。 */
    async function loadEntries(cfg: GenerateConfig | null, worldbookName: string): Promise<void> {
        if (!cfg) {
            return;
        }
        const name = (worldbookName ?? '').trim();
        const key = entryKey(cfg.id, name);
        if (!name) {
            entriesByConfig.value[key] = [];
            return;
        }
        if (!loadingConfigIds.value.includes(key)) {
            loadingConfigIds.value = [...loadingConfigIds.value, key];
        }
        try {
            const list = await readWorldbookEntries(name);
            entriesByConfig.value[key] = list;
        } catch (err) {
            console.warn('[seg] 读取条目失败:', err);
            entriesByConfig.value[key] = [];
        } finally {
            loadingConfigIds.value = loadingConfigIds.value.filter((x) => x !== key);
        }
    }

    /** 读某条配置下所有额外世界书的条目（面板打开 / 添加书后调用）。 */
    async function loadAllEntries(cfg: GenerateConfig | null): Promise<void> {
        if (!cfg) {
            return;
        }
        const refs = Array.isArray(cfg.worldbooks) ? cfg.worldbooks : [];
        await Promise.all(refs.map((r) => loadEntries(cfg, r.name)));
    }

    function dropEntries(id: string): void {
        for (const key of Object.keys(entriesByConfig.value)) {
            if (key.startsWith(`${id}::`)) {
                delete entriesByConfig.value[key];
            }
        }
    }

    /** 面板打开时读一次各类名列表与契约自检。 */
    async function loadHostData(): Promise<void> {
        worldbooks.value = await listWorldbooks();
        externalWorldbooks.value = await listExternalWorldbooks();
        characterWorldbooks.value = await listCharacterWorldbooks();
        presetNames.value = listPresetNames();
        contractIssue.value = await checkHostContract();
    }

    return {
        worldbooks,
        externalWorldbooks,
        characterWorldbooks,
        presetNames,
        entriesByConfig,
        loadingConfigIds,
        contractIssue,
        customApiListOf,
        customApiAlert,
        entriesOf,
        isEntriesLoading,
        loadEntries,
        loadAllEntries,
        dropEntries,
        loadHostData,
    };
}
