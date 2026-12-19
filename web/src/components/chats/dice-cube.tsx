"use client";

import { useReducedMotion } from "framer-motion";
import { useEffect, useRef } from "react";

/**
 * A thrown die, drawn as a real cube.
 *
 * Six faces in CSS 3D; the face the server rolled is turned towards the reader with a slight
 * tilt so the cube reads as a cube. A die thrown moments ago tumbles in — two full turns that
 * slow into the result, with a hop — while an old one simply shows its face, so scrolling back
 * through a thread does not replay every throw.
 */

/** Rotation that brings each value's face to the front (front 1, bottom 2, right 3, left 4, top 5, back 6). */
const FACE: Record<number, { x: number; y: number }> = {
  1: { x: 0, y: 0 },
  2: { x: 90, y: 0 },
  3: { x: 0, y: -90 },
  4: { x: 0, y: 90 },
  5: { x: -90, y: 0 },
  6: { x: 0, y: 180 }
};
const TILT = "rotateX(-16deg) rotateY(20deg)";
/** Pips on a 3×3 grid, numbered 0..8 left to right, top to bottom. */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8]
};
const SIDES: { value: number; transform: string }[] = [
  { value: 1, transform: "translateZ(var(--half))" },
  { value: 6, transform: "rotateY(180deg) translateZ(var(--half))" },
  { value: 3, transform: "rotateY(90deg) translateZ(var(--half))" },
  { value: 4, transform: "rotateY(-90deg) translateZ(var(--half))" },
  { value: 5, transform: "rotateX(90deg) translateZ(var(--half))" },
  { value: 2, transform: "rotateX(-90deg) translateZ(var(--half))" }
];
const FRESH_MS = 8_000;

function pose(value: number, spins = 0) {
  const face = FACE[value] ?? FACE[1];
  return `${TILT} rotateX(${face.x + spins * 360}deg) rotateY(${face.y + spins * 360}deg)`;
}

export function DiceCube({ value, createdAt, size = 76 }: { value: number; createdAt: string; size?: number }) {
  const cube = useRef<HTMLSpanElement>(null);
  const hop = useRef<HTMLSpanElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const node = cube.current;
    if (!node || reduceMotion) return;
    // Only a throw that just happened tumbles; the age is read once, when the die appears.
    if (Date.now() - new Date(createdAt).getTime() > FRESH_MS) return;
    const roll = node.animate(
      [
        { transform: `${TILT} rotateX(0deg) rotateY(0deg) rotateZ(0deg)` },
        { transform: `${pose(value, 2)} rotateZ(360deg)` }
      ],
      { duration: 1250, easing: "cubic-bezier(0.18, 0.9, 0.24, 1)" }
    );
    const bounce = hop.current?.animate(
      [
        { transform: "translateY(0) scale(1)" },
        { transform: "translateY(-34px) scale(1.04)", offset: 0.32 },
        { transform: "translateY(0) scale(0.96, 1.04)", offset: 0.64 },
        { transform: "translateY(-8px) scale(1)", offset: 0.8 },
        { transform: "translateY(0) scale(1)" }
      ],
      { duration: 1250, easing: "ease-out" }
    );
    return () => {
      roll.cancel();
      bounce?.cancel();
    };
    // The throw plays once per die: a later re-render with the same value must not replay it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <span className="dice-hop" ref={hop} role="img" aria-label={`🎲 ${value}`}>
      <span className="dice-stage" style={{ width: size, height: size, ["--half" as string]: `${size / 2}px` }}>
        <span className="dice-cube" ref={cube} style={{ transform: pose(value) }}>
          {SIDES.map((side) => (
            <span key={side.value} className="dice-face" style={{ transform: side.transform }}>
              {Array.from({ length: 9 }, (_, cell) => (
                <i key={cell} data-on={PIPS[side.value].includes(cell) ? "true" : "false"} />
              ))}
            </span>
          ))}
        </span>
      </span>
      <span className="dice-shadow" aria-hidden />
    </span>
  );
}
