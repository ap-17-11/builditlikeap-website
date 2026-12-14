import { useEffect, useState } from 'react';
import ProjectCard, { type Card } from './ProjectCard';
import { useMedia } from './hooks';

interface Props { cards: Card[]; categories: string[]; years: string[] }

export default function WorksGallery({ cards, categories, years }: Props) {
  const [category, setCategory] = useState('');
  const [year, setYear] = useState('');
  const [tapped, setTapped] = useState<string | null>(null);
  const touch = !useMedia('(hover: hover) and (pointer: fine)');

  // a tapped-open card closes again as soon as the page scrolls
  useEffect(() => {
    if (!tapped) return;
    const close = () => setTapped(null);
    window.addEventListener('scroll', close, { passive: true });
    return () => window.removeEventListener('scroll', close);
  }, [tapped]);

  const shown = cards.filter((c) => (!category || c.category === category) && (!year || c.year === year));
  const row = (options: string[], value: string, set: (v: string) => void, name: string) => (
    <div className="filters__row" role="group" aria-label={name}>
      {['', ...options].map((o) => (
        <button key={o} type="button" aria-pressed={value === o} onClick={() => set(o)}>{o || 'All'}</button>
      ))}
    </div>
  );

  return (
    <div className="gallery">
      <div className="filters">
        {row(categories, category, setCategory, 'Category')}
        {row(years, year, setYear, 'Year')}
      </div>
      <div className="gallery__grid">
        {shown.map((c, i) => (
          <ProjectCard key={c.slug} card={c} index={i} touch={touch} tapped={tapped === c.slug} onTapOpen={setTapped} />
        ))}
      </div>
    </div>
  );
}
