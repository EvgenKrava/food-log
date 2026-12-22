const LINE = '#f3d9c6';

/**
 * The bowl standing on the edge of the green top. It fills up with the day: a new piece appears
 * at each quarter of the goal. Decorative, the numbers beside it say the same.
 */
export function Bowl({ share }: { share: number }) {
  return (
    <svg viewBox="0 0 300 128" className="fl-bowl" aria-hidden="true">
      {share > 0 && (
        <g>
          <path d="M66 62C52 38 60 14 84 8c14 16 16 38 4 58z" fill="#0f7a50" />
          <path d="M80 60c0-18 1-32 4-46" stroke="#8edb9d" strokeWidth="3" strokeLinecap="round" fill="none" />
          <path d="M100 64c-6-26 6-46 30-50 8 22 2 42-14 54z" fill="#a5dd63" />
          <path d="M110 62c2-16 8-28 16-40" stroke="#5fa32e" strokeWidth="3" strokeLinecap="round" fill="none" />
        </g>
      )}
      {share >= 0.25 && (
        <g>
          <circle cx="222" cy="44" r="27" fill="#e5484d" />
          <path d="M222 19c-4 6-10 7-16 5 4 6 10 8 16 5 6 3 12 1 16-5-6 2-12 1-16-5z" fill="#0f7a50" />
          <path d="M206 40c2-6 6-10 11-11" stroke="#ff9a9d" strokeWidth="4" strokeLinecap="round" fill="none" />
        </g>
      )}
      {share >= 0.5 && (
        <g>
          <path d="M136 60c-4-26 8-46 25-46s31 18 29 46z" fill="#fffdf8" />
          <circle cx="164" cy="44" r="13" fill="#ffc22e" />
        </g>
      )}
      {share >= 0.75 && (
        <g>
          <path d="M180 66l26-52c6-6 16-2 16 7l-8 47z" fill="#ff8a3d" />
          <path d="M202 36l8 4M196 48l8 4" stroke="#d9641a" strokeWidth="3" strokeLinecap="round" />
          <path d="M212 14c0-7 4-11 9-13 1 5 0 10-3 14 5-3 10-3 14 0-4 5-11 7-17 5z" fill="#0f7a50" />
        </g>
      )}
      <path d="M42 56h216c0 38-24 62-62 66h-92c-38-4-62-28-62-66z" fill="#fff8f1" />
      <path d="M53 86h194c-10 21-28 34-51 36h-92c-23-2-41-15-51-36z" fill={LINE} />
      <rect x="34" y="51" width="232" height="11" rx="5.5" fill="#ffffff" />
      <path d="M112 120h76v8h-76z" fill="#dcbfa9" />
    </svg>
  );
}
