const plugin = require('tailwindcss/plugin')

// The two wide breakpoints follow the page's own width, not the window's. Assistant GM can dock a 400-440px panel at
// the right (from 1440px; html[data-asgm-dock], components/assistant/AsgmHost.tsx) and the page moves over for it, so
// a page in a 1440px window then has the width a 1040px window gives it. Every layout keyed to xl or 2xl switches as
// it would at that width: xl needs 1280px of page beside the dock (a 1680px window), 2xl 1536px (1976px). sm, md and
// lg are untouched: a docked page always has the width they ask for. The dock's width: styles/fantasy.css.
const DOCK = { xl: 1680, '2xl': 1976 }
const WIDE = { xl: 1280, '2xl': 1536 }

module.exports = {
    // Hover styles only where a pointer can hover, so taps never leave a stuck hover.
    future: { hoverOnlyWhenSupported: true },
    darkMode: 'media',
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
        "./components/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
        // xl and 2xl are the plugin's below.
        screens: { sm: '640px', md: '768px', lg: '1024px' },
        // Motion: the app's tokens only (styles/fantasy.css, "Motion"), replacing Tailwind's scale so an off-system
        // duration or curve cannot be written. A bare `transition-colors` is a quick colour change on plain ease.
        transitionDuration: {
            DEFAULT: 'var(--ff-dur-quick)',
            0: '0ms',
            'ff-press': 'var(--ff-dur-press)',
            'ff-quick': 'var(--ff-dur-quick)',
            'ff-reveal': 'var(--ff-dur-reveal)',
            'ff-panel': 'var(--ff-dur-panel)',
            'ff-travel': 'var(--ff-dur-travel)',
        },
        transitionTimingFunction: {
            DEFAULT: 'ease',
            linear: 'linear',
            'ff-out': 'var(--ff-ease-out)',
            'ff-in-out': 'var(--ff-ease-in-out)',
            'ff-drawer': 'var(--ff-ease-drawer)',
        },
        transitionDelay: {},
        // Ambient loops are the app's own (styles/fantasy.css); Tailwind's spin, ping, pulse and bounce are not used.
        animation: { none: 'none' },
        extend: {
            // Control heights (styles/fantasy.css, "Control heights"): h-ctl-md, w-ctl-sm, size-ctl-lg and so on.
            spacing: { 'ctl-sm': 'var(--ff-ctl-sm)', 'ctl-md': 'var(--ff-ctl-md)', 'ctl-lg': 'var(--ff-ctl-lg)' },
            // The type scale, named by pixel size: text-10.5 is 10.5px. Dense on purpose, in half steps through the UI
            // sizes. A size not listed here fails `npm run lint` (outtrue/no-raw-values): add it here and to the
            // Comfortable density step in styles/fantasy.css, never as text-[Npx].
            fontSize: Object.fromEntries(
                [8, 8.5, 9, 9.5, 10, 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 26, 28, 30, 32, 34, 40, 42, 56, 96].map((n) => [n, `${n}px`]),
            ),
            // Fixed line heights in px, for a line that has to match a control or a chip: leading-18 is 18px.
            lineHeight: Object.fromEntries([13, 14, 15, 16, 17, 18].map((n) => [n, `${n}px`])),
            // The square house style's only radii, in px: rounded-2 is 2px.
            borderRadius: Object.fromEntries([1, 2, 3, 4].map((n) => [n, `${n}px`])),
            fontFamily: {
                sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'],
                mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
                plex: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'],
            },
            // App tokens. Values live in styles/fantasy.css as RGB
            // triplets so alpha modifiers (bg-ff-accent/10) work.
            colors: {
                ff: Object.fromEntries(
                    ['bg', 'panel', 'raised', 'sunken', 'line', 'line2', 'text', 'text2', 'muted', 'accent', 'accent2', 'pos', 'neg', 'warn', 'mid', 's1', 's2', 's3', 's4', 's5'].map(
                        (k) => [k, `rgb(var(--ff-${k}) / <alpha-value>)`],
                    ),
                ),
            },
        },
    },
    plugins: [
        // Tailwind writes these before the core breakpoints (checked in the built CSS: every xl: and max-xl: rule comes
        // before the lg: ones), so they cannot rely on order: with no extra specificity, `lg:grid-cols-2 xl:grid-cols-3`
        // would stay at two columns on a wide screen, because the lg rule comes later. So each format carries html in its
        // selector, one element (and for the min-width forms an attribute) more than a plain utility, and an xl or max-xl
        // class wins over an sm, md or lg one, as it would by order.
        // The hazard that buys: xl: and 2xl: rules ((0,2,1)) also beat state variants on the same property, hover:,
        // focus:, aria-* and the like ((0,2,0)). Don't pair an xl:/2xl: utility with a state variant that sets the same
        // property on the same element; put the state on a wrapper, or give the state its own xl: form
        // (xl:hover:bg-...), which carries the same extra specificity.
        plugin(({ addVariant }) => {
            for (const k of ['xl', '2xl']) {
                addVariant(k, [`@media (min-width: ${WIDE[k]}px) { html:not([data-asgm-dock]) & }`, `@media (min-width: ${DOCK[k]}px) { html[data-asgm-dock] & }`])
                addVariant(`max-${k}`, [`@media (max-width: ${WIDE[k] - 0.02}px) { html & }`, `@media (max-width: ${DOCK[k] - 0.02}px) { html[data-asgm-dock] & }`])
            }
        }),
    ],
}
