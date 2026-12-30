/**
 * 生成管线：预制回复 → 临时最新 user 消息 → dry-run 现算 → 原生组装 → 预览 / 发送。
 *
 * 为什么这么做：
 *   - quietPrompt 在宿主里永远排在控制提示最后（注释原文："This should always be last"），
 *     所以改用「预制回复 = 临时最新 user 消息」，位置交给用户自己的预设决定；
 *   - dry-run 让宿主跑完正则 / 世界书 / 宏 / 预算裁剪，插件不碰原文（生图特殊档除外）；
 *   - 快照新鲜现算，用户改预设 / 正则 / 世界书后无需同步插件。
 */

import { ctx } from '../st/context';
import {
    assembleOnce,
    currentModelName,
    formatMessages,
    type AgentContextPolicy,
    type AssemblyMessage,
    type AssemblyResult,
} from '../core/api-client';
import {
    CONTENT_PLACEHOLDER,
    DEFAULT_READ_FLOORS,
    type CustomApiProfile,
    type GenerateConfig,
} from '../config';
import {
    pickEntries,
    readWorldbookEntries,
    withWorldbookScope,
    type WorldbookEntry,
} from '../core/worldbook-reader';
import { cleanRecentFloors, roleOfChat } from '../core/chat-clean';
import { currentCharFloor, latestCharFloor } from '../core/current-floor';
import { readGlobalJson } from '../core/global-store';
import { KV_KEY_CUSTOM_APIS, normalizeCustomApis } from '../config';
import type { StChatMessage } from '../types/st';

/** 从全局 KV 读副 API 列表并按 id 找一个；找不到返回 null。 */
async function resolveCustomApi(id: string): Promise<CustomApiProfile | null> {
    const wanted = (id ?? '').trim();
    if (!wanted) {
        return null;
    }
    const list = normalizeCustomApis(await readGlobalJson(KV_KEY_CUSTOM_APIS));
    return list.find((p) => p.id === wanted) ?? null;
}

/** 生成时锁定的聊天身份（落地前用它校验是否被切走）。 */
export interface LockedChatRef {
    /** 判断两个聊天是否同一个：优先用 chatId，退回 ref 的稳定序列化。 */
    chatId: string;
    /** 角色聊天 / 群聊的原始 ref；拿不到时为 null。 */
    ref: Record<string, unknown> | null;
}

/** 一次性组装结果（供预览与发送复用同一份判定信息）。 */
export interface PreparedRun {
    /** 本次最终请求体（已剔除插件占位消息）。 */
    result: AssemblyResult;
    /** 预制回复实际文本（展示用）。 */
    prefabReply: string;
    /** 生成时锁定的回插目标楼层（物理下标）：落地时写这一层，不重新读当前楼层。 */
    targetFloor: number;
    /** 生成时锁定的聊天身份：落地前校验，聊天被切走就不写，避免写错地方。 */
    lockedChat: LockedChatRef;
    /** 命中的世界书条目备注名（展示用）。 */
    entryComment: string;
    /** 完整提示词的可读文本（设置页「上次运行」用）。 */
    fullPrompt: string;
    /** 最终消息数组（预览窗按层展示 / 复制 JSON 用）。 */
    messages: AssemblyMessage[];
    /** 最终消息条数。 */
    messageCount: number;
    /** 本次命中的副 API（非空 = 直连；空 = 跟随主 API 走宿主中转）。 */
    customApi: CustomApiProfile | null;
}

/**
 * 组装策略：恒为「不裁剪历史」。
 * 跟随酒馆档必须为 true——宿主在 false 时会丢掉 customDepthWI_* 深度注入槽；
 * 「哪个开关决定读哪几本书」由 withWorldbookScope 的事务名单决定，与这个总开关无关。
 */
function policyOf(config: GenerateConfig): AgentContextPolicy {
    return {
        initialChatHistoryMessages: -1,
        includeActivatedWorldInfo:
            (config.worldbooks ?? []).some((r) => r.pickMode === 'tavern')
            || config.includeExternalWorldInfo
            || config.includeCharacterWorldInfo,
    };
}

/** 预览窗本次会话选中的世界书条目，保证预览与发送用同一份随机结果。 */
export interface SelectedWorldbookEntries {
    content: string;
    comment: string;
    entries: WorldbookEntry[];
}

