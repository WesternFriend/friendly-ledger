# Vale rules

Prose checks for docs and UI text, run by `hk` on commit (see `hk.pkl`).

- `styles/FriendlyLedger/`: the project's rules. Each file starts with a comment saying why the rule exists.
- `styles/config/vocabularies/FriendlyLedger/accept.txt`: words Vale should accept.
- Errors fail the commit; warnings are shown only.
- To allow one exception, wrap the text in `<!-- vale FriendlyLedger.RuleName = NO -->` and `<!-- vale FriendlyLedger.RuleName = YES -->`.

When `docs/glossary.md` changes, update `Glossary.yml` in the same commit.
