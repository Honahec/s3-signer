#!/usr/bin/env bash
set -euo pipefail

version=${GITHUB_REF_NAME#v}
minor=${version%.*}
tags=$(git tag --list --sort=-v:refname | grep -Ex 'v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)')
latest=$(head -1 <<< "$tags")
minor_latest=$(awk -v prefix="v$minor." 'index($0,prefix)==1 { print; exit }' <<< "$tags")
aliases=("$version" "$GITHUB_REF_NAME" "sha-${GITHUB_SHA:0:7}")
if [[ "$GITHUB_REF_NAME" == "$minor_latest" ]]; then aliases+=("$minor"); fi
if [[ "$GITHUB_REF_NAME" == "$latest" ]]; then aliases+=(latest); fi
for tag in "${aliases[@]}"; do
  docker tag s3-signer:candidate "$IMAGE_NAME:$tag"
  docker push "$IMAGE_NAME:$tag"
done
digest=$(docker inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$IMAGE_NAME:$version" |
  awk -v prefix="$IMAGE_NAME@sha256:" 'index($0, prefix) == 1 { print; exit }')
test -n "$digest"
printf '\nImage: `%s`\n' "$digest" >> "$RUNNER_TEMP/notes.md"
cat "$RUNNER_TEMP/notes.md" >> "$GITHUB_STEP_SUMMARY"
if ! gh release view "$GITHUB_REF_NAME" >/dev/null 2>&1; then
  gh release create "$GITHUB_REF_NAME" --verify-tag --title "$GITHUB_REF_NAME" \
    --notes-file "$RUNNER_TEMP/notes.md" --latest="$([[ "$GITHUB_REF_NAME" == "$latest" ]] && echo true || echo false)"
fi
