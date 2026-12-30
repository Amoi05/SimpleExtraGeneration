/**
 * 宿主生成契约适配层（B 路线：dry-run 现算 + promptAssembly 独立组装）。
 *
 * 本文件是**唯一**接触 TauriTavern 内部 Project Contract 的地方，TT 升级只需改这里：
 *   - /tauri/main/api/agent-prompt-snapshot.js  → buildAgentPromptSnapshotSeed
 *   - /tauri/main/api/agent-prompt-assembly.js  → buildPromptAssemblyPayload
 *   - /script.js                                → getRequestHeaders / extractMessageFromData
 *   - api.llmConnections                       → list / load（连接配置）
 *   - api.agent.promptAssembly.applyCurrentModelConnectionSnapshot
 *
 * 设计要点：
 *   1. 插件不持有任何提示词知识：预设 / 世界书 / 正则 / 宏 全部由宿主现算。
 *   2. 快照新鲜生成、用完即弃，不落盘、不缓存。
 *   3. 组装器内部硬编码 agentMode:true 且要求 agentSystemPrompt 非空，
 *      因此传一句极短占位指令，组装后按标记把这条消息删掉，保证最终 prompt 不含插件内容。
 *   4. 不主动 emit CHAT_COMPLETION_SETTINGS_READY（宿主扩展用 once 挂它，会被误触发）。
 */

import { ctx } from '../st/context';
import type { CustomApiProfile } from '../config';

/** 满足 agentSystemPrompt 非空要求用的占位；组装后会被剔除。 */
const AGENT_PROMPT_PLACEHOLDER = 'seg: follow the latest user message.';

/** 宿主 Agent 系统提示消息的标记。 */
const AGENT_COMPONENT_MARK = 'agentSystemPrompt';

/** 宿主模块路径（Project Contract，集中在此）。 */
const MODULE_PROMPT_SNAPSHOT = '/tauri/main/api/agent-prompt-snapshot.js';
const MODULE_PROMPT_ASSEMBLY = '/tauri/main/api/agent-prompt-assembly.js';
const MODULE_SCRIPT = '/script.js';

const IMPORT_TIMEOUT_MS = 5000;

export interface AgentContextPolicy {
    initialChatHistoryMessages: number;
    /** 宿主的「是否把世界书放进初始提示词」开关，只裁初始提示词，挡不住扫描。 */
    includeActivatedWorldInfo: boolean;
}

export interface AssemblyMessage {
    role?: string;
    content?: unknown;
    [k: string]: unknown;
}

export interface AssemblyPayload {
    messages: AssemblyMessage[];
    [k: string]: unknown;
}

export interface AssemblyResult {
    /** 可直接 POST 的最终请求体（messages 已剔除占位系统消息）。 */
    payload: AssemblyPayload;
    /** 本次现算的冻结输入（只用于展示指纹，不落盘）。 */
    frozen: Record<string, unknown>;
    tokenCounts?: Record<string, number>;
    presetName: string;
    connectionName: string;
    /** 副 API（非空 = 走 openai 直连；空 = 走宿主后端中转）。 */
    customApi?: CustomApiProfile | null;
}

interface PromptSnapshotModule {
    buildAgentPromptSnapshotSeed?: (input: Record<string, unknown>) => Promise<{
        frozenRunInputSnapshot: Record<string, unknown>;
    }>;
}

interface PromptAssemblyModule {
    buildPromptAssemblyPayload?: (input: Record<string, unknown>) => Promise<{
        payload: AssemblyPayload;
        assembly?: { tokenCounts?: Record<string, number> };
    }>;
}

interface ScriptModule {
    getRequestHeaders?: () => Record<string, string>;
    extractMessageFromData?: (data: unknown, api?: string | null) => string;
}

interface HostRefs {
    promptSnapshot: PromptSnapshotModule;
    promptAssembly: PromptAssemblyModule;
    script: ScriptModule;
}

