/**
 * The menu works over pop-ups and full-screen pages too (founder, 12 Dec). For their onInteractOutside:
 * touching the menu is not a tap outside. Going to another page is what closes them.
 */
export function ignoreMenu(event: CustomEvent<{ originalEvent: Event }>) {
  const { target } = event.detail.originalEvent;
  if (target instanceof Element && target.closest('.arc-nav, .ux-sidebar')) event.preventDefault();
}
