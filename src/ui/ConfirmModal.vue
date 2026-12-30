<template>
    <div v-if="name" class="seg-modal seg-confirm-modal" role="dialog" aria-modal="true" aria-label="确认删除">
        <div class="seg-modal-mask" @click="$emit('cancel')"></div>
        <div class="seg-modal-card seg-confirm-card">
            <div class="seg-modal-head"><span class="seg-modal-title">确认删除</span></div>
            <div class="seg-modal-body">
                <p class="seg-confirm-text">确定删除配置「{{ name }}」吗？删除后无法恢复。</p>
            </div>
            <div class="seg-modal-foot">
                <button type="button" class="seg-btn" @click="$emit('cancel')">取消</button>
                <button type="button" class="seg-btn seg-btn-danger" @click="$emit('confirm')">删除</button>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
defineProps<{ name: string }>();
defineEmits<{
    (e: 'cancel'): void;
    (e: 'confirm'): void;
}>();
</script>
