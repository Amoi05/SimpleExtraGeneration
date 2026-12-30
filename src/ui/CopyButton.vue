<template>
    <button
        type="button"
        class="seg-icon-btn seg-copy-btn"
        :title="title || '复制全部'"
        :aria-label="title || '复制全部'"
        @click.stop.prevent="$emit('copy')"
    >
        <i class="fa-regular fa-copy"></i>
    </button>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
    /** 悬停提示 / 无障碍标签，默认「复制全部」。 */
    title?: string;
}>(), { title: '' });

defineEmits<{ (e: 'copy'): void }>();
</script>
