#!/bin/sh
# Chromium launcher for the design QA container (used through BIXY_CHROMIUM, the QA kit's own hook).
# QA_CHROME_FLAGS carries the text-rendering flags that reproduce how the reference PNGs were rendered.
exec "$(ls -d /ms-playwright/chromium-[0-9]*/chrome-linux/chrome | head -1)" $QA_CHROME_FLAGS "$@"
