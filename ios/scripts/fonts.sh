#!/usr/bin/env bash
# Cuts the app's fonts into ios/Packages/Design: Allo and Maple Mono, from pinned npm packages, by fonts.py.
# Everything is pinned and no time is written, so two runs give the same bytes: `git status` stays clean after one.
# Needs npm and python3. Usage: ios/scripts/fonts.sh [folder to write to]
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
out="$(mkdir -p "${1:-$here/../Packages/Design/Sources/Design/Resources/Fonts}" && cd "${1:-$here/../Packages/Design/Sources/Design/Resources/Fonts}" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# name, version, and the sha512 npm publishes for it
fetch() {
  mkdir -p "$work/$3"
  (cd "$work/$3" && npm pack --silent "$1@$2" >/dev/null)
  local got
  got="$(python3 -I -c 'import base64, hashlib, sys; print(base64.b64encode(hashlib.sha512(open(sys.argv[1], "rb").read()).digest()).decode())' "$work/$3"/*.tgz)"
  [ "$got" = "$4" ] || { echo "$1@$2 isn't the file this was written against: $got" >&2; exit 1; }
  tar -xzf "$work/$3"/*.tgz -C "$work/$3"
}
fetch allo-font 1.2.5 allo 'hoSYcoFJorHiFsGQHN3puTRe6QFKairuTrdNZVggy188wk4CrisJQSzl6NzUqzaxfAFP23361kl/1WcA3kujug=='
fetch @fontsource/maple-mono 6.0.0 maple 'fCelkAJjNTuGgu4cBeRR18T/P7RWB1Q7vyyzMojKUfu2LzTN24grokIsxF/hI+hcUUST9nyUX1GavdAW/qFzNg=='

python3 -m venv "$work/venv"
"$work/venv/bin/pip" install --quiet --disable-pip-version-check fonttools==4.69.1 brotli==1.2.1
"$work/venv/bin/python" -I "$here/fonts.py" "$work/allo/package" "$work/maple/package" "$out"
