#!/usr/bin/env bash
set -euo pipefail

rpc_url="${ANCHOR_PROVIDER_URL:-http://127.0.0.1:8899}"
program_id="${TERPS_LOCAL_PROGRAM_ID:-Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS}"

response="$(curl --fail --silent --show-error --max-time 5 \
  --header 'Content-Type: application/json' \
  --data-binary "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"getAccountInfo\",\"params\":[\"${program_id}\",{\"encoding\":\"base64\"}]}" \
  "${rpc_url}")"

if ! grep -Eq '"executable"[[:space:]]*:[[:space:]]*true' <<<"${response}"; then
  printf 'Expected local program %s to be executable; RPC response was: %s\n' "${program_id}" "${response}" >&2
  exit 1
fi

printf 'Local validator smoke test passed: %s is executable on %s.\n' "${program_id}" "${rpc_url}"
printf 'This skeleton has no instructions or financial behavior.\n'
