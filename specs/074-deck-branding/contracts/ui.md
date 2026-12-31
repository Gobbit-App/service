# UI contract: Branding section

Place: Deck settings, right after the Domain section, same visibility (`deck.domain` set and role `owner`). Copy in English and Hebrew by the settings language rules. Tokens and `ui/` primitives only.

One form in the order below, 24 px between fields.

1. **Intro**, muted: what branding does and where it shows. While the domain is not active, one more sentence: it will show once the domain is live. A sentence says that anyone who opens the address sees the logo and colours, even for a private deck.
2. **Brand colour**: the browser's colour picker (44 px) and a text field for the code, on one line.
3. **Colours**, shown once a brand colour is set: four rows (Buttons; Links, light theme; Links, dark theme; Icon background). Each row has the picker, the label with "Recommended" or "Your choice" under it, and a "Use recommended" link when overridden. An unreadable colour shows a field error with the theme and a link that applies the readable one.
4. **Logo**, then **Icon** (optional): picture, `ButtonRow` with Choose / Replace, and Remove as a link. Help text: format and size; for the logo, that it should work on light and dark; for the icon, that phones with the app installed may keep the old one. Hidden when picture storage is not configured.
5. **Preview**: a light and a dark panel, side by side from the existing wide breakpoint and stacked below it. Each shows a small header with logo and deck name, a primary button, a link and a highlighted word. One icon tile follows. When a recommended accent differs from the brand colour, a muted line says it was adjusted to stay readable.
6. **Save** (primary) and, when branding is saved, **Reset to Gobbit** (link, opens a confirm dialog).

The preview panels set every token they use on the panel itself, because tokens computed at the page root do not recalculate inside it. They are hidden from assistive technology except for the group label.

**On the deck's site**: the logo is at most 32 px high and 160 px wide (96 px below the phone breakpoint) in the app header and the public header, 64 px high and 240 px wide on the sign-in screen, `object-fit: contain`. In the app it appears only in the deck header (`DeckHeader`), before the deck's name. There it is decorative (`alt=""`) beside the visible deck name; elsewhere its `alt` is the deck name. If there is none or it fails to load, the app header shows only the name as today, and the public header and the sign-in screen show the deck's name in `<bdi>` in the place of Gobbit's mark and word.
