#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { basename } from 'node:path'
import { auditEnvSets, buildExample, renderReport } from '../src/core.mjs'

const usage = `Usage:
  node tools/envlens.mjs audit file1 file2 [...]
  node tools/envlens.mjs example [--include-comments] file1 [...]
  node tools/envlens.mjs --help`
export function main([command, ...files], out = text => process.stdout.write(text), err = console.error) {
  if (command === '--help' && !files.length) {
    out(usage + '\n')
    return 0
  }
  const includeComments = command === 'example' && files[0] === '--include-comments'
  if (includeComments) files.shift()
  if (files.some(file => file.startsWith('-')) ||
      !(command === 'audit' && files.length >= 2 || command === 'example' && files.length)) {
    err(usage)
    return 2
  }
  try {
    const names = new Set()
    const sets = files.map(file => {
      const base = basename(file)
      let name = base, index = 2
      while (names.has(name)) name = base + ' ' + index++
      names.add(name)
      return { name, text: readFileSync(file, 'utf8') }
    })
    if (command === 'example') out(buildExample(sets, { includeComments }))
    else {
      const audit = auditEnvSets(sets)
      out(renderReport(audit, sets))
      if (audit.summary.errors) return 1
    }
    return 0
  } catch (error) {
    err('Cannot process input files (' + (error.code ?? 'unknown error') + ').')
    return 2
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2))
}
