import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import webpack from 'webpack';
import MiniCssExtractPlugin from 'mini-css-extract-plugin';
import TerserPlugin from 'terser-webpack-plugin';
import { VueLoaderPlugin } from 'vue-loader';

const __dirname = import.meta.dirname ?? path.dirname(fileURLToPath(import.meta.url));

const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.json'), 'utf8'));
// alpha 发布时由 CI 传 SEG_BUILD_VERSION 覆盖（带 -alpha.<sha> 后缀）；正式版直接用 manifest.version
const buildVersion = process.env.SEG_BUILD_VERSION || manifest.version;

export default {
    // 酒馆扩展脚本不支持 sourcemap 调试链路，产物直接进 dist，不留 .map
    devtool: false,
    entry: path.join(__dirname, 'src/index.ts'),
    output: {
        path: path.join(__dirname, 'dist/'),
        filename: 'index.js',
        // 产物是自执行脚本而非 ES module，兼容 TauriTavern 与 SillyTavern
        iife: true,
    },
    resolve: {
        extensions: ['.ts', '.js', '.vue'],
    },
    module: {
        rules: [
            {
                test: /\.ts$/,
                use: {
                    loader: 'ts-loader',
                    options: {
                        // 让 ts-loader 正确处理 .vue 里的 <script lang="ts"> 块
                        appendTsSuffixTo: [/\.vue$/],
                        // 构建只转译不检查类型（Vue 宏的类型误报，类型检查交给 tsc --noEmit）
                        transpileOnly: true,
                    },
                },
                exclude: /node_modules/,
            },
            {
                // Vue 单文件组件；样式统一放全局 style.css，不在 SFC 内写 <style>
                test: /\.vue$/,
                loader: 'vue-loader',
            },
            {
                // CSS 单独抽成 dist/style.css，由 manifest.json 的 css 字段加载，
                // 避免 style-loader 往 <head> 注入全局样式
                test: /\.css$/,
                use: [MiniCssExtractPlugin.loader, 'css-loader'],
            },
            {
                test: /\.html$/,
                use: { loader: 'html-loader' },
            },
        ],
    },
    plugins: [
        new VueLoaderPlugin(),
        new MiniCssExtractPlugin({ filename: 'style.css' }),
        new webpack.DefinePlugin({ __SEG_VERSION__: JSON.stringify(buildVersion) }),
    ],
    optimization: {
        minimizer: [
            new TerserPlugin({
                extractComments: false,
                terserOptions: {
                    format: {
                        comments: false,
                    },
                },
            }),
        ],
    },
};
