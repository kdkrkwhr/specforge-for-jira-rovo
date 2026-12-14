#!/usr/bin/env node
/**
 * Offline manifest validation.
 *
 * `forge lint` checks the manifest against the Atlassian backend and therefore
 * needs `forge login`. This script runs the same class of checks locally and in
 * CI: manifest shape, module keys, handler exports, resources, Rovo metadata and
 * the SKILL.md frontmatter rules that Forge enforces at deploy time.
 *
 * Usage: node tools/validate-manifest.mjs [--json]
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

// Forge resolves function handlers relative to the app's source directory.
const SOURCE_DIRECTORY = 'src';

const RUNTIMES = ['nodejs22.x', 'nodejs24.x', 'nodejs26.x'];
const ACTION_VERBS = ['GET', 'CREATE', 'UPDATE', 'DELETE', 'TRIGGER'];
const INPUT_TYPES = ['string', 'integer', 'number', 'boolean'];
const KNOWN_SCOPES = [
  'read:jira-work',
  'write:jira-work',
  'read:jira-user',
  'read:confluence-content.all',
  'read:confluence-content.summary',
  'write:confluence-content',
  'read:confluence-space.summary',
  'read:jira-expressions:jira',
  'storage:app',
];
const KEY_RE = /^[a-zA-Z0-9_-]+$/;
const ARI_RE = /^ari:cloud:ecosystem::app\/[0-9a-fA-F-]{8,}$/;
const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const MODULE_ARRAY_TYPES = [
  'jira:issuePanel',
  'jira:issueAction',
  'jira:globalPage',
  'jira:projectPage',
  'jira:dashboardGadget',
  'function',
  'action',
  'rovo:agent',
  'rovo:skill',
  'rovo:mcp',
  'webtrigger',
  'trigger',
  'scheduledTrigger',
  'consumer',
];

function resolveFile(baseDir, relative) {
  const candidates = [relative, `${relative}.ts`, `${relative}.tsx`, `${relative}.js`, `${relative}.jsx`];
  for (const candidate of candidates) {
    const absolute = resolve(baseDir, candidate);
    if (existsSync(absolute) && statSync(absolute).isFile()) return absolute;
  }
  return null;
}

function exportsName(source, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    new RegExp(`export\\s+(?:async\\s+)?function\\s+${escaped}\\b`),
    new RegExp(`export\\s+(?:const|let|var)\\s+${escaped}\\b`),
    new RegExp(`export\\s*\\{[^}]*\\b${escaped}\\b[^}]*\\}`),
    new RegExp(`export\\s+default\\s+${escaped}\\b`),
  ];
  return patterns.some((pattern) => pattern.test(source));
}

function readFrontmatter(text) {
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!match) return null;
  try {
    return yaml.load(match[1]) ?? {};
  } catch {
    return null;
  }
}

export function validateManifest(options = {}) {
  const root = options.root ?? resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const errors = [];
  const warnings = [];
  const manifestPath = join(root, 'manifest.yml');

  if (!existsSync(manifestPath)) {
    return { errors: [`manifest.yml not found in ${root}`], warnings };
  }

  let manifest;
  try {
    manifest = yaml.load(readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    return { errors: [`manifest.yml is not valid YAML: ${error.message}`], warnings };
  }
  if (!manifest || typeof manifest !== 'object') {
    return { errors: ['manifest.yml is empty.'], warnings };
  }

  // app
  const app = manifest.app ?? {};
  if (!app.id) errors.push('app.id is missing.');
  else if (!ARI_RE.test(String(app.id))) errors.push(`app.id is not an ARI: ${app.id}`);
  else if (/^ari:cloud:ecosystem::app\/0{8}-0{4}-0{4}-0{4}-0{12}$/.test(String(app.id))) {
    warnings.push('app.id is still the placeholder; run `forge register` before `forge deploy`.');
  }
  const runtimeName = app.runtime?.name;
  if (!runtimeName) errors.push('app.runtime.name is missing.');
  else if (!RUNTIMES.includes(runtimeName)) errors.push(`app.runtime.name "${runtimeName}" is not one of ${RUNTIMES.join(', ')}.`);

  // permissions
  const scopes = manifest.permissions?.scopes;
  if (!Array.isArray(scopes) || scopes.length === 0) {
    errors.push('permissions.scopes must be a non-empty list.');
  } else {
    for (const scope of scopes) {
      if (!KNOWN_SCOPES.includes(scope)) warnings.push(`scope "${scope}" is not in the validator's known list; confirm it exists.`);
    }
    if (scopes.includes('write:jira-work') && !scopes.includes('read:jira-work')) {
      errors.push('write:jira-work requires read:jira-work.');
    }
  }

  // modules and key uniqueness
  const modules = manifest.modules ?? {};
  const moduleTypes = Object.keys(modules);
  if (moduleTypes.length === 0) errors.push('modules must not be empty.');

  const seenKeys = new Map();
  for (const type of moduleTypes) {
    const entries = modules[type];
    const expectedArray = MODULE_ARRAY_TYPES.includes(type) || Array.isArray(entries);
    if (!expectedArray) {
      errors.push(`modules.${type} should be a list.`);
      continue;
    }
    if (!Array.isArray(entries)) {
      errors.push(`modules.${type} should always be declared as an array of modules.`);
      continue;
    }
    for (const entry of entries) {
      const key = entry?.key;
      if (!key) {
        errors.push(`A ${type} module has no key.`);
        continue;
      }
      if (!KEY_RE.test(key)) errors.push(`Module key "${key}" must match ${KEY_RE}.`);
      if (seenKeys.has(key)) errors.push(`Module key "${key}" is used by both ${seenKeys.get(key)} and ${type}.`);
      else seenKeys.set(key, type);
    }
  }

  // functions
  const functions = new Map();
  for (const fn of modules.function ?? []) {
    if (!fn.key || !fn.handler) {
      errors.push('Every function needs key and handler.');
      continue;
    }
    functions.set(fn.key, fn.handler);
    const [modulePath, exportName] = String(fn.handler).split('.');
    if (!modulePath || !exportName) {
      errors.push(`Function "${fn.key}" handler "${fn.handler}" must look like index.someExport (relative to src/).`);
      continue;
    }
    const file = resolveFile(join(root, SOURCE_DIRECTORY), modulePath);
    if (!file) {
      errors.push(`Function "${fn.key}" handler file not found: ${SOURCE_DIRECTORY}/${modulePath}.(ts|tsx|js|jsx)`);
      continue;
    }
    const source = readFileSync(file, 'utf8');
    if (!exportsName(source, exportName)) {
      errors.push(`Function "${fn.key}" handler "${exportName}" is not exported from ${SOURCE_DIRECTORY}/${modulePath}.`);
    }
  }

  // resources
  const resources = new Map();
  for (const resource of manifest.resources ?? []) {
    if (!resource.key || !resource.path) {
      errors.push('Every resource needs key and path.');
      continue;
    }
    resources.set(resource.key, resource.path);
    if (!existsSync(resolve(root, resource.path))) {
      errors.push(`Resource "${resource.key}" path does not exist: ${resource.path}`);
    }
  }

  // jira:issuePanel
  for (const panel of modules['jira:issuePanel'] ?? []) {
    if (!panel.title) errors.push(`Issue panel "${panel.key}" needs a title.`);
    if (!panel.icon) warnings.push(`Issue panel "${panel.key}" has no icon; Atlassian shows a generic one.`);
    if (panel.render === 'native' || panel.resource) {
      if (!panel.resource) errors.push(`Issue panel "${panel.key}" needs a resource.`);
      else if (!resources.has(panel.resource)) errors.push(`Issue panel "${panel.key}" resource "${panel.resource}" is not declared.`);
      if (panel.render !== 'native') warnings.push(`Issue panel "${panel.key}" uses UI Kit components; render: native is expected.`);
    }
    const resolverFunction = panel.resolver?.function;
    if (resolverFunction && !functions.has(resolverFunction)) {
      errors.push(`Issue panel "${panel.key}" resolver function "${resolverFunction}" is not declared.`);
    }
    if (panel.resource) {
      const resourcePath = resources.get(panel.resource);
      const file = resourcePath ? resolveFile(root, resourcePath) : null;
      if (file && !/ForgeReconciler\.render\(/.test(readFileSync(file, 'utf8'))) {
        errors.push(`Issue panel resource ${resourcePath} does not call ForgeReconciler.render(...).`);
      }
    }
  }

  // actions
  for (const action of modules.action ?? []) {
    if (!action.key) continue;
    const prefix = `Action "${action.key}"`;
    if (!action.name) errors.push(`${prefix} needs a name.`);
    if (!ACTION_VERBS.includes(action.actionVerb)) errors.push(`${prefix} actionVerb must be one of ${ACTION_VERBS.join(', ')}.`);
    if (!action.description || String(action.description).trim().length < 20) {
      errors.push(`${prefix} needs a description the agent can choose it by.`);
    }
    if (!action.function && !action.endpoint) errors.push(`${prefix} needs a function or endpoint.`);
    if (action.function && !functions.has(action.function)) errors.push(`${prefix} references unknown function "${action.function}".`);
    if (!action.inputs || typeof action.inputs !== 'object') {
      errors.push(`${prefix} needs an inputs map (it may be empty, but must be declared).`);
    } else {
      for (const [inputName, input] of Object.entries(action.inputs)) {
        if (!input?.title || !input?.description) errors.push(`${prefix} input "${inputName}" needs title and description.`);
        if (!INPUT_TYPES.includes(input?.type)) errors.push(`${prefix} input "${inputName}" type must be one of ${INPUT_TYPES.join(', ')}.`);
        if (typeof input?.required !== 'boolean') errors.push(`${prefix} input "${inputName}" must declare required: true|false.`);
      }
    }
  }

  // rovo:agent
  const actionKeys = new Set((modules.action ?? []).map((action) => action.key));
  const skillKeys = new Set((modules['rovo:skill'] ?? []).map((skill) => skill.key));
  for (const agent of modules['rovo:agent'] ?? []) {
    const prefix = `Agent "${agent.key}"`;
    if (!agent.name) errors.push(`${prefix} needs a name.`);
    else if (String(agent.name).length > 30) errors.push(`${prefix} name must be 30 characters or fewer.`);
    if (!agent.prompt) errors.push(`${prefix} needs a prompt.`);
    const prompt = String(agent.prompt ?? '');
    const resourceRef = /^resource:([^;]+);(.+)$/.exec(prompt);
    if (resourceRef) {
      const [, resourceKey, relative] = resourceRef;
      const base = resources.get(resourceKey);
      if (!base) errors.push(`${prefix} prompt resource "${resourceKey}" is not declared.`);
      else if (!existsSync(resolve(root, base, relative))) errors.push(`${prefix} prompt file not found: ${base}/${relative}`);
    }
    for (const actionKey of agent.actions ?? []) {
      if (!actionKeys.has(actionKey)) errors.push(`${prefix} references unknown action "${actionKey}".`);
    }
    for (const skillKey of agent.skills ?? []) {
      if (!skillKeys.has(skillKey)) errors.push(`${prefix} references unknown skill "${skillKey}".`);
    }
    if ((agent.actions ?? []).length === 0 && (agent.skills ?? []).length === 0) {
      warnings.push(`${prefix} has no actions or skills; it cannot do anything.`);
    }
    const iconRef = /^resource:([^;]+);(.+)$/.exec(String(agent.icon ?? ''));
    if (agent.icon && iconRef) {
      const base = resources.get(iconRef[1]);
      if (base && !existsSync(resolve(root, base, iconRef[2]))) errors.push(`${prefix} icon not found: ${base}/${iconRef[2]}`);
    }
  }

  // rovo:skill
  for (const skill of modules['rovo:skill'] ?? []) {
    const prefix = `Skill "${skill.key}"`;
    const dir = skill.source?.dir;
    if (!dir) {
      errors.push(`${prefix} needs source.dir.`);
      continue;
    }
    const skillDir = resolve(root, dir);
    const skillFile = join(skillDir, 'SKILL.md');
    if (!existsSync(skillFile)) {
      errors.push(`${prefix} is missing ${dir}/SKILL.md.`);
      continue;
    }
    const text = readFileSync(skillFile, 'utf8');
    const frontmatter = readFrontmatter(text);
    if (!frontmatter) {
      errors.push(`${prefix} SKILL.md has no YAML frontmatter.`);
      continue;
    }
    const dirName = dir.split('/').filter(Boolean).pop();
    if (frontmatter.name !== dirName) errors.push(`${prefix} frontmatter name "${frontmatter.name}" must match directory "${dirName}".`);
    if (typeof frontmatter.name !== 'string' || !SKILL_NAME_RE.test(frontmatter.name)) {
      errors.push(`${prefix} name must be lowercase words separated by single hyphens.`);
    }
    if (typeof frontmatter.name === 'string' && frontmatter.name.length > 55) errors.push(`${prefix} name must be 55 characters or fewer.`);
    const description = frontmatter.description;
    if (typeof description !== 'string' || description.length < 50) errors.push(`${prefix} description must be at least 50 characters.`);
    else if (description.length > 1024) errors.push(`${prefix} description must be 1024 characters or fewer.`);
    const body = text.replace(/^---\n[\s\S]*?\n---\n?/, '');
    if (body.split('\n').length > 500) warnings.push(`${prefix} SKILL.md body is longer than 500 lines.`);
    const tools = skill.dependencies?.tools ?? [];
    for (const tool of tools) {
      if (!actionKeys.has(tool)) errors.push(`${prefix} depends on unknown action "${tool}".`);
    }
    const allowed = String(frontmatter['allowed-tools'] ?? '')
      .split(/\s+/)
      .filter(Boolean);
    for (const tool of tools) {
      if (!allowed.includes(tool)) errors.push(`${prefix} allowed-tools must include dependency "${tool}".`);
    }
  }

  // app.rovo
  const rovo = app.rovo;
  const needsRovo = (modules['rovo:skill'] ?? []).length > 0 || (modules['rovo:mcp'] ?? []).length > 0;
  if (needsRovo && !rovo) {
    errors.push('app.rovo metadata is required when rovo:skill or rovo:mcp is declared.');
  }
  if (rovo) {
    if (!rovo.tag || String(rovo.tag).length > 8) errors.push('app.rovo.tag is required and must be 8 characters or fewer.');
    if (!rovo.description || String(rovo.description).length > 100) errors.push('app.rovo.description is required and must be 100 characters or fewer.');
    if (!Array.isArray(rovo.keywords) || rovo.keywords.length === 0) errors.push('app.rovo.keywords must list at least one keyword.');
    else {
      const total = rovo.keywords.join('').length;
      if (total > 50) errors.push(`app.rovo.keywords combined length is ${total}; the limit is 50.`);
    }
  }

  return { errors, warnings, manifest };
}

function main() {
  const result = validateManifest();
  const json = process.argv.includes('--json');
  if (json) {
    console.log(JSON.stringify({ errors: result.errors, warnings: result.warnings }, null, 2));
  } else {
    for (const warning of result.warnings) console.log(`warning  ${warning}`);
    for (const error of result.errors) console.log(`error    ${error}`);
    if (result.errors.length === 0) console.log(`\nmanifest.yml is valid (${result.warnings.length} warning(s)).`);
  }
  process.exit(result.errors.length === 0 ? 0 : 1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
