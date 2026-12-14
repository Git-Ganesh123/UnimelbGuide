# Security

UniMelb Campus Sim is a static website: it has no server, no logins, no database and no secrets. Everything it runs lives in this repository.

## Reporting a problem

If you find a security problem (for example, a way to run unwanted code in visitors' browsers, or a weakness in the GitHub workflows), please **don't open a public issue**. Use **Report a vulnerability** on the [Security tab](https://github.com/Git-Ganesh123/UnimelbGuide/security) instead, and the maintainer will reply there.

## How the project stays safe

- Every pull request is reviewed by the maintainer before merging.
- Automatic checks block code that loads scripts from other websites or uses `eval`, and block offensive language.
- Workflows from forks run with read-only access and no secrets.
- Changes to workflows, tools and the page shell need the maintainer's review (see `.github/CODEOWNERS`).
