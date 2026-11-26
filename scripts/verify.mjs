import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import JSON5 from 'json5';
import {
  CATEGORIES,
  toArray,
  getCategoryPrefix,
  canonicalRuleSig,
  isChainedGroup,
  canonicalChainedGroupEntries,
} from './lib.mjs';

function checkKeyRefs(group, label) {
  const rules = toArray(group.rules);
  const validKeys = new Set();
  rules.forEach((r) => {
    if (r && typeof r === 'object' && r.key != null) {
      assert(!validKeys.has(r.key), `${label}: duplicate explicit rule key ${r.key}`);
      validKeys.add(r.key);
    }
  });

  const verifyRefField = (val, fieldName, ownerLabel) => {
    for (const ref of toArray(val)) {
      assert(
        validKeys.has(ref),
        `${ownerLabel}.${fieldName} references missing rule key ${ref}`
      );
    }
  };

  if (group.actionMaximumKey != null) verifyRefField(group.actionMaximumKey, 'actionMaximumKey', label);
  if (group.actionCdKey != null) verifyRefField(group.actionCdKey, 'actionCdKey', label);

  rules.forEach((r, idx) => {
    if (!r || typeof r !== 'object') return;
    if (r.preKeys != null) verifyRefField(r.preKeys, 'preKeys', `${label} rule[${idx}]`);
    if (r.actionMaximumKey != null) verifyRefField(r.actionMaximumKey, 'actionMaximumKey', `${label} rule[${idx}]`);
    if (r.actionCdKey != null) verifyRefField(r.actionCdKey, 'actionCdKey', `${label} rule[${idx}]`);
  });
}

