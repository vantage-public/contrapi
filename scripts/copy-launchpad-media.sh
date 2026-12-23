#!/bin/sh
# copy-launchpad-media.sh [files folder]: copy LaunchPad's 115 upload files (refs/launchpad,
# read only) into the desktop's files folder under launchpad-uploads/, where the desktop action
# import_media_seed reads them with put_file. Generated at setup, never committed (chunk 08 Q9).
# The files folder: Vantage's Project menu > Reveal Files Folder (macOS default below).
# Spec: agents/chunks/08-media-library/notes/import.md
set -eu
cd "$(dirname "$0")/.."
SRC="refs/launchpad/strapi/public/uploads"
DEST="${1:-$HOME/Library/Caches/vantage-ui/files}/launchpad-uploads"
[ -d "$SRC" ] || { echo "no $SRC: clone LaunchPad into refs/launchpad first" >&2; exit 1; }
mkdir -p "$DEST"
n=0
for f in "$SRC"/*; do
  [ -f "$f" ] || continue
  case "$(basename "$f")" in .*) continue ;; esac
  cp -p "$f" "$DEST/"
  n=$((n + 1))
done
echo "copied $n files to $DEST"
echo "next: run the desktop action import_media_seed (Settings > Media > Import LaunchPad media,"
echo "or MCP run_data_script: actions.import_media_seed(#{}))"