/** 读取各额外世界书并按各自模式抽条目，按配置顺序拼出 {{content}}。 */
export async function buildEntryContent(config: GenerateConfig): Promise<SelectedWorldbookEntries> {
    const refs = Array.isArray(config.worldbooks) ? config.worldbooks : [];
    if (refs.length === 0) {
        return { content: '', comment: '', entries: [] };
    }
    const pickedAll: WorldbookEntry[] = [];
    for (const ref of refs) {
        // 跟随酒馆模式不抽条目（内容交给宿主激活），随机/固定才抽。
        if (ref.pickMode === 'tavern' || !ref.name) {
            continue;
        }
        let entries: WorldbookEntry[];
        try {
            entries = await readWorldbookEntries(ref.name);
        } catch {
            continue;
        }
        const picked = pickEntries(entries, ref.pickMode, ref.entryUids);
        for (const e of picked) {
            pickedAll.push(e);
        }
    }
    if (pickedAll.length === 0) {
        return { content: '', comment: '', entries: [] };
    }
    return {
        content: pickedAll.map((e) => e.content).join('\n\n'),
        comment: pickedAll.map((e) => e.comment || `uid:${e.uid}`).join(' + '),
        entries: pickedAll,
    };
}

/** 把条目内容填进预制回复模板。 */
export function fillTemplate(
    template: string,
    entryContent: string,
    skipEntryAppend = false,
): string {
    return template.includes(CONTENT_PLACEHOLDER)
        ? template.split(CONTENT_PLACEHOLDER).join(entryContent)
        : entryContent && !skipEntryAppend
            ? `${template}\n\n${entryContent}`
            : template;
}

/**
 * 用 ST-Prompt-Template 的 EJS 引擎展开文本里的 `<%_ if (getvar('stat_data...')) _%>` 之类语法。
 * 依赖可选插件 ST-Prompt-Template（globalThis.EjsTemplate）与 MVU（stat_data 写在角色楼层的 variables 里）。
 * 未安装 / 出错时原样返回，绝不让它影响组装主流程。
 * 注意：`evalTemplate` 内部对不含 `<%` 的文本会直接返回，所以对普通消息调用开销极小。
 */
async function expandEjs(text: string): Promise<string> {
    const ejs = (globalThis as { EjsTemplate?: { evalTemplate?: unknown; prepareContext?: unknown } }).EjsTemplate;
    if (!ejs || typeof ejs.evalTemplate !== 'function' || !text.includes('<%')) {
        return text;
    }
    try {
        // 显式把变量定位钉在最后一个角色楼层（跳过 user/system / 临时消息），
        // stat_data 就在角色楼层的 variables[swipe_id] 里。
        const floor = latestCharFloor();
        const context = floor >= 0 && typeof ejs.prepareContext === 'function'
            ? await ejs.prepareContext({}, floor)
            : null;
        return await (ejs.evalTemplate as (code: string, ctx: unknown) => Promise<string>)(text, context);
    } catch (err) {
        console.warn('[seg] EJS 展开文本失败，原样使用', err);
        return text;
    }
}

/**
 * 取「最新一个带 variables 的楼层」的变量对象（含 MVU 的 stat_data）。
 * 与 JS-Slash-Runner 的 getVariableOption(message) 定位一致：最后一个 variables[swipe_id] 是对象的楼层。
 * 读不到返回 null。
 */
function readLatestMessageVariables(): Record<string, unknown> | null {
    const chat = ctx()?.chat;
    if (!Array.isArray(chat)) {
        return null;
    }
    for (let i = chat.length - 1; i >= 0; i -= 1) {
        const msg = chat[i] as { variables?: Record<string, unknown>; swipe_id?: number } | undefined;
        const vars = msg?.variables?.[msg?.swipe_id ?? 0];
        if (vars && typeof vars === 'object') {
            return vars as Record<string, unknown>;
        }
    }
    return null;
}

/** 按 lodash 风格点分路径取值（a.b.c）；取不到返回 undefined。 */
function getByPath(obj: unknown, path: string): unknown {
    let cur: unknown = obj;
    for (const key of path.split('.')) {
        if (cur == null || typeof cur !== 'object') {
            return undefined;
        }
        cur = (cur as Record<string, unknown>)[key];
    }
    return cur;
}

/** 把取到的变量值转成文本：字符串原样，其它走 JSON.stringify（先简单版，后续可换 YAML 风格）。 */
function formatVariableValue(value: unknown): string {
    if (value === undefined) {
        return '';
    }
    if (typeof value === 'string') {
        return value;
    }
    return JSON.stringify(value);
}

