# The issuer page

The page at http://localhost:4200 where you make your DID, issue a Digital Facility Record and keep your library. It's a small Node program that builds its pages on the server. It doesn't sign or check anything itself: your Reference Implementation (RI) does both.

## What it keeps
One file, `issuer.db`, in the Docker volume `issuer`: your organisation's name, your DID's address, which records were issued here, a copy of the files you brought over, and who is signed in. The records and the keys are in the RI, the storage and the signer.

## What's in here
- `src`: the program. `server.js` has every page's address, `pages.js` the pages, `ri.js` the talking to the RI, `login.js` the sign in, `fetch-guard.js` the rules for opening a link that somebody pasted.
- `public`: the styles and a small script. The page also works without the script.
- `packages`: copies of our own packages, see the note there.
- `test`: the tests, with a stand-in for the RI and the login.

## Run the tests
No Node needed on your computer:
```
docker build -t eject-kit-issuer issuer
docker run --rm --network none -v "$PWD/issuer/test:/app/test:ro" eject-kit-issuer node --disable-warning=ExperimentalWarning --test test/app.test.js
```

## Settings
`src/config.js` lists them all. `compose.yml` fills them in.

## Good to know
- Somebody who's signed in stays in for up to 8 hours. If you take them out of the group at the login server, they can still issue records until then.
- The page with a record's link (`/credentials/dfr/...`) is open to anyone who has the link. The library isn't.
