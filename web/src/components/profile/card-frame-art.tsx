/**
 * Frames that need more than a border: drawn as their own layer inside the profile card,
 * above the cover and under the name, buttons and stickers.
 */

/** «Чертёж»: the card as a drafting sheet — wash, grid, rulers, a scan line, marks and labels. */
export function CardFrameArt({ frame }: { frame: string }) {
  if (frame !== "blueprint") return null;
  return (
    <span className="bp-sheet" aria-hidden>
      <i className="bp-wash" />
      <i className="bp-grid" />
      <i className="bp-ruler bp-ruler-top" />
      <i className="bp-ruler bp-ruler-left" />
      <i className="bp-scan" />
      <RegistrationMark side="l" />
      <RegistrationMark side="r" />
      <span className="bp-label bp-label-l">ЛИСТ 01 · М 1:1 · ФОРМАТ A4</span>
      <span className="bp-label bp-label-r">GRAM · ПРОФИЛЬ · ИЗМ. 1</span>
    </span>
  );
}

function RegistrationMark({ side }: { side: "l" | "r" }) {
  return (
    <svg viewBox="-14 -14 28 28" className={`bp-reg bp-reg-${side}`}>
      <circle r="7" className="bp-line bp-draw" pathLength={1} />
      <path d="M-13 0H13M0-13V13" className="bp-line bp-draw" pathLength={1} />
    </svg>
  );
}

const TICKS = Array.from({ length: 72 }, (_, index) => {
  const angle = (index * 5 * Math.PI) / 180;
  const long = index % 6 === 0;
  const inner = 72;
  const outer = long ? 79 : 76;
  const f = (n: number) => n.toFixed(2);
  return `M${f(Math.cos(angle) * inner)} ${f(Math.sin(angle) * inner)}L${f(Math.cos(angle) * outer)} ${f(Math.sin(angle) * outer)}`;
}).join("");

/** The drafting marks around the avatar on a «Чертёж» card: axes, a dashed circle, a scale. */
export function BlueprintAvatarMarks() {
  return (
    <svg viewBox="-110 -110 220 220" className="bp-avatar" aria-hidden>
      <path d="M-106 0H-68M68 0H84M0 -106V-68M0 68V82" className="bp-line bp-axis" />
      <g className="bp-spin">
        <circle r="64" className="bp-line bp-dashed" />
      </g>
      <g className="bp-spin-rev">
        <path d={TICKS} className="bp-line bp-tick" />
      </g>
      <text x="-104" y="-6" className="bp-dim">Ø 120</text>
      <text x="86" y="-48" className="bp-dim">R 60</text>
      <text x="-4" y="-90" className="bp-dim">A</text>
    </svg>
  );
}
