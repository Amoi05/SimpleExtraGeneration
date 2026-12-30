/**
 * 运行记录：存在 localStorage（浏览器缓存），存**最近 N 条**（跨配置按时间倒序）。
 * 存：目标预设 / 连接、本次预制回复、完整提示词、AI 返回内容，供设置页调试查看。
 *
 * 旧版是 `Record<configId, LastRun>`（每个配置只留 1 条），读到老结构会一次性迁移成数组。
 */

export interface LastRun {
    /** 产生这条记录的配置 id。 */
    configId: string;
    /** 本次目标预设名。 */
    preset: string;
    /** 本次连接来源说明。 */
    connection: string;
    /** 本次预制回复（即临时最新 user 消息）。 */
    prefabReply: string;
    /** 本次实际组装出的完整提示词（预设 / 世界书 / 正则 / 聊天历史都在）。 */
    fullPrompt: string;
    /** 最终消息条数。 */
    messageCount: number;
    /** AI 返回内容（模型原始全文，未做任何清洗）。 */
    response: string;
    /** 思维链（reasoning_content，DeepSeek 等思考模型；没有则为空串）。 */
    reasoning?: string;
    /** 时间戳。 */
    at: number;
}

/** 历史保留条数上限。 */
export const MAX_RUNS = 20;

const STORE_KEY = 'seg:lastRuns';

/**
 * 缓存开关（设置页「缓存运行历史」）。
 *
 * 关掉时：不再写 localStorage（新建记录、清空缓存都跳过），但**内存里仍记**，
 * 因为「上一次返回」预演、返回清洗测试都靠它拿原文；刷新页面就没了，与「不缓存」语义一致。
 */
let cacheEnabled = true;

/** 开关是否打开。 */
export function isCacheEnabled(): boolean {
    return cacheEnabled;
}

/** 设置开关；关掉时顺手把已落盘的记录清掉，避免关着还能读到旧缓存。 */
export function setCacheEnabled(enabled: boolean): void {
    cacheEnabled = enabled === true;
    if (!cacheEnabled) {
        clearAllRuns();
    }
}

/** 关掉缓存时，本次会话内的记录只留在这里。 */
let memoryRuns: LastRun[] = [];

/** 兼容旧记录结构（旧版 configId 存在外层 key 上，记录里没有该字段）。 */
function normalizeRun(value: unknown, fallbackConfigId: string): LastRun | null {
    if (!value || typeof value !== 'object') {
        return null;
    }
    const raw = value as Partial<LastRun> & { api?: unknown; prompt?: unknown };
    const at = Number(raw.at);
    return {
        configId: typeof raw.configId === 'string' && raw.configId
            ? raw.configId
            : fallbackConfigId,
        preset: typeof raw.preset === 'string' ? raw.preset : '',
        connection: typeof raw.connection === 'string'
            ? raw.connection
            : typeof raw.api === 'string' ? raw.api : '',
        prefabReply: typeof raw.prefabReply === 'string'
            ? raw.prefabReply
            : typeof raw.prompt === 'string' ? raw.prompt : '',
        fullPrompt: typeof raw.fullPrompt === 'string' ? raw.fullPrompt : '',
        messageCount: Number.isFinite(Number(raw.messageCount)) ? Number(raw.messageCount) : 0,
        response: typeof raw.response === 'string' ? raw.response : '',
        reasoning: typeof raw.reasoning === 'string' ? raw.reasoning : '',
        at: Number.isFinite(at) ? at : 0,
    };
}

/** 读全部记录（新 → 旧）。读到旧版对象结构时就地转换成数组；关掉缓存时读内存。 */
function readAll(): LastRun[] {
    if (!cacheEnabled) {
        return memoryRuns.slice();
    }
    try {
        const raw = localStorage.getItem(STORE_KEY);
        if (!raw) {
            return [];
        }
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
            return parsed
                .map((item) => normalizeRun(item, ''))
                .filter((run): run is LastRun => run !== null && run.configId !== '');
        }
        if (parsed && typeof parsed === 'object') {
            // 旧结构：{ [configId]: LastRun }
            return Object.entries(parsed as Record<string, unknown>)
                .map(([configId, run]) => normalizeRun(run, configId))
                .filter((run): run is LastRun => run !== null && run.configId !== '')
                .sort((a, b) => b.at - a.at);
        }
    } catch (err) {
        console.warn('[seg] 读取运行记录失败:', err);
    }
    return [];
}

function writeAll(runs: LastRun[]): void {
    try {
        localStorage.setItem(STORE_KEY, JSON.stringify(runs.slice(0, MAX_RUNS)));
    } catch (err) {
        console.warn('[seg] 保存运行记录失败:', err);
    }
}

/** 读取指定配置最近一条运行记录。 */
export function getLastRun(configId: string): LastRun | null {
    return readAll().find((run) => run.configId === configId) ?? null;
}

/** 列出全部运行记录（按时间倒序，最新在前），供设置页「运行历史」查看。 */
export function listAllRuns(): LastRun[] {
    return readAll().sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0));
}

/** 清空全部运行记录（设置页「删除缓存」）。 */
export function clearAllRuns(): void {
    memoryRuns = [];
    try {
        localStorage.removeItem(STORE_KEY);
    } catch (err) {
        console.warn('[seg] 清空运行记录失败:', err);
    }
}

/** 追加一条运行记录，只保留最近 MAX_RUNS 条；关掉缓存时不落盘。 */
export function saveLastRun(run: LastRun): void {
    const all = readAll();
    all.unshift(run);
    if (!cacheEnabled) {
        memoryRuns = all.slice(0, MAX_RUNS);
        return;
    }
    writeAll(all);
}

