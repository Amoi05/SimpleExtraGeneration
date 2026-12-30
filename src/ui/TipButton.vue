<template>
    <button
        v-if="visible"
        type="button"
        class="seg-tip"
        data-seg-action="tip"
        :data-seg-tip="text"
        :aria-label="label"
    >
        <i class="fa-regular fa-circle-question"></i>
    </button>
</template>

<script setup lang="ts">
defineProps<{ text: string; label: string; visible: boolean }>();
</script>
