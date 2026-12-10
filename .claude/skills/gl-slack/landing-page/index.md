# Landing page (Next.js)

The repo root doubles as a Next.js App Router app deployed to Vercel (`vercel.json` build: `next build`).

- `app/page.tsx` - landing page (`/`)
- `app/layout.tsx` - root layout, Plus Jakarta Sans font
- `app/globals.css` - design tokens, animations
- `app/components/` - client components
- `public/` - static assets
- `next.config.ts`, `tsconfig.json`, `postcss.config.mjs` (Tailwind CSS v4)

```bash
pnpm next:dev     # local dev server
pnpm next:build   # production build
```
