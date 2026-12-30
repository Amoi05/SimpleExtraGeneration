/**
 * 生成任务队列：串行组装 + 按连接分桶并发 + 去重 + 取消。
 *
 * 为什么要有它：
 *   - 以前 `prepared` / `sending` 是 App.vue 里的共享单份状态，两次点击的异步流程
 *     会互相覆盖，导致「B 的请求发的是 A 的内容」；
 *   - 现在每个任务自持 `prepared`，组装同一时刻只跑一个（串行），从根上消灭覆盖。
 *
 * 并发口径（方案乙）：
 *   - 「用副 API」的配置按 `customApiId` 分桶，各自 `maxConcurrent`；
 *   - 「跟随当前」的配置统一归到 FOLLOW_BUCKET 一个桶；
 *   - 桶上限默认 1，超过就排队，跑完一个补一个。
 */

import { ctx } from '../st/context';
import { currentModelName, sendAssembled } from './api-client';
import type { GenerateConfig, SegSettings } from '../config';
import {
    lockCurrentChat,
    prepareRun,
    type LockedChatRef,
    type PreparedRun,
    type SelectedWorldbookEntries,
} from '../features/generate-config';
import { cleanText } from './chat-clean';
import { checkLanding, applyResult } from './apply-result';
import { saveLastRun } from './last-run-store';
import { currentCharFloor, latestCharFloor } from './current-floor';

/** 「跟随当前」配置共用的并发桶 key。 */
export const FOLLOW_BUCKET = '__follow__';

export type TaskStatus = 'assembling' | 'queued' | 'running' | 'done' | 'cancelled';

export interface QueueTask {
    id: string;
    configId: string;
    configName: string;
    /** 去重 key：chatId|targetFloor|configId，命中在跑的在排的任务就不重复入队。 */
    lockKey: string;
    chatId: string;
    targetFloor: number;
    lockedChat: LockedChatRef;
    /** 组装完成后确定：指定连接 = `conn:<id>`，跟随当前 = FOLLOW_BUCKET。 */
    connectionKey: string;
    /** 发送时展示用的连接名。 */
    connectionName: string;
    prepared: PreparedRun | null;
    status: TaskStatus;
    error: string;
    createdAt: number;
    /** 完成 / 取消时间（0 = 还没结束）。 */
    finishedAt: number;
}

export interface EnqueueInput {
    config: GenerateConfig;
    /** 预览窗里编辑过的预制回复（可选）。 */
    overrideReply?: string;
    /** 预览窗本次锁定的世界书条目（可选）。 */
    selectedEntries?: SelectedWorldbookEntries;
    skipEntryAppend?: boolean;
}

export interface EnqueueResult {
    ok: boolean;
    reason?: string;
    taskId?: string;
}

type QueueListener = (tasks: QueueTask[]) => void;

const listeners = new Set<QueueListener>();
const tasks: QueueTask[] = [];
const concurrency = new Map<string, number>();
/** 每个任务私有的组装参数与配置（不进公开快照）。 */
const taskPrivate = new Map<string, {
    config: GenerateConfig;
    options: EnqueueInput;
}>();
const abortControllers = new Map<string, AbortController>();

/** 组装互斥：同一时间只允许一个任务在跑 dry-run。 */
let assemblingBusy = false;
let dispatchPending = false;
let seq = 0;

function nextId(): string {
    seq += 1;
    return `seg-task-${Date.now().toString(36)}-${seq}`;
}

function notify(): void {
    const list = snapshot();
    for (const fn of listeners) {
        try {
            fn(list);
        } catch (err) {
            console.warn('[seg] 队列监听回调异常:', err);
        }
    }
}

/** 订阅队列变化，返回取消订阅函数。 */
export function subscribeQueue(fn: QueueListener): () => void {
    listeners.add(fn);
    try {
        fn(snapshot());
    } catch (err) {
        console.warn('[seg] 队列初始回调异常:', err);
    }
    return () => {
        listeners.delete(fn);
    };
}

/** 任务列表副本（UI 用；不含 abort 控制器等内部字段）。 */
export function snapshot(): QueueTask[] {
    return tasks.map((t) => ({ ...t }));
}

// ─────────────────────────── 并发设置 ───────────────────────────

