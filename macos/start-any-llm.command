#!/bin/bash
# Double-click to start. Keep this window open while you use the app.
cd "$(dirname "$0")" || exit 1
if [ ! -f server.pl ] || [ ! -f ../shared/core.js ]; then
  echo "Part of the app is missing. Unzip the whole download, then start it from the unzipped folder."
  exit 1
fi
# The Mac's own Perl first, in case another one is installed too
perl=/usr/bin/perl
[ -x "$perl" ] || perl=$(command -v perl)
if [ -z "$perl" ]; then
  echo "This Mac doesn't have Perl, which the app needs to run. It normally comes with macOS."
  exit 1
fi
exec "$perl" server.pl --app any-llm
