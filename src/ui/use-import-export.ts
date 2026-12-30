import { ref } from 'vue';
import { buildExportPayload, importConfigs, type GenerateConfig } from '../config';
import { showSegToast } from '../core/seg-toast';

export interface ImportOutcome {
    addedCount: number;
    skippedCount: number;
    firstAddedId: string;
}

function downloadJson(name: string, payload: Record<string, unknown>): void {
    const text = JSON.stringify(payload, null, 2);
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // 立刻回收会让部分内核来不及下载，延后释放。
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function fileStamp(): string {
    const d = new Date();
    const pad = (n: number): string => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

/** 安全文件名：去掉路径与非法字符。 */
function safeFileName(name: string): string {
    const cleaned = (name ?? '').replace(/[\\/:*?"<>|]/g, '_').trim();
    return cleaned || 'seg-config';
}

/** 复制文本到剪贴板；失败只记日志，不冒泡。 */
async function copyText(text: string): Promise<void> {
    try {
        await navigator.clipboard.writeText(text);
        showSegToast('已复制', 'success');
    } catch (err) {
        console.warn('[seg] 复制失败:', err);
        showSegToast('复制失败', 'error');
    }
}

export function useImportExport(getConfigList: () => GenerateConfig[]) {
    const importInput = ref<HTMLInputElement | null>(null);

    function exportOne(cfg: GenerateConfig): void {
        const name = safeFileName(cfg.name);
        downloadJson(`${name}.json`, buildExportPayload([cfg]));
        window.toastr?.success?.(`已导出配置「${cfg.name || '未命名'}」`);
    }

    function exportAll(): void {
        const list = getConfigList();
        if (!list.length) {
            window.toastr?.warning?.('还没有配置可导出');
            return;
        }
        downloadJson(`seg-configs-${fileStamp()}.json`, buildExportPayload(list));
        window.toastr?.success?.(`已导出 ${list.length} 条配置`);
    }

    function pickImportFile(): void {
        importInput.value?.click();
    }

    /**
     * 读文件并并入当前配置列表。成功时返回新增/跳过统计与首个新增配置 id，
     * 具体提示与选中交给调用方（需要 emit view / activate）。
     */
    async function ingestFile(event: Event): Promise<ImportOutcome | null> {
        const input = event.target as HTMLInputElement | null;
        const file = input?.files?.[0];
        // 允许下次选同一个文件也能触发 change。
        if (input) {
            input.value = '';
        }
        if (!file) {
            return null;
        }
        try {
            const text = await file.text();
            const data: unknown = JSON.parse(text);
            const list = getConfigList();
            const result = importConfigs(list, data);
            if (!result.added.length && !result.skipped.length) {
                window.toastr?.warning?.('文件里没有可识别的配置');
                return null;
            }
            const first = list.find((cfg) => cfg.name === result.added[0]);
            const parts = [`新增 ${result.added.length} 条`];
            if (result.skipped.length) {
                parts.push(`跳过同名 ${result.skipped.length} 条`);
            }
            window.toastr?.success?.(`导入完成：${parts.join('，')}`);
            return {
                addedCount: result.added.length,
                skippedCount: result.skipped.length,
                firstAddedId: first?.id ?? '',
            };
        } catch (err) {
            console.warn('[seg] 导入配置失败:', err);
            window.toastr?.error?.('导入失败：文件不是有效的配置 JSON');
            return null;
        }
    }

    return {
        importInput,
        exportOne,
        exportAll,
        pickImportFile,
        ingestFile,
        copyText,
    };
}