/**
 * 展开 JS-Slash-Runner 的自定义宏 `{{format_message_variable::path}}`
 * （以及 _quoted / chat / character / preset / global 变体）。
 * 这个宏不是酒馆原生宏，宿主 dry-run 组装不认识它，所以最终 messages 里会原样残留。
 * 这里自己按 lodash 路径从「最新一层带 variables 的楼层」取值替换（暂只实 message 档 + 简单 JSON 输出）。
 */
function expandFormatVariable(text: string): string {
    if (!text.includes('{{format_')) {
        return text;
    }
    const re = /\{\{format_(?:message|chat|character|preset|global)_variable(?:_quoted)?::(.*?)\}\}/g;
    const variables = readLatestMessageVariables();
    return text.replace(re, (_m, path: string) => formatVariableValue(getByPath(variables, path)));
}

/**
 * 对组装后的所有消息逐条展开 EJS：世界书条目（如角色卡世界的 [mvu] 规则条目）常带
 * `<%_ if (getvar('stat_data...')) _%>` 语法，宿主 dry-run 不会经过 ST-Prompt-Template 的处理链，
 * 这里在最终 messages 上就地展开一次（只改字符串 content；多段 parts 结构跳过）。
 * 顺带展开 JS-Slash-Runner 的 `{{format_message_variable::...}}` 宏（宿主也不处理它）。
 */
async function expandEjsInMessages(messages: AssemblyMessage[]): Promise<void> {
    for (const msg of messages) {
        if (typeof msg.content !== 'string') {
            continue;
        }
        let content = msg.content;
        if (content.includes('<%')) {
            content = await expandEjs(content);
        }
        if (content.includes('{{format_')) {
            content = expandFormatVariable(content);
        }
        msg.content = content;
    }
}

/** 零宽空格（U+200B）。 */
const ZERO_WIDTH_SPACE = '\u200B';

/** 预制回复临时标记：dry-run 之前包住预制回复，dry-run 之后据此把它从历史楼层里认出来。 */
const PREFAB_MARK_OPEN_RE = /<SimpleExtraGeneration time=[^>]*>/;
const PREFAB_MARK_CLOSE_RE = /<\/SimpleExtraGeneration>/;
const PREFAB_MARK_ALL_RE = /<\/?SimpleExtraGeneration[^>]*>/g;

/** 给预制回复套上唯一标记（time 用格林尼治时间），供 dry-run 之后识别。 */
function wrapPrefabMark(text: string): string {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    return `<SimpleExtraGeneration time=${stamp}>${text}</SimpleExtraGeneration>`;
}

/** 一段文本是否带着预制回复标记（同时含开标签与闭标签即算，不要求包住整段）。 */
function hasPrefabMark(text: string): boolean {
    return PREFAB_MARK_OPEN_RE.test(text) && PREFAB_MARK_CLOSE_RE.test(text);
}

/** 剥掉预制回复标记，还原成原预制回复文本。 */
function stripPrefabMark(text: string): string {
    return text.replace(PREFAB_MARK_ALL_RE, '');
}

/** 是否中文字符（CJK 统一表意文字 + 扩展 A 区 + 兼容表意文字）。 */
function isChineseChar(ch: string): boolean {
    const code = ch.charCodeAt(0);
    return (
        (code >= 0x4e00 && code <= 0x9fff)
        || (code >= 0x3400 && code <= 0x4dbf)
        || (code >= 0xf900 && code <= 0xfaff)
    );
}

/** 只给相邻的两个中文字符之间插入零宽空格；英文、数字、标点、空白都不插。 */
function insertZwspBetweenChinese(text: string): string {
    let out = '';
    let prevChinese = false;
    for (const ch of text) {
        const curChinese = isChineseChar(ch);
        if (curChinese && prevChinese) {
            out += ZERO_WIDTH_SPACE;
        }
        out += ch;
        prevChinese = curChinese;
    }
    return out;
}

/**
 * 抗截断：给相邻中文字符之间插零宽空格。
 *
 * 只在 dry-run 之后调用（此时正则 / 世界书已算完），插进去不会影响激活或匹配。
 * 预制回复（dry-run 之前套了标记）是「插入截止线」：它之前的楼层正常处理，它自己剥掉标记还原原文，
 * 它以及它之后的消息一律不动。
 * system 提示词不动；非字符串 content（多段 parts 结构）跳过，避免破坏宿主结构。
 */
function applyAntiTruncation(messages: AssemblyMessage[]): void {
    for (const msg of messages) {
        // 碰到预制回复：剥标记还原原文后停止，它及之后的都不处理。
        if (typeof msg.content === 'string' && hasPrefabMark(msg.content)) {
            msg.content = stripPrefabMark(msg.content);
            break;
        }
        const role = String(msg?.role ?? '');
        if (role !== 'user' && role !== 'assistant') {
            continue;
        }
        if (typeof msg.content !== 'string' || msg.content.length === 0) {
            continue;
        }
        msg.content = insertZwspBetweenChinese(msg.content);
    }
}

/**
 * 在 frozen 的工作副本里，把「真实倒数 n 层」换成清洗结果。
 *
 * 关键事实（TT 实测）：
 *   - `frozen.promptInputs.messages` 是**新 → 旧**排列（下标 0 是最新一层），宿主再反转成对话顺序；
 *   - 宿主把 user / system 气泡的 role 改写成 system，空正文的楼层直接不进这个数组；
 *   - 只有 assistant 楼层在这里保持 assistant。
 *
 * 所以既不能按下标硬对，也不能靠原文精确匹配（正文会被酒馆 prompt 正则改写）。
 * 做法：从数组头部往下数第 k 条 assistant 就是真实倒数第 k 个角色楼层，命中就原位覆写；
 * user 层按真实位置夹在角色层之间保留（正文用清洗结果），比读到范围更老的楼层和 system 气泡丢弃。
 * 临时预制回复由调用方额外补在最前面（它要扮演最新 user 消息）。
 */
function patchFrozenFloors(
    frozen: Record<string, unknown>,
    chat: StChatMessage[],
    cleanedFloors: Map<number, string>,
    tempMessage: StChatMessage,
): void {
    const promptInputs = frozen.promptInputs as
        | { messages?: Array<{ content?: unknown; role?: unknown }> }
        | undefined;
    const messages = promptInputs?.messages;
    if (!promptInputs || !Array.isArray(messages)) {
        console.warn('[seg] frozen.promptInputs.messages 不可用，跳过正文清洗');
        return;
    }

    // 真实楼层 → 从新到旧的排序，同时挑出角色楼层。
    const ordered = [...cleanedFloors.keys()].sort((a, b) => b - a);
    const roleFloors = ordered.filter((index) => roleOfChat(chat[index]) === 'assistant');
    if (roleFloors.length === 0) {
        console.warn('[seg] 读到的楼层里没有角色楼层，跳过正文清洗');
        return;
    }

    const seats = new Map<number, { content?: unknown; role?: unknown }>();
    let seen = 0;
    for (let j = 0; j < messages.length && seen < roleFloors.length; j += 1) {
        if (String(messages[j]?.role ?? '') !== 'assistant') {
            continue;
        }
        seats.set(roleFloors[seen], messages[j]);
        seen += 1;
    }
    if (seats.size === 0) {
        console.warn('[seg] 快照里没有角色消息可覆写，跳过正文清洗');
        return;
    }

    // 按真实楼层从新到旧回填：角色层用快照里的原消息（保住 metadata），
    // 没对上快照的楼层（user / system 气泡）自己造一条，role 按真实身份给。
    const result: Array<{ content?: unknown; role?: unknown }> = [
        { role: 'user', content: tempMessage.mes ?? '' },
    ];
    for (const index of ordered) {
        const seat = seats.get(index);
        const content = cleanedFloors.get(index) ?? '';
        if (seat) {
            seat.content = content;
            result.push(seat);
            continue;
        }
        result.push({ role: roleOfChat(chat[index]), content });
    }
    promptInputs.messages = result;
}

/** 造一条临时 user 消息（只进内存，不保存、不渲染）。 */
function makeTempMessage(text: string): StChatMessage {
    return {
        name: 'User',
        is_user: true,
        is_system: false,
        mes: text,
        send_date: Date.now(),
        // 标记：队列算「最后一层」时要跳过别人的临时消息。
        extra: { segTemp: true },
    };
}

/** 真实最后一层（跳过带 segTemp 标记的临时消息）；没有返回 -1。 */
function lastRealFloor(chat: Array<{ extra?: unknown }>): number {
    for (let i = chat.length - 1; i >= 0; i -= 1) {
        const extra = chat[i]?.extra as { segTemp?: boolean } | undefined;
        if (extra?.segTemp === true) {
            continue;
        }
        return i;
    }
    return -1;
}

