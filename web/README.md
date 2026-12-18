# D4C

A simple, fast video editor that runs entirely in the browser. Phase one.

- **No build step, no dependencies, no server code.** Plain HTML, CSS and JavaScript modules (~75 KB total), plus two Google Fonts (Barlow, Barlow Condensed).
- **Nothing is stored or uploaded.** Imported files stay in the browser tab as object URLs.
- **Hosting:** upload this folder to any static host (GitHub Pages, Netlify, Cloudflare Pages, Vercel, S3). It must be served over http(s), not opened as `file://`, because it uses ES modules.

Run locally: `npx http-server .` (or `python3 -m http.server`) and open http://localhost:8080.

## Features (phase one)

- Import videos, photos, animated GIFs and audio (button, or drag and drop anywhere)
- Multiple stackable video tracks (higher tracks draw on top) and multiple audio tracks
- Story-style overlays: move, resize and tilt photos, videos and text right on the preview; frame shapes (rounded, circle, arch, heart, star, flower), border and shadow
- Text presets (title, caption, callout), fonts, color, bold, background box
- Effects for photos and videos (black & white, vintage, vivid, dreamy and more) with strength
- Transitions in and out for every clip (fade, slide, rise, drop, zoom, pop, spin, wipe, blur)
- Green screen: remove a colour from a video or photo (WebGL)
- Drawing overlay: pen, arrow, box, circle, color and thickness. Each drawing is a clip you can time and move
- Trim by dragging clip edges, move clips between tracks, split (S), duplicate (Ctrl+D), delete
- Per-clip volume and opacity, track hide/mute
- Video sizes: 16:9, 9:16, 1:1, 4:5
- Undo/redo (Ctrl+Z / Ctrl+Shift+Z) and named checkpoints you can go back to
- Safe zone guides for Reels, Shorts and TikTok
- Check before export: text off the edge, things under app buttons, black gaps, sound that may crackle
- Pin overlays: stick to the clip below (moves with it) or stick to a time
- Export to MP4 (or WebM where MP4 recording isn't available) using the browser's MediaRecorder

## How export works

Export plays the project once in real time and records the preview canvas and the mixed audio. A 1 minute video takes about 1 minute to export, and the tab must stay visible during export. A faster-than-real-time export (WebCodecs) is a good phase-two upgrade.

## Code map

| File | What it does |
| --- | --- |
| `js/state.js` | Project data, event bus, undo/redo |
| `js/media.js` | Importing files, one media element per clip, audio mixing |
| `js/render.js` | Draws a frame: videos, photos, text, drawings |
| `js/preview.js` | Preview canvas: select, move, resize, draw |
| `js/timeline.js` | Tracks, clips, ruler, playhead, drag/trim |
| `js/actions.js` | Add, split, duplicate, delete, placement rules |
| `js/panels.js` | Media library, text presets, properties panel, draw toolbar |
| `js/playback.js` | Play/pause clock and render loop |
| `js/fx.js` | Effects, transitions, green screen |
| `js/flora.js` | Grows the rose vine decorations as SVG line art |
| `js/safezone.js` | Reels, Shorts and TikTok safe zones |
| `js/checkpoints.js` | Save and go back to versions (this session only) |
| `js/export.js` | Recording to a video file |
| `js/main.js` | Wiring and keyboard shortcuts |
