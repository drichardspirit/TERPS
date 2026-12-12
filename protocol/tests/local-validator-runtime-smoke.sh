#!/usr/bin/env bash
set -euo pipefail

workspace_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
state_dir="${workspace_root}/.anchor"
ledger_dir="${state_dir}/local-health-ledger"
log_file="${state_dir}/local-health-validator.log"

mkdir -p "${state_dir}"
solana-test-validator --reset --ledger "${ledger_dir}" --bind-address 127.0.0.1 >"${log_file}" 2>&1 &
validator_pid=$!

cleanup() {
  kill "${validator_pid}" 2>/dev/null || true
  wait "${validator_pid}" 2>/dev/null || true
}
trap cleanup EXIT

ready=0
for _ in $(seq 1 30); do
  response="$(curl --silent --max-time 2 \
    --header 'Content-Type: application/json' \
    --data-binary '{"jsonrpc":"2.0","id":1,"method":"getHealth"}' \
    http://127.0.0.1:8899 || true)"
  if grep -Eq '"result"[[:space:]]*:[[:space:]]*"ok"' <<<"${response}"; then
    ready=1
    break
  fi
  sleep 1
done

if [[ "${ready}" -ne 1 ]]; then
  cat "${log_file}" >&2
  printf 'Solana test validator did not report healthy RPC status.\n' >&2
  exit 1
fi

printf 'Local Solana test validator RPC health passed.\n'
printf 'This smoke check does not build or load the TERPS program.\n'