async function main() {
  const distDir = path.resolve(process.cwd(), 'dist');
  const gkdPath = path.join(distDir, 'gkd.json5');
  const verPath = path.join(distDir, 'gkd.version.json5');

  const gkdText = await fs.readFile(gkdPath, 'utf8');
  const verText = await fs.readFile(verPath, 'utf8');

  // Must parse cleanly with both strict JSON and JSON5
  const subJson = JSON.parse(gkdText);
  const sub = JSON5.parse(gkdText);
  const ver = JSON5.parse(verText);
  assert.equal(subJson.id, sub.id);
  assert.equal(ver.id, sub.id, 'version.json5 id mismatch');
  assert.equal(ver.version, sub.version, 'version.json5 version mismatch');
  assert(Number.isInteger(sub.version) && sub.version >= 1, 'version must be integer >= 1');

  // 1. Categories
  assert(Array.isArray(sub.categories), 'categories must be array');
  assert.equal(sub.categories.length, CATEGORIES.length, 'categories count mismatch');
  const catKeys = new Set();
  const catNames = new Set();
  for (const c of sub.categories) {
    assert(!catKeys.has(c.key), `duplicate category key ${c.key}`);
    assert(!catNames.has(c.name), `duplicate category name ${c.name}`);
    assert.equal(c.enable, true, `category "${c.name}" must be enabled by default`);
    catKeys.add(c.key);
    catNames.add(c.name);
  }

  // 2. GlobalGroups
  assert(Array.isArray(sub.globalGroups), 'globalGroups must be array');
  const ggKeys = new Set();
  const ggNames = new Set();
  const ggStandaloneSigsByCat = new Map();
  let totalGlobalRules = 0;

  for (const gg of sub.globalGroups) {
    assert(!ggKeys.has(gg.key), `duplicate globalGroup key ${gg.key}`);
    assert(!ggNames.has(gg.name), `duplicate globalGroup name ${gg.name}`);
    assert.notEqual(gg.enable, false, `globalGroup "${gg.name}" must not be disabled`);
    ggKeys.add(gg.key);
    ggNames.add(gg.name);

    const catPrefix = getCategoryPrefix(gg.name);
    assert(catPrefix, `globalGroup "${gg.name}" missing valid category prefix`);

    const rules = toArray(gg.rules);
    assert(rules.length > 0, `globalGroup "${gg.name}" has 0 rules`);
    totalGlobalRules += rules.length;

    const ggAppIds = new Set();
    for (const a of gg.apps || []) {
      assert(a && a.id, `globalGroup "${gg.name}" has app entry without id`);
      assert(!ggAppIds.has(a.id), `globalGroup "${gg.name}" has duplicate app id ${a.id}`);
      ggAppIds.add(a.id);
    }

    checkKeyRefs(gg, `globalGroup(${gg.name})`);

    if (!isChainedGroup(gg)) {
      if (!ggStandaloneSigsByCat.has(catPrefix)) {
        ggStandaloneSigsByCat.set(catPrefix, new Set());
      }
      const sigSet = ggStandaloneSigsByCat.get(catPrefix);
      for (const r of rules) {
        const sig = canonicalRuleSig(r, gg, null);
        assert(!sigSet.has(sig), `duplicate standalone rule in globalGroup "${gg.name}"`);
        sigSet.add(sig);
      }
    }
  }

  // 3. Apps & App Groups
  assert(Array.isArray(sub.apps) && sub.apps.length > 0, 'apps must be non-empty array');
  const appIds = new Set();
  let totalGroups = 0;
  let totalAppRules = 0;

  for (const app of sub.apps) {
    assert(app.id, 'app missing id');
    assert(!appIds.has(app.id), `duplicate app id ${app.id}`);
    appIds.add(app.id);

    const groups = toArray(app.groups);
    assert(groups.length > 0, `app ${app.id} has 0 groups`);

    const gKeys = new Set();
    const gNames = new Set();
    const allGroupKeys = new Set(groups.map((g) => g.key));
    const standaloneSigs = new Set();
    const chainedEntrySets = [];

    for (const g of groups) {
      assert(!gKeys.has(g.key), `${app.id}: duplicate group key ${g.key}`);
      assert(!gNames.has(g.name), `${app.id}: duplicate group name "${g.name}"`);
      assert.notEqual(g.enable, false, `${app.id} group "${g.name}" must not be disabled`);
      gKeys.add(g.key);
      gNames.add(g.name);

      const catPrefix = getCategoryPrefix(g.name);
      assert(catPrefix, `${app.id} group "${g.name}" missing valid category prefix`);

      const rules = toArray(g.rules);
      assert(rules.length > 0, `${app.id} group "${g.name}" has 0 rules`);
      totalGroups++;
      totalAppRules += rules.length;

      checkKeyRefs(g, `${app.id}/${g.name}`);

      if (isChainedGroup(g)) {
        if (g.scopeKeys != null) {
          for (const sk of toArray(g.scopeKeys)) {
            assert(allGroupKeys.has(sk), `${app.id} group "${g.name}".scopeKeys references missing group key ${sk}`);
          }
        }
        const entrySet = new Set(canonicalChainedGroupEntries(g, app.id));
        const hasDupOrSubset = chainedEntrySets.some((existing) =>
          [...entrySet].every((e) => existing.has(e))
        );
        assert(!hasDupOrSubset, `${app.id} group "${g.name}" is duplicate/subset chained group`);
        chainedEntrySets.push(entrySet);
      } else {
        for (const r of rules) {
          const sig = canonicalRuleSig(r, g, app.id);
          assert(
            !standaloneSigs.has(sig),
            `${app.id} group "${g.name}" contains duplicate standalone rule`
          );
          standaloneSigs.add(sig);
        }
      }
    }
  }

  const sizeMb = (Buffer.byteLength(gkdText, 'utf8') / (1024 * 1024)).toFixed(2);
  console.log(
    `VERIFY OK: version=${sub.version}, categories=${sub.categories.length}, globalGroups=${sub.globalGroups.length} (${totalGlobalRules} rules), apps=${sub.apps.length}, groups=${totalGroups}, rules=${totalAppRules}, size=${sizeMb} MB`
  );
}

main().catch((err) => {
  console.error('VERIFY FAILED:', err);
  process.exit(1);
});