let hostRefs: HostRefs | null = null;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error(`${label} 超时（${ms}ms）`)), ms);
        promise.then(
            (value) => {
                window.clearTimeout(timer);
                resolve(value);
            },
            (err) => {
                window.clearTimeout(timer);
                reject(err);
            },
        );
    });
}

/** 懒加载宿主模块；失败只抛可读错误，由调用方记录日志。 */
async function loadHostModules(): Promise<HostRefs> {
    if (hostRefs) {
        return hostRefs;
    }
    // 用 new Function 包装，避免 webpack 把宿主的绝对路径当本地依赖打包。
    const importer = new Function('path', 'return import(path)') as (
        path: string,
    ) => Promise<Record<string, unknown>>;
    const [snapshotMod, assemblyMod, scriptMod] = await withTimeout(
        Promise.all([
            importer(MODULE_PROMPT_SNAPSHOT),
            importer(MODULE_PROMPT_ASSEMBLY),
            importer(MODULE_SCRIPT),
        ]),
        IMPORT_TIMEOUT_MS,
        '宿主模块加载',
    );
    if (typeof snapshotMod.buildAgentPromptSnapshotSeed !== 'function') {
        throw new Error('宿主契约变更：buildAgentPromptSnapshotSeed 不可用');
    }
    if (typeof assemblyMod.buildPromptAssemblyPayload !== 'function') {
        throw new Error('宿主契约变更：buildPromptAssemblyPayload 不可用');
    }
    hostRefs = {
        promptSnapshot: snapshotMod as PromptSnapshotModule,
        promptAssembly: assemblyMod as PromptAssemblyModule,
        script: scriptMod as ScriptModule,
    };
    return hostRefs;
}

/**
 * 契约自检：本插件只支持 chat-completion 源，且宿主必须提供组装入口。
 * 返回 null 表示可用，否则返回可读原因（不抛异常）。
 */
export async function checkHostContract(): Promise<string | null> {
    const c = ctx();
    if (!c) {
        return '酒馆上下文不可用';
    }
    if (c.mainApi !== 'openai') {
        return `当前主 API 为「${String(c.mainApi ?? '未知')}」，本插件只支持 chat-completion 源`;
    }
    const pa = (window.__TAURITAVERN__?.api as Record<string, unknown> | undefined)?.agent as
        | { promptAssembly?: { applyCurrentModelConnectionSnapshot?: unknown } }
        | undefined;
    if (typeof pa?.promptAssembly?.applyCurrentModelConnectionSnapshot !== 'function') {
        return '宿主 promptAssembly 不可用（TauriTavern 版本过低）';
    }
    try {
        await loadHostModules();
    } catch (err) {
        return err instanceof Error ? err.message : String(err);
    }
    return null;
}

// ─────────────────────────── 预设 / 连接 ───────────────────────────

/** 取预设管理器（拿不到返回 null）。 */
function presetManager(): StPresetManager | null {
    try {
        return (ctx()?.getPresetManager?.() ?? null) as StPresetManager | null;
    } catch {
        return null;
    }
}

/** 当前选中的预设名。 */
export function getCurrentPresetName(): string {
    try {
        return presetManager()?.getSelectedPresetName?.() ?? '';
    } catch {
        return '';
    }
}

/** 列出现有预设名（用于设置页下拉）。 */
export function listPresetNames(): string[] {
    try {
        const names = presetManager()?.getPresetList?.()?.preset_names;
        if (Array.isArray(names)) {
            return names.filter((n): n is string => typeof n === 'string');
        }
        if (names && typeof names === 'object') {
            return Object.keys(names);
        }
    } catch (err) {
        console.warn('[seg] 读取预设列表失败:', err);
    }
    return [];
}

