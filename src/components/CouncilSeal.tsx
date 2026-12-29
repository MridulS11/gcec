/** Decorative round stamp; the lettering turns slowly. */
export function CouncilSeal({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 120 120" className={className}>
      <circle cx="60" cy="60" r="59" className="fill-amber-300" />
      <circle cx="60" cy="60" r="38" fill="none" className="stroke-shell" />
      <g className="ui-seal-ring">
        <path id="seal-ring" d="M60 12a48 48 0 1 1-.01 0" fill="none" />
        <text className="fill-shell text-[9.5px] font-bold">
          <textPath href="#seal-ring" textLength="298">
            GLOBAL CULTURAL EXCHANGE COUNCIL •
          </textPath>
        </text>
      </g>
      <g fill="none" strokeWidth="2" className="stroke-shell">
        <circle cx="60" cy="60" r="19" />
        <ellipse cx="60" cy="60" rx="8" ry="19" />
        <path d="M41 60h38" />
      </g>
    </svg>
  );
}
