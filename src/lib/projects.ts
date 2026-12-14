import { getCollection } from 'astro:content';

/** Published projects in Works-grid order. New entries (no position) come first. */
export async function getProjects() {
  const all = await getCollection('projects', (p) => !p.data.draft);
  return all.sort(
    (a, b) =>
      (a.data.order ?? -1) - (b.data.order ?? -1) ||
      Number(b.data.year) - Number(a.data.year) ||
      a.data.title.localeCompare(b.data.title),
  );
}
