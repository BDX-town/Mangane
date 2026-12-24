/** Nearest scrollable element, starting from (and including) `node`. */
const getScrollParent = (node: HTMLElement | null | undefined): HTMLElement | undefined => {
  if (!node) return undefined;
  const { overflowY } = getComputedStyle(node);
  if (overflowY === 'auto' || overflowY === 'scroll') return node;
  return getScrollParent(node.parentElement);
};

export default getScrollParent;
