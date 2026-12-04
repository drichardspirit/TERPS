# Decision 0002: Keep provider integrations behind package boundaries

Status: accepted

Application and provider packages depend on provider-independent domain contracts. External SDKs must not enter `@longtail/domain`, and application code must not call providers directly. Runtime adapter implementations are deferred to their product milestones.
