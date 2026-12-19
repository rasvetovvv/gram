"use client";

import { useEffect } from "react";

/**
 * Sideways rows (chips, tabs, filters, stories) scroll with a mouse.
 *
 * On a phone a finger swipes them and a trackpad scrolls sideways on its own, but a plain mouse
 * wheel only moves up and down and the rows hide their scrollbar — on a PC they could not be
 * scrolled at all. Mounted once: the wheel turns sideways over any row that can still scroll
 * that way, and the row can be dragged with the mouse. A drag never counts as a click.
 */
export function HorizontalScrollAssist() {
  useEffect(() => {
    const scrollsSideways = (element: HTMLElement) => {
      if (element.scrollWidth <= element.clientWidth + 1) return false;
      const overflow = getComputedStyle(element).overflowX;
      return overflow === "auto" || overflow === "scroll";
    };
    const scrollsDown = (element: HTMLElement) => {
      if (element.scrollHeight <= element.clientHeight + 1) return false;
      const overflow = getComputedStyle(element).overflowY;
      return overflow === "auto" || overflow === "scroll";
    };
    /** The nearest sideways row under the pointer, unless a vertical scroller comes first. */
    const rowAt = (target: EventTarget | null) => {
      let node = target instanceof HTMLElement ? target : null;
      while (node && node !== document.body) {
        if (scrollsSideways(node)) return node;
        if (scrollsDown(node)) return null;
        node = node.parentElement;
      }
      return null;
    };

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const row = rowAt(event.target);
      if (!row) return;
      const step = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      const atStart = row.scrollLeft <= 0 && step < 0;
      const atEnd = row.scrollLeft + row.clientWidth >= row.scrollWidth - 1 && step > 0;
      // At either end the page scrolls as usual, so a row never traps the wheel.
      if (atStart || atEnd) return;
      event.preventDefault();
      row.scrollLeft += step;
    };

    let drag: { row: HTMLElement; x: number; left: number; moved: boolean; pointer: number } | null = null;
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true'], [data-no-drag]")) return;
      const row = rowAt(target);
      if (row) drag = { row, x: event.clientX, left: row.scrollLeft, moved: false, pointer: event.pointerId };
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointer) return;
      const dx = event.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) < 6) return;
      drag.moved = true;
      drag.row.style.cursor = "grabbing";
      drag.row.style.userSelect = "none";
      drag.row.scrollLeft = drag.left - dx;
    };
    const swallowClick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };
    const onPointerUp = () => {
      if (!drag) return;
      if (drag.moved) {
        drag.row.style.cursor = "";
        drag.row.style.userSelect = "";
        // The release after a drag would otherwise press whichever chip it ended on.
        window.addEventListener("click", swallowClick, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener("click", swallowClick, { capture: true }), 0);
      }
      drag = null;
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, []);
  return null;
}
