## Summary

Describe the change and why it is needed.

## Change type

- [ ] Bug fix
- [ ] Feature
- [ ] Security
- [ ] Documentation
- [ ] CI / tooling
- [ ] Refactor

## Verification

- [ ] `python -m pip check`
- [ ] `python -m ruff check backend/ frontend_legacy/ tests/`
- [ ] `python -m pytest -q`
- [ ] `cd frontend && npm ci && npm test && npm run build`
- [ ] Documentation and example configuration updated where needed

## Security and deployment review

- [ ] No secrets or private user data added
- [ ] Authentication, ownership, and protected-file boundaries preserved
- [ ] Production execution remains fail-closed unless an isolated worker is available
- [ ] Known limitations and migration steps documented

## Notes

List relevant issue links, screenshots, test output, and known limitations.
