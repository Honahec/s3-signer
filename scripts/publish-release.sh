#!/usr/bin/env bash
set -euo pipefail

version=${RELEASE_TAG#v}
minor=${version%.*}
tags=$(git tag --list --sort=-v:refname | grep -Ex 'v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)')
latest=$(head -1 <<< "$tags")
minor_latest=$(awk -v prefix="v$minor." 'index($0,prefix)==1 { print; exit }' <<< "$tags")
aliases=("$version" "$RELEASE_TAG" "sha-$(git rev-parse --short=7 HEAD)")
if [[ "$RELEASE_TAG" == "$minor_latest" ]]; then aliases+=("$minor"); fi
if [[ "$RELEASE_TAG" == "$latest" ]]; then aliases+=(latest); fi
for tag in "${aliases[@]}"; do
  docker tag s3-signer:candidate "$IMAGE_NAME:$tag"
  docker push "$IMAGE_NAME:$tag"
done
digest=$(docker inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$IMAGE_NAME:$version" |
  awk -v prefix="$IMAGE_NAME@sha256:" 'index($0, prefix) == 1 { print; exit }')
test -n "$digest"
printf '\nImage: `%s`\n' "$digest" >> "$RUNNER_TEMP/notes.md"
cat "$RUNNER_TEMP/notes.md" >> "$GITHUB_STEP_SUMMARY"
if gh release view "$RELEASE_TAG" >/dev/null 2>&1; then
  gh release edit "$RELEASE_TAG" --notes-file "$RUNNER_TEMP/notes.md"
else
  gh release create "$RELEASE_TAG" --verify-tag --title "$RELEASE_TAG" \
    --notes-file "$RUNNER_TEMP/notes.md" --latest="$([[ "$RELEASE_TAG" == "$latest" ]] && echo true || echo false)"
fi