/** 设置某连接桶的并发上限（最小 1）。 */
export function setConcurrency(key: string, value: number): void {
    if (!key) {
        return;
    }
    concurrency.set(key, Math.max(1, Math.floor(Number(value) || 1)));
    scheduleDispatch();
}

/** 读某连接桶的并发上限（默认 1）。 */
export function getConcurrency(key: string): number {
    return concurrency.get(key) ?? 1;
}

/**
 * 从设置加载并发配置，返回规范化后的值（调用方可决定是否写回 settings）。
 *
 * 注意：这里只装「已显式设置过的桶」，未设置的桶 getConcurrency 会回退 1。
 */
export function loadConcurrency(settings: SegSettings): Record<string, number> {
    concurrency.clear();
    const clean: Record<string, number> = {};
    for (const [key, value] of Object.entries(settings.connectionConcurrency ?? {})) {
        const n = Math.max(1, Math.floor(Number(value) || 1));
        clean[key] = n;
        concurrency.set(key, n);
    }
    scheduleDispatch();
    return clean;
}

// ─────────────────────────── 入队 / 去重 ───────────────────────────

function makeLockKey(chatId: string, targetFloor: number, configId: string): string {
    return `${chatId}|${targetFloor}|${configId}`;
}

/** 是否有同 lockKey 的任务正在进行（组装 / 排队 / 生成中）。 */
function hasActiveDuplicate(lockKey: string): boolean {
    return tasks.some(
        (t) => t.lockKey === lockKey
            && (t.status === 'assembling' || t.status === 'queued' || t.status === 'running'),
    );
}

/**
 * 生成时的回插目标楼层（物理下标），口径与 generate-config.resolveTargetFloor 一致：
 *   - replaceInFloor → 当前楼层为最后一层 ? 当前角色楼层 : 最新角色楼层；
 *   - appendLast → 真实最后一层（跳过别的任务还没 pop 的临时消息）；
 *   - chatKv → 用不到楼层，-1。
 */
function resolveTargetFloor(config: GenerateConfig, chat: Array<{ extra?: unknown }>): number {
    if (config.insertMode === 'replaceInFloor') {
        return config.useCurrentFloorAsLast ? currentCharFloor() : latestCharFloor();
    }
    if (config.insertMode === 'appendLast') {
        for (let i = chat.length - 1; i >= 0; i -= 1) {
            const extra = chat[i]?.extra as { segTemp?: boolean } | undefined;
            if (extra?.segTemp === true) {
                continue;
            }
            return i;
        }
        return -1;
    }
    return -1;
}

/**
 * 入队一次生成。
 *
 * 目标楼层与聊天身份在入队这一步锁定；重复点击（同 chat+楼层+配置 已在跑）直接拒绝。
 */
export function enqueue(input: EnqueueInput): EnqueueResult {
    const c = ctx();
    if (!c) {
        return { ok: false, reason: '酒馆上下文不可用' };
    }
    const cfg = input.config;
    const chat = c.chat;
    if (!Array.isArray(chat)) {
        return { ok: false, reason: '聊天数据不可用' };
    }
    const targetFloor = resolveTargetFloor(cfg, chat);
    if (cfg.insertMode !== 'chatKv' && (targetFloor < 0 || targetFloor >= chat.length)) {
        return { ok: false, reason: '目标楼层不存在，无法排队' };
    }
    const lockedChat = lockCurrentChat();
    const lockKey = makeLockKey(lockedChat.chatId, targetFloor, cfg.id);
    if (hasActiveDuplicate(lockKey)) {
        return { ok: false, reason: '同一楼层、同一配置已在生成或排队中' };
    }

    const task: QueueTask = {
        id: nextId(),
        configId: cfg.id,
        configName: cfg.name || '未命名',
        lockKey,
        chatId: lockedChat.chatId,
        targetFloor,
        lockedChat,
        connectionKey: '',
        connectionName: '',
        prepared: null,
        status: 'assembling',
        error: '',
        createdAt: Date.now(),
        finishedAt: 0,
    };
    taskPrivate.set(task.id, { config: cfg, options: { ...input } });
    tasks.push(task);
    notify();
    scheduleDispatch();
    return { ok: true, taskId: task.id };
}



// ─────────────────────────── 调度 ───────────────────────────

function scheduleDispatch(): void {
    if (dispatchPending) {
        return;
    }
    dispatchPending = true;
    // 微任务派发：同一 tick 内的多次入队/取消只调度一次。
    Promise.resolve().then(() => {
        dispatchPending = false;
        void dispatch();
    });
}

