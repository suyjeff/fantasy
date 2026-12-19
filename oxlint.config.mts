// Design-system lint: outtrue's strict preset on Oxlint (`npm run lint`). The primitives live in src/shared/ds and are
// listed in src/shared/ds/INDEX.md; the tokens are named for Tailwind in styles/globals.css (@theme) and valued in
// styles/fantasy.css.
//
// lint/outtrue-baseline.json holds the findings this codebase had when the lint went in, per file and rule: a file may
// not gain one, and a file that loses one fails until the baseline is rewritten, so it only shrinks. Rewrite it after
// fixing some (OPTIONS.md in the outtrue package, "Existing codebases"):
//   OUTTRUE_BASELINE=off npx oxlint -c oxlint.config.mts -f json . | npx outtrue-baseline lint/outtrue-baseline.json
import { defineConfig } from 'oxlint'
import { withBaseline } from 'outtrue'
import strict from 'outtrue/configs/strict.json' with { type: 'json' }
import baseline from './lint/outtrue-baseline.json' with { type: 'json' }

// The inline text atoms take their size, face and alignment from where they sit, so a caller may set the type on them.
const TYPE = ['^text-\\d', '^text-(start|end|center)$', '^font-(sans|mono|normal|medium|semibold)$', '^leading-', '^tracking-']

export default defineConfig(
  withBaseline(
    {
      extends: [strict],
      // Oxlint's own JavaScript rules are not part of this check.
      categories: { correctness: 'off' },
      ignorePatterns: ['out/**', 'workers/**', 'research/**', 'plans/**', 'scripts/**', '.audit/**', 'public/**', 'tests/**', '**/__tests__/**'],
      settings: {
        outtrue: {
          primitives: 'src/shared/ds',
          // `@/` is src/ (tsconfig.json paths, vite.config.mts resolve.alias).
          alias: { '@/': 'src/' },
          functions: ['cx'],
          // Tailwind 4's spacing scale (--spacing: 0.25rem): 4px a step, and every multiple is a class (18px is h-4.5).
          spacing: 4,
          theme: ['styles/globals.css', 'styles/fantasy.css'],
        },
      },
      rules: {
        // Two from the full set that already pass: no raw palette colours outside the ff- tokens, and no per-theme
        // colour at a call site (themes are token swaps, src/shared/lib/themes.ts).
        'outtrue/semantic-tokens-only': 'error',
        'outtrue/no-theme-overrides': 'error',
        // A raw length on the spacing scale is reported with its step (18px is h-4.5), which `oxlint --fix` writes.
        'outtrue/no-raw-values': 'error',
        // Handled once in styles/fantasy.css: every .ff p is text-wrap: pretty and every h1-h4 balance.
        'outtrue/text-wrap': 'off',
        'outtrue/layout-only-classname': [
          'error',
          {
            allowFor: {
              Num: TYPE,
              Pts: TYPE,
              OddsWord: TYPE,
              WeekScore: TYPE,
              ScoreDelta: TYPE,
              Muted: TYPE,
              Label: TYPE,
              TextButton: TYPE,
            },
          },
        ],
      },
    },
    baseline,
  ),
)
