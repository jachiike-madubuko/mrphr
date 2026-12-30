# Vercel deploy

This app can run on Vercel as a single-owner workbench. Grok Build keeps its own signed-in viewer when `CURSOR_APP_ID` is set.

## Before you use it

Turn on Vercel Authentication for all deployments in the Vercel project Deployment Protection settings. The app treats every request that reaches it as the owner. Without that edge gate, anyone who can open the URL can use the resume data.

## Environment variables

Set these in the Vercel project. Do not commit values.

| Name | Value |
| --- | --- |
| `RESUME_MORPHER_DATABASE_URL` | Neon pooled connection string |
| `DATABASE_URL_UNPOOLED` | Neon unpooled connection string, used by migrations during build |
| `GEMINI_API_KEY` | Gemini key for the writer and critic loop |
| `OWNER_MODE` | `single` |

Vercel sets `VERCEL` itself. Do not set `CURSOR_APP_ID` on Vercel.

## Build

Framework preset: Next.js. Build command: `npm run build`. Output directory: `.next`.

`npm run build` runs `next build` and then applies `migrations/*.sql`.
