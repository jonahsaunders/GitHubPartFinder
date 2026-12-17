import {integer} from './bom.js';
import {names} from './providers.js';

// Keep credentials out of the workflow unless this specific project opts in.
export function workflow({bom='bom.csv',boards=1,extra=0,pages=false,direct=false,sources,ref='v1'}={}) {
  if (!/^[a-zA-Z0-9_.\/-][a-zA-Z0-9_ .\/-]*\.(csv|tsv)$/i.test(bom) ||
    bom.startsWith('/') || bom.split('/').includes('..')) throw Error('Use a repository-relative CSV or TSV path');
  if (sources?.some(id=>!Object.hasOwn(names,id))) throw Error('Unknown supplier');
  if (sources?.includes('lcsc') && !direct) throw Error('Retail LCSC requires --direct and credentials');
  return [
    'name: Part availability',
    'on:',
    '  push:',
    '    branches: [main]',
    '    paths: ["'+bom+'", ".github/workflows/partfinder.yml"]',
    '  workflow_dispatch:',
    '  schedule:',
    '    - cron: "17 7 * * *"',
    'permissions:',
    '  contents: read',
    ...(pages ? ['  pages: write','  id-token: write'] : []),
    'concurrency:',
    '  group: partfinder',
    '  cancel-in-progress: false',
    'jobs:',
    '  check:',
    '    runs-on: ubuntu-latest',
    ...(pages ? ['    environment: github-pages'] : []),
    '    timeout-minutes: 60',
    '    steps:',
    '      - uses: actions/checkout@v7',
    '        with:',
    '          persist-credentials: false',
    '      - uses: actions/cache/restore@v6',
    '        with:',
    '          path: partfinder-report/report.json',
    '          key: partfinder-v1-\x24{{ github.run_id }}-\x24{{ github.run_attempt }}',
    '          restore-keys: partfinder-v1-',
    '      - id: parts',
    '        uses: jonahsaunders/GitHubPartFinder@'+ref,
    '        with:',
    '          bom: "'+bom+'"',
    '          boards: "'+integer(boards,'Boards')+'"',
    '          extra: "'+integer(extra,'Extra',0,100)+'"',
    ...(sources ? ['          sources: "'+sources.join(',')+'"'] : []),
    ...(direct ? ['        env:',...['MOUSER_API_KEY','DIGIKEY_CLIENT_ID','DIGIKEY_CLIENT_SECRET','LCSC_API_KEY','LCSC_API_SECRET']
      .map(name=>'          '+name+': \x24{{ secrets.'+name+' }}')] : []),
    '      - uses: actions/cache/save@v6',
    '        if: always() && steps.parts.outputs.status != \x27\x27',
    '        with:',
    '          path: partfinder-report/report.json',
    '          key: partfinder-v1-\x24{{ github.run_id }}-\x24{{ github.run_attempt }}',
    '      - uses: actions/upload-artifact@v7',
    '        if: always() && steps.parts.outputs.status != \x27\x27',
    '        with:',
    '          name: partfinder',
    '          path: partfinder-report/',
    ...(pages ? [
      '      - uses: actions/upload-pages-artifact@v5',
      '        if: always() && steps.parts.outputs.status != \x27\x27',
      '        with:',
      '          path: partfinder-report/',
      '      - uses: actions/deploy-pages@v5',
      '        if: always() && steps.parts.outputs.status != \x27\x27'
    ] : []),
    '      - name: Require a complete build',
    '        if: steps.parts.outputs.status != \x27ready\x27',
    '        run: exit 1',
    ''
  ].join('\n');
}