/** 按名字读预设全文（副本，避免污染原生预设对象）。 */
export function readPresetSettings(name: string): Record<string, unknown> | null {
    const target = (name ?? '').trim();
    if (!target) {
        return null;
    }
    try {
        const preset = presetManager()?.getCompletionPresetByName?.(target);
        if (!preset || typeof preset !== 'object') {
            return null;
        }
        return structuredClone(preset);
    } catch (err) {
        console.warn('[seg] 读取预设失败:', err);
        return null;
    }
}

/** 把一份连接快照的字段应用到目标预设 settings 上。 */
async function applyConnectionSnapshot(
    settings: Record<string, unknown>,
    currentModelConnection: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    const pa = (window.__TAURITAVERN__?.api as Record<string, unknown> | undefined)?.agent as
        | {
              promptAssembly?: {
                  applyCurrentModelConnectionSnapshot?: (input: {
                      settings: Record<string, unknown>;
                      currentModelConnection: Record<string, unknown>;
                  }) => Promise<Record<string, unknown>>;
              };
          }
        | undefined;
    const fn = pa?.promptAssembly?.applyCurrentModelConnectionSnapshot;
    if (typeof fn !== 'function') {
        throw new Error('宿主 promptAssembly.applyCurrentModelConnectionSnapshot 不可用');
    }
    return fn({ settings: structuredClone(settings), currentModelConnection });
}

// ─────────────────────────── LLM 连接配置 ───────────────────────────

/**
 * 一个「模型目标」选项。
 *
 * 数据源是 Connection Manager 的 Model Target（`extensionSettings.connectionManager.modelTargets`）：
 * 每条自带名称、端点、模型名和密钥，正是「专门给 agent 用」的那一套。
 * `api.llmConnections` 只是 Model Target 物化出来的连接（不含模型名），删除 Target 时还会残留旧连接，
 * 所以列表不能以它为准。
 */
export interface LlmConnectionSummary {
    /** 物化连接 id（`model-target-<target.id>`），配置里存这个。 */
    id: string;
    displayName: string;
    url: string;
    model: string;
    /** 是否仍能找到对应 Model Target（false = 已被删除的残留连接）。 */
    alive: boolean;
}

interface ModelTargetRaw {
    id?: unknown;
    name?: unknown;
    model?: unknown;
    api?: unknown;
    'api-url'?: unknown;
    'custom-api-format'?: unknown;
    secretRef?: { id?: unknown; key?: unknown };
}

function connectionManager(): Record<string, unknown> | null {
    const settings = ctx()?.extensionSettings as Record<string, unknown> | undefined;
    const cm = settings?.connectionManager;
    return cm && typeof cm === 'object' ? (cm as Record<string, unknown>) : null;
}

/** 读界面上现存的 Model Target 列表（不含已删除的残留）。 */
export function listModelTargets(): LlmConnectionSummary[] {
    const raw = connectionManager()?.modelTargets;
    const arr = Array.isArray(raw) ? (raw as ModelTargetRaw[]) : [];
    return arr
        .map((t) => {
            const id = typeof t?.id === 'string' ? t.id.trim() : '';
            if (!id) {
                return null;
            }
            const name = typeof t.name === 'string' && t.name.trim() ? t.name.trim() : id;
            return {
                id: `model-target-${id}`,
                displayName: name,
                url: typeof t['api-url'] === 'string' ? t['api-url'].trim() : '',
                model: typeof t.model === 'string' ? t.model.trim() : '',
                alive: true,
            };
        })
        .filter((c): c is LlmConnectionSummary => c !== null);
}

/**
 * 「跟随主 API」时的模型名（预览窗标签用）。
 *
 * 当前连接的真实模型要 dry-run 完冻结快照里才准，开窗时不能为这个跑一次组装，
 * 所以退一步按酒馆自身的设置读：先看 Connection Manager 当前选中的 Model Target
 * （`selectedItem`，本版没有 `selectedConnection` 字段），再退到主聊天补全设置里的模型名。
 */
