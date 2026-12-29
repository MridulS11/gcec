/** Decorative paper plane that drifts along a dashed flight path. */
export function PaperPlane({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 160 56"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`ui-flight ${className}`}
    >
      <path className="ui-flight-trail" d="M4 46C32 52 58 40 70 28s30-20 52-10" strokeDasharray="3 7" />
      <g className="ui-flight-plane">
        <path d="M126 20 154 8l-9 26-8-8-11-6Zm11 6 17-18M137 26v9l4-5" />
      </g>
    </svg>
  );
}
