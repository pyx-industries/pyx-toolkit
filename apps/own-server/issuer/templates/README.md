# Render templates from other servers

A record names the template it's shown with (`renderMethod`), by its address and its digest. The record page looks for that template here first, by digest, so a record still shows when the server that published the template can't be reached. If it isn't here, the page fetches it from the address in the record. A template whose digest doesn't match is never used.

- `pyx-dfr-v2-community.html`: the first version of Pyx's DFR template v2 (pyx-toolkit PR #9). Records issued on the Pyx community until the toolkit's newer v2 name this one.

The templates of this app itself (`/.well-known/render-templates/dfr-v1.html` and `dfr-v2.html`, from `@pyx-industries/dfr-issuer`) are found the same way and don't need a copy here. To add another, put the `.html` file in this folder and run `bash start.sh`.
