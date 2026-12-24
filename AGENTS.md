# Repository guidelines

- Prefer simple, modular TypeScript; avoid unnecessary abstractions and comments.
- Keep game rules in `packages/engine`, independent of server and UI.
- Treat all client inputs as untrusted. Never expose private hands or deck order.
- Do not invent unresolved rules; document the chosen variant first.
- Add tests alongside behavior, including illegal actions and invariants.
- Use deterministic fixtures for tests and secure randomness for production.
- Do not introduce external services, secrets, or generated artwork without agreement.
- Run `pnpm check` for source changes; run `pnpm build` for web changes.
