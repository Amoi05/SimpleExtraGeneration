// Vue 单文件组件模块声明（webpack + vue-loader 编译 .vue 后为组件对象）。
declare module '*.vue' {
    import type { DefineComponent } from 'vue';

    const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>;
    export default component;
}
