# Reference

## Commands

~~~sh
partfinder check board.csv --boards 20 --extra 3 --gate incomplete --out reports/board
partfinder check board.csv --sources jlcpcb --previous old/report.json --json
partfinder lookup NE555DR --qty 250 --sources digikey,mouser --json
partfinder lookup --lcsc C8734 --qty 20
partfinder init --bom boards/controller.csv --boards 5 --extra 2
partfinder mcp --offline --report reports/board/report.json
~~~

Use `node /path/to/GitHubPartFinder/src/cli.js` in place of `partfinder` without npm linking. The generator also accepts `--pages`, `--direct` and `--sources`. The first publishes the entire report on GitHub Pages. The second wires repository secrets into the Action. A direct source requires credentials. Missing secrets for DigiKey or Mouser leave the public indexes enabled by default. Partial credentials produce lookup errors. The `lcsc` source is only selectable when configured.

## Inputs

The Action accepts `bom` (default `bom.csv`), `boards` (1), `extra` (0 through 100), `sources` (comma-separated IDs), `out` (default `partfinder-report`) and `gate` (default `never`). Use a dedicated output directory per BOM and keep it out of source control.

The BOM needs a header and an `MPN` or `LCSC Part #` field. Use a UTF-8 CSV, semicolon-separated file or TSV. Recognized headings include `Manufacturer Part Number`, `LCSC`, `JLCPCB Part #`, `Qty`, `Quantity`, `Reference` and `Designator`. Keep one manufacturer number per row. Use complete model suffixes. If both identifiers are present, the JLCPCB listing must match both. Conflicting mappings are rejected.

- Quantities are **per board**. A blank quantity uses the number of references or one when no references are present. Specify a quantity for ranges such as `R1-R12`.
- Rows with zero quantity or a populated DNP flag (`yes`, `1`, `x`, `true`, `dnp` or `dnf`) are skipped. A missing part number on an active row is an error.
- Rows are grouped by exact case-insensitive identifier. An exact C-code can first resolve to an MPN. Search results with different suffixes are excluded. The matcher does not validate a schematic, manufacturer identity or footprint.
- Public searches request up to 30 candidates per query. In-stock indexes can omit unavailable products entirely. The checker reports those misses as unknown.
- No fixed CLI line limit. Each supplier has a serial request queue, with separate queues for independent sources. Requests time out after 12 seconds and transient failures may retry twice. Check account quotas before scheduling large jobs. Adjust the workflow timeout or split large designs.

## Supplier credentials

Use environment variables locally or repository **Settings → Secrets and variables → Actions**. When writing your own workflow, set `env` on just the trusted action step.

~~~yaml
- uses: jonahsaunders/GitHubPartFinder@v1
  with:
    bom: hardware/bom.csv
    sources: jlcpcb,digikey,mouser,lcsc
  env:
    DIGIKEY_CLIENT_ID: ${{ secrets.DIGIKEY_CLIENT_ID }}
    DIGIKEY_CLIENT_SECRET: ${{ secrets.DIGIKEY_CLIENT_SECRET }}
    MOUSER_API_KEY: ${{ secrets.MOUSER_API_KEY }}
    LCSC_API_KEY: ${{ secrets.LCSC_API_KEY }}
    LCSC_API_SECRET: ${{ secrets.LCSC_API_SECRET }}
~~~

- [DigiKey Product Information v4](https://developer.digikey.com/products/product-information-v4/productsearch) uses two-legged OAuth, the US site and USD standard pricing. Each package must cover the demand independently.
- [Mouser Search](https://www.mouser.com/en/api-search/) uses the Search API key. Only USD tiers contribute to the subtotal.
- [LCSC](https://www.lcsc.com/agent) uses signed production requests. Check account access and registered IP requirements. A runner with stable egress may be necessary.
- [JLCSearch](https://github.com/tscircuit/jlcsearch) supplies the assembly catalog without credentials. LCSC retail may have a different quantity for the same C-code.

Configured direct sources do not silently switch back to public indexes after errors. Omit any unneeded source IDs and their secrets. A C-code alone requires a selected source that can resolve it before MPN-based queries can run.

## Privacy and publishing

Identifiers are sent to the selected providers. The reference designators and entire CSV remain in the runner until you publish or upload the report. Even an error-free public index can lag. Verify important orders directly. Check the terms for your supplier accounts before redistributing prices or storing history. Keep private BOMs and negotiated prices out of public repositories, caches, artifacts, job summaries and Pages. Use the local CLI for sensitive builds. Use a reviewed full commit hash in place of `@v1` for reproducible integrations. Avoid credentials on pull requests from untrusted contributors.

## Results

| Output | Contents |
| --- | --- |
| `report.json` | Versioned snapshot with `checkedAt`, `boards`, `extra`, `sources`, `summary`, `lines`, `changes`, `supplierChanges` and `history` |
| `report.md` | GitHub-friendly summary, supplier changes and stock table |
| `index.html` | Standalone dashboard with filters, detail rows, search and links |
| `parts.csv` | Spreadsheet-ready quantities, chosen sources and known stock |
| `badge.svg`, `parts/*.svg` | Whole-build and per-identifier badges |

The JSON records the selected offer per supplier for each line, its source, match, listed stock, applicable pricing, order quantity and any reason the result is unknown. A `stockDelta` compares two known counts of the same SKU. History holds 90 aggregate snapshots, and the chart displays up to 30. A changed supplier list, board quantity, spare percentage, schema version or demo mode starts a new history. Keep a prior report at `<out>/report.json` for automatic comparisons.

GitHub outputs include `status`, `ready`, `short`, `unknown`, `errors`, `changes`, `supplier_changes`, `lines`, `priced`, `subtotal` and `boards`. Use `steps.parts.outputs.supplier_changes` for downstream notifications. The supplied templates upload their reports before enforcing a complete build.

| Gate | Exit behavior |
| --- | --- |
| `never` | Write results without failing for shortages or unknowns |
| `short` | Exit 1 on confirmed shortages |
| `incomplete` | Exit 1 on shortages or 2 on unresolved lines without shortages |

An input failure or full provider outage exits 2 regardless of the gate. Partial source failures can coexist with a ready line if another exact listing covers it. The CLI uses 0 for success. A job summary may truncate unusually large tables. The JSON file retains all lines.
