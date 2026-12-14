/** Prefix site-internal paths with the deploy base path. */
export function url(path: string): string {
  if (!path || /^(https?:|mailto:|data:|#)/.test(path)) return path;
  return import.meta.env.BASE_URL.replace(/\/$/, '') + path;
}
