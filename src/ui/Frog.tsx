/** The app icon, drawn inline so that its colours can follow the theme (--frog-tile, --frog). */
export function Frog({ size }: { size: number }) {
  return (
    <svg className="frog" width={size} height={size} viewBox="0 0 512 512" aria-hidden="true">
      <rect className="frog-tile" width="512" height="512" rx="112" />
      <g className="frog-skin">
        <circle cx="176" cy="180" r="56" />
        <circle cx="336" cy="180" r="56" />
        <rect x="112" y="184" width="288" height="192" rx="88" />
      </g>
      <g className="frog-eye">
        <circle cx="176" cy="178" r="32" />
        <circle cx="336" cy="178" r="32" />
      </g>
      <g className="frog-pupil">
        <circle cx="176" cy="178" r="16" />
        <circle cx="336" cy="178" r="16" />
      </g>
      <path className="frog-mouth" d="M176 290q20 30 40 0q20 30 40 0q20 30 40 0q20 30 40 0" />
    </svg>
  )
}
