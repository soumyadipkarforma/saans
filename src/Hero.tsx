import { useEffect, type JSX } from 'react';
import { useT } from './i18n/i18n';
import type { AirReading } from './types';

// The opening view: a 3D park and street that wears today's air, with the reading in words over it.
// Before any reading it explains what Saans does.
export function Hero({
  air,
  place,
}: {
  air: AirReading | null;
  place: string | undefined;
}): JSX.Element {
  const tr = useT();
  const band = air?.band ?? null;
  // The whole page takes on the air: its glow and accents shift with the band (see tokens.css).
  useEffect(() => {
    document.documentElement.dataset.aqi = band ?? 'none';
  }, [band]);
  return (
    <section className="hero" aria-labelledby="hero-title" data-aqi={band ?? 'none'}>
      <div className="hero-text glass">
        <p className="hero-kicker">{place ?? tr('hero.kicker')}</p>
        <h2 id="hero-title">
          {air ? tr('hero.titleBand', { band: tr(`band.${air.band}`) }) : tr('hero.title')}
        </h2>
        <p>
          {air
            ? tr('hero.subBand', { aqi: air.aqi, meaning: tr(`explain.${air.band}`) })
            : tr('hero.sub')}
        </p>
      </div>
    </section>
  );
}
