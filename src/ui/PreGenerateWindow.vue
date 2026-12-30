<template>
    <div class="seg-modal" role="dialog" aria-modal="true" aria-label="提示词预览">
        <div class="seg-modal-mask" @click="$emit('close')"></div>
        <div class="seg-modal-card seg-pregenerate-modal">
            <div class="seg-modal-head">
                <span class="seg-modal-title">提示词预览</span>
                <button type="button" class="seg-icon-btn" title="关闭" aria-label="关闭" @click="$emit('close')">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>
            <div class="seg-modal-body">
                <div class="seg-tag-row">
                    <span class="seg-tag">{{ info.preset }}</span>
                    <span class="seg-tag">
                        {{ info.connection }}<template v-if="info.connectionFollow">(跟随当前)</template>
                    </span>
                    <span class="seg-tag">
                        <template v-if="info.worldbooks.length">{{ info.worldbooks.join(' ＋ ') }}<template v-if="info.entryComment">｜{{ info.entryComment }}</template></template>
                        <template v-else>不指定世界书</template>
                        <button
                            v-if="info.canRerollEntries"
                            type="button"
                            class="seg-reroll-btn"
                            title="重新随机抽取世界书词条"
                            aria-label="重新随机抽取世界书词条"
                            :disabled="sending || previewing"
                            @click="$emit('reroll')"
                        >
                            <i class="fa-solid fa-shuffle"></i>
                        </button>
                    </span>
                    <span class="seg-tag">{{ info.includeExternalWorldInfo ? '读取外挂世界书' : '不读取外挂世界书' }}</span>
                    <span class="seg-tag">
                        <template v-if="info.includeCharacterWorldInfo">
                            读取角色卡世界书<template v-if="info.characterWorldbooks.length">：{{ info.characterWorldbooks.join(' ＋ ') }}</template>
                        </template>
                        <template v-else>不读取角色卡世界书</template>
                    </span>
                </div>

                <div class="seg-section-label">预制回复（作为最新 user 消息）</div>
                <textarea class="seg-prompt-edit" rows="5" v-model="draft" :disabled="sending || previewing"></textarea>

                <div v-if="!messages.length" class="seg-full-prompt-label">
                    <button
                        type="button"
                        class="seg-btn seg-btn-sm"
                        :disabled="sending || previewing"
                        @click="requestPreview"
                    >{{ previewing ? '预览中…' : '预览提示词' }}</button>
                </div>
                <div v-else class="seg-section-label seg-full-prompt-label">
                    <span>完整提示词（{{ messages.length }} 条消息）</span>
                    <span class="seg-full-prompt-actions">
                        <button
                            type="button"
                            class="seg-icon-btn"
                            title="重新预览（干跑一次组装，不调用模型）"
                            aria-label="刷新提示词"
                            :disabled="sending || previewing"
                            @click="requestPreview"
                        >
                            <i class="fa-solid fa-arrows-rotate"></i>
                        </button>
                        <button
                            type="button"
                            class="seg-icon-btn seg-copy-btn"
                            title="复制全部提示词（展平文本）"
                            aria-label="复制全部提示词"
                            @click="copyAll"
                        >
                            <i class="fa-regular fa-copy"></i>
                        </button>
                    </span>
                </div>
                <div v-if="previewError" class="seg-wb-hint seg-hint-warn">{{ previewError }}</div>
                <div v-else-if="!messages.length" class="seg-wb-hint">
                </div>
                <div v-else class="seg-msg-list">
                    <div v-for="(m, i) in messages" :key="i" class="seg-msg-item">
                        <button type="button" class="seg-msg-head" @click="toggle(i)">
                            <span class="seg-msg-idx">#{{ i }}</span>
                            <span class="seg-msg-role" :class="`seg-msg-role-${roleOf(m)}`">{{ roleOf(m) }}</span>
                            <span class="seg-msg-preview">{{ previewOf(m) }}</span>
                            <span class="seg-msg-caret">{{ isOpen(i) ? '▾' : '▸' }}</span>
                        </button>
                        <pre v-if="isOpen(i)" class="seg-msg-body">{{ textOf(m) }}</pre>
                    </div>
                </div>
            </div>
            <div class="seg-modal-foot">
                <button type="button" class="seg-btn seg-btn-primary" :disabled="sending || previewing" @click="$emit('send', draft)">
                    {{ sending ? '发送中…' : '发送' }}
                </button>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import type { ContextInfo } from '../core/context-info';
import { showSegToast } from '../core/seg-toast';

interface PreviewMessage {
    role?: string;
    content?: unknown;
    [k: string]: unknown;
}

const props = defineProps<{
    info: ContextInfo;
    prefabReply: string;
    messages: PreviewMessage[];
    previewing: boolean;
    sending: boolean;
    previewError: string;
}>();

const emit = defineEmits<{
    (e: 'send', prefabReply: string): void;
    (e: 'preview', prefabReply: string): void;
    (e: 'reroll'): void;
    (e: 'close'): void;
}>();

/** 可编辑的预制回复草稿；发送 / 预览时带上，避免用户改完还要回设置页。 */
const draft = ref(props.prefabReply);

watch(
    () => props.prefabReply,
    (value) => {
        draft.value = value;
    },
);

const messages = computed<PreviewMessage[]>(() => props.messages ?? []);

/** 展开状态按层下标记录；新一轮预览下来后重置。 */
const openMap = reactive<Record<number, boolean>>({});

watch(
    () => props.messages,
    () => {
        for (const key of Object.keys(openMap)) {
            delete openMap[Number(key)];
        }
    },
);

function isOpen(index: number): boolean {
    return openMap[index] === true;
}

function toggle(index: number): void {
    openMap[index] = !openMap[index];
}

function roleOf(m: PreviewMessage): string {
    const role = String(m?.role ?? '');
    return role === 'user' || role === 'assistant' || role === 'system' ? role : 'other';
}

/** 层正文：字符串原样，其它结构转成展开 JSON 方便核对。 */
function textOf(m: PreviewMessage): string {
    const content = m?.content;
    if (typeof content === 'string') {
        return content;
    }
    try {
        return JSON.stringify(content ?? '', null, 2);
    } catch {
        return String(content ?? '');
    }
}

/** 折叠态的一行摘要：压掉换行，截断长文本。 */
function previewOf(m: PreviewMessage): string {
    const flat = textOf(m).replace(/\s+/g, ' ').trim();
    return flat.length > 80 ? `${flat.slice(0, 80)}…` : flat || '（空）';
}

function requestPreview(): void {
    if (props.previewing) {
        return;
    }
    emit('preview', draft.value);
}

/** 复制全部提示词：展平成「#序号 / 【角色】 / 内容」文本，条与条空行分隔。 */
async function copyAll(): Promise<void> {
    if (!messages.value.length) {
        return;
    }
    const text = messages.value
        .map((m, i) => `#${i}\n【${roleOf(m)}】\n${textOf(m)}`)
        .join('\n\n');
    try {
        await navigator.clipboard.writeText(text);
        showSegToast('已复制完整提示词', 'success');
    } catch (err) {
        console.warn('[seg] 复制提示词失败:', err);
        showSegToast('复制失败，请查看控制台日志', 'error');
    }
}
</script>
