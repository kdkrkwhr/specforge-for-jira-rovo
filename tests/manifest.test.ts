import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';

const REPO = resolve(__dirname, '../..');

function runValidator(root?: string) {
  const args = [join(REPO, 'tools/validate-manifest.mjs'), ...(root ? ['--root', root] : [])];
  return spawnSync(process.execPath, args, { encoding: 'utf8' });
}

describe('manifest.yml', () => {
  it('passes the offline validator', () => {
    const result = runValidator();
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /manifest\.yml is valid/);
  });

  it('declares the panel, the Rovo agent, the skill and the three actions', () => {
    const manifest = spawnSync(process.execPath, ['-e', `
      const yaml = require('${join(REPO, 'node_modules/js-yaml')}');
      const fs = require('fs');
      const m = yaml.load(fs.readFileSync('${join(REPO, 'manifest.yml')}', 'utf8'));
      const out = {
        panel: (m.modules['jira:issuePanel'] || []).map((p) => p.key),
        actions: (m.modules.action || []).map((a) => a.key),
        agent: (m.modules['rovo:agent'] || []).map((a) => ({ key: a.key, actions: a.actions, skills: a.skills })),
        skills: (m.modules['rovo:skill'] || []).map((s) => s.key),
        scopes: m.permissions.scopes,
        runtime: m.app.runtime.name,
        rovoTag: m.app.rovo.tag,
      };
      process.stdout.write(JSON.stringify(out));
    `], { encoding: 'utf8' });
    assert.equal(manifest.status, 0, manifest.stderr);
    const parsed = JSON.parse(manifest.stdout) as {
      panel: string[];
      actions: string[];
      agent: { key: string; actions: string[]; skills: string[] }[];
      skills: string[];
      scopes: string[];
      runtime: string;
      rovoTag: string;
    };
    assert.deepEqual(parsed.panel, ['specforge-issue-panel']);
    assert.deepEqual(parsed.actions, ['specforge-analyze-issue', 'specforge-apply-spec', 'specforge-scan-project']);
    assert.equal(parsed.agent[0]?.key, 'specforge-agent');
    assert.deepEqual(parsed.agent[0]?.skills, ['specforge-verification']);
    assert.deepEqual(parsed.skills, ['specforge-verification']);
    assert.ok(parsed.scopes.includes('read:jira-work'));
    assert.ok(parsed.scopes.includes('write:jira-work'));
    assert.match(parsed.runtime, /^nodejs\d+\.x$/);
    assert.ok(parsed.rovoTag.length <= 8);
  });
});

describe('validator catches broken manifests', () => {
  function withTempManifest(yaml: string, extra: (dir: string) => void = () => {}) {
    const dir = mkdtempSync(join(tmpdir(), 'specforge-manifest-'));
    writeFileSync(join(dir, 'manifest.yml'), yaml);
    extra(dir);
    return dir;
  }

  it('rejects a handler that is not exported', () => {
    const dir = withTempManifest(
      [
        'modules:',
        '  function:',
        '    - key: panel-resolver',
        '      handler: index.missingExport',
        'app:',
        '  id: ari:cloud:ecosystem::app/1234abcd-1234-abcd-1234-abcd1234abcd',
        '  runtime:',
        '    name: nodejs22.x',
        'permissions:',
        '  scopes:',
        '    - read:jira-work',
      ].join('\n'),
      (root) => {
        mkdirSync(join(root, 'src'), { recursive: true });
        writeFileSync(join(root, 'src/index.ts'), 'export const somethingElse = 1;\n');
      },
    );
    try {
      const result = runValidator(dir);
      assert.notEqual(result.status, 0);
      assert.match(result.stdout, /is not exported/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects a skill whose frontmatter name does not match its directory', () => {
    const dir = withTempManifest(
      [
        'modules:',
        '  rovo:skill:',
        '    - key: specforge-verification',
        '      source:',
        '        dir: skills/specforge-verification',
        'app:',
        '  id: ari:cloud:ecosystem::app/1234abcd-1234-abcd-1234-abcd1234abcd',
        '  runtime:',
        '    name: nodejs22.x',
        '  rovo:',
        '    tag: spec4j',
        '    description: test',
        '    keywords:',
        '      - a',
        'permissions:',
        '  scopes:',
        '    - read:jira-work',
      ].join('\n'),
      (root) => {
        mkdirSync(join(root, 'skills/specforge-verification'), { recursive: true });
        writeFileSync(
          join(root, 'skills/specforge-verification/SKILL.md'),
          ['---', 'name: another-name', 'description: '.padEnd(80, 'x'), '---', 'body'].join('\n'),
        );
      },
    );
    try {
      const result = runValidator(dir);
      assert.notEqual(result.status, 0);
      assert.match(result.stdout, /must match directory/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('warns about the placeholder app id', () => {
    const dir = mkdtempSync(join(tmpdir(), 'specforge-placeholder-'));
    try {
      const manifest = readFileSync(join(REPO, 'manifest.yml'), 'utf8').replace(
        /id: ari:cloud:ecosystem::app\/[0-9a-f-]+/,
        'id: ari:cloud:ecosystem::app/00000000-0000-0000-0000-000000000000',
      );
      writeFileSync(join(dir, 'manifest.yml'), manifest);
      for (const name of ['src', 'resources', 'skills']) symlinkSync(join(REPO, name), join(dir, name));
      const result = runValidator(dir);
      assert.match(result.stdout, /placeholder/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
