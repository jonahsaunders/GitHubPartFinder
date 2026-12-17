# GitHubPartFinder

[![Tests](https://github.com/jonahsaunders/GitHubPartFinder/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/jonahsaunders/GitHubPartFinder/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-126752)](LICENSE)
[![Node](https://img.shields.io/badge/node-22%2B-2a4650)](https://nodejs.org)

**Can I build ten boards today?** Add a BOM to a hardware repository. GitHubPartFinder checks the quantity needed for each part, shows which supplier can cover it, and flags what changed since the last run.

[Daily workflow](examples/partfinder.yml) · [Pages dashboard](examples/pages.yml) · [AI / MCP setup](docs/ai.md) · [Example BOM](examples/bom.csv) · [CLI & supplier settings](docs/reference.md)

![Example dashboard with six ready lines, one shortage and one unknown. The inventory is synthetic.](examples/dashboard.png)

## Add it to a project

1. Put a CSV at `bom.csv` in your electronics repository. Use the [example](examples/bom.csv) or export from your CAD tool.
2. Copy [partfinder.yml](examples/partfinder.yml) to `.github/workflows/partfinder.yml` **in that repository**. Adjust `boards`, `extra`, the BOM path and the `main` branch name as needed.
3. Commit both files. Open **Actions → Part availability** and select the latest run. The summary lists the parts. Download and unzip the `partfinder` artifact, then open `index.html` for the searchable dashboard.

The template checks daily at 07:17 UTC, on relevant pushes and on manual runs. It tests ten boards with 5% spares, keeps a rolling history of up to 90 checks in the report, and fails the build if any line is short or unresolved. Use your workflow notification preferences to receive failures. GitHub may evict cached history. The first run establishes a baseline.

~~~csv
Reference,MPN,LCSC Part #,Qty
U1,STM32F103C8T6,C8734,1
"R1,R2",0603WAF1002T5E,C25804,2
~~~

For ten boards with 5% spares, this requires 11 microcontrollers and 21 resistors. Quantities round up per part after identical rows are combined.

### Already have a workflow?

Add this after checkout. The JavaScript Action runs on Node 24 and has no package installation step.

~~~yaml
- uses: jonahsaunders/GitHubPartFinder@v1
  id: parts
  with:
    bom: hardware/bom.csv
    boards: "10"
    extra: "5"
    gate: incomplete
~~~

Use `sources: jlcpcb` for an assembly-only check. The default allows a different supplier on each line, so a green mixed-source report can still require hand assembly. See the [pull request example](examples/pull-request.yml) for an unprivileged check.

## Put the result in your README

For a simple pass/fail badge, replace `OWNER` and `REPO` in the following Markdown.

~~~md
[![Part availability](https://github.com/OWNER/REPO/actions/workflows/partfinder.yml/badge.svg)](https://github.com/OWNER/REPO/actions/workflows/partfinder.yml)
~~~

For a **ready count, per-part badges and public dashboard**, use [pages.yml](examples/pages.yml) **instead** at the same workflow path. Choose **Settings → Pages → Source → GitHub Actions**. This template deploys the entire report as your Pages site, including part numbers, supplier responses summarized per listing, reference designators and estimated prices. Use it only for information you can publish. If your project already has a site, copy `partfinder-report/` to a subdirectory of your existing Pages build before its upload step.

~~~md
[![Parts ready](https://OWNER.github.io/REPO/badge.svg)](https://OWNER.github.io/REPO/)
~~~

Each line in `report.json` includes its own `badge` path relative to the dashboard. These are static snapshots refreshed by your workflow. A failed workflow badge can also indicate a technical error. Open the summary for details.

## Check locally

Install [Node.js 22 or newer](https://nodejs.org/). No runtime packages, account or hosted server are required for the public indexes.

~~~sh
git clone https://github.com/jonahsaunders/GitHubPartFinder.git
cd GitHubPartFinder
node src/cli.js demo
node src/cli.js lookup STM32F103C8T6 --qty 10
node src/cli.js check examples/bom.csv --boards 10 --extra 5
~~~

`demo` uses synthetic data offline. `lookup` and `check` send the requested identifiers to the selected suppliers or indexes. Output defaults to `partfinder-report/`. Pass `--out` to keep separate projects in separate directories. To make the command available from your other repositories, run `npm link` in this clone, then `partfinder init --bom hardware/bom.csv --boards 10` in a hardware project. The generator refuses to replace an existing workflow.

## What the results mean

| Result | Meaning |
| --- | --- |
| Ready | At least one exact listing covers the line after known minimums and multiples. |
| Short | Every selected source returned matching stock figures below the requirement. |
| Unknown | No source covers the line and a listing is missing, stale, mismatched or unavailable. |

Stock never gets added across packaging variants, suppliers or assembly pools. Missing price does not imply zero stock. The subtotal uses the cheapest priced, sufficient listing for each covered line. Public prices can be indicative single-unit estimates. Check package, manufacturer, price breaks, attrition and assembly eligibility before ordering.

| Source | Default | Direct access |
| --- | --- | --- |
| JLCPCB assembly | [JLCSearch](https://github.com/tscircuit/jlcsearch) catalog using LCSC C-codes or MPNs | Use the assembly catalog separately from retail |
| DigiKey | [tscircuit index](https://github.com/tscircuit/digikeysearch.tscircuit.com) | Product Information v4 with client credentials |
| Mouser | [tscircuit index](https://github.com/tscircuit/mousersearch.tscircuit.com) | Mouser Search API key |
| LCSC retail | Off | LCSC agent API key and secret |

Public indexes are independent services. They can be cached, partial or rate limited. A check timestamp says when the lookup ran. It cannot guarantee when a warehouse count last changed. [Configure direct access and read the data-handling notes](docs/reference.md).

## Connect an AI assistant

The [MCP server](docs/ai.md) lets a compatible client read a saved report, check an explicit list of parts or recheck a fixed project BOM. For a private design, start with `node src/cli.js mcp --offline --report /absolute/path/to/report.json`. The tools never place orders or write changes to your design. No AI provider or model key is bundled.

## Contributing

Run `node --test` for the offline suite. CI also checks an example BOM against the public indexes on pushes to main and manual dispatches. Contributions with anonymized provider fixtures and regression tests are welcome. Please avoid posting API keys or proprietary BOMs in issues.

[MIT License](LICENSE) · Independent project. Supplier names identify the services queried.
