# Where "you can run this yourself" isn't fully true yet

Both the server part and the issuer page add to this list. It says what is missing, not what is planned.

## Things you still need from somebody else
- **Our packages aren't on npm.** The issuer page brings copies along in `issuer/packages`. Until they're published, you can't install or update them the normal way.
- **Our packages were made for one login system, Zitadel.** This kit uses Keycloak, like the UN does. The copies in `issuer/packages` can use both, but that change isn't in the public code yet.
- **The UN doesn't publish its Reference Implementation or playground ready-made** as far as we could find. The kit builds both from the UN's source code, which takes time and memory the first time.
- **The internet has to be there for the first start.** Afterwards the RI keeps a copy of the UN's pages with the rules: on 17 December issuing and checking still worked with the internet cut off. Not tried right after a restart.

## Your DID and the outside world
- **A DID on `localhost` only means something on your own computer.** Nobody else can open it, so nobody else can check your records. Real use needs your own web address with https.
- **Your browser warns you about https://did.localhost:8443.** Only the parts of this kit trust that certificate. We don't change anything in your computer's own list.
- **An old record from Pyx still needs Pyx.** Its DID page and its status list have to stay online, otherwise the old record can't be checked.
- **Your old Pyx DID doesn't come along by itself.** It can only stay in use if Pyx puts your own new public key first on the page at the old address, or forwards that address to you. We tested both on practice servers on 15 December 2026, not live, and the steps for members aren't built. In this kit you make a new DID.
- **A DID on your own web address from the start** is the cleanest way. We haven't tested it.

## The two packed packages
- **`issuer/packages/` holds two packed toolkit packages that `main` can't rebuild yet.** They come from a change to `packages/ri-client` and `packages/dfr-issuer` that isn't merged here yet. See `issuer/packages/README.md`.

## A Mac with an Apple chip
- **The signer only exists for the other kind of chip (amd64).** Docker translates it, which costs speed and memory. It worked on a MacBook Air with Apple silicon (8 GB) in our tests; we haven't measured how much slower the signer is there.
- **Safari** may not open the login at `keycloak.localhost`. Not tested. Chrome and Firefox do open such addresses.

## Only for your own computer, not for a server that others can reach
- Every address is tied to 127.0.0.1, so only your own computer can open it. Don't change that: there is no https on these pages.
- `FETCH_ALLOW_PRIVATE_URLS` is on, so the kit can read its own storage. On a server that others can reach, anybody could use it to look around inside your network. Never switch it on there.
- Somebody you take out of the group `/owners` can still issue records for up to 8 hours: the issuer page only looks at the group when they sign in.
- Keycloak runs in its mode for trying things out (`start-dev`).
- There is no automatic backup. Your records, your DID's keys and your logins are in Docker's storage on this computer, and `MY-PASSWORDS.txt` is needed to open them.

## Left out on purpose
- **The identity resolver.** It makes a QR code or barcode lead to a record. A facility record doesn't need it, a product passport does.
- **The UN's documentation site and its measuring tools.** Nothing in the kit needs them.

## The community test aid
- **`extras/community-test.yml` is only an aid for the Pyx community test copy.** It lets this kit check records from that test copy while the Pyx team keeps a link open. It is off unless you copy it to `compose.override.yml`, and it does nothing for records from the real Pyx.

## The playground
- It checks the signature and the form of a record, but not whether the record was withdrawn. The Reference Implementation does check that.