export function guessFollowModelName(): string {
    try {
        const cm = connectionManager();
        const selected = cm?.selectedItem as { id?: unknown; kind?: unknown } | undefined;
        if (selected && typeof selected.id === 'string' && selected.kind === 'modelTarget') {
            const hit = listModelTargets().find((c) => c.id === `model-target-${selected.id}`);
            if (hit?.model) {
                return hit.model;
            }
        }
        const c = ctx();
        const chatSettings = c?.chatCompletionSettings as { openai_model?: unknown } | undefined;
        if (c?.mainApi === 'openai' && typeof chatSettings?.openai_model === 'string') {
            return chatSettings.openai_model.trim();
        }
    } catch (err) {
        console.warn('[seg] 读取当前模型名失败:', err);
    }
    return '';
}

/** 连接快照里能当别名用的字段（按优先级）。 */
const CONNECTION_NAME_FIELDS = ['displayName', 'label', 'name', 'preset', 'model'];

function snapshotName(snapshot: Record<string, unknown> | undefined): string {
    if (!snapshot) {
        return '';
    }
    for (const key of CONNECTION_NAME_FIELDS) {
        const value = snapshot[key];
        if (typeof value === 'string' && value.trim()) {
            return value.trim();
        }
    }
    const settings = snapshot.settings;
    if (settings && typeof settings === 'object') {
        return snapshotName(settings as Record<string, unknown>);
    }
    return '';
}

/**
 * 取当前实际在用的模型名（跟随当前时显示用）。
 * 宿主给当前连接的快照里只有 settings，取不到就退回主界面的模型设置。
 */
export function currentModelName(frozen?: Record<string, unknown>): string {
    const frozenSettings = (frozen?.currentModelConnection as Record<string, unknown> | undefined)
        ?.settings as Record<string, unknown> | undefined;
    const fromFrozen = frozenSettings?.model;
    if (typeof fromFrozen === 'string' && fromFrozen.trim()) {
        return fromFrozen.trim();
    }
    const ui = ctx()?.chatCompletionSettings as Record<string, unknown> | undefined;
    for (const key of ['custom_model', 'openai_model', 'model']) {
        const value = ui?.[key];
        if (typeof value === 'string' && value.trim()) {
            return value.trim();
        }
    }
    return '';
}

// ─────────────────────────── dry-run 现算 ───────────────────────────

/**
 * 跑一次宿主 dry-run，现算本次 `frozenRunInputSnapshot`。
 *
 * 调用方必须已经 push 好「临时最新 user 消息」，本函数不碰 chat。
 * dry-run 不发请求、不写聊天；正则 / 世界书 / 宏 / 预设布局在这一步由宿主算完。
 */
export async function captureFrozenSnapshot(
    policy: AgentContextPolicy,
): Promise<Record<string, unknown>> {
    const refs = await loadHostModules();
    const build = refs.promptSnapshot.buildAgentPromptSnapshotSeed;
    if (typeof build !== 'function') {
        throw new Error('宿主契约变更：buildAgentPromptSnapshotSeed 不可用');
    }
    const seed = await build({
        generationType: 'normal',
        agentContextPolicy: policy,
        agentSystemPrompt: AGENT_PROMPT_PLACEHOLDER,
        generateOptions: {},
    });
    const frozen = seed?.frozenRunInputSnapshot;
    if (!frozen || typeof frozen !== 'object') {
        throw new Error('宿主契约变更：dry-run 未返回 frozenRunInputSnapshot');
    }
    return frozen;
}

/** 判断一条消息是否是插件的占位 Agent 系统提示（新旧标记都判）。 */
function isAgentPlaceholderMessage(message: AssemblyMessage): boolean {
    if (message?._tauritavern_prompt_component === AGENT_COMPONENT_MARK) {
        return true;
    }
    const parts = Array.isArray(message?.parts)
        ? (message.parts as Array<Record<string, unknown>>)
        : [];
    return parts.some((p) => {
        const meta = p?.providerMetadata as Record<string, unknown> | undefined;
        return meta?.promptComponent === AGENT_COMPONENT_MARK;
    });
}

