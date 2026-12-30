/**
 * 全局 KV 封装：走 TauriTavern 的 api.extension.store（全设备一份，不跟聊天走）。
 *
 * 用于存「配置列表」与「外观配色组」这类跨聊天都要一致的数据；
 * 悬浮球位置 / 运行记录 / 折叠状态等纯设备态仍放 localStorage。
 */

/** 扩展存储命名空间，与 manifest / CSS 前缀一致。 */
export const STORE_NAMESPACE = 'seg';

interface ExtensionStore {
    tryGetJson?: (input: { namespace: string; key: string }) => Promise<{ found: boolean; value?: unknown }>;
    setJson?: (input: { namespace: string; key: string; value: unknown }) => Promise<unknown>;
    deleteJson?: (input: { namespace: string; key: string }) => Promise<unknown>;
}

function store(): ExtensionStore | null {
    try {
        const api = (window as unknown as {
            __TAURITAVERN__?: { api?: { extension?: { store?: ExtensionStore } } };
        }).__TAURITAVERN__;
        return api?.api?.extension?.store ?? null;
    } catch (err) {
        console.warn('[seg] 取全局 KV 失败:', err);
        return null;
    }
}

/** 读一份全局 JSON；没有 / 出错都返回 null。 */
export async function readGlobalJson(key: string): Promise<unknown> {
    const s = store();
    if (!s?.tryGetJson) {
        return null;
    }
    try {
        const result = await s.tryGetJson({ namespace: STORE_NAMESPACE, key });
        return result?.found ? result.value : null;
    } catch (err) {
        console.warn(`[seg] 读取全局 KV(${key}) 失败:`, err);
        return null;
    }
}

/** 写一份全局 JSON；返回是否成功。 */
export async function writeGlobalJson(key: string, value: unknown): Promise<boolean> {
    const s = store();
    if (!s?.setJson) {
        console.warn('[seg] 当前环境不支持 api.extension.store.setJson');
        return false;
    }
    try {
        // 传纯值快照，避免把 Vue 响应式代理塞进存储层。
        await s.setJson({
            namespace: STORE_NAMESPACE,
            key,
            value: JSON.parse(JSON.stringify(value)) as unknown,
        });
        return true;
    } catch (err) {
        console.warn(`[seg] 写入全局 KV(${key}) 失败:`, err);
        return false;
    }
}

/**
 * 删除一份全局 JSON；返回是否成功。
 *
 * 键本来就不存在时底层会抛 `Not found: ...`，对「删除」来说这就是目标状态，按成功处理，
 * 否则清空选中项之类的幂等操作会反复刷 warn。
 */
export async function deleteGlobalJson(key: string): Promise<boolean> {
    const s = store();
    if (!s?.deleteJson) {
        return false;
    }
    try {
        await s.deleteJson({ namespace: STORE_NAMESPACE, key });
        return true;
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/not found/i.test(msg)) {
            return true;
        }
        console.warn(`[seg] 删除全局 KV(${key}) 失败:`, err);
        return false;
    }
}
