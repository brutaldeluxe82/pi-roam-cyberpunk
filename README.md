# Cyberpunk City

A Blade Runner pixel-art theme for Pi Roam: a living neon city animates behind every page, and it wakes up while agent
sessions are working.

## What it adds

- **The theme**: midnight glass panels, cyan and magenta hairlines, phosphor text, neon syntax colours, monospace UI and a
  CRT scanline overlay, laid over the live backdrop.
- **The backdrop**: a low-resolution pixel-art city scaled up crisply — a smoggy sky and moon, a stepped arcology
  pyramid, two layers of skyline with flickering windows and neon signs, a huge billboard, a wet street with lamps, a
  noodle stall, vent steam and rain. Neon reflections shimmer on the pavement.
- **Little people and flying spinners**: pedestrians (some with glowing umbrellas, some agents with a cyan visor and
  glowing case) walk the pavement; spinners with headlights, taillights and underglow cross the sky lanes.
- **While sessions work**: each working agent adds walkers, spinners, rain and light; the billboard shows
  `PI ROAM / AGENTS: n` and scrolls active session names.
- **Random events** (Johnny Castaway style):
  - a neon **blimp** with a scrolling slogan and searchlight;
  - a **police sweep**: a flashing spinner and cone of light, triggered when a session fails (`REPLICANT ALERT`);
  - **fireworks** and an ascending spinner when a working session finishes (`SESSION COMPLETE`);
  - **drones**, a **traffic jam**, a **rocket launch** (`OFF-WORLD`), an **origami unicorn**, **tears in rain**,
    heavier rain and a billboard quote, **noodle steam**, and **lightning**.
- With no sessions working the city sleeps: a few walkers, sparse traffic, long gaps between events.

The animation runs at 15 fps, pauses while the tab is hidden and holds a still frame when `prefers-reduced-motion` is
set. Turning the plugin off restores the normal Pi Roam look.

## How it works

- `server.ts` serves one Selection (`olly.cyberpunk.active-sessions`): sessions below Global whose attention is
  `working` or `failed`.
- `web.tsx` is a page hold: it renders the fixed canvas behind `#root`, puts `data-cyberpunk` on `<html>` for the token
  overrides in `cyberpunk.css`, and feeds the held rows to the engine.
- `city.ts` is the canvas engine (no React): layered pre-rendered pixel art plus the live walkers, spinners, rain,
  reflections and events. `font.ts` is the 5×5 pixel font used by the signs and billboard.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
```
