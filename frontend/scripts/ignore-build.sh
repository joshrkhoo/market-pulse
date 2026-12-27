#!/bin/sh
# Vercel's ignore step: exit 0 skips the build, exit 1 builds.
# Skip only when nothing under frontend/ changed since the last deployed commit.
# Vercel clones shallowly, so fetch that commit first; if anything is uncertain, build.

previous="$VERCEL_GIT_PREVIOUS_SHA"
[ -n "$previous" ] || exit 1

git cat-file -e "$previous^{commit}" 2>/dev/null || git fetch -q --depth=1 origin "$previous" 2>/dev/null || exit 1

git diff --quiet "$previous" HEAD -- . && exit 0
exit 1
