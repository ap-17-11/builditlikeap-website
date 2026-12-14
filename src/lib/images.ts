import { getImage } from 'astro:assets';
import { url } from './url';

const files = import.meta.glob<{ default: ImageMetadata }>(
  '/src/assets/uploads/**/*.{jpg,jpeg,png,webp,gif,avif,svg,JPG,JPEG,PNG,GIF,WEBP}',
  { eager: true },
);

/** Turn a stored "/uploads/..." path into a resized URL for the built site. */
export async function img(path: string, width: number): Promise<string> {
  if (!path) return '';
  const file = files['/src/assets' + decodeURI(path)];
  if (!file) {
    if (path.startsWith('/uploads/')) console.warn(`Missing image: ${path}`);
    return url(path);
  }
  const meta = file.default;
  // keep animations and vectors as they are
  if (meta.format === 'gif' || meta.format === 'svg') return meta.src;
  const out = await getImage({ src: meta, width: Math.min(width, meta.width), format: 'webp' });
  return out.src;
}
