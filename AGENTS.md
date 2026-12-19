# nodics.circa.eWaste

Circa is the customer frontend for Nodics EXP. It consumes the single eWaste domain accelerator and a customer backend module for site composition.

## Boundaries

- Keep reusable waste behavior aligned to `nodics.waste` and the waste accelerator contract.
- Keep reward balances and wallet transactions owned by Loyalty/Wallet APIs.
- Keep coupons, coupon entitlement, and POS claim owned by Commerce/Promotion APIs.
- Render declared certificate-only and combined coupon consideration in cards and
  summaries; a zero points price must not hide a required certificate. Keep all
  eligibility and consumption decisions with the backend owners.
- Keep collection-centre location search/map ownership with `nodics.location`.
- This app may compose those capabilities into a customer journey, but must not become the owner of those backend domains.

## Verification

- Run `npm run verify` for local checks.
- Visually verify the customer site in a browser after customer-facing changes.

Frontend startup is independent of backend health. Keep unavailable/retry UI and
frontend tests in this application. Backend API acceptance must never start or
test this frontend. Container deployment is owned by [docker/README.md](docker/README.md).

Environmental benefit cards render only provider-calculated metrics with valid
assessment status. Show saved carbon/energy/weight ranges and method context; keep
missing metrics null in transport, consolidate absent outcomes, and never convert
prospective input mass into completed diversion or carbon into energy/credits.

## Documentation placement

Keep frontend setup, implementation, renderer, customization and verification
guidance in the root README or the nearest existing source, package, test or
Docker README. Do not create a separate frontend `docs/` tree or standalone
product/workflow guides. Keep AGENTS files focused on agent instructions and
preserve code-level JSDoc and focused tests.

Detailed business journeys, administrator guides, backend configuration and
CMS-importable documentation belong to their backend documentation owners.
Link to that canonical content rather than copying it here. Before retiring or
moving guidance, preserve its technical detail and update all references;
historical test statements are not current acceptance evidence.

## Change and promotion checks

Apply the eight Nodics verification principles to human and AI changes.
Trace owners and consumers first. Change affected code, configuration readers,
fixtures, tests and docs together. Review dependency APIs, clean installation
and production advisories. Use this repository's workflow commands locally.
Install the nTooling pre-push check from a trusted Framework root with
`npm run release:check -- --install-hook --repository=/absolute/path/to/checkout`.
Fix failures at the owner. Never bypass a hook, suppress an audit, loosen a
permission or weaken a test. Check scheduled dependency reports where applicable.
Push development first. Only fast-forward master separately to the exact current
remote development commit after its GitHub push matrix succeeds. Record scope,
checks and gaps. Missing evidence blocks promotion.