/**
 * 锁定当前聊天身份，落地前用它比对「聊天有没有被切走」。
 * 优先拿宿主的 ChatRef（角色聊天 / 群聊），拿不到时退回当前聊天 id。
 *
 * TT 的 getContext() 里 chatId 字段实测是 undefined，必须走 getCurrentChatId()。
 */
export function lockCurrentChat(): LockedChatRef {
    const c = ctx();
    let chatId = '';
    try {
        chatId = String(c?.chatId ?? '');
        if (!chatId && typeof c?.getCurrentChatId === 'function') {
            chatId = String(c.getCurrentChatId() ?? '');
        }
    } catch (err) {
        console.warn('[seg] 读取当前聊天 id 失败:', err);
    }
    let ref: Record<string, unknown> | null = null;
    try {
        const api = (window.__TAURITAVERN__?.api as { chat?: { current?: { ref?: () => unknown } } } | undefined)?.chat;
        const raw = api?.current?.ref?.();
        if (raw && typeof raw === 'object') {
            ref = raw as Record<string, unknown>;
        }
    } catch (err) {
        console.warn('[seg] 读取当前聊天 ref 失败:', err);
    }
    return { chatId, ref };
}

/** 两个聊天身份是否同一个（chatId 优先，其次比 ref 的稳定序列化）。 */
export function isSameChat(a: LockedChatRef, b: LockedChatRef): boolean {
    if (a.chatId && b.chatId) {
        return a.chatId === b.chatId;
    }
    if (a.ref && b.ref) {
        return JSON.stringify(a.ref) === JSON.stringify(b.ref);
    }
    return false;
}

/**
 * 生成时的回插目标楼层（物理下标），落地时直接用这个值，不重新读当前楼层。
 *   - replaceInFloor + 当前层为最新层 → 当前停在的角色楼层；
 *   - replaceInFloor + 否则 → 最新角色楼层；
 *   - appendLast → 真实最后一层（跳过别的任务还没 pop 的临时消息）；
 *   - chatKv 等 → 用不到楼层，返回 -1。
 */
function resolveTargetFloor(config: GenerateConfig, chat: Array<{ extra?: unknown }>): number {
    if (config.insertMode === 'replaceInFloor') {
        return config.useCurrentFloorAsLast ? currentCharFloor() : latestCharFloor();
    }
    if (config.insertMode === 'appendLast') {
        return lastRealFloor(chat);
    }
    return -1;
}

export interface PrepareOptions {
    /** 预览窗里用户编辑后的预制回复。 */
    overrideReply?: string;
    /** 预览窗本次会话锁定的世界书条目。 */
    selectedEntries?: SelectedWorldbookEntries;
    /** 预览窗已把条目填进草稿时，不再在末尾重复追加一次。 */
    skipEntryAppend?: boolean;
    /**
     * 队列已在入队时锁定的目标楼层。
     *
     * 传入时直接用它，不再按当前 chat 长度重算——避免排队/并发期间
     * 别人的临时消息把 chat.length 顶变化，导致同一次点击算到不同楼层。
     */
    lockedTargetFloor?: number;
    /** 队列已在入队时锁定的聊天身份（不传就现读）。 */
    lockedChatRef?: LockedChatRef;
}

