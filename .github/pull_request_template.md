## What and why

<!-- One or two sentences. Link the plan section or ADR if relevant. -->

## Checklist

- [ ] Tests added or updated (unit, integration, and **security tests** for anything touching auth, permissions, uploads or user data)
- [ ] `npm run check` passes locally
- [ ] No secrets, tokens, coordinates or personal data in code, logs or fixtures
- [ ] Database changes are a **new** migration (never edit an old one) and are backwards compatible
- [ ] Every new route declares its authentication and authorization, and validates input with a shared contract
- [ ] Docs / ADR updated if a decision changed
