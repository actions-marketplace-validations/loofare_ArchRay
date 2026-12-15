#!/usr/bin/env node
/**
 * Generate the domain-level Agent Skills Discovery v0.2.0 static endpoints:
 *   - site/skill.md
 *   - site/.well-known/agent-skills/index.json (with exact sha256 digest of site/skill.md)
 *
 * Enables `npx skills add https://archray.dev`.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_SKILL = path.join(ROOT, 'skill', 'SKILL.md');
const OUT_SKILL = path.join(ROOT, 'site', 'skill.md');
const OUT_INDEX = path.join(ROOT, 'site', '.well-known', 'agent-skills', 'index.json');
const ORIGIN = 'https://archray.dev';
const DISCOVERY_SCHEMA = 'https://schemas.agentskills.io/discovery/0.2.0/schema.json';
const INSTALLED_CLI_PATH = '.archray/tool/cli/bin/archray.mjs';

function parseFrontmatter(raw) {
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) {
    throw new Error('skill/SKILL.md is missing valid YAML frontmatter');
  }
  const fields = {};
  for (const line of match[1].split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
    fields[key] = val;
  }
  return { fields, body: match[2] };
}

const rawSource = readFileSync(SRC_SKILL, 'utf8');
const { fields, body } = parseFrontmatter(rawSource);

const name = fields.name;
const description = fields.description;
if (name !== 'archray') {
  throw new Error(`Expected skill name "archray", got "${name || ''}"`);
}
if (!description) {
  throw new Error('skill/SKILL.md frontmatter is missing "description"');
}

const setupSection = [
  '## Setup (via `npx skills add https://archray.dev`)',
  '',
  '- **Zero-install Local MCP** (Claude Code, Cursor, Codex, Antigravity, Pi): run `npx -y @archray/mcp`.',
  `- **Offline CLI, 3D/2D viewer & schemas** (\`${INSTALLED_CLI_PATH}\`): install once inside your target repository:`,
  '',
  '```sh',
  'curl -fsSL https://github.com/loofare/ArchRay/releases/latest/download/install.sh | sh -s -- . all',
  '```',
  ''
].join('\n');

const h1Regex = /^(# .+\n+)/;
if (!h1Regex.test(body.trimStart())) {
  throw new Error('skill/SKILL.md body must start with an H1 heading');
}

const resolvedBody = body
  .trimStart()
  .replace(h1Regex, `$1${setupSection}\n`)
  .replaceAll('__ARCHRAY_CLI__', INSTALLED_CLI_PATH)
  .trimEnd();

if (resolvedBody.includes('__ARCHRAY_CLI__')) {
  throw new Error('Unresolved __ARCHRAY_CLI__ placeholder remained in generated site/skill.md');
}

const publicSkill = [
  '---',
  `name: ${name}`,
  `description: ${description}`,
  'license: MIT',
  '---',
  '',
  resolvedBody,
  ''
].join('\n');

const skillBytes = Buffer.from(publicSkill, 'utf8');
const digest = `sha256:${createHash('sha256').update(skillBytes).digest('hex')}`;

mkdirSync(path.dirname(OUT_INDEX), { recursive: true });
writeFileSync(OUT_SKILL, skillBytes);

const indexDoc = {
  $schema: DISCOVERY_SCHEMA,
  skills: [
    {
      name,
      type: 'skill-md',
      description,
      url: `${ORIGIN}/skill.md`,
      digest
    }
  ]
};

writeFileSync(OUT_INDEX, `${JSON.stringify(indexDoc, null, 2)}\n`, 'utf8');
console.log(`gen-agent-skills: wrote site/skill.md (${skillBytes.length} bytes) & site/.well-known/agent-skills/index.json (${digest})`);
