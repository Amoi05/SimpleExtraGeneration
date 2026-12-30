import { reactive } from 'vue';
import { DEFAULT_READ_FLOORS, type GenerateConfig } from '../config';

/**
 * 每条配置各自一份编辑草稿，按配置 id 分桶。
 *
 * 为什么不是组件级单一草稿：配置列表允许**同时展开多条**，共享一份草稿时
 * 两条配置的输入框会绑同一个值，B 敲一个字就写进 B 的配置、再把 A 的内容带过去。
 * 草稿只在内存，首次访问时用配置现存数组 join('\n') 初始化，刷新后自然重建。
 * 新增多行编辑框时，只需往 ConfigDrafts 加字段 + 模板绑 draftsOf(cfg).xxx。
 */
interface ConfigDrafts {
    chatKeep: string;
    chatRemove: string;
    responseKeep: string;
    responseRemove: string;
    blockKeep: string;
}

function parseRules(value: string): string[] {
    return value
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
}

export function useDrafts(notifyChange: () => void) {
    const drafts = reactive<Record<string, ConfigDrafts>>({});

    function draftsOf(cfg: GenerateConfig): ConfigDrafts {
        let slot = drafts[cfg.id];
        if (!slot) {
            slot = {
                chatKeep: (cfg.chatClean?.keep ?? []).join('\n'),
                chatRemove: (cfg.chatClean?.remove ?? []).join('\n'),
                responseKeep: (cfg.responseClean?.keep ?? []).join('\n'),
                responseRemove: (cfg.responseClean?.remove ?? []).join('\n'),
                blockKeep: (cfg.blockKeep ?? []).join('\n'),
            };
            drafts[cfg.id] = slot;
        }
        return slot;
    }

    function dropDrafts(id: string): void {
        delete drafts[id];
    }

    /** 把「发送正文清洗」草稿写回配置并保存。 */
    function commitDrafts(cfg: GenerateConfig): void {
        const slot = draftsOf(cfg);
        cfg.chatClean.keep = parseRules(slot.chatKeep);
        cfg.chatClean.remove = parseRules(slot.chatRemove);
        notifyChange();
    }

    /** 把「返回内容」草稿写回配置并保存。 */
    function commitResponseDrafts(cfg: GenerateConfig): void {
        const slot = draftsOf(cfg);
        cfg.responseClean.keep = parseRules(slot.responseKeep);
        cfg.responseClean.remove = parseRules(slot.responseRemove);
        notifyChange();
    }

    /** 把「总标签提取正则」草稿写回配置并保存。 */
    function commitBlockDrafts(cfg: GenerateConfig): void {
        cfg.blockKeep = parseRules(draftsOf(cfg).blockKeep);
        notifyChange();
    }

    /** 楼层数只允许 1-500 的整数，失焦时纠正。 */
    function normalizeFloors(cfg: GenerateConfig): void {
        const n = Number(cfg.readContextFloors);
        cfg.readContextFloors = Number.isFinite(n)
            ? Math.min(500, Math.max(1, Math.floor(n)))
            : DEFAULT_READ_FLOORS;
        notifyChange();
    }

    return {
        draftsOf,
        dropDrafts,
        commitDrafts,
        commitResponseDrafts,
        commitBlockDrafts,
        normalizeFloors,
    };
}

function selectValue(event: Event): string {
    return String((event.target as HTMLSelectElement | null)?.value ?? '');
}

/** 各类下拉 / 输入的结构化写回（都先校验再落值，最后统一 notifyChange）。 */
export function useConfigSetters(
    notifyChange: () => void,
    onWorldbookCleared: (cfg: GenerateConfig) => void,
) {
    function onApiModeChange(cfg: GenerateConfig, event: Event): void {
        cfg.apiMode = selectValue(event) === 'custom' ? 'custom' : 'follow';
        notifyChange();
    }

    function onCustomApiChange(cfg: GenerateConfig, event: Event): void {
        cfg.customApiId = selectValue(event);
        notifyChange();
    }

    function onPresetModeChange(cfg: GenerateConfig, event: Event): void {
        cfg.presetMode = selectValue(event) === 'specific' ? 'specific' : 'follow';
        notifyChange();
    }

    function onPresetChange(cfg: GenerateConfig, event: Event): void {
        cfg.presetName = selectValue(event);
        notifyChange();
    }

    function onReadModeChange(cfg: GenerateConfig, event: Event): void {
        cfg.readContextMode = selectValue(event) === 'fullClean' ? 'fullClean' : 'tavernDefault';
        // 只有自定义清洗才可能「当前楼层为最后一层」；切回去时清零，别让残留值影响回插目标层。
        if (cfg.readContextMode === 'tavernDefault') {
            cfg.useCurrentFloorAsLast = false;
        }
        notifyChange();
    }

    function onAntiTruncationToggle(cfg: GenerateConfig, event: Event): void {
        cfg.antiTruncation = (event.target as HTMLInputElement | null)?.checked === true;
        notifyChange();
    }

    function onInsertModeChange(cfg: GenerateConfig, event: Event): void {
        const value = selectValue(event);
        cfg.insertMode = value === 'replaceInFloor' || value === 'chatKv' ? value : 'appendLast';
        notifyChange();
    }

    /** 添加一本额外世界书（已存在则跳过）。 */
    function addWorldbook(cfg: GenerateConfig, name: string): void {
        const want = (name ?? '').trim();
        if (!want) {
            return;
        }
        if (!Array.isArray(cfg.worldbooks)) {
            cfg.worldbooks = [];
        }
        if (cfg.worldbooks.some((r) => r.name === want)) {
            return;
        }
        cfg.worldbooks.push({ name: want, pickMode: 'random', entryUids: [] });
        onWorldbookCleared(cfg);
        notifyChange();
    }

    /** 移除一本额外世界书。 */
    function removeWorldbook(cfg: GenerateConfig, name: string): void {
        if (!Array.isArray(cfg.worldbooks)) {
            return;
        }
        const idx = cfg.worldbooks.findIndex((r) => r.name === name);
        if (idx < 0) {
            return;
        }
        cfg.worldbooks.splice(idx, 1);
        onWorldbookCleared(cfg);
        notifyChange();
    }

    /** 改某本额外世界书的读取方式。 */
    function onWorldbookPickModeChange(cfg: GenerateConfig, name: string, event: Event): void {
        const ref = (cfg.worldbooks ?? []).find((r) => r.name === name);
        if (!ref) {
            return;
        }
        const value = selectValue(event);
        ref.pickMode = value === 'fixed' || value === 'tavern' ? value : 'random';
        notifyChange();
    }

    /** 勾选 / 取消某本额外世界书固定模式下的候选条目。 */
    function toggleEntry(cfg: GenerateConfig, name: string, uid: number): void {
        const ref = (cfg.worldbooks ?? []).find((r) => r.name === name);
        if (!ref) {
            return;
        }
        const idx = ref.entryUids.indexOf(uid);
        if (idx >= 0) {
            ref.entryUids.splice(idx, 1);
        } else {
            ref.entryUids.push(uid);
        }
        notifyChange();
    }

    return {
        onApiModeChange,
        onCustomApiChange,
        onPresetModeChange,
        onPresetChange,
        onReadModeChange,
        onAntiTruncationToggle,
        onInsertModeChange,
        addWorldbook,
        removeWorldbook,
        onWorldbookPickModeChange,
        toggleEntry,
    };
}
