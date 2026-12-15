import { useEffect, useState } from 'react';
import CurrencyCard, { type Item } from './CurrencyCard';
import { useMedia } from './hooks';

export default function CurrencyGallery({ items }: { items: Item[] }) {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const touch = !useMedia('(hover: hover) and (pointer: fine)');
  const wide = useMedia('(min-width: 1200px)');

  // on touch screens one card is open at a time, and scrolling closes it
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(null);
    window.addEventListener('scroll', close, { passive: true });
    return () => window.removeEventListener('scroll', close);
  }, [open]);

  const query = search.trim().toLowerCase();
  // each card keeps its own tilt while the list is filtered
  const shown = items.map((item, i) => ({ item, index: i + 1 })).filter((c) => c.item.country.toLowerCase().includes(query));

  return (
    <>
      <input className="currency__search" type="search" placeholder="Search by country..." aria-label="Search by country" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="currency__grid">
        {shown.map(({ item, index }) => (
          <CurrencyCard key={item.id} item={item} index={index} touch={touch} wide={wide} open={open === item.id} onToggle={(id) => setOpen(open === id ? null : id)} />
        ))}
      </div>
    </>
  );
}
