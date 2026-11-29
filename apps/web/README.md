This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Frontend Organization

Bejir's frontend follows the GIS goals and module boundaries in [DESIGN.md](../../DESIGN.md). The tree shows the main application and feature directories.

```text
apps/web/
├── app/                       # Routes and page-local UI
│   ├── page.tsx               # / — landing entry
│   ├── landing/
│   │   └── _components/       # Landing-only components
│   ├── map/page.tsx           # /map — interactive map
│   ├── histori-banjir/page.tsx # /histori-banjir
│   ├── curah-hujan/page.tsx   # /curah-hujan
│   └── analisis/page.tsx      # /analisis
├── components/
│   ├── ui/                    # Shared shadcn building blocks
│   ├── layout/                # Navigation and app shell
│   └── shared/                # General feedback and reusable UI
├── features/
│   ├── webgis/                # Workspace composition and shared filters
│   ├── map/                   # Leaflet rendering and lifecycle
│   ├── regions/               # Region selection and information
│   ├── floods/                # Historical events and statistics
│   ├── rainfall/              # Rainfall presentation
│   ├── geography/             # Terrain and supporting geographic layers
│   ├── evacuation/            # Evacuation locations and route results
│   └── assistant/             # Bejir chat interface
├── lib/
│   └── api/                   # Shared HTTP transport and error handling
├── config/                    # Navigation and presentation configuration
└── public/                    # Non-icon static assets when needed
```

The WebGIS workspace connects domain features. The map feature owns rendering mechanics, while each domain feature owns its data access and presentation meaning. Large datasets and spatial calculations remain outside the frontend.

## Local Development

For a fresh clone, use Node.js 24 and run from `apps/web`:

```powershell
npm ci
npm run dev
```

Browser API requests use `/backend/...` through the rewrites in `next.config.ts`. Aggregated web data uses `/backend/web/...`; documented API operations use `/backend/api/v1/...`. The default server-only API origin is `http://80.43.0.180:8000`; no `.env.local` is required
for that origin. Administrative metadata now comes directly from the lightweight
`/api/v1/geography/catalog` endpoint; no catalog backup is bundled. Do not remove the `catalog` prop from
`RegionSelectionProvider` or replace the catalog with empty arrays to bypass errors.
For a different API, copy `.env.example` to `.env.local`, set `BEJIR_API_URL`, and
ensure that server provides the catalog endpoint.

The landing page at `/` links to the WebGIS at `/map`. Map boundaries,
river tiles, facility counts and dashboard data come from the configured API.
See [live data and caching](../../docs/deployment/web-read-models.md).

The interface uses Google Sans Flex through `next/font`, Tabler Icons, and a customized shadcn-style Button built with Radix Slot. Google font assets are fetched at build time. The map region panel requires access to the configured FastAPI server.

The WebGIS routes share the active region selection. Histori Banjir uses annual
events and impact records. Curah Hujan uses monthly observations and the source
classification labels. Analisis aggregates district statistics by regency or city.
See [API integration](../../docs/api/web-integration.md) for the data methods.

All interface icons are named imports from `@tabler/icons-react`. Do not store SVG/PNG/ICO icon exports, icon sprite sheets, or downloaded icon files in the repository. Unused Figma exports and starter icons have been removed. Keep semantic feature components under `features/`; page-only landing UI belongs in `app/landing/_components`.

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to optimize and load Google Sans Flex, following Bejir's design guidelines.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.


## Shared UI System

Follow [DESIGN.md](../../DESIGN.md). UI primitives are local shadcn sources under `components/ui`; icons come from `@tabler/icons-react`. Charts compose shadcn Chart with Recharts. Tables use shadcn Table; interactive tables compose TanStack Table v8 with `components/shared/data-table.tsx`.
