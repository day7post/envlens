import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { main } from '../tools/envlens.mjs'
import { parseEnv, fingerprint, inferType, auditEnvSets, buildExample, renderReport } from '../src/core.mjs'

const sets = [
  { name:'ref', text:'# Service\nexport HOST=https://fiction.invalid # endpoint\nX=fictional123\nB=\nZ=true' },
  { name:'stage', text:'HOST=opaque77\nHOST=opaque88\nBAD.KEY=hidden42\nB=" padded "\nZ=TODO\nEXTRA=xxx' }
]
test('quotes, inline comments, export, blank lines and CRLF', () => {
  const result = parseEnv(`# title

 export A = "x # y" # comment
B='a=b'
C= unquoted # comment
D=
E="a\\nb"
`.replaceAll('\n','\r\n'))
  assert.deepEqual(result.entries, ['x # y','a=b','unquoted','','a\nb'].map(
    (value,i) => ({key:'ABCDE'[i],value,line:i+3})))
  assert.deepEqual(result.errors,[])
})
test('duplicates and malformed assignments', () => {
  const parsed = parseEnv('A=1\nA=2\nA=3\na.b=no\nx-y=no\n9B=3\nC="open\nbad')
  assert.deepEqual(parsed.duplicates,['A'])
  assert.deepEqual(parsed.errors.map(e=>e.line),[4,5,6,7,8])
})
test('stable FNV-1a fingerprint', () => {
  assert.equal(fingerprint('hello'),'4f9f2cab')
  assert.notEqual(fingerprint('hello'),fingerprint('Hello'))
})
test('type inference', () => {
  for (const [type,value] of Object.entries({url:'postgres://localhost/db',port:'5432',
    boolean:'FALSE',number:'-12.3',email:'demo@example.invalid',path:'./data',string:'test',empty:''}))
    assert.equal(inferType(value),type)
})
test('audit matches the first set and groups counts', () => {
  const {matrix,summary,issues} = auditEnvSets(sets)
  assert.deepEqual(matrix.X,{ref:'present',stage:'missing'})
  assert.equal(matrix.B.ref,'empty')
  assert.equal(matrix.Z.stage,'placeholder')
  assert.deepEqual(new Set(issues.map(i=>i.code)),new Set([
    'missing-key','extra-key','empty-value','placeholder-value','duplicate-key',
    'invalid-key','type-mismatch','whitespace-value']))
  assert.deepEqual(summary,{totalKeys:5,errors:2,warnings:6,infos:1})
})
test('prototype names and placeholder variants', () => {
  for (const value of ['changeme','TODO','your-token','xxx','example']) {
    const {matrix} = auditEnvSets([{name:'__proto__',text:'constructor='+value}])
    assert.equal(matrix.constructor.__proto__,'placeholder')
  }
})
test('example can explicitly retain reference comments and generic assignments', () => {
  const example = buildExample(sets, { includeComments: true })
  assert.match(example,/# Service\n# endpoint\nHOST=https:\/\/example.invalid/)
  assert.match(example,/EXTRA=changeme/)
  assert.doesNotMatch(example,/fiction|opaque|hidden42|padded|TODO|xxx/)
  assert.equal(parseEnv(example).entries.length,5)
})
test('reports show comparison groups, not value-derived fingerprints', () => {
  const report = renderReport(auditEnvSets(sets),sets)
  assert.ok(report.includes('[group 2]'))
  assert.ok(!report.includes(fingerprint('opaque88')))
  assert.doesNotMatch(report,/fiction|opaque|hidden42|padded|TODO|xxx|# Service/)
})
test('offline page embeds the current core', () => {
  const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8')
  const html = read('index.html')
  assert.ok(html.includes(read('src/core.mjs').replace(/^export /gm,'')))
  assert.doesNotMatch(html,/<(?:script|link|img)\b[^>]*(?:src|href)=/i)
})
test('CLI status codes and output', () => {
  function run(...args) {
    let stdout = '', stderr = ''
    const status = main(args, text => stdout += text, text => stderr += text)
    return { status, stdout, stderr }
  }
  const ref = 'examples/.env.example'
  assert.equal(run('--help').status,0)
  assert.equal(run('audit',ref).status,2)
  assert.match(run('audit',ref).stderr,/Usage/)
  assert.equal(run('audit',ref,ref).status,0)
  assert.equal(run('audit',ref,'examples/.env.staging').status,1)
  assert.match(run('example',ref).stdout,/DATABASE_URL=postgres:\/\/user:password@localhost/)
})

test('default example strips comments that may embed credentials', () => {
  const data = [{name:'ref',text:'# private-token=SENSITIVE-123\nTOKEN=realvalue # backup-secret=HIDDEN'}]
  assert.equal(buildExample(data), 'TOKEN=changeme\n')
  assert.match(buildExample(data, {includeComments:true}), /SENSITIVE-123/)
  assert.match(buildExample(data, {includeComments:true}), /backup-secret=HIDDEN/)
})
test('comparison groups reveal equality within a key without deriving a reversible fingerprint', () => {
  const data = [{name:'a',text:'PORT=8080\nOTHER=8080'},{name:'b',text:'PORT=9090\nOTHER=8080'},{name:'c',text:'PORT=8080'}]
  const report = renderReport(auditEnvSets(data),data)
  assert.match(report, /`PORT` \| present \[group 1\] \| present \[group 2\] \| present \[group 1\]/)
  assert.match(report, /`OTHER` \| present \[group 1\] \| present \[group 1\] \| missing/)
  assert.doesNotMatch(report, /8080|9090/)
})
