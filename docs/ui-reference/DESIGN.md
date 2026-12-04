# seventy-five: design spec

The UI design is final. Reference images are in docs/ui-reference/ (dashboard, schedule, simulator, duty-leave, settings, splash-screen, app-icon), each showing dark and light mode side by side. Match layout, spacing and styling. The phone frames, status bars and home indicators in the images are mockup decoration, not part of the app.

Stack: Vite + TypeScript (see package.json). Never change logic, calculations or data code. This is a UI-layer task only.

## Colours (dark | light)
- background: #08090C | #F4F5EE
- card: #14161B | #FFFFFF
- raised surface: #1E2128 | #ECEEE4
- track (empty bars): #2B2F38 | #DDE0D2
- main text: #F4F6F8 | #14160F
- secondary text: #A3A9B5 | #6B6F60
- lime accent: #C9F25A (both modes)
- text on lime: #10130A
- at-risk red: #FF5C4D | #D93B2B
- red tile tint: #261416 | #FBE9E6
- warning amber: #F5B83D | #D98E0B
- dark mode hairline border: white at 8% on cards, tiles, banner and tab bar

Dark is the default. Settings offers Dark / Light / System, saved locally.

## Type
- Plus Jakarta Sans with tabular figures for all numbers
- 20 bold: section headings
- 16 medium: row titles
- 18 semibold: key values
- 13 regular: secondary text (never smaller)
- 64-72 heavy: hero numbers

## Shape and spacing
- Radius: 32 hero cards, 24 tiles, full pill for banners, buttons, segmented controls and the tab bar
- 4pt grid: 16 screen margin, 24 between sections, 8 between rows
- 44pt minimum touch target

## System rules
- Every screen opens with ONE lime answer card: Dashboard (overall attendance), Schedule (effect of this day), Simulator (safe to skip), Duty leave (if approved). Settings has none.
- Lime appears only on that card, the single primary button, and the active tab pill.
- Red only for at-risk items. Amber and green only as small status text or icons.
- Floating pill tab bar with 5 tabs. Content scrolls clear of it and is never hidden behind it.
- Progress bars use a hatched diagonal pattern for the remaining part, with a white 75% tick. Bar and tick positions are computed from real data, never hard-coded.
- Simulator: the lime result card stays pinned at the top while the rest scrolls.
- Rows use a left column (title plus a 13 status line) and a right column (key value). Never put name and numbers on one crowded line.
- Bundle the font and icons locally. The app is fully offline.
- Use theme tokens only, with no hard-coded colours or sizes outside the token file.

## App name, icon and splash
- App name: "seventy-five" (lowercase). Use it as the app label.
- Mark: a 270-degree lime ring with rounded ends and a thick tick crossing it at the 75% position (9 o'clock), built as an SVG, centred, and readable at 48px.
- App icon: Android adaptive icon, with the mark inside the central 66% safe zone on a solid background layer, plus a monochrome layer. No rounded corners or borders in the asset.
- Splash: solid theme background, the mark with the name below it, shown for at most about 1 second, then a 150-250ms fade into the Dashboard. The background colour comes from the current theme.