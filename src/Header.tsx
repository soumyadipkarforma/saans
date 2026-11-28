import type { RefObject, JSX } from 'react';
import styles from './App.module.css';
import { useLang, useT } from './i18n/i18n';
import { Logo } from './Logo';
import { THEMES, useTheme } from './theme';
import type { BackdropKind } from './three/Stage';

// A row of pressed/unpressed buttons: language and theme share the same control.
function ToggleGroup<T extends string>(props: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  text: (v: T) => string;
  lang?: (v: T) => string;
}) {
  return (
    <div role="group" aria-label={props.label} className={styles.toggle}>
      {props.options.map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={props.value === v}
          lang={props.lang?.(v)}
          className={styles.toggleButton}
          onClick={() => props.onChange(v)}
        >
          {props.text(v)}
        </button>
      ))}
    </div>
  );
}

const LANGS = ['en', 'hi'] as const;
const BACKDROPS: readonly BackdropKind[] = ['city', 'plain'];

export function Header({
  hasKey,
  onOpenKey,
  aiButton,
  motionPaused,
  onToggleMotion,
  backdrop,
  onBackdrop,
}: {
  hasKey: boolean;
  onOpenKey: () => void;
  aiButton: RefObject<HTMLButtonElement | null>;
  motionPaused: boolean;
  onToggleMotion: () => void;
  backdrop: BackdropKind;
  onBackdrop: (k: BackdropKind) => void;
}): JSX.Element {
  const tr = useT();
  const { lang, setLang } = useLang();
  const { theme, setTheme } = useTheme();
  return (
    <header className={styles.header}>
      <h1>
        <Logo name={tr('app.name')} />
      </h1>
      <div className={styles.headerTools}>
        <button
          ref={aiButton}
          type="button"
          aria-haspopup="dialog"
          className={styles.aiButton}
          onClick={onOpenKey}
        >
          {tr(hasKey ? 'header.aiOn' : 'header.aiOff')}
        </button>
        {/* The label says the action, so it is not also marked pressed (WCAG 2.2.2 pause control). */}
        <button type="button" className={styles.aiButton} onClick={onToggleMotion}>
          {tr(motionPaused ? 'motion.play' : 'motion.pause')}
        </button>
        <ToggleGroup
          label={tr('header.backdrop')}
          options={BACKDROPS}
          value={backdrop}
          onChange={onBackdrop}
          text={(v) => tr(`backdrop.${v}`)}
        />
        <ToggleGroup
          label={tr('header.theme')}
          options={THEMES}
          value={theme}
          onChange={setTheme}
          text={(v) => tr(`theme.${v}`)}
        />
        <ToggleGroup
          label={tr('header.language')}
          options={LANGS}
          value={lang}
          onChange={setLang}
          text={(v) => tr(`lang.${v}`)}
          lang={(v) => v}
        />
      </div>
    </header>
  );
}
