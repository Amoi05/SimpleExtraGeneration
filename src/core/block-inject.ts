/**
 * 返回正文的块式回插：抽块 → 转写 → 按锚点句子定位进指定楼层正文的段尾。
 *
 * 语义（按用户约定）：
 *   1. 总标签提取：按 blockKeep 每条正则去原文里找，按「规则顺序 + 出现顺序」收集片段，
 *      有捕获组只留第一组；结果就是「待贴的块」列表。
 *   2. 输出转写：每个块用 blockFind/blockReplace 转写；**匹配到 → 整个块只输出替换结果**，
 *      块内其余内容（<regex> / <title_styled> / <Tag_think> 等）全部丢弃；
 *      blockFind 为空或没匹配到 → 原样保留整个块。
 *   3. 锚点定位：mountRegex 是「锚点提取正则」，在**块内部**取第一组＝锚点句子
 *      （模型引用的正文原句）。拿这个句子去目标楼层正文里定位，把图片块插到该句所在
 *      **段落的段尾**（段落按单个换行符切分）；锚点句子本身保留在正文里。
 *      块里的 <regex>…</regex> 标签在定位成功后整体删掉，不插进正文。
 *   4. 兜底：锚点为空或正文里定位不到该句时，该块原样（保留 <regex> 标签）按返回顺序
 *      追加到正文末尾。
 *
 * 锚点匹配前会剥离零宽空格等不可见字符：模型常常在字与字之间插 U+200B，
 * 直接拿去正文匹配必然对不上。
 */

/** 需要从锚点句子里剥掉的不可见字符（零宽空格 / 零宽连接 / BOM）。 */
const INVISIBLE_RE = /[\u200B-\u200D\uFEFF]/g;

/** 单字符测试用（不带 g，避免 .test 的 lastIndex 副作用）。 */
const INVISIBLE_ONE = /[\u200B-\u200D\uFEFF]/;

/** 剥离不可见字符。 */
function stripInvisible(text: string): string {
    return (text ?? '').replace(INVISIBLE_RE, '');
}

/** 编译结果：single=true 表示不跨行搜索（锚点正则在单个块内用，块内锚点不跨行）。 */
function compile(source: string, single = false): RegExp | null {
    const text = (source ?? '').trim();
    if (!text) {
        return null;
    }
    try {
        return new RegExp(text, single ? 'gim' : 'gims');
    } catch (err) {
        console.warn(`[seg] 块回插正则无效，已跳过：${text}`, err);
        return null;
    }
}

/**
 * 抽取 `<tag>…</tag>` 这种「同名标签会嵌套」的块。
 *
 * 用正则 `.*?` 遇到嵌套标签会提前闭合（`<image>.<image>…</image>` 被当成一块的末尾），
 * 所以这里按标签名做配对计数切开：从 `<tag` 起，遇到内层 `<tag` 计数 +1，
 * 遇到 `</tag>` 计数 -1，归零处才是块的真正结尾。
 */
function extractNestedBlocks(source: string, rule: string): string[] {
    const out: string[] = [];
    const head = /^<\s*([A-Za-z_][\w-]*)([^>]*)>/.exec(rule);
    if (!head || /<\//.test(rule.slice(0, rule.length - head[0].length).trim())) {
        return out;
    }
    const tag = head[1];
    const openRe = new RegExp(`<${tag}(?=[\\s>/])[^>]*>`, 'gi');
    const closeRe = new RegExp(`<\\/${tag}\\s*>`, 'gi');
    let from = 0;
    for (;;) {
        openRe.lastIndex = from;
        const open = openRe.exec(source);
        if (!open) {
            break;
        }
        let depth = 1;
        closeRe.lastIndex = openRe.lastIndex;
        const scanOpen = new RegExp(openRe.source, 'gi');
        let end = -1;
        for (;;) {
            scanOpen.lastIndex = closeRe.lastIndex;
            const nextOpen = scanOpen.exec(source);
            const nextClose = closeRe.exec(source);
            if (!nextClose) {
                break;
            }
            if (nextOpen && nextOpen.index < nextClose.index) {
                depth += 1;
                closeRe.lastIndex = nextOpen.index + nextOpen[0].length;
                continue;
            }
            depth -= 1;
            if (depth === 0) {
                end = nextClose.index + nextClose[0].length;
                break;
            }
        }
        if (end < 0) {
            break;
        }
        out.push(source.slice(open.index, end));
        from = end;
    }
    return out;
}

/** 按总标签提取正则抽出所有块（不做转写）。 */
export function extractBlocks(text: string, blockKeep: string[] | undefined): string[] {
    const source = text ?? '';
    const out: string[] = [];
    for (const rule of blockKeep ?? []) {
        const raw = (rule ?? '').trim();
        if (!raw) {
            continue;
        }
        const nested = extractNestedBlocks(source, raw);
        if (nested.length > 0) {
            out.push(...nested);
            continue;
        }
        const re = compile(raw);
        if (!re) {
            continue;
        }
        re.lastIndex = 0;
        for (const match of source.matchAll(re)) {
            const piece = match[1] !== undefined ? match[1] : match[0];
            if (piece) {
                out.push(piece);
            }
        }
    }
    return out;
}

/**
 * 按输出查找 / 替换串转写单个块。
 *
 * 语义：blockFind 匹配到 → 只输出 blockReplace 展开后的结果（块内其余内容全部丢弃）；
 * blockFind 为空 / 无匹配 / 正则非法 → 原样返回整个块。
 */