/** 在给定 settings / 快照下组装出最终请求体（已剔除插件占位消息）。 */
export async function assemblePayload(
    frozen: Record<string, unknown>,
    settings: Record<string, unknown>,
    policy: AgentContextPolicy,
    presetName: string,
    connectionName: string,
): Promise<AssemblyResult> {
    const refs = await loadHostModules();
    const build = refs.promptAssembly.buildPromptAssemblyPayload;
    if (typeof build !== 'function') {
        throw new Error('宿主契约变更：buildPromptAssemblyPayload 不可用');
    }
    const result = await build({
        generationType: 'normal',
        frozenRunInputSnapshot: frozen,
        settings,
        agentContextPolicy: policy,
        agentSystemPrompt: AGENT_PROMPT_PLACEHOLDER,
        agentTaskPrompt: null,
        jsonSchema: null,
    });
    if (!Array.isArray(result?.payload?.messages)) {
        throw new Error('宿主契约变更：组装结果缺少 messages');
    }
    // 剔除插件占位系统提示，最终 prompt 只保留用户原生预设的内容。
    result.payload.messages = result.payload.messages.filter((m) => !isAgentPlaceholderMessage(m));
    return {
        payload: result.payload,
        frozen,
        tokenCounts: result.assembly?.tokenCounts,
        presetName,
        connectionName,
    };
}


/**
 * 组装一次：dry-run 现算快照 → 解析目标预设 / 连接 → 组装出 payload。
 *
 * 连接规则：
 *   - 连接「用副 API」：宿主同步组装走「跟随当前」连接快照（提示词照常由宿主算），
 *     发送时用副 API 直连（`customApi` 非空 → `sendAssembled` 分流到 openai 直连）；
 *   - 连接「跟随主 API」：用本次冻结的当前连接，同宿主后端中转。
 */
export async function assembleOnce(params: {
    policy: AgentContextPolicy;
    presetMode: 'follow' | 'specific';
    presetName?: string;
    /** 副 API（非空 = 走 openai 直连；空 = 走宿主后端中转）。 */
    customApi?: CustomApiProfile | null;
    currentPresetName: string;
    /** 现算完 frozen、组装前就地改快照（fullClean 替换倒数 n 层正文用）。 */
    patchFrozen?: (frozen: Record<string, unknown>) => void;
}): Promise<AssemblyResult> {
    const frozen = await captureFrozenSnapshot(params.policy);
    params.patchFrozen?.(frozen);
    const frozenPresetRaw = frozen.currentPreset as Record<string, unknown> | undefined;
    const frozenPreset = (frozenPresetRaw?.settings as Record<string, unknown> | undefined) ?? undefined;
    const frozenConnection = frozen.currentModelConnection as Record<string, unknown> | undefined;
    if (!frozenPreset) {
        throw new Error('宿主未提供当前预设快照（frozenRunInputSnapshot.currentPreset）');
    }

    // 1) 目标预设 settings
    const wantedPreset = params.presetMode === 'specific' ? String(params.presetName ?? '').trim() : '';
    const currentPresetName = params.currentPresetName || String(frozenPresetRaw?.name ?? '');
    let baseSettings: Record<string, unknown>;
    let presetName: string;
    if (wantedPreset && wantedPreset !== currentPresetName) {
        const preset = readPresetSettings(wantedPreset);
        if (!preset) {
            throw new Error(`找不到预设「${wantedPreset}」`);
        }
        baseSettings = preset;
        presetName = wantedPreset;
    } else {
        baseSettings = structuredClone(frozenPreset);
        presetName = currentPresetName;
    }

    // 2) 目标连接：跟随主 API / 用副 API 都用冻结的当前连接快照。
    if (!frozenConnection) {
        throw new Error('宿主未提供当前连接快照（frozenRunInputSnapshot.currentModelConnection）');
    }
    const connectionName = snapshotName(frozenConnection) || presetName;

    const settings = await applyConnectionSnapshot(baseSettings, frozenConnection);
    const result = await assemblePayload(frozen, settings, params.policy, presetName, connectionName);
    if (params.customApi) {
        result.customApi = params.customApi;
    }
    return result;
}


