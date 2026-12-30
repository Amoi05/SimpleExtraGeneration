declare const __SEG_VERSION__: string;

/** 插件版本号；构建时由 webpack 从 manifest.json 注入，单一来源。 */
export const PLUGIN_VERSION = __SEG_VERSION__;
