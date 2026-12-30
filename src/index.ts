import './style.css';
import { createApp } from 'vue';
import { onReady } from './st/context';
import App from './ui/App.vue';
import { mountWandMenu } from './ui/wand-menu';

function init(): void {
    try {
        mountWandMenu();
        if (document.getElementById('seg-app')) {
            return;
        }
        const host = document.createElement('div');
        host.id = 'seg-app';
        document.body.appendChild(host);
        createApp(App).mount(host);
    } catch (err) {
        console.error('[seg] 插件界面初始化失败:', err);
    }
}

onReady(init);