/** 组装一次：把预制回复当作临时最新 user 消息交给宿主，dry-run 现算后原生组装。 */
export async function prepareRun(
    config: GenerateConfig,
    options: PrepareOptions = {},
): Promise<PreparedRun> {
    const c = ctx();
    if (!c) {
        throw new Error('酒馆上下文不可用');
    }
    const chat = c.chat;
    if (!Array.isArray(chat)) {
        throw new Error('聊天数据不可用');
    }

    const entry = options.selectedEntries ?? await buildEntryContent(config);
    // 预览窗里用户可能直接改了预制回复：优先用它，但仍保留 {{content}} 填充能力。
    const template = typeof options.overrideReply === 'string' && options.overrideReply.trim()
        ? options.overrideReply
        : (config.prefabReply ?? '');
    const prefabReply = fillTemplate(
        template,
        entry.content,
        options.skipEntryAppend === true,
    );
    if (!prefabReply.trim()) {
        throw new Error('预制回复为空，无法组装');
    }

    // 真实聊天层数（push 临时消息之前算），以及「倒数 n 层保存原文 → 清洗结果」。
    // 最后一层：勾了「当前楼层为最后一层」就用当前楼层往前退到的角色楼层，否则用最新的角色楼层。
    const chosenFloor = config.useCurrentFloorAsLast ? currentCharFloor() : -1;
    const cleanedFloors =
        config.readContextMode === 'fullClean'
            ? cleanRecentFloors(config.chatClean, config.readContextFloors ?? DEFAULT_READ_FLOORS, chosenFloor)
            : new Map<number, string>();

    // 生成时就把「回插目标楼层」和「当前聊天」锁定下来：
    // 之后 LLM 生成期间用户滚动楼层 / 切换聊天都不影响落地位置，避免写错层 / 写错聊天。
    // 队列已锁定的值优先，避免其它任务的临时消息把 chat.length 顶变化。
    const targetFloor = typeof options.lockedTargetFloor === 'number'
        ? options.lockedTargetFloor
        : resolveTargetFloor(config, chat);
    const lockedChat = options.lockedChatRef ?? lockCurrentChat();

    // 抗截断开启时给预制回复套唯一标记：dry-run 时它作为临时最新 user 消息进 messages，
    // 之后按标记认出来剥掉、跳过（避免被当成历史楼层插零宽空格）。标记只进临时消息，prefabReply 保持原文。
    const temp = makeTempMessage(config.antiTruncation ? wrapPrefabMark(prefabReply) : prefabReply);
    chat.push(temp);
    try {
        const currentPresetName = String(
            (c.getPresetManager?.() as StPresetManager | null)?.getSelectedPresetName?.() ?? '',
        );
        const customApi = config.apiMode === 'custom'
            ? await resolveCustomApi(config.customApiId)
            : null;
        if (config.apiMode === 'custom' && !customApi) {
            throw new Error('副 API 未选择或已被删除，请回到设置页重新选择');
        }
        if (customApi && !(customApi.model ?? '').trim()) {
            throw new Error(`副 API「${customApi.name || customApi.url || customApi.id}」未选择模型，请回到设置页选择`);
        }
        const params = {
            policy: policyOf(config),
            presetMode: config.presetMode,
            presetName: config.presetName,
            customApi,
            currentPresetName,
            patchFrozen: (frozen: Record<string, unknown>): void => {
                if (cleanedFloors.size === 0) {
                    return;
                }
                // 整个 promptInputs.messages 会被重建：预制回复 + 读到的 n 层 + 清好的原文，
                // 宿主里残留的其它历史（更老的楼层、被改写成 system 的气泡）一律不留。
                patchFrozenFloors(frozen, chat, cleanedFloors, temp);
            },
        };
        const runAssemble = (): Promise<AssemblyResult> => assembleOnce(params);
        // 两个开关的效果只能靠临时改宿主绑定实现（宿主策略开关挡不住 dry-run 扫描）：
        // 没勾的角色卡书 / 外挂书在这一步临时摘掉，算完 finally 还原。
        const result = await withWorldbookScope(
            {
                keepExternal: config.includeExternalWorldInfo === true,
                keepCharacter: config.includeCharacterWorldInfo === true,
                // 跟随酒馆模式的书都临时顶进 selected_world_info（随机/固定已自行抽条目，不需顶）。
                specified: (config.worldbooks ?? [])
                    .filter((r) => r.pickMode === 'tavern' && r.name)
                    .map((r) => r.name),
            },
            runAssemble,
        );
        if (customApi) {
            // 副 API：标签写副 API 命名。
            result.connectionName = customApi.name || customApi.url || config.customApiId;
        } else {
            // 跟随主 API：标签只写当前在用的模型名。
            const model = currentModelName(result.frozen);
            if (model) {
                result.connectionName = model;
            }
        }
        const messages = (result.payload.messages ?? []) as AssemblyMessage[];
        // 世界书条目里的 EJS（如 <%_ if (getvar('stat_data...')) _%>）在 headless dry-run 中不会被宿主展开，
        // 在最终 messages 上先展开一次（要在 antiTruncation 插零宽空格之前，否则会破坏 EJS 语法）。
        await expandEjsInMessages(messages);
        // dry-run 已算完正则 / 世界书，此时插零宽空格不会影响激活；预览与历史同步显示处理后的原文。
        if (config.antiTruncation) {
            applyAntiTruncation(messages);
        }
        return {
            result,
            prefabReply,
            targetFloor,
            lockedChat,
            entryComment: entry.comment,
            fullPrompt: formatMessages(messages),
            messages,
            messageCount: messages.length,
            customApi,
        };
    } finally {
        // 临时消息绝不落盘：只从内存数组里移除。
        const idx = chat.indexOf(temp);
        if (idx >= 0) {
            chat.splice(idx, 1);
        }
    }
}

