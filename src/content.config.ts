import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// The CMS saves empty optional fields as "" or null, so accept both.
const text = z.coerce.string().nullish().transform((v) => v ?? '');

const blank = (v: unknown) => (v === '' ? null : v);

const projects = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/projects' }),
  schema: z.object({
    title: z.string(),
    draft: z.preprocess(blank, z.boolean().nullish()),
    order: z.preprocess(blank, z.coerce.number().nullish()),
    type: text,
    category: text,
    year: text,
    subtitle: text,
    instructor: text,
    team: text,
    credits: text,
    role: text,
    location: text,
    cover: text,
    gallery: z.array(z.string()).nullish().transform((v) => v ?? []),
  }),
});

const currency = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/currency' }),
  schema: z.object({
    country: text,
    denomination: text,
    type: text,
    year: text,
    image: text,
    draft: z.preprocess(blank, z.boolean().nullish()),
  }),
});

export const collections = { projects, currency };
