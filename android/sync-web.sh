#!/bin/bash
# Copies the D4C website into the app (app/assets/www) and makes the app's index.html.
# Usage: ./sync-web.sh /path/to/d4c-site
# App-only files that stay as they are: mobile.css, fonts.css, fonts/, js/mobile.js
set -euo pipefail
SITE="${1:?give the path of the D4C website folder}"
cd "$(dirname "$0")"
WWW=app/assets/www
mkdir -p "$WWW/js"
cp "$SITE"/style.css "$WWW"/
for f in "$SITE"/js/*.js; do cp "$f" "$WWW/js/"; done
python3 - "$SITE/index.html" "$WWW/index.html" <<'PY'
import sys, re
s = open(sys.argv[1]).read()
CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; "
       "media-src 'self' blob:; font-src 'self' blob: data:; connect-src 'self' blob: data:; worker-src 'self' blob:; "
       "object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'")
s = s.replace('<meta name="viewport" content="width=device-width, initial-scale=1">',
              '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">\n'
              f'  <meta http-equiv="Content-Security-Policy" content="{CSP}">')
s = re.sub(r'\s*<meta name="claude:search"[^>]*>', '', s)
s = re.sub(r'\s*<link rel="preconnect"[^>]*>', '', s)
s = re.sub(r'<link rel="stylesheet" href="https://fonts\.googleapis\.com[^>]*>', '<link rel="stylesheet" href="fonts.css">', s)
s = s.replace('<link rel="stylesheet" href="style.css">', '<link rel="stylesheet" href="style.css">\n  <link rel="stylesheet" href="mobile.css">')
# the phone layout script runs first, as before
s = s.replace('<script type="module" src="js/main.js"></script>', '<script type="module" src="js/mobile.js"></script>\n  <script type="module" src="js/main.js"></script>')
assert 'fonts.css' in s and 'mobile.css' in s and 'Content-Security-Policy' in s and 'js/mobile.js' in s
open(sys.argv[2], 'w').write(s)
PY
echo "synced $SITE -> $WWW"
