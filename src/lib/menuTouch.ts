/**
 * The phone's menu wheel works over pop-ups and full-screen pages too (founder, 12 Dec). For their onInteractOutside:
 * touching the wheel is not a tap outside. Turning it to another page is what closes them.
 */
export function ignoreMenu(event: CustomEvent<{ originalEvent: Event }>) {
  const { target } = event.detail.originalEvent;
  if (target instanceof Element && target.closest('.arc-nav')) event.preventDefault();
}
