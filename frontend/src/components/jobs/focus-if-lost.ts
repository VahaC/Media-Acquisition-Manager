/**
 * Moves the focus to `node` when nothing holds it: an action's button that left the page once the action
 * went through drops the focus to the body, and a keyboard would start again from the top. Never takes it
 * from a control the person has moved on to, and never scrolls the page.
 */
export function focusIfLost(node: HTMLElement | null) {
  if (document.activeElement === null || document.activeElement === document.body) node?.focus({ preventScroll: true })
}
