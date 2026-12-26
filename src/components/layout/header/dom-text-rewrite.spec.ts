import { rewriteText, TextCache } from './dom-text-rewrite';

const toKsh = (source: string) => source.replace(/([\d.]+) USD/, (_, n) => `${(Number(n) * 100).toFixed(2)} KSH`);

describe('rewriteText', () => {
    it('does not convert its own output twice', () => {
        const cache: TextCache = new WeakMap();
        const node = document.createTextNode('5.00 USD');
        rewriteText(cache, node, toKsh);
        rewriteText(cache, node, toKsh);
        expect(node.nodeValue).toBe('500.00 KSH');
    });

    it('uses the new value when the app updates the node', () => {
        const cache: TextCache = new WeakMap();
        const node = document.createTextNode('5.00 USD');
        rewriteText(cache, node, toKsh);
        node.nodeValue = '7.00 USD';
        rewriteText(cache, node, toKsh);
        expect(node.nodeValue).toBe('700.00 KSH');
    });
});
