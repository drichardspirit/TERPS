.PHONY: fmt lint unit-test build validator-health validator-test validate

fmt:
	cargo fmt --all -- --check

lint:
	cargo clippy --workspace --all-targets --locked -- -D warnings

unit-test:
	cargo test --workspace --locked

build:
	anchor build

validator-health:
	bash tests/local-validator-runtime-smoke.sh

validator-test:
	anchor test --validator legacy --skip-deploy

validate: fmt lint unit-test build validator-health validator-test
