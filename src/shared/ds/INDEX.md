# Design system

Every primitive the app builds its screens from. Import from the folder, `components/ds` (`import { Button } from '../ds'`); `npm run lint` (outtrue) holds the rest of the app to them and keeps this list in step with the files. Tokens (colour, type scale, control heights, motion) are named for Tailwind in `styles/globals.css` (`@theme`) and valued in `styles/fantasy.css`.

## Controls

- Button: runs an action, in six looks (outline, ghost, primary, soft, aqua, aqua-soft) on the control-height scale. `components/ds/Button`
- IconButton: a square button holding one icon (close, minimize, remove), named by its `label`. `components/ds/IconButton`
- TextButton: a button that reads as a link, set in running text or at the end of a row. `components/ds/TextButton`
- Fab: the phone's floating action button, clear of the screen's foot. `components/ds/Fab`
- Segmented: a row of exclusive options (a view switch or a saved choice); RichSegmented carries a detail line. `components/ds/Segmented`
- Dropdown: a listbox in the app's own skin, keyboard as a native select; Select wraps it for `<option>` children. `components/ds/Dropdown`
- Slider: a range input on the hairline track. `components/ds/Slider`
- Tabs: the page's tab strip, with TabSection for each tab's body. `components/ds/Tabs`
- RowCover: a full-size button behind a row or card, so the whole row is one target. `components/ds/RowCover`
- HapticSwitch: the hidden switch an iPhone needs to play a haptic from a press. `components/ds/HapticSwitch`

## Layout and surfaces

- Panel: the titled, hairline-framed box most content sits in; GridFill and Empty sit beside it. `components/ds/Panel`
- PageHeader: a page's title row, with the phone bar's slot and actions. `components/ds/PageHeader`
- FadeStrip: a sideways-scrolling strip that fades its edge on phones while more sits beyond it. `components/ds/FadeStrip`
- Swap: content that fades in when a picker changes it. `components/ds/Swap`
- Disclosure: a row that opens a body below it. `components/ds/Disclosure`
- ShowMore: "Show N more" under a list that grows in batches. `components/ds/ShowMore`
- Table: the sortable data table, with pinned columns, expanding rows and a phone row cap. `components/ds/Table`
- Sheet: the modal sheet and its parts (header, body, sections, footer, close). `components/ds/Sheet`
- SwipeSheet: the gesture layer under Sheet: drag to dismiss, device-fit corners. `components/ds/SwipeSheet`

## Text and data

- Text: Muted, Num, Label, N (a number in prose), Sentences and KV. `components/ds/Text`
- Score: Pts, a fantasy score marked by kind (projected, live, final, banked), and the week score parts. `components/ds/Score`
- Stat: Stat tiles and StatGrid, Figure, Vs, DeltaChip and StatBadge. `components/ds/Stat`
- Odds: a chance as its band's word (OddsWord) and a short bar (OddsMeter). `components/ds/Odds`
- Chip: Chip (a short tagged fact), Badge and PosTag. `components/ds/Chip`
- Meter: Meter, WinBar and CenterMeter. `components/ds/Meter`
- Sparkline: Sparkline and WeekBars, the inline charts. `components/ds/Sparkline`
- Reasons: the case for something, one toned line per reason. `components/ds/Reasons`
- Callout: a note in the page's flow (an insight or an instruction), boxed or bare. `components/ds/Callout`
- Footnote: the small print under a screen, table or chart, cut to a few lines with a chevron that opens the rest. `components/ds/Footnote`
- Img: a picture that never shows a broken image; Avatar and PlayerAvatar. `components/ds/Img`
- icons: every icon, 1px strokes on a square grid; chevrons are always ChevronIcon. `components/ds/icons`

## Modules

- cx: joins class names. `components/ds/cx`
- format: number, percent, odds and time formatting. `components/ds/format`
- hooks: media queries, motion tokens, keyboard origin and phone hit areas. `components/ds/hooks`
- control: the control-height classes (CTL_H, CTL_SQ) behind every control's `size`. `components/ds/control`
- tone: the text, chip and badge colours per tone. `components/ds/tone`
- deviceFit: fits a sheet's corners and foot to the phone's screen. `components/ds/deviceFit`
- scrollLock: holds the page still under a sheet. `components/ds/scrollLock`
- sheetFeel: the sheet's drag physics and haptics. `components/ds/sheetFeel`
