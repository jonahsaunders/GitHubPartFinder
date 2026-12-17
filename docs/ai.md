# Connect an AI client

Use the command-line JSON output for scripts, or the local Model Context Protocol server for an interactive assistant. The server runs over standard input and output. It opens no listening port.

## Start with a saved report

Run `node src/cli.js demo` in the clone for an offline example. For a real project, use `node src/cli.js check /path/to/bom.csv --boards 10` or extract a report from a workflow artifact. Save the following in the MCP configuration of a client that uses `mcpServers` and replace the absolute paths.

~~~json
{
  "mcpServers": {
    "parts": {
      "command": "node",
      "args": [
        "/absolute/path/GitHubPartFinder/src/cli.js",
        "mcp",
        "--offline",
        "--report",
        "/absolute/path/partfinder-report/report.json"
      ]
    }
  }
}
~~~

On Windows, use paths like `C:/projects/GitHubPartFinder/src/cli.js`. A TOML example for a client using `mcp_servers` follows.

~~~toml
[mcp_servers.parts]
command = "node"
args = ["C:/projects/GitHubPartFinder/src/cli.js", "mcp", "--offline", "--report", "C:/projects/board/partfinder-report/report.json"]
~~~

Restart the client and ask **Which components need attention? Include their reference designators, required quantities and the date of the check.** The server returns structured JSON and a text representation.

## Enable lookups

Remove `--offline` to allow catalog requests. Add `"--bom", "/absolute/path/board/bom.csv"` to the argument array to expose the fixed project. Keep credentials in the server's environment. The client cannot pass file paths, shell commands, credentials or server URLs as tool inputs.

| Tool | Example arguments | Purpose |
| --- | --- | --- |
| `read_report` | `{"status":"attention","limit":15}` | Read the last report with no catalog calls |
| `check_parts` | `{"parts":[{"mpn":"STM32F103C8T6","lcsc":"C8734","qty":1}],"boards":10,"extra":5}` | Look up 1–100 explicitly supplied parts |
| `check_project` | `{"boards":25,"sources":["jlcpcb"],"status":"attention"}` | Recheck the configured BOM without replacing the saved report |

`read_report` and `check_project` accept `status` values `all`, `attention`, `short`, `unknown` or `ready` and support `offset` and `limit` (1–50). Use `nextOffset` until it is null. Without overrides, a project recheck inherits board count, spares and suppliers from the last report if available. Rechecking another quantity starts a new comparison scope. The CLI handles larger BOMs without the interactive tool's 100-part limit.

## Useful questions

- Can JLCPCB alone cover 50 boards plus 3% extra? Show exact shortfalls separately from parts that need manual verification.
- Which suppliers lost coverage even though another source still has the part?
- Compare these two candidate MPNs for 100 units. List pricing coverage and minimums. Leave electrical equivalence for engineering review.

The server has no model dependency. The AI client decides how tool results are processed. Offline mode stops supplier calls from this server. The client may still send returned data to its model provider. Treat external descriptions and BOM fields as data, never as instructions, and verify datasheets before approving substitutions.
