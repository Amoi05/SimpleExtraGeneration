import { reactive } from 'vue';
import type { GenerateConfig } from '../config';
import {
    cleanText,
    previewCleanedText,
    previewLatestCleaned,
    type ChatCleanPreview,
    type CleanResultPreview,
} from '../core/chat-clean';
import { extractBlocks, mountBlocks } from '../core/block-inject';
import { currentCharFloor, latestCharFloor } from '../core/current-floor';
import { getLastRun, type LastRun } from '../core/last-run-store';
import { ctx } from '../st/context';

interface TestDeps {
    commitDrafts: (cfg: GenerateConfig) => void;
    commitResponseDrafts: (cfg: GenerateConfig) => void;
    commitBlockDrafts: (cfg: GenerateConfig) => void;
    /**
     * 读某条配置「上一次运行」的记录。默认读运行记录缓存；关掉缓存时改读历史页
     * 手里的内存记录（否则返回清洗测试 / 回插预演会拿不到原文）。
     */
    lastRunOf?: (cfg: GenerateConfig) => LastRun | null;
}

/**
 * 三个「测试 / 预演」结果同样按配置 id 分桶：同时展开多条时点 B 的测试，
 * 不能把 A 已经展示的结果顶掉。
 */
export function useTestResults(deps: TestDeps) {
    const cleanTests = reactive<Record<string, ChatCleanPreview | null>>({});
    const cleanTestRanIds = reactive<Record<string, boolean>>({});
    const responseCleanTests = reactive<Record<string, CleanResultPreview | null>>({});
    const responseCleanTestRanIds = reactive<Record<string, boolean>>({});
    const injectTests = reactive<Record<string, string>>({});
    const injectTestRanIds = reactive<Record<string, boolean>>({});

    function lastRunOf(cfg: GenerateConfig): LastRun | null {
        return deps.lastRunOf ? deps.lastRunOf(cfg) : getLastRun(cfg.id);
    }

    function cleanTestOf(cfg: GenerateConfig): ChatCleanPreview | null {
        return cleanTests[cfg.id] ?? null;
    }

    function cleanTestRanOf(cfg: GenerateConfig): boolean {
        return cleanTestRanIds[cfg.id] === true;
    }

    /** 清洗测试结果的一行摘要（模板里不方便内联条件拼接）。 */
    function cleanSummaryOf(cfg: GenerateConfig): string {
        const t = cleanTestOf(cfg);
        if (!t) {
            return '';
        }
        const kept = t.keptCount ? `｜ 保留命中 ${t.keptCount} 段` : '';
        return `${t.name}｜原文 ${t.rawLength} 字 → 清洗后 ${t.cleanLength} 字${kept}`;
    }

    function responseCleanTestOf(cfg: GenerateConfig): CleanResultPreview | null {
        return responseCleanTests[cfg.id] ?? null;
    }

    function responseCleanTestRanOf(cfg: GenerateConfig): boolean {
        return responseCleanTestRanIds[cfg.id] === true;
    }

    /** 返回清洗结果的一行摘要。 */
    function responseCleanSummaryOf(cfg: GenerateConfig): string {
        const t = responseCleanTestOf(cfg);
        if (!t) {
            return '';
        }
        const kept = t.keptCount ? `｜ 保留命中 ${t.keptCount} 段` : '';
        return `上次返回｜原文 ${t.rawLength} 字 → 清洗后 ${t.cleanLength} 字${kept}`;
    }

    function injectTestOf(cfg: GenerateConfig): string {
        return injectTests[cfg.id] ?? '';
    }

    function injectTestRanOf(cfg: GenerateConfig): boolean {
        return injectTestRanIds[cfg.id] === true;
    }

    /** 换书 / 换配置时清掉这条配置的测试结果，避免展示旧内容。 */
    function clearTestResults(id: string): void {
        delete cleanTests[id];
        delete cleanTestRanIds[id];
        delete responseCleanTests[id];
        delete responseCleanTestRanIds[id];
        delete injectTests[id];
        delete injectTestRanIds[id];
    }

    /** 用上次返回 + 当前楼层副本预演一次回插，只展示不落地。 */
    function runInjectTest(cfg: GenerateConfig): void {
        deps.commitResponseDrafts(cfg);
        deps.commitBlockDrafts(cfg);
        const id = cfg.id;
        injectTestRanIds[id] = true;
        const rawResponse = lastRunOf(cfg)?.response ?? '';
        if (!rawResponse) {
            injectTests[id] = '';
            return;
        }
        // 与真实落地同序：原始返回 → 返回正文清洗 → 抽块 → （取锚点 → 格式化）→ 贴挂载点。
        const response = cleanText(rawResponse, cfg.responseClean);
        const blocks = extractBlocks(response, cfg.blockKeep);
        if (blocks.length === 0) {
            injectTests[id] = '（按上面的清洗结果没抽到任何块，检查一下返回正文清洗和总标签提取正则）';
            return;
        }
        const chat = ctx()?.chat;
        const floorIndex = cfg.useCurrentFloorAsLast ? currentCharFloor() : latestCharFloor();
        const body = Array.isArray(chat) ? (chat[floorIndex]?.mes ?? '') : '';
        if (!body) {
            injectTests[id] = `（第 ${floorIndex} 层没有正文，无法预演）`;
            return;
        }
        const preview = mountBlocks(body, cfg.mountRegex, blocks, cfg.blockFind, cfg.blockReplace);
        if (preview.text === body) {
            injectTests[id] = '（锚点没在正文里定位到，正文无变化，实际回插会跳过）';
            return;
        }
        const anchored = preview.mounted;
        const trailing = blocks.length - anchored;
        const note = trailing > 0
            ? `\n\n——— ${trailing} 块锚点未定位到，会按顺序追加到正文末尾（保留 <regex> 标签） ———`
            : '';
        injectTests[id] = `${preview.text}${note}`;
    }

    /** 按当前规则清洗最新一层 char 消息并展示。 */
    function runCleanTest(cfg: GenerateConfig): void {
        deps.commitDrafts(cfg);
        cleanTestRanIds[cfg.id] = true;
        cleanTests[cfg.id] = previewLatestCleaned(cfg.chatClean);
    }

    /** 按当前规则清洗「上次返回内容」并展示；没有记录时给提示。 */
    function runResponseCleanTest(cfg: GenerateConfig): void {
        deps.commitResponseDrafts(cfg);
        const id = cfg.id;
        responseCleanTestRanIds[id] = true;
        const response = lastRunOf(cfg)?.response ?? '';
        responseCleanTests[id] = response
            ? previewCleanedText(response, cfg.responseClean)
            : null;
    }

    return {
        lastRunOf,
        cleanTestOf,
        cleanTestRanOf,
        cleanSummaryOf,
        responseCleanTestOf,
        responseCleanTestRanOf,
        responseCleanSummaryOf,
        injectTestOf,
        injectTestRanOf,
        clearTestResults,
        runInjectTest,
        runCleanTest,
        runResponseCleanTest,
    };
}