// ─────────────────────────── 发送 ───────────────────────────

/** 组装好的发回结果：正文与思维链（推理模型才可能有）。 */
export interface SendResult {
    content: string;
    reasoning: string;
}

/**
 * 把组装好的 payload 发出去并取回文本。
 *
 * 分派：
 *   - 有副 API → `sendCustomOpenAi`（openai 直连）；
 *   - 否则 → 走宿主后端中转（强制 stream=false，不 emit CHAT_COMPLETION_SETTINGS_READY）。
 */
export async function sendAssembled(
    result: AssemblyResult,
    options: { signal?: AbortSignal } = {},
): Promise<SendResult> {
    if (result.customApi) {
        return sendCustomOpenAi(result.payload, result.customApi, options);
    }
    const refs = await loadHostModules();
    const getHeaders = refs.script.getRequestHeaders;
    const extract = refs.script.extractMessageFromData;
    if (typeof getHeaders !== 'function' || typeof extract !== 'function') {
        throw new Error('宿主契约变更：getRequestHeaders / extractMessageFromData 不可用');
    }
    const body = { ...result.payload, stream: false };
    let response: Response;
    try {
        response = await fetch('/api/backends/chat-completions/generate', {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify(body),
            signal: options.signal,
        });
    } catch (err) {
        throw normalizeSendError(err, options.signal);
    }
    if (!response.ok) {
        throw await httpError(response);
    }
    const data: unknown = await response.json();
    return { content: String(extract(data, 'openai') ?? ''), reasoning: '' };
}

/** AbortError → 带 isAborted 的「已取消」错误；其它原样抛出。 */
function normalizeSendError(err: unknown, signal?: AbortSignal): unknown {
    if (signal?.aborted || (err as { name?: string } | null)?.name === 'AbortError') {
        const aborted = new Error('已取消');
        (aborted as Error & { isAborted?: boolean }).isAborted = true;
        return aborted;
    }
    return err;
}

/** 非 2xx 响应 → 带状态码 + 前 300 字正文的错误。 */
async function httpError(response: Response): Promise<Error> {
    let detail = '';
    try {
        detail = await response.text();
    } catch {
        /* 忽略 */
    }
    return new Error(`请求失败 ${response.status}${detail ? `：${detail.slice(0, 300)}` : ''}`);
}

/** 把副 API 的 base url 拼成 chat completions 端点。 */
function customEndpoint(baseUrl: string): string {
    const base = stripCompletionsSuffix(baseUrl);
    return `${base}/chat/completions`;
}

/** 去掉 url 末尾的 /chat/completions，得到 base（拉模型列表时用同一个口径）。 */
function stripCompletionsSuffix(baseUrl: string): string {
    return baseUrl.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/i, '').replace(/\/+$/, '');
}

/**
 * 拉取副 API 的模型列表（openai 兼容 `GET {base}/models`，Bearer 鉴权）。
 *
 * 返回去重排序后的模型名数组；请求失败 / 非 2xx 抛可读错误。
 */
export async function listCustomApiModels(
    profile: Pick<CustomApiProfile, 'url' | 'apiKey' | 'name' | 'id'>,
    options: { signal?: AbortSignal } = {},
): Promise<string[]> {
    const base = stripCompletionsSuffix(profile.url ?? '');
    if (!base) {
        throw new Error(`副 API「${profile.name || profile.id}」未填写 url`);
    }
    const headers: Record<string, string> = {};
    const key = (profile.apiKey ?? '').trim();
    if (key) {
        headers.Authorization = `Bearer ${key}`;
    }
    let response: Response;
    try {
        response = await fetch(`${base}/models`, { method: 'GET', headers, signal: options.signal });
    } catch (err) {
        throw normalizeSendError(err, options.signal);
    }
    if (!response.ok) {
        throw await httpError(response);
    }
    const data: unknown = await response.json();
    const rows = (data as { data?: unknown })?.data;
    if (!Array.isArray(rows)) {
        return [];
    }
    const names = new Set<string>();
    for (const row of rows) {
        const id = (row as { id?: unknown } | null)?.id;
        if (typeof id === 'string' && id.trim()) {
            names.add(id.trim());
        }
    }
    return [...names].sort((a, b) => a.localeCompare(b));
}

