# Salon Studio — static site template

A single-owner-editable salon website. No backend, no build step — just open
`index.html`. Everything a salon owner customizes (name, photos, theme,
music) is saved on their own device and reloads automatically for 12 months.

## Files

- `index.html` — page structure
- `style.css` — design tokens, layout, responsive rules
- `script.js` — all behavior (storage, carousel, drawer, music player)

## How each requirement is implemented

| Feature | Where | Storage |
|---|---|---|
| Rename salon | Pencil button in hero, or Settings → Salon name | `localStorage` key `salon.name`, 12-month expiry |
| Photo upload | Gallery "Upload Photos" / Settings → Gallery | `IndexedDB` store `photos` (Blobs), pruned after 12 months |
| Carousel on/off | Checkbox next to gallery, mirrored in Settings | `localStorage` key `salon.carouselEnabled` |
| Responsive photos | CSS `object-fit: cover` + breakpoints for carousel height and grid columns (mobile / tablet / laptop / TV) | — |
| Theme (System/Dark/Light) | Settings → Appearance | `localStorage` key `salon.theme`; a tiny inline script in `<head>` applies it before first paint to avoid a flash |
| Music player | Floating cassette icon, bottom-right | Tracks in `IndexedDB` store `tracks`; selected category in `localStorage` key `salon.musicCategory` |

`localStorage` entries are written as `{ value, expires }` and are treated as
expired (and removed) once read after 12 months. Photos and tracks in
`IndexedDB` carry an `addedAt` timestamp and are pruned the same way on load.

## Music content

The player ships empty — there's no bundled audio, since a static, backend-free
site can't legally embed licensed music. Salon owners upload their own MP3/audio
files per category (Punjabi, Bollywood, Marwadi, Bhajan) from Settings → Music;
"All" plays across every uploaded category. Swap in your own licensed tracks the
same way, or wire `musicInput`'s change handler in `script.js` to fetch from a
hosted playlist if you add a backend later.

## Customizing the look

Colors, radii, and shadows are CSS custom properties at the top of
`style.css` (`:root` for brand colors, `[data-theme="dark"]` /
`[data-theme="light"]` for surface colors). Fonts are loaded from Google
Fonts in `index.html` — swap the `<link>` and the `--font-*` variables
together if you change them.
