import { getCollection } from 'astro:content';

/** Published notes and coins: by country, then type, then denomination. */
export async function getCurrency() {
  const items = await getCollection('currency', ({ data }) => !data.draft);
  const by = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return items.sort((a, b) =>
    by(a.data.country, b.data.country) || by(a.data.type, b.data.type) || by(a.data.denomination, b.data.denomination) || by(a.id, b.id));
}
