# Development and public releases

Day-to-day development is kept in the maintainer's development repository.
The public repository is https://github.com/VanNamdigital/Haven and contains
reviewed, runnable release snapshots. A public release is intentional; commits
to the development repository do not automatically publish code or private history.

Before each public update:

1. Review the diff, source/dependency licenses, embedded assets, secrets and actual deployment behavior.
2. Run `npm ci`, `npm run build`, `npm run lint`, `npm test`, security/architecture checks and real Drive/CDE smoke against a disposable stack.
3. Refresh `node scripts/collect-third-party-notices.mjs`; inspect the inventory and actual license texts. Preserve corresponding source, upstream notices and any source patches.
4. Commit reviewed development changes. Export with `node scripts/export-public.mjs NEW_EMPTY_DIRECTORY`. The exporter includes application source, build/migration scripts, public guides, synthetic fixtures and legal notices; it excludes private history, internal wiki/research/plans, local deployment configuration, output, dependencies and binaries built locally.
5. Install/build/start that export using the README and run smoke again. Review `PUBLIC_RELEASE.json` and the complete staged file list. This is a technical check, not a claim that every possible secret/copyright issue is automatically recognized.
6. For the first release, initialize a new Git repository in the export and push its `main` to the empty public repository. For later releases, clone public `main` into a fresh directory, apply the reviewed export, review deletions/diff, and commit normally. Never force-push or mirror private branches/history into the public repository.
7. Verify the remote commit, clone/install smoke and CI status. Record the private-to-public revision mapping in the maintainer's private release records. Deploy the same reviewed source and provide users access to its corresponding source via About & licenses.

Do not publish local test administrator credentials or expose the development
seed account over the Internet. Trial users run their own localhost stack.
