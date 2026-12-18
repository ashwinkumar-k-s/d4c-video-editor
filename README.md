# D4C 🌹
*A light, fast video editor for quick small videos, in your browser and on Android.*

<p align="center">
  <img src="screenshots/d4c-web.png" width="68%" alt="D4C on desktop">
  <img src="screenshots/d4c-phone.png" width="22%" alt="D4C on phone">
</p>

D4C is for people who just want a short clip done: a Reel, a Story, a meme. It skips the clutter and the pain points of heavier editors. Everything runs on your device. Nothing is uploaded, and nothing is stored.

## Features
- **Layers:** stack as many video layers (higher layers show on top) and audio layers as you like
- **Overlays:** photos, GIFs and text, with Instagram-story-style framing (resize, tilt, frame shapes, borders)
- **Draw on video:** pen, arrow, box and circle, each as its own timed clip
- **Effects:** 12 presets, plus a Custom mode (brightness, contrast, saturation, hue, warmth, blur, vignette) that you can save as your own looks
- **Transitions:** fade, slide, zoom, spin, wipe and more, for any clip
- **Green screen:** remove any background colour
- **Your own fonts:** load .ttf, .otf or .woff files
- **Editing:** trim, cut, copy, undo/redo, and overlays that stick to their clip
- **Export:** MP4 (or WebM where MP4 isn't supported)

### Features that stop the usual annoyances
- **Safe-zone overlay:** see where Reels, Shorts or TikTok buttons will cover your video
- **Check before export:** flags text off the edge, black gaps, clipping audio and hidden layers
- **Checkpoints:** save a version and go back to it at any time while you edit

## Tech
- Plain HTML, CSS and vanilla JavaScript (ES modules), with **no framework, no build step and no dependencies**. The whole web app is about 60 KB of code.
- Canvas 2D compositing, WebGL for the green screen, and MediaRecorder for export
- The Android app is a native WebView wrapper (minSdk 24) that bundles the same web app and adds a phone layout and a save-to-gallery bridge

## Run it
**Web:** open `web/index.html` through any static server (for example `npx serve web`), or host it on GitHub Pages or Netlify.
**Android:** build with `android/build.sh` (you need your own signing key), or install the released APK.

## How it was built
I designed D4C and built it with AI assistance (Claude). The product decisions were mine:
- the target user and the "quick and simple" focus
- the layout (from my hand-drawn sketch) and the visual direction
- which features to include and which to cut
- the review of every iteration

AI wrote most of the implementation code under my direction.

## Limitations
- Export runs in real time, so a 1-minute video takes about a minute to export
- Effects don't render in Safari yet
- Projects aren't saved between sessions, by design
