# 005 — Use the house colour curve on the sticky header

- **Status**: TODO
- **Commit**: 8d5d9d5
- **Severity**: LOW
- **Category**: Cohesion & tokens
- **Estimated scope**: 1 line in `styles/fantasy.css`

## Problem

The house motion notes (`styles/fantasy.css:52-56`) say colour and hover changes run on plain `ease`. The pinned page
header's background and shadow change on the built-in `ease-out` keyword instead:

```css
/* styles/fantasy.css:142-148 — current */
@media (prefers-reduced-motion: no-preference) {
  .ff .ff-stickhead {
    transition-property: background-color, box-shadow;
    transition-duration: var(--ff-dur-quick);
    transition-timing-function: ease-out;
  }
}
```

## Target

```css
    transition-timing-function: ease;
```

## Repo conventions to follow

- Exemplars: `.ff .asgm-head` (`transition: box-shadow var(--ff-dur-quick) ease;`), `.ff .ff-pn-name` (`transition: color var(--ff-dur-quick) ease;`).

## Steps

1. Change `ease-out` to `ease` on that one line.

## Boundaries

- One line. Nothing else.

## Verification

- **Mechanical**: `grep -n "transition-timing-function: ease-out" styles/fantasy.css` returns nothing.
- **Feel check**: scroll any page until the header pins; the panel colour and shadow arrive softly, as before. The difference is subtle; this is a consistency fix.
- **Done when**: the grep is empty.
