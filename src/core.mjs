function parse(text, comments) {
  const entries = [], errors = [], seen = new Set(), duplicates = new Set()
  text.split(/\r\n?|\n/).forEach((raw, index) => {
    const line = index + 1
    const input = raw.trimStart()
    if (!input) return
    if (input.startsWith('#')) {
      comments?.push({ line, text: input })
      return
    }
    const assignment = /^(?:export\s+)?([A-Za-z_]\w*)\s*=(.*)$/.exec(input)
    if (!assignment) {
      errors.push({ line, message: 'Invalid key or assignment' })
      return
    }
    const [, key, rhs] = assignment
    const trimmed = rhs.trimStart()
    let value, comment
    if (/^["']/.test(trimmed)) {
      const quoted = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')\s*(#.*)?$/.exec(trimmed)
      if (!quoted) {
        errors.push({ line, message: 'Invalid quoted value' })
        return
      }
      value = quoted[2] ?? quoted[1].replace(/\\([nrt"\\])/g,
        (_, char) => ({ n: '\n', r: '\r', t: '\t' })[char] ?? char)
      comment = quoted[3]
    } else {
      const hash = rhs.indexOf('#')
      value = (hash < 0 ? rhs : rhs.slice(0, hash)).trim()
      if (hash >= 0) comment = rhs.slice(hash)
    }
    if (comment) comments?.push({ line, text: comment })
    if (seen.has(key)) duplicates.add(key)
    seen.add(key)
    entries.push({ key, value, line })
  })
  return { entries, duplicates: [...duplicates], errors }
}

export function parseEnv(text) {
  return parse(text)
}

export function fingerprint(value) {
  let hash = 0x811c9dc5
  for (const byte of new TextEncoder().encode(value)) {
    hash = Math.imul(hash ^ byte, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function inferType(value) {
  if (!value) return 'empty'
  if (/^[a-z][\w+.-]*:\/\/\S+$/i.test(value)) return 'url'
  if (/^(true|false|yes|no|on|off)$/i.test(value)) return 'boolean'
  if (/^\d+$/.test(value) && +value >= 1 && +value <= 65535) return 'port'
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return 'number'
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) return 'email'
  if (/^(?:[a-z]:|\.{1,2}|~)?[\\/]/i.test(value)) return 'path'
  return 'string'
}

function status(value) {
  if (value === undefined) return 'missing'
  if (!value) return 'empty'
  return /^(?:change[-_ ]?me|todo|your[-_].*|x{3,}|example)$/i.test(value.trim())
    ? 'placeholder' : 'present'
}

function values(parsed) {
  return new Map(parsed.entries.map(({ key, value }) => [key, value]))
}

function union(maps) {
  return [...new Set(maps.flatMap(map => [...map.keys()]))]
}

export function auditEnvSets(sets) {
  const issues = []
  const maps = sets.map(({ name, text }) => {
    const parsed = parseEnv(text)
    for (const { line, message } of parsed.errors) {
      issues.push({ severity: 'error', code: 'invalid-key', key: '', set: name,
        message: message + ' on line ' + line })
    }
    for (const key of parsed.duplicates) {
      issues.push({ severity: 'warn', code: 'duplicate-key', key, set: name,
        message: 'Repeated key. Last assignment wins.' })
    }
    return values(parsed)
  })
  const keys = union(maps)
  const matrix = Object.fromEntries(keys.map(key => {
    let type
    const row = sets.map(({ name }, i) => {
      const value = maps[i].get(key)
      const state = status(value)
      function issue(severity, code, message) {
        issues.push({ severity, code, key, set: name, message })
      }
      if (i && maps[0].has(key) && state === 'missing')
        issue('error', 'missing-key', 'Required by the reference.')
      if (i && !maps[0].has(key) && state !== 'missing')
        issue('info', 'extra-key', 'Absent from the reference.')
      if (state === 'empty') issue('warn', 'empty-value', 'No value assigned.')
      if (state === 'placeholder') issue('warn', 'placeholder-value', 'Looks like a placeholder.')
      if (value !== undefined && value !== value.trim())
        issue('warn', 'whitespace-value', 'Leading or trailing whitespace.')
      if (state === 'present') {
        const current = inferType(value)
        type ??= current
        if (current !== type) issue('warn', 'type-mismatch', 'Inferred types differ.')
      }
      return [name, state]
    })
    return [key, Object.fromEntries(row)]
  }))
  const count = severity => issues.filter(issue => issue.severity === severity).length
  return { keys, matrix, issues, summary: { totalKeys: keys.length,
    errors: count('error'), warnings: count('warn'), infos: count('info') } }
}

export function buildExample(sets, { includeComments = false } = {}) {
  const comments = []
  const parsed = sets.map(({ text }, i) => parse(text, i || !includeComments ? null : comments))
  const maps = parsed.map(values)
  const lines = []
  const samples = { url: 'https://example.invalid', port: '8080', boolean: 'false',
    number: '0', email: 'user@example.invalid', path: '/path/to/file',
    string: 'changeme', empty: '' }
  const positions = new Map()
  for (const { key, line } of parsed[0]?.entries ?? []) {
    if (!positions.has(key)) positions.set(key, line)
  }
  let index = 0
  function addComments(until) {
    while (index < comments.length && comments[index].line <= until) {
      lines.push(comments[index++].text)
    }
  }
  for (const key of union(maps)) {
    addComments(positions.get(key) ?? Infinity)
    const candidates = maps.map(map => map.get(key))
    const value = candidates.find(v => status(v) === 'present')
    const type = inferType(value)
    const sample = /^(postgres(ql)?):\/\//i.test(value ?? '') || /^DATABASE_URL$/i.test(key)
      ? 'postgres://user:password@localhost:5432/dbname'
      : value === undefined && candidates.some(Boolean) ? 'changeme' : samples[type]
    lines.push(key + '=' + sample)
  }
  addComments(Infinity)
  return lines.length ? lines.join('\n') + '\n' : ''
}

export function renderReport(audit, sets) {
  const maps = sets.map(({ text }) => values(parseEnv(text)))
  const { totalKeys, errors, warnings, infos } = audit.summary
  const row = cells => '| ' + cells.join(' | ') + ' |'
  const names = sets.map(({ name }) => name.replace(/[\r\n]/g, ' ').replace(/[^\w .-]/g,
    char => '&#' + char.charCodeAt(0) + ';'))
  const lines = ['# EnvLens audit', '',
    totalKeys + ' keys · ' + errors + ' errors · ' + warnings + ' warnings · ' + infos + ' infos', '',
    row(['Key', ...names]), row(['---', ...names.map(() => '---')])]
  for (const key of audit.keys) {
    const groups = new Map()
    lines.push(row(['`' + key + '`', ...sets.map(({ name }, i) => {
      const value = maps[i].get(key)
      if (value && !groups.has(value)) groups.set(value, groups.size + 1)
      return audit.matrix[key][name] + (value ? ' [group ' + groups.get(value) + ']' : '')
    })]))
  }
  if (audit.issues.length) {
    lines.push('', '## Issues', '')
    for (const issue of audit.issues) {
      lines.push('- ' + issue.severity + ' · ' + issue.code + ' · ' +
        names[sets.findIndex(set => set.name === issue.set)] + ' · ' +
        (issue.key ? '`' + issue.key + '` · ' : '') + issue.message)
    }
  }
  return lines.join('\n') + '\n'
}
