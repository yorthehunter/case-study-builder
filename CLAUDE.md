# Case Study Builder

A web-based builder for product design case studies. No AI inside the product, but AI-ready.

The handoff is imported below. It says where the work stands, what is next and how the project's owner likes to work. Then read the documents it points to before changing anything.

@docs/handoff.md

## Rules

- Commit only when the owner asks. Never push without asking.
- Ask before installing a package or add-on.
- On a new feature or design change, ask before assuming. A milestone starts when the owner says so.
- Sample data is synthetic. No employer or private content in the repo.
- Never test in the owner's own case studies. Use a throwaway one and delete it afterwards.
- A milestone is done when `pnpm test` and `pnpm typecheck` pass, it has been checked in a browser, and you have said what was not checked.
- Keep the records current: the decision log, the editor plan, the README, and "Where it stands" and "What is next" in the handoff.
