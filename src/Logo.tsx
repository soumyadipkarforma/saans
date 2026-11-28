import { useEffect, useState, type JSX } from 'react';

// Resolved at build time: the Samarkan file's URL if one has been added to src/assets/fonts,
// otherwise nothing, so a missing font never causes a failed request.
const SAMARKAN = Object.values(
  import.meta.glob<string>('./assets/fonts/Samarkan.{woff2,woff,ttf}', {
    eager: true,
    query: '?url',
    import: 'default',
  }),
)[0];

// True once the Samarkan face is loaded and registered with the page.
function useSamarkan(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!SAMARKAN || !('FontFace' in window)) return;
    const face = new FontFace('Samarkan', `url(${SAMARKAN})`, { display: 'swap' });
    face
      .load()
      .then((loaded) => {
        document.fonts.add(loaded);
        setReady(true);
      })
      .catch(() => {
        // The drawn wordmark stays.
      });
  }, []);
  return ready;
}

// "saans" drawn in Devanagari style: every letter hangs from one headline bar (shirorekha), with a
// chandrabindu-like breath mark (ँ) over the long "aa". Letters use currentColor, so they follow the
// theme; the bar and the mark carry the green brand gradient.
function DrawnMark(): JSX.Element {
  return (
    <svg viewBox="0 0 232 76" aria-hidden="true" focusable="false" className="logo-mark">
      <defs>
        <linearGradient id="saans-green" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="var(--orb-light)" />
          <stop offset="1" stopColor="var(--orb-mid)" />
        </linearGradient>
      </defs>
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M40 22c-6-2-26-3-26 9 0 11 28 7 28 19 0 12-24 12-30 6" />
        <path d="M82 22v40M82 38c-8-8-26-6-26 8s18 15 26 6" />
        <path d="M124 22v40M124 38c-8-8-26-6-26 8s18 15 26 6" />
        <path d="M140 22v40M140 38c5-9 28-9 28 4v20" />
        <path d="M210 22c-6-2-26-3-26 9 0 11 28 7 28 19 0 12-24 12-30 6" />
      </g>
      <rect x="6" y="14" width="220" height="7" rx="3.5" fill="url(#saans-green)" />
      <path
        d="M94 8c4 4 16 4 20 0"
        fill="none"
        stroke="url(#saans-green)"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle cx="104" cy="3.5" r="3.5" fill="url(#saans-green)" />
    </svg>
  );
}

// The wordmark: Samarkan lettering when the font file is present, the drawn mark otherwise.
// Either way the name is announced from the text, and the artwork is hidden from screen readers.
export function Logo({ name }: { name: string }): JSX.Element {
  const samarkan = useSamarkan();
  return (
    <span className="logo">
      {samarkan ? (
        <span className="logo-word" aria-hidden="true">
          saans
        </span>
      ) : (
        <DrawnMark />
      )}
      <span className="sr-only">{name}</span>
    </span>
  );
}
