import { ref } from 'vue';
import type { GenerateConfig } from '../config';

const OPEN_KEY = 'seg.folderOpen';
const SUB_KEY = 'seg.subOpen';
const TIPS_KEY = 'seg.showTips';

function readOpenState(key: string): string[] {
    try {
        const raw = window.localStorage.getItem(key);
        const list: unknown = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : [];
    } catch {
        return [];
    }
}

function writeOpenState(key: string, ids: string[]): void {
    try {
        window.localStorage.setItem(key, JSON.stringify(ids));
    } catch {
        /* 存储不可用只影响记忆，不影响功能 */
    }
}

function readTipsState(): boolean {
    try {
        return window.localStorage.getItem(TIPS_KEY) !== '0';
    } catch {
        return true;
    }
}

export type SubKind = 'chat' | 'response' | 'inject';

/** 配置列表 / 二级目录的展开状态与「显示说明」开关（都带 localStorage 记忆）。 */
export function useFolderState() {
    const openIds = ref<string[]>(readOpenState(OPEN_KEY));
    const subIds = ref<string[]>(readOpenState(SUB_KEY));
    const showTips = ref<boolean>(readTipsState());

    function isOpen(id: string): boolean {
        return openIds.value.includes(id);
    }

    function persistOpen(): void {
        writeOpenState(OPEN_KEY, openIds.value);
    }

    function persistSub(): void {
        writeOpenState(SUB_KEY, subIds.value);
    }

    function isSubOpen(id: string, kind: SubKind): boolean {
        return subIds.value.includes(`${id}|${kind}`);
    }

    function toggleSub(id: string, kind: SubKind): void {
        const key = `${id}|${kind}`;
        subIds.value = subIds.value.includes(key)
            ? subIds.value.filter((item) => item !== key)
            : [...subIds.value, key];
        persistSub();
    }

    function dropConfigState(id: string): void {
        openIds.value = openIds.value.filter((item) => item !== id);
        persistOpen();
        subIds.value = subIds.value.filter((item) => !item.startsWith(`${id}|`));
        persistSub();
    }

    function toggleTips(e?: Event): void {
        const box = e?.target as HTMLInputElement | null;
        // 勾选框会先翻自身状态，所以按元素当前状态写，避免和 ref 的旧值打架。
        showTips.value = box ? box.checked : !showTips.value;
        try {
            window.localStorage.setItem(TIPS_KEY, showTips.value ? '1' : '0');
        } catch {
            /* 同上 */
        }
    }

    return {
        openIds,
        subIds,
        showTips,
        isOpen,
        isSubOpen,
        toggleSub,
        persistOpen,
        dropConfigState,
        toggleTips,
    };
}

export type FolderState = ReturnType<typeof useFolderState>;

/** 改名 / 「⋯」更多菜单这类条头临时状态。 */
export function useRowMenus() {
    const renamingId = ref('');
    const renameDraft = ref('');

    function beginRename(cfg: GenerateConfig): void {
        renamingId.value = cfg.id;
        renameDraft.value = cfg.name;
    }

    /** 改名提交：返回被改动的配置，没改动返回 null。 */
    function finishRename(cfg: GenerateConfig): GenerateConfig | null {
        if (renamingId.value !== cfg.id) {
            return null;
        }
        renamingId.value = '';
        const name = renameDraft.value.trim();
        if (!name || name === cfg.name) {
            return null;
        }
        cfg.name = name;
        return cfg;
    }

    function cancelRename(): void {
        renamingId.value = '';
    }

    return {
        renamingId,
        renameDraft,
        beginRename,
        finishRename,
        cancelRename,
    };
}
