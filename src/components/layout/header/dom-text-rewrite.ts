/**
 * Rewrites a text node while remembering what the app originally rendered there.
 * If the node no longer holds what we wrote, the app has rendered a new value,
 * and that new value becomes the source.
 */
export type TextCache = WeakMap<Text, { source: string; rendered: string }>;

export const getSourceText = (cache: TextCache, node: Text): string => {
    const current = node.nodeValue || '';
    const entry = cache.get(node);
    return entry && entry.rendered === current ? entry.source : current;
};

export const rewriteText = (cache: TextCache, node: Text, transform: (source: string) => string): void => {
    const source = getSourceText(cache, node);
    const rendered = transform(source);
    cache.set(node, { source, rendered });
    if (node.nodeValue !== rendered) node.nodeValue = rendered;
};