/** 调度一次：先串行组装一个 assembling 任务，再按桶补满 running。 */
async function dispatch(): Promise<void> {
    await runNextAssembly();
    startReadyTasks();
}

/** 串行组装：同一时刻只组一个。 */
async function runNextAssembly(): Promise<void> {
    if (assemblingBusy) {
        return;
    }
    const task = tasks.find((t) => t.status === 'assembling');
    if (!task) {
        return;
    }
    assemblingBusy = true;
    try {
        await assembleTask(task);
    } catch (err) {
        task.status = 'cancelled';
        task.error = err instanceof Error ? err.message : String(err);
        task.finishedAt = Date.now();
        console.error('[seg] 任务组装失败:', err);
        window.toastr?.error?.(`额外生成组装失败：${task.error}`);
    } finally {
        assemblingBusy = false;
        notify();
        // 还有待组装任务就继续（下一个 assembling）。
        if (tasks.some((t) => t.status === 'assembling')) {
            scheduleDispatch();
        }
    }
}

/**
 * 组装前的轻量校验：只确认聊天数据可用、目标楼层还在。
 *
 * 聊天身份（是否被切走）留到真正落地时再校验——组装阶段还没连模型，
 * 过早校验会让「拿到不到 chatId 的环境」直接无法组装。
 */
function canLand(cfg: GenerateConfig, task: QueueTask): { ok: true } | { ok: false; reason: string } {
    const chat = ctx()?.chat;
    if (!Array.isArray(chat)) {
        return { ok: false, reason: '聊天数据不可用，任务已取消。' };
    }
    if (cfg.insertMode === 'chatKv') {
        return { ok: true };
    }
    const floor = task.targetFloor;
    if (!Number.isInteger(floor) || floor < 0 || floor >= chat.length) {
        return { ok: false, reason: `目标楼层（第 ${floor} 层）已不存在，任务已取消。` };
    }
    return { ok: true };
}

async function assembleTask(task: QueueTask): Promise<void> {
    const priv = taskPrivate.get(task.id);
    if (!priv) {
        throw new Error('任务配置丢失');
    }
    const cfg = priv.config;
    // 组装前先按楼层校验：楼层没了就不用浪费一次 dry-run。
    const pre = canLand(cfg, task);
    if (!pre.ok) {
        task.status = 'cancelled';
        task.error = pre.reason;
        task.finishedAt = Date.now();
        window.toastr?.warning?.(pre.reason);
        return;
    }
    const opts = priv.options;
    const run = await prepareRun(cfg, {
        overrideReply: opts.overrideReply,
        selectedEntries: opts.selectedEntries,
        skipEntryAppend: opts.skipEntryAppend,
        // 用入队时锁定的楼层与聊天身份，避免排队期间临时消息让 chat.length 变化。
        lockedTargetFloor: task.targetFloor,
        lockedChatRef: task.lockedChat,
    });
    // 组装是异步的，期间可能被取消。
    if (task.status !== 'assembling') {
        return;
    }
    task.prepared = run;
    task.connectionKey = connectionKeyOf(cfg);
    task.connectionName = run.result.connectionName || currentModelName(run.result.frozen);
    task.status = 'queued';
}

/** 连接桶 key：副 API 按 id 分桶，跟随主 API 统一一个桶（方案乙）。 */
function connectionKeyOf(cfg: GenerateConfig): string {
    if (cfg.apiMode === 'custom' && cfg.customApiId.trim()) {
        return `custom:${cfg.customApiId.trim()}`;
    }
    return FOLLOW_BUCKET;
}

/** 把能跑的 queued 任务按桶上限派发成 running。 */
function startReadyTasks(): void {
    for (const task of tasks) {
        if (task.status !== 'queued' || !task.prepared) {
            continue;
        }
        const key = task.connectionKey || FOLLOW_BUCKET;
        const runningInBucket = tasks.filter(
            (t) => t.status === 'running' && (t.connectionKey || FOLLOW_BUCKET) === key,
        ).length;
        if (runningInBucket >= getConcurrency(key)) {
            continue;
        }
        void runTask(task);
    }
}

