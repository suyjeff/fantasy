# Design system

Every primitive the app builds its screens from. Import from the folder, `src/shared/ds` (`import { Button } from '@/shared/ds'`); `npm run lint` (outtrue) holds the rest of the app to them and keeps this list in step with the files. Tokens (colour, type scale, control heights, motion) are named for Tailwind in `styles/globals.css` (`@theme`) and valued in `styles/fantasy.css`.

## Controls

- Button: runs an action, in six looks (outline, ghost, primary, soft, aqua, aqua-soft) on the control-height scale. `src/shared/ds/Button`
- IconButton: a square button holding one icon (close, minimize, remove), named by its `label`. `src/shared/ds/IconButton`
- TextButton: a button that reads as a link, set in running text or at the end of a row. `src/shared/ds/TextButton`
- Fab: the phone's floating action button, clear of the screen's foot. `src/shared/ds/Fab`
- Segmented: a row of exclusive options (a view switch or a saved choice); RichSegmented carries a detail line. `src/shared/ds/Segmented`
- Dropdown: a listbox in the app's own skin, keyboard as a native select; Select wraps it for `<option>` children. `src/shared/ds/Dropdown`
- Slider: a range input on the hairline track. `src/shared/ds/Slider`
- Tabs: the page's tab strip, with TabSection for each tab's body. `src/shared/ds/Tabs`
- RowCover: a full-size button behind a row or card, so the whole row is one target. `src/shared/ds/RowCover`
- HapticSwitch: the hidden switch an iPhone needs to play a haptic from a press. `src/shared/ds/HapticSwitch`

## Layout and surfaces

- Panel: the titled, hairline-framed box most content sits in; GridFill and Empty sit beside it. `src/shared/ds/Panel`
- PageHeader: a page's title row, with the phone bar's slot and actions. `src/shared/ds/PageHeader`
- FadeStrip: a sideways-scrolling strip that fades its edge on phones while more sits beyond it. `src/shared/ds/FadeStrip`
- Swap: content that fades in when a picker changes it. `src/shared/ds/Swap`
- Disclosure: a row that opens a body below it. `src/shared/ds/Disclosure`
- ShowMore: "Show N more" under a list that grows in batches. `src/shared/ds/ShowMore`
- Table: the sortable data table, with pinned columns, expanding rows and a phone row cap. `src/shared/ds/Table`
- Sheet: the modal sheet and its parts (header, body, sections, footer, close). `src/shared/ds/Sheet`
- SwipeSheet: the gesture layer under Sheet: drag to dismiss, device-fit corners. `src/shared/ds/SwipeSheet`

## Text and data

- Text: Muted, Num, Label, N (a number in prose), Sentences and KV. `src/shared/ds/Text`
- Score: Pts, a fantasy score marked by kind (projected, live, final, banked), and the week score parts. `src/shared/ds/Score`
- Stat: Stat tiles and StatGrid, Figure, Vs, DeltaChip and StatBadge. `src/shared/ds/Stat`
- Odds: a chance as its band's word (OddsWord) and a short bar (OddsMeter). `src/shared/ds/Odds`
- Chip: Chip (a short tagged fact), Badge and PosTag. `src/shared/ds/Chip`
- Meter: Meter, WinBar and CenterMeter. `src/shared/ds/Meter`
- Sparkline: Sparkline and WeekBars, the inline charts, and ScoredVs, a week's readout ("9.6 vs 20.4 proj"). `src/shared/ds/Sparkline`
- Reasons: the case for something, one toned line per reason. `src/shared/ds/Reasons`
- Callout: a note in the page's flow (an insight or an instruction), boxed or bare. `src/shared/ds/Callout`
- Footnote: the small print under a screen, table or chart, cut to a few lines with a chevron that opens the rest. `src/shared/ds/Footnote`
- Img: a picture that never shows a broken image; Avatar and PlayerAvatar. `src/shared/ds/Img`
- icons: every icon, 1px strokes on a square grid; chevrons are always ChevronIcon. `src/shared/ds/icons`

## Modules

- cx: joins class names. `src/shared/ds/cx`
- format: number, percent, odds and time formatting. `src/shared/ds/format`
- hooks: media queries, motion tokens, keyboard origin and phone hit areas. `src/shared/ds/hooks`
- control: the control-height classes (CTL_H, CTL_SQ) behind every control's `size`. `src/shared/ds/control`
- tone: the text, chip and badge colours per tone. `src/shared/ds/tone`
- deviceFit: fits a sheet's corners and foot to the phone's screen. `src/shared/ds/deviceFit`
- scrollLock: holds the page still under a sheet. `src/shared/ds/scrollLock`
- sheetFeel: the sheet's drag physics and haptics. `src/shared/ds/sheetFeel`
