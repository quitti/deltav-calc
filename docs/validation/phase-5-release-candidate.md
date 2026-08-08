# Phase 5 release-candidate validation

Date: 2026-08-08

Status: Local release candidate complete; remote deployment not run

## Packaging and local Worker

- `wrangler.jsonc` serves `dist/` as static assets and uses Cloudflare's SPA fallback.
- `_headers` gives content-hashed JavaScript, CSS, and ephemeris binary assets a one-year immutable cache lifetime. HTML and manifests revalidate.
- The global response policy includes a restrictive same-origin Content Security Policy, clickjacking protection, MIME sniffing protection, a strict referrer policy, and a restricted Permissions Policy.
- The release verifier checks the 25 MiB per-file ceiling, a 20,000-file ceiling, application bundle budgets, content-hashed Vite assets, the pinned ephemeris filename/size/SHA-256, cache rules, security headers, and SPA configuration.
- The verified build contains 8 emitted files. Its largest file is the 12,584,088-byte ephemeris asset, SHA-256 `08c49dc10bab022af2a22f8651d2d5dba292f3cd4deb79f2b8fd468cb7c76e94`.
- Wrangler 4.120.0 dry-run packaging completed and read 10 static assets. No runtime bindings are required.
- Local Wrangler responses returned 200 for `/`, the ephemeris asset, the manifest, and a navigation to `/calculation/example`. The last path served the SPA fallback.
- Local response checks confirmed `application/octet-stream` for the binary, one-year immutable caching for the binary, revalidation for HTML/manifests, and the configured Content Security Policy.

## Browser and usability outcomes

| Check | Outcome | Evidence or reason |
| --- | --- | --- |
| Current Chromium/Blink | Pass | 23 Playwright flows pass against the local Wrangler origin. |
| Firefox/Gecko | Not tested | Explicit project decision; no compatible run is inferred. |
| Safari/WebKit | Not tested | Explicit project decision; no compatible run is inferred. |
| Keyboard-only route selection | Pass in Chromium | Browser flow selects both endpoints and updates URL state by keyboard. |
| 320 px width | Pass in Chromium | Essential controls remain usable in the narrow-viewport flow. |
| 200% text scaling | Pass in Chromium | Dedicated responsive flow passes. |
| Reduced motion | Pass in Chromium | Calculation and visualization complete with reduced motion enabled. |
| High contrast / forced colors | Pass in Chromium automation | Calculation, named controls, and the textual orbit equivalent remain available with forced colors active. A human Windows High Contrast visual review is deferred. |
| Slow network | Pass in Chromium automation | A delayed ephemeris response exposes loading progress and still produces the stable result. |
| Corrupted URL state | Pass in Chromium | Invalid shared values are normalized or reported without breaking the page. |
| Visual baselines | Pass in Chromium | The Phase 4 dark result and orbit screenshots were reviewed. |

## Verification commands

The release checkpoint passed:

```text
npm test -- --run
npm run data:verify
npm run typecheck
npm run build
npm run release:verify
npm run worker:dry-run
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:8787'
npm run test:browser -- --project=chromium
```

The browser suite contains 23 Chromium flows. Unit/reference test counts and final build sizes are recorded from the checkpoint command output in git history and the specification Resume State.

## Release status and remaining risks

- Remote deployment was not authorized and was not run. There is no public URL and no remote smoke-test result.
- Firefox/Gecko and Safari/WebKit remain not tested.
- A human Windows High Contrast visual review is deferred; the automated forced-colors behavior passes.
- This is an educational estimator with the scientific limitations listed in `README.md`, not mission-planning software.
- The next release action is to authorize a Cloudflare preview deployment, then repeat status, header, SPA-fallback, stable-reference, and browser smoke checks against the actual URL.