/** 执行一次发送并落地。 */
async function runTask(task: QueueTask): Promise<void> {
    const priv = taskPrivate.get(task.id);
    const run = task.prepared;
    if (!priv || !run) {
        task.status = 'cancelled';
        task.error = '任务数据丢失';
        task.finishedAt = Date.now();
        notify();
        scheduleDispatch();
        return;
    }
    const cfg = priv.config;
    // 真正发请求前再校验一次：排队期间聊天被切走 / 楼层被删就取消。
    const check = checkLanding(cfg, run);
    if (!check.ok) {
        task.status = 'cancelled';
        task.error = check.reason;
        task.finishedAt = Date.now();
        window.toastr?.warning?.(check.reason);
        notify();
        scheduleDispatch();
        return;
    }

    task.status = 'running';
    notify();
    window.toastr?.info?.(`额外生成中…（${task.configName}）`);

    const abort = new AbortController();
    abortControllers.set(task.id, abort);

    try {
        const response = await sendAssembled(run.result, { signal: abort.signal });
        if (abort.signal.aborted) {
            task.status = 'cancelled';
            task.error = '已取消';
            task.finishedAt = Date.now();
            return;
        }
        const cleaned = cleanText(response.content, cfg.responseClean);
        saveLastRun({
            configId: cfg.id,
            preset: run.result.presetName,
            connection: run.result.connectionName,
            prefabReply: run.prefabReply,
            fullPrompt: run.fullPrompt,
            messageCount: run.messageCount,
            response: response.content,
            reasoning: response.reasoning,
            at: Date.now(),
        });
        const ok = await applyResult(cfg, run, cleaned);
        task.status = 'done';
        task.finishedAt = Date.now();
        if (ok) {
            window.toastr?.success?.('已完成');
        } else {
            window.toastr?.error?.('结果写入失败，请查看控制台日志');
        }
    } catch (err) {
        if (abort.signal.aborted) {
            task.status = 'cancelled';
            task.error = '已取消';
            window.toastr?.info?.('已取消生成');
        } else {
            task.status = 'cancelled';
            task.error = err instanceof Error ? err.message : String(err);
            console.error('[seg] 额外生成失败:', err);
            window.toastr?.error?.(`额外生成失败：${task.error}`);
        }
        task.finishedAt = Date.now();
    } finally {
        abortControllers.delete(task.id);
        taskPrivate.delete(task.id);
        notify();
        // 一个任务结束，补满空洞（同桶下一个，或其它桶）。
        scheduleDispatch();
    }
}

// ─────────────────────────── 取消 ───────────────────────────

function markCancelled(task: QueueTask, reason: string): void {
    task.status = 'cancelled';
    task.error = reason;
    task.finishedAt = Date.now();
    taskPrivate.delete(task.id);
}

/** 取消单个任务：排队/组装中直接移除，生成中用 abort 真正中断。 */
export function cancel(taskId: string): void {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) {
        return;
    }
    if (task.status === 'queued' || task.status === 'assembling') {
        markCancelled(task, '已取消');
        notify();
        scheduleDispatch();
        return;
    }
    if (task.status === 'running') {
        abortControllers.get(task.id)?.abort();
        // 状态由 runTask 的 catch/finally 收尾。
    }
}

/** 取消所有排队 + 组装中的任务。 */
export function cancelQueued(): void {
    let changed = false;
    for (const task of tasks) {
        if (task.status === 'queued' || task.status === 'assembling') {
            markCancelled(task, '已取消');
            changed = true;
        }
    }
    if (changed) {
        notify();
        scheduleDispatch();
    }
}

/**
 * 取消全部（含正在生成的）。
 *
 * 注意：必须先 interrupt 再 cancelQueued。markCancelled 只改状态，runTask 已经越过
 * 「发请求前校验」的任务在 await 返回后仍会继续跑；先打断它们，abort 检查才会把它们收掉。
 */
export function cancelAll(): void {
    for (const task of tasks) {
        if (task.status === 'running') {
            abortControllers.get(task.id)?.abort();
        }
    }
    cancelQueued();
}

/** 清理已完成 / 已取消的任务记录。 */
export function clearFinished(): void {
    let changed = false;
    for (let i = tasks.length - 1; i >= 0; i -= 1) {
        const t = tasks[i];
        if (t.status === 'done' || t.status === 'cancelled') {
            tasks.splice(i, 1);
            taskPrivate.delete(t.id);
            changed = true;
        }
    }
    if (changed) {
        notify();
    }
}
