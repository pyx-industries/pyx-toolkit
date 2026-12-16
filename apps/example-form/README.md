# example-form

A small app around [`@pyx-industries/credential-form`](../../packages/credential-form). Pick one of the five UNTP credential types, fill it in with a live preview, and have it issued.

**What it issues are tests, not real credentials.** It starts [`@pyx-industries/ri-mock`](../../packages/ri-mock) and issues on that, with a made-up DID on `example.com`. A yellow bar on every page says so, and so does a notice on every credential's display page.

## Run it

You need Node 22 or newer. From a new copy of this repo:

```bash
git clone https://github.com/pyx-industries/pyx-toolkit
cd pyx-toolkit
npm install
npm run build
cd apps/example-form
npm run dev
```

Open http://127.0.0.1:5200. Ctrl+C stops it. The mock keeps everything in memory, so what you issued is gone after that.

## What's where

| File | What it does |
|---|---|
| `web/main.tsx` | The page: the form, the preview, and what happens when you press Issue |
| `web/Viewer.tsx` | Fills a display template in, in a frame where no script can run |
| `src/app.ts` | The server: checks the credential again, has it signed through `@pyx-industries/ri-client`, and hosts the display templates |
| `src/types.ts` | Adds a few short made-up lists to the five types, for products, activities and steps. Units are typed, so you can see both ways. |
| `src/server.ts` | Reads the settings and starts everything |

## Settings

None are needed. To change the port or the issuer's name, copy `.env.example` to `.env` and edit it.

`TEMPLATE_NOTICE` changes the words of the notice on the display pages. On a real Reference Implementation there's none unless you set it.

To use a mock that's already running, set `RI_BASE_URL` to its address.

## A real Reference Implementation

Set `RI_AUTH_MODE=bearer`, `RI_BASE_URL`, `ISSUER_DID` and the `RI_OIDC_*` settings. They go to `@pyx-industries/ri-client` the same way [example-issuer](../example-issuer) does it. Set `APP_PUBLIC_URL` too: it goes into every credential as the address of its display template, and other people's viewers have to be able to reach it.

After issuing, the page says the credential was signed but doesn't check the signature. `verifyCredential` in `@pyx-industries/ri-client` does that.

The tests use the mock, which signs anything. A real one can refuse a credential, so `test/real-ri.test.ts` issues, opens and verifies all five types on one, with only the required fields and with every field. It's skipped unless you give it an RI on your own machine. The top of the file says how. What it issues stays on that RI.

## What's not in it

- Sign-in. Anyone who can open the page can issue, so don't put it on the internet as it is.
- A list of what you issued.

## Dependencies

- `vite` and `@vitejs/plugin-react`: serve the page.
- `handlebars`: fills in the display templates.
- `fastify`, `react`, `react-dom` and `tsx`: the server, the page, and running TypeScript without a build.

## License

Apache-2.0
