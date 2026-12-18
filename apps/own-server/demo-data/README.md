# Demo data

`records.json` in this folder holds the sample records the setup can issue for you. The setup always issues the first record in the file: that's the example it checks your server with. When it asks "Add sample records?" and you say yes, it then issues 1 to 5 more, in the file's order. Each one is signed by your own server and checked by your RI, like a record you issue on the page.

Change the file before you answer the setup's questions. To issue records from it later, run `bash setup.sh --demo-data N` with the number of records after the example, 0 to 5: it issues only the ones it hasn't issued before. A plain `bash setup.sh` again uses the number you chose the first time.

## The file

```json
{
  "records": [
    {
      "key": "setup-example",
      "values": {
        "credentialName": "EXAMPLE facility record: River Bend Sawmill",
        "facilityName": "EXAMPLE River Bend Sawmill",
        "activity": "C",
        "street": "12 Example Road",
        "locality": "Sampletown",
        "region": "Victoria",
        "postcode": "3000",
        "country": "AU"
      }
    }
  ]
}
```

- `key`: a name for this record, unique in the file: letters, digits, dot, dash or underscore. The setup remembers which keys it has issued, so a record isn't issued twice. **If you change a record that was already issued, give it a new key**, or it is skipped.
- `values`: the boxes of the form at http://localhost:4200/issue, by their names below. Each record is checked against the form's own rules before anything is issued. If one doesn't pass, the setup stops, names the record and the box, and issues nothing more.

The setup issues at most 6 records from this file: the first one and up to 5 more. Keep at least as many records as you ask for.

## The boxes

| Name | Required | What goes in |
|---|---|---|
| `credentialName` | yes | Name of the record, at most 200 characters |
| `facilityName` | yes | Name of the facility, at most 200 characters |
| `description` | no | One or two sentences, at most 1000 characters |
| `activity` | yes | ISIC Rev. 4 section letter, `A` to `U` (`C` is manufacturing) |
| `street` | yes | Street and number |
| `locality` | yes | Town or city |
| `region` | yes | State or region |
| `postcode` | yes | At most 20 characters |
| `country` | yes | Two-letter country code, for example `AU` |
| `latitude`, `longitude` | no | Numbers, -90 to 90 and -180 to 180. Both or neither |
| `material`, `materialType`, `materialCountry`, `materialShare` | no | The main material: its name, a CPC Ver. 2.1 division code such as `03`, a country code, and its share of the weight in %. Fill in all four or none |
| `materialRecycled` | no | Recycled share in %, 0 to 100 |
| `documentName`, `documentLink` | no | A certificate or report already on the web, and its web address starting with https://. Both or neither |

If the setup says it can't read `records.json` and uses the built-in records, make the file and this folder readable for everyone (`chmod a+r records.json` and `chmod a+rx .`): the setup reads it as another user, inside Docker.

The full lists of codes are in `issuer/src/lists.js`, and the rules in `issuer/src/form.js`.

Records you issue are real records on your own server, with your DID. Keep "EXAMPLE" in their names so nobody takes them for real ones. To take them away again, `bash remove-everything.sh` removes the whole server, records included.
