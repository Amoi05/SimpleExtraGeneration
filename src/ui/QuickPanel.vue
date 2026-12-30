<template>
    <div class="seg-quick-panel" role="menu" aria-label="额外生成">
        <div v-if="!configs.length" class="seg-quick-empty">
            还没有启用的配置，点下方「设置」去新增或启用。
        </div>
        <button
            v-for="cfg in configs"
            :key="cfg.id"
            type="button"
            class="seg-quick-item"
            @click="$emit('generate', cfg.id)"
        >
            <i class="fa-solid fa-play seg-quick-item-icon"></i>
            <span class="seg-quick-item-name">{{ cfg.name || '未命名' }}</span>
        </button>
        <div class="seg-quick-divider"></div>
        <button
            type="button"
            class="seg-quick-item seg-quick-item-settings"
            @click="$emit('open-settings')"
        >
            <i class="fa-solid fa-gear seg-quick-item-icon"></i>
            <span class="seg-quick-item-name">设置</span>
        </button>
        <button
            v-if="comfyAvailable"
            type="button"
            class="seg-quick-item"
            title="点击当前楼层所有生图按钮"
            @click="$emit('comfy-generate')"
        >
            <i class="fa-solid fa-images seg-quick-item-icon"></i>
            <span class="seg-quick-item-name">一键生图</span>
        </button>
    </div>
</template>

<script setup lang="ts">
import type { GenerateConfig } from '../config';

defineProps<{
    configs: GenerateConfig[];
    comfyAvailable?: boolean;
}>();

defineEmits<{
    (e: 'generate', id: string): void;
    (e: 'open-settings'): void;
    (e: 'comfy-generate'): void;
}>();
</script>
