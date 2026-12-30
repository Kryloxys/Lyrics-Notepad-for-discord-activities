# Lyrics-Notepad-for-discord-activities

Rhymer's Notepad, a lyric editor with rhyme highlighting, set up to run as a Discord
Activity. The same build also works as a normal website.

The promo video is `public/assets/rhymers-notepad-ad.mp4`. It is published with the app
at `/assets/rhymers-notepad-ad.mp4`, but the app itself does not load it.

## Develop

```
bun install
bun run dev      # http://localhost:3000
bun run lint
bun run test
```

## Run it in Discord

1. Create an app in the [Discord Developer Portal](https://discord.com/developers/applications)
   and enable Activities.
2. Set `VITE_DISCORD_CLIENT_ID` to its client ID: in `.env.local` for development, and
   in `.env.production` for builds. The ID is public. Never put the client secret in
   this project.
3. Make the app reachable over https: deploy the output of `bun run build` (`dist/`),
   or tunnel the dev server with `cloudflared tunnel --url http://localhost:3000`.
4. In the portal, under Activities > URL Mappings, map `/` to that host, without `https://`.
5. Launch the Activity from Discord.

Use `build`, not `build:pages`, for Discord: Discord serves the app from `/`.
The client ID is baked in at build time, so rebuild after changing it.

## Shared pad
In Discord, people can press **Join shared pad** to write together. Edits are merged
with Yjs and relayed by Supabase Realtime. Nothing is stored in the database, so the
pad is gone once everyone leaves. The room name is a hash of Discord's instance ID;
there is no sign-in, so do not treat it as secret.

Everyone on the pad also sees the same freestyle topic, words and drop countdown, and
anyone can change them (`src/shared/sharedPrompt.ts`).

The **turn queue** lets people line up to rap for 30, 60 or 90 seconds each. Turns go
round the line until someone presses Stop, and anyone can start, stop or skip. People
who disconnect are skipped, which can take about 30 seconds (`src/shared/turnQueue.ts`).

1. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (see `.env.example`).
2. In the Developer Portal, under Activities > URL Mappings, add the prefix `/supabase`
   with the target `<project-ref>.supabase.co`. Keep the `/` mapping.
3. In Supabase, Realtime Settings must allow public channels.

To try it without Discord, open `/?room=test` in two tabs, on the dev server or on the
Vercel link. Any name works, and everyone who opens the same one can share a pad. Builds
made by Vercel allow this and show a "Test version" label; the Cloudflare site does not.

## Hosting

Cloudflare Workers builds and publishes every push to `main`: build command
`bun run build`, deploy command `npx wrangler deploy`. `wrangler.jsonc` tells it to
serve `dist/`. If you host it elsewhere, update the host named in the privacy policy
(`src/components/LegalDialog.tsx`).

## What differs inside Discord

- Outside links open through Discord.
- Google Drive sync and the offline service worker are off.
- Saved writings are copied as JSON instead of downloaded, and HTML export is hidden.
- The mic monitor is hidden if Discord does not allow microphone access.
- Writings are stored separately from the website's.
