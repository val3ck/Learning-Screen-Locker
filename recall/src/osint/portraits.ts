// These small dossier prints can appear side by side in both the board and the archive.
export function portrait(id: 'editor' | 'artist'): string {
  const editor = id === 'editor';
  const hair = editor ? '#243a40' : '#893d32';
  const skin = editor ? '#efb588' : '#ffd1a6';
  const shade = editor ? '#c77660' : '#e59872';
  const eye = `
    <path fill="${hair}" d="M30 50q6-6 14-1v1q-7-2-14 0"/>
    <path fill="#fff6dc" d="M32 55q5-5 11 0-5 5-11 0"/>
    <circle cx="38" cy="55" r="2.7" fill="${editor ? '#253b3f' : '#654334'}"/>
    <circle cx="38.8" cy="54.3" r=".8" fill="white"/>
    <path d="M31 53q7-3 12 2-6-3-10 0Z" fill="#442831"/>
    <ellipse fill="#d66556" opacity=".3" cx="34" cy="62" rx="5.8" ry="3"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 116" aria-hidden="true">
    <path fill="${editor ? '#acd1c7' : '#f0ba8d'}" d="M0 0h100v116H0z"/>
    <circle cx="53" cy="54" r="48" fill="#fcf2d2" opacity=".45"/>
    <path fill="${editor ? '#568e8d' : '#bb6952'}" opacity=".4" d="M0 65l12-8v8h6v-4l16 8h39v-9h5v-5l8-6 8 6v10l6-3v54H0Z"/>
    ${editor ? `
      <g fill="${hair}">
        <ellipse cx="57" cy="17" rx="19" ry="14"/>
        <path d="M20 53C11 13 50 11 60 19Q95 19 76 65L62 72H38Z"/>
      </g>
      <path d="M43 17Q48 3 64 7M55 16q8-11 17-3" stroke="#4d6666" fill="none" stroke-width="2"/>
      <path d="M38 17q13-5 26 3l-6 1Z" fill="#d99c51"/>
    ` : `
      <path fill="${hair}" d="M16 45C12 18 42 5 54 15 72 7 91 28 83 46S98 65 89 82q-4 6 4 7-8 15-20 9H17Q0 97 8 79C-1 64 20 67 16 45"/>
      <path fill="#5b3230" d="M27 42h48q-5 11 3 23t-1 30H21q-6-10 2-20t4-33"/>
    `}
    <path fill="${skin}" d="M39 70h22v15l10 5-20 26-23-26 11-5Z"/>
    <path fill="${shade}" d="M39 74h22v9l-22 7Z"/>
    ${editor ? `
      <path fill="#214e50" d="M2 116q0-20 21-24l13-7 14 12 14-12 13 7q21 4 21 24"/>
      <path fill="#ffefd2" d="m34 86 4-4 12 14 12-14 4 4-10 30H44Z"/>
      <path fill="#b95644" d="m50 96 5 5-3 4 3 11H45l3-11-3-4Z"/>
      <path fill="#3a7470" d="m35 84 10 32h-6l-14-14 6-4-8-2 4-8Zm30 0-10 32h6l14-14-6-4 8-2-4-8Z"/>
    ` : `
      <path fill="#513446" d="M3 116q1-19 26-24l9-5v-5q13 5 24 0v5l9 5q25 5 26 24"/>
      <path fill="#bd6b47" d="m18 96 10-4 6 16h32l6-16 10 4-4 20H22Z"/>
      <g fill="#f1bf62"><circle cx="28" cy="106" r="2.2"/><circle cx="72" cy="106" r="2.2"/></g>
    `}
    <g transform="rotate(${editor ? 3 : -6} 50 55)">
      <path fill="${shade}" d="M28 53q-10-5-5 8 2 5 7 4h40q5 1 7-4 5-13-5-8"/>
      <path fill="${skin}" d="M26 44Q25 24 50 25T74 44l-2 17q-2 12-17 19-5 2-10 0-15-7-17-19Z"/>
      <path fill="${shade}" opacity=".6" d="M26 44q1-14 34-17L27 55Z"/>
      ${eye}
      <g transform="translate(100 0) scale(-1 1)">${eye}</g>
      <path fill="none" stroke="${shade}" stroke-width="1.5" stroke-linecap="round" d="m50 56-2 7 3 1"/>
      <path fill="#ad4845" d="${editor ? 'M43 69q5-2 7-1 3-1 7 1-7 7-14 0' : 'M42 68q8 2 16-1-6 10-16 1'}"/>
      <path fill="none" stroke="#7b3636" d="M43 69q7 2 14-1"/>
      ${editor ? `
        <path fill="${hair}" d="M24 58Q10 26 42 19 85 8 76 54 65 48 60 32 51 43 27 46Z"/>
        <path fill="#496164" d="M25 40q9-21 33-16Q36 28 25 40m11-1 21-12Q49 37 36 39"/>
        <path fill="#ffffed" fill-opacity=".08" stroke="#22393b" stroke-width="2.1"
          d="M22 50l6 2q7-3 17 0 2 10-8 10-9 0-9-10m17 2q5-3 10 0m23-4-6 2q-7-3-17 0-2 10 8 10 9 0 9-10"/>
        <g fill="#ffe8a2"><circle cx="26" cy="64" r="2"/><circle cx="74" cy="64" r="2"/></g>
      ` : `
        <path fill="${hair}" d="M26 56C14 36 30 7 54 20 76 10 89 45 74 56L71 45Q55 39 51 29 45 42 28 46Z"/>
        <path fill="#bf6240" d="M16 44q2-28 29-25-22 4-29 25m8-5q10-3 24-16-5 13-24 16M60 22q19 4 21 22Z"/>
        <path fill="none" stroke="#ffd376" stroke-width="2.2" d="M25 63a4 5 0 1 0 2 1m48-1a4 5 0 1 1-2 1"/>
        <path stroke="#b26b54" stroke-width="1.7" stroke-linecap="round" d="M34 61h.1m4-1h.1m3 3h.1m18-1h.1m4-2h.1m3 2h.1"/>
      `}
    </g>
  </svg>`;
}