export function formatBlock(block: string, find: string, replace: string): string {
    const rule = compile(find);
    if (!rule) {
        return block;
    }
    rule.lastIndex = 0;
    const match = rule.exec(block);
    if (!match) {
        return block;
    }
    // 只拿匹配到的那一段跑一次替换：替换串里的 $1 / $2 直接生效，
    // 匹配段之外的内容不再保留。替换结果原样返回，不 trim：
    // 用户在替换串里敲的换行（含首尾）要原样落到正文里。
    return match[0].replace(rule, replace ?? '');
}

/** 锚点与插入位置的计算结果。 */
interface MountPlan {
    /** 插入位置（在原文里的字符下标）。 */
    at: number;
    /** 要插入的内容（已按 blockFind/blockReplace 转写）。 */
    block: string;
    /** 该块在同段落的排序位次（越小越靠前）。 */
    order: number;
}

/**
 * 从图片块里取锚点句子（mountRegex 第一组）。
 *
 * @returns 剥离不可见字符后的锚点句子（可能为空）。
 */
function extractAnchor(block: string, rule: RegExp): string {
    rule.lastIndex = 0;
    const match = rule.exec(block);
    if (!match) {
        return '';
    }
    return stripInvisible(match[1] !== undefined ? match[1] : '').trim();
}

/**
 * 在正文里找锚点句子的位置；返回 -1 表示找不到。
 *
 * 正文本身也可能带零宽字符（模型自己写正文时插的），所以先把正文与锚点都剥离不可见字符
 * 再找，找到后按「剥离前」的下标换算回去：逐字符扫描，跳过不可见字符地累计。
 */
function locateAnchor(body: string, anchor: string): number {
    if (!anchor) {
        return -1;
    }
    // 快路径：正文干净时直接 indexOf。
    const direct = body.indexOf(anchor);
    if (direct >= 0) {
        return direct;
    }
    // 慢路径：把正文去掉不可见字符后再找，建立「干净下标 → 原下标」映射。
    const map: number[] = [];
    let clean = '';
    for (let i = 0; i < body.length; i += 1) {
        const ch = body[i];
        if (INVISIBLE_ONE.test(ch)) {
            continue;
        }
        clean += ch;
        map.push(i);
    }
    const hit = clean.indexOf(anchor);
    return hit >= 0 ? map[hit] : -1;
}

/**
 * 锚点所在段落的段尾位置（段落按单个换行符切分）。
 *
 * 从锚点位置往后找第一个 \n；找不到就是正文末尾。
 * 返回的下标是「可以插在这里」的位置：紧跟在最后一个非空白字符之后（不含行尾空白）。
 */
function paragraphEnd(body: string, anchorAt: number): number {
    const nl = body.indexOf('\n', anchorAt);
    const limit = nl >= 0 ? nl : body.length;
    // 回退掉行尾空白，图片贴在最后一个可见字符后面，而不是飘在空行里。
    let end = limit;
    while (end > anchorAt && /\s/.test(body[end - 1])) {
        end -= 1;
    }
    return end;
}

/**
 * 把若干块依次贴进一层正文：锚点句子定位 → 段尾插入。
 *
 * 每个块的处理顺序（关键）：先从**原始块**里用 mountRegex 取锚点，再用
 * blockFind/blockReplace 生成最终插入内容。锚点必须在格式化之前取，否则
 * 格式化把块内的 <regex> 标签丢掉后就取不到锚点了。
 *
 * @param body 该层原文
 * @param regexSource 锚点提取正则源码（在原始块内部取第一组＝锚点句子）
 * @param blocks 原始块（未经 formatBlock）
 * @param find 输出查找正则（配合 replace；为空＝原样输出）
 * @param replace 输出替换串
 * @returns 新正文与成功「按锚点落位」的块数；0 表示没有任何锚点命中（此时块可能被兜底
 *          追加到正文末尾，正文会变，调用方以 text 是否变化为准）。
 */
export function mountBlocks(
    body: string,
    regexSource: string,
    blocks: string[],
    find: string,
    replace: string,
): { text: string; mounted: number } {
    const source = body ?? '';
    const rule = compile(regexSource, true);
    if (!rule || blocks.length === 0) {
        return { text: source, mounted: 0 };
    }

    const plans: MountPlan[] = [];
    const trailing: string[] = [];
    let anchored = 0;

    blocks.forEach((block, index) => {
        // 先拿原始块取锚点，再格式化出最终插入内容。
        const anchor = extractAnchor(block, rule);
        const finalBlock = formatBlock(block, find, replace);
        const at = locateAnchor(source, anchor);
        if (at < 0) {
            // 定位不到：格式化后的内容留到最后按返回顺序追加。
            trailing.push(finalBlock);
            return;
        }
        plans.push({
            at: paragraphEnd(source, at),
            block: finalBlock,
            order: index,
        });
        anchored += 1;
    });

    let text = source;
    // 从后往前插，避免前面的插入把后面算好的位置顶偏。
    // 同一段尾位置上的多块：按返回顺序依次贴，先返回的在前。
    plans.sort((a, b) => (b.at - a.at) || (b.order - a.order));
    for (const plan of plans) {
        text = `${text.slice(0, plan.at)}${plan.block}${text.slice(plan.at)}`;
    }

    if (trailing.length > 0) {
        text = `${text.trimEnd()}\n\n${trailing.join('\n')}`;
    }

    return { text, mounted: anchored };
}
