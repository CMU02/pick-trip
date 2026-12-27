export const BASKET_HEADING_ID = "basket-heading";

export const basketRowId = (contentId: string) => `basket-row-${contentId}`;

/** 그 장소의 줄로 포커스를 옮긴다. 줄이 없으면 제목으로 간다. */
export function focusBasket(contentId?: string, options?: FocusOptions): void {
  const row = contentId && document.getElementById(basketRowId(contentId));
  (row || document.getElementById(BASKET_HEADING_ID))?.focus(options);
}

/** 포커스가 그 장소의 줄이나 펼친 칸 안에 있는지. */
export function hasFocusInRow(contentId: string): boolean {
  const row = document
    .getElementById(basketRowId(contentId))
    ?.closest("[data-pin-card]");
  return row?.contains(document.activeElement) ?? false;
}
