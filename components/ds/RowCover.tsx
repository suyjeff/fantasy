/**
 * A full-size button behind a row or card's content, so the whole row is one click target while names on it stay
 * their own buttons (they sit above it). Content meant to be clickable needs `relative`.
 */
export const RowCover = ({ label, onClick, pressed }: { label: string; onClick: () => void; pressed?: boolean }) => (
  <button
    type="button"
    aria-label={label}
    aria-pressed={pressed}
    onClick={onClick}
    className="absolute inset-0 cursor-pointer focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent"
  />
)