/** 从 openai 兼容响应的 choices[0].message 取正文与思维链（兜底更宽松）。 */
function extractOpenAiContent(data: unknown): SendResult {
    const choices = (data as { choices?: unknown })?.choices;
    if (!Array.isArray(choices) || choices.length === 0) {
        return { content: '', reasoning: '' };
    }
    const message = (choices[0] as { message?: unknown })?.message as
        | { content?: unknown; reasoning_content?: unknown; reasoning?: unknown }
        | undefined;
    const content = message?.content;
    let contentText = '';
    if (typeof content === 'string') {
        contentText = content;
    } else if (Array.isArray(content)) {
        contentText = content
            .map((part) => {
                if (typeof part === 'string') {
                    return part;
                }
                const text = (part as { text?: unknown } | null)?.text;
                return typeof text === 'string' ? text : '';
            })
            .join('');
    }
    // DeepSeek / 部分推理模型把思考过程放在 reasoning_content（也有叫 reasoning 的）。
    let reasoning = '';
    if (typeof message?.reasoning_content === 'string') {
        reasoning = message.reasoning_content;
    } else if (typeof message?.reasoning === 'string') {
        reasoning = message.reasoning;
    }
    return { content: contentText, reasoning };
}

/**
 * 副 API 直连：POST `{base}/chat/completions`，openai 兼容格式，Bearer 鉴权。
 *
 * 与宿主中转的差异：不经过 `/api/backends/chat-completions/generate`，直接用副 API 的端点 / 密钥。
 * 思考强度（reasoningEffort）非空时作为 `reasoning_effort` 字段塞进请求体。
 */
async function sendCustomOpenAi(
    payload: AssemblyPayload,
    profile: CustomApiProfile,
    options: { signal?: AbortSignal } = {},
): Promise<SendResult> {
    const base = (profile.url ?? '').trim();
    if (!base) {
        throw new Error(`副 API「${profile.name || profile.id}」未填写 url`);
    }
    const model = (profile.model ?? '').trim();
    if (!model) {
        throw new Error(`副 API「${profile.name || profile.id}」未选择模型，请回到设置页选择`);
    }
    const body: Record<string, unknown> = { ...payload, model, stream: false };
    const effort = (profile.reasoningEffort ?? '').trim();
    if (effort) {
        body.reasoning_effort = effort;
    }
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const key = (profile.apiKey ?? '').trim();
    if (key) {
        headers.Authorization = `Bearer ${key}`;
    }
    let response: Response;
    try {
        response = await fetch(customEndpoint(base), {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
            signal: options.signal,
        });
    } catch (err) {
        throw normalizeSendError(err, options.signal);
    }
    if (!response.ok) {
        throw await httpError(response);
    }
    const data: unknown = await response.json();
    return extractOpenAiContent(data);
}

/** 把最终消息数组格式化成可读文本（供预览与运行记录）。 */
export function formatMessages(messages: AssemblyMessage[]): string {
    if (!Array.isArray(messages) || messages.length === 0) {
        return '';
    }
    return messages
        .map((m, i) => {
            const role = String(m?.role ?? '?');
            const content =
                typeof m?.content === 'string' ? m.content : JSON.stringify(m?.content ?? '');
            return `#${i} 【${role}】\n${content}`;
        })
        .join('\n\n');
}

