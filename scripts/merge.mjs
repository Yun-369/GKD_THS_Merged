import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import JSON5 from 'json5';
import {
  SUBSCRIPTION_ID,
  CATEGORIES,
  toArray,
  getCategoryPrefix,
  ensureCategoryPrefix,
  canonicalRuleSig,
  isChainedGroup,
  canonicalChainedGroupEntries,
} from './lib.mjs';

const LIST_TS_URL = 'https://raw.githubusercontent.com/Adpro-Team/GKD_THS_List/main/list.ts';

const FALLBACK_LIST = [
  {
    name: 'Mrlc的GKD订阅',
    author: 'Mrlc',
    id: 2,
    subUrls: [{ name: 'cloudflare源（国内）', importUrl: 'https://gkd-mrlc.pages.dev/gkd.json5' }],
    repo: 'mrlctate/gkd-mrlc',
    branch: 'main',
    active: true,
  },
  {
    name: '甘霖的GKD订阅',
    author: 'ganlinte',
    id: 233,
    subUrls: [
      {
        name: 'Github源',
        importUrl: 'https://raw.githubusercontent.com/ganlinte/GKD-subscription/main/dist/ganlin_gkd.json5',
      },
      {
        name: 'npmmirror源（国内）',
        importUrl: 'https://registry.npmmirror.com/@ganlinte/gkd-subscription/latest/files',
      },
    ],
    repo: 'ganlinte/GKD-subscription',
    branch: 'main',
    active: true,
  },
  {
    name: '梦念逍遥の订阅',
    author: '梦念逍遥',
    id: 1,
    subUrls: [
      {
        name: 'npmmirror源（国内）',
        defaultUpdateUrl: true,
        importUrl: 'https://registry.npmmirror.com/gkd-subscription/latest/files',
      },
    ],
    repo: 'MengNianxiaoyao/gkd-subscription',
    branch: 'main',
    active: true,
  },
  {
    name: '奥怪的GKD订阅',
    author: 'aoguai',
    id: 86,
    subUrls: [
      {
        name: 'Github源',
        importUrl: 'https://raw.githubusercontent.com/aoguai/subscription/custom/dist/aoguai_gkd.json5',
      },
      {
        name: 'npmmirror源（国内）',
        importUrl: 'https://registry.npmmirror.com/@aoguai/subscription/latest/files/dist/aoguai_gkd.json5',
      },
      {
        name: 'gitmirror源（国内）',
        importUrl: 'https://raw.gitmirror.com/aoguai/subscription/custom/dist/aoguai_gkd.json5',
      },
      {
        name: 'jsDelivr源',
        importUrl: 'https://cdn.jsdelivr.net/gh/aoguai/subscription@custom/dist/aoguai_gkd.json5',
      },
    ],
    repo: 'aoguai/subscription',
    branch: 'custom',
    active: true,
  },
  {
    name: 'AIsouler的GKD订阅',
    author: 'AIsouler',
    id: 666,
    subUrls: [
      {
        name: 'npmmirror源（国内）',
        importUrl: 'https://registry.npmmirror.com/@aisouler/gkd_subscription/latest/files/dist/AIsouler_gkd.json5',
      },
      {
        name: 'GitHub源',
        importUrl: 'https://raw.githubusercontent.com/AIsouler/GKD_subscription/main/dist/AIsouler_gkd.json5',
      },
    ],
    repo: 'AIsouler/GKD_subscription',
    branch: 'main',
    active: false,
  },
  {
    name: '九千院的GKD订阅',
    author: 'jiuqianyuan',
    id: 717,
    subUrls: [
      {
        name: 'gitmirror源（国内）',
        importUrl: 'https://raw.gitmirror.com/jiuqianyuan/GKD_subscription/main/dist/gkd.json5',
      },
    ],
    repo: 'jiuqianyuan/GKD_subscription',
    branch: 'main',
    active: false,
  },
  {
    name: 'AdproのGKD订阅',
    author: 'Adpro',
    id: 825,
    subUrls: [
      {
        name: 'gitmirror源（国内）',
        importUrl: 'https://raw.gitmirror.com/Adpro-Team/GKD_subscription/main/dist/Adpro_gkd.json5',
      },
      {
        name: 'npmmirror源（国内）',
        importUrl: 'https://registry.npmmirror.com/@adpro/gkd_subscription/latest/files/dist/Adpro_gkd.json5',
      },
    ],
    repo: 'Adpro-Team/GKD_subscription',
    branch: 'main',
    active: false,
  },
];

const SHORT_AUTHOR = {
  Adpro: 'Adpro',
  AIsouler: 'AIsouler',
  aoguai: '奥怪',
  ganlinte: '甘霖',
  梦念逍遥: '梦念逍遥',
  jiuqianyuan: '九千院',
  Mrlc: 'Mrlc',
};

// Preferred priority order within active=true and active=false tiers
const PREFERRED_ORDER = ['Mrlc', 'ganlinte', '梦念逍遥', 'aoguai', 'AIsouler', 'jiuqianyuan', 'Adpro'];

async function fetchText(url) {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(25000),
      headers: { 'User-Agent': 'GKD-THS-Merged/1.0' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } catch (err) {
    // Fallback to curl.exe / curl when Node fetch fails (e.g. system proxy on Windows)
    const curlBin = process.platform === 'win32' ? 'curl.exe' : 'curl';
    return execFileSync(curlBin, ['-fsSL', '--max-time', '30', url], {
      maxBuffer: 64 * 1024 * 1024,
    }).toString('utf8');
  }
}

async function discoverSources() {
  try {
    const ts = await fetchText(LIST_TS_URL);
    const cleaned = ts
      .replace(/^\s*import\s+.*?;?\s*$/gm, '')
      .replace(/const\s+List\s*:\s*Root\s*=\s*/, '')
      .replace(/export\s+default\s+List\s*;?\s*$/, '')
      .trim()
      .replace(/;\s*$/, '');
    const parsed = JSON5.parse(cleaned);
    if (Array.isArray(parsed) && parsed.length > 0) {
      console.log(`Discovered ${parsed.length} sources from Adpro-Team/GKD_THS_List/list.ts`);
      return parsed;
    }
  } catch (e) {
    console.warn(`Warning: failed to fetch list.ts (${e.message}), using fallback list.`);
  }
  return FALLBACK_LIST;
}

function buildCandidateUrls(entry) {
  const rawUrls = [];
  const otherUrls = [];

  for (const s of entry.subUrls || []) {
    if (!s?.importUrl) continue;
    if (s.importUrl.includes('raw.githubusercontent.com')) {
      rawUrls.push(s.importUrl);
    } else {
      otherUrls.push(s.importUrl);
    }
  }

  // Synthesize GitHub raw URLs if repo & branch are present
  if (entry.repo && entry.branch) {
    const base = `https://raw.githubusercontent.com/${entry.repo}/${entry.branch}`;
    // Check if any subUrl hints at a custom dist filename (e.g. Adpro_gkd.json5)
    for (const s of entry.subUrls || []) {
      const m = s?.importUrl?.match(/\/dist\/([^/?#]+\.json5?)$/);
      if (m) {
        const candidate = `${base}/dist/${m[1]}`;
        if (!rawUrls.includes(candidate)) rawUrls.push(candidate);
      }
    }
    const defaultRaw = `${base}/dist/gkd.json5`;
    if (!rawUrls.includes(defaultRaw)) rawUrls.push(defaultRaw);
  }

  return [...new Set([...rawUrls, ...otherUrls])];
}

function sortSources(entries) {
  return [...entries].sort((a, b) => {
    if (Boolean(a.active) !== Boolean(b.active)) return a.active ? -1 : 1;
    const ia = PREFERRED_ORDER.indexOf(a.author);
    const ib = PREFERRED_ORDER.indexOf(b.author);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return 0;
  });
}

function filterRefValue(val, explicitKeys) {
  const valid = toArray(val).filter((k) => explicitKeys.has(k));
  if (valid.length === 0) return undefined;
  return Array.isArray(val) ? valid : valid[0];
}

function sanitizeKeyRefs(group, stats) {
  let rules = toArray(group.rules).map((r) => (r && typeof r === 'object' ? { ...r } : r));
  let changed = true;
  while (changed) {
    changed = false;
    const explicitKeys = new Set();
    for (const r of rules) {
      if (r && typeof r === 'object' && r.key != null) {
        explicitKeys.add(r.key);
      }
    }
    const nextRules = [];
    for (const r of rules) {
      if (r && typeof r === 'object') {
        if (r.preKeys != null) {
          const validPre = filterRefValue(r.preKeys, explicitKeys);
          if (validPre === undefined) {
            stats.droppedDanglingPreKeyRules++;
            changed = true;
            continue;
          }
          r.preKeys = validPre;
        }
        if (r.actionMaximumKey != null) {
          const validMax = filterRefValue(r.actionMaximumKey, explicitKeys);
          if (validMax === undefined) delete r.actionMaximumKey;
          else r.actionMaximumKey = validMax;
        }
        if (r.actionCdKey != null) {
          const validCd = filterRefValue(r.actionCdKey, explicitKeys);
          if (validCd === undefined) delete r.actionCdKey;
          else r.actionCdKey = validCd;
        }
      }
      nextRules.push(r);
    }
    rules = nextRules;
  }

  const finalExplicitKeys = new Set();
  for (const r of rules) {
    if (r && typeof r === 'object' && r.key != null) finalExplicitKeys.add(r.key);
  }
  if (group.actionMaximumKey != null) {
    const validGroupMax = filterRefValue(group.actionMaximumKey, finalExplicitKeys);
    if (validGroupMax === undefined) delete group.actionMaximumKey;
    else group.actionMaximumKey = validGroupMax;
  }
  if (group.actionCdKey != null) {
    const validGroupCd = filterRefValue(group.actionCdKey, finalExplicitKeys);
    if (validGroupCd === undefined) delete group.actionCdKey;
    else group.actionCdKey = validGroupCd;
  }

  group.rules = rules;
  return group;
}

function reindexStandaloneRules(group, filteredRules) {
  const keyMap = new Map();
  let idx = 0;
  group.rules = filteredRules.map((r) => {
    if (r && typeof r === 'object') {
      const copy = { ...r };
      if (copy.key !== undefined) {
        keyMap.set(copy.key, idx);
        copy.key = idx;
      }
      idx++;
      return copy;
    }
    idx++;
    return r;
  });

  const remapField = (field) => {
    if (group[field] == null) return;
    const mapped = toArray(group[field])
      .filter((k) => keyMap.has(k))
      .map((k) => keyMap.get(k));
    if (mapped.length === 0) delete group[field];
    else group[field] = Array.isArray(group[field]) ? mapped : mapped[0];
  };
  remapField('actionMaximumKey');
  remapField('actionCdKey');
  return group;
}

function mergeGlobalApps(targetApps = [], incomingApps = []) {
  const byId = new Map();
  const upsert = (entry) => {
    if (!entry || !entry.id) return;
    const cur = byId.get(entry.id);
    if (!cur) {
      byId.set(entry.id, structuredClone(entry));
      return;
    }
    // Safety-first: if either source disables an app in this globalGroup, keep enable: false
    if (entry.enable === false || cur.enable === false) {
      cur.enable = false;
    }
    if (entry.activityIds || cur.activityIds) {
      cur.activityIds = [...new Set([...toArray(cur.activityIds), ...toArray(entry.activityIds)])];
    }
    if (entry.excludeActivityIds || cur.excludeActivityIds) {
      cur.excludeActivityIds = [
        ...new Set([...toArray(cur.excludeActivityIds), ...toArray(entry.excludeActivityIds)]),
      ];
    }
  };
  for (const a of targetApps) upsert(a);
  for (const a of incomingApps) upsert(a);
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function deduplicateGlobalGroups(loadedSources) {
  const kept = []; // { gg, sourceLabel, catPrefix, chainedSet }
  const seenStandaloneByCat = new Map(); // catPrefix -> Set<sig>
  const firstGroupByCat = new Map();
  const stats = {
    rawGlobalGroups: 0,
    droppedDuplicateGlobalGroups: 0,
    droppedStandaloneGlobalRules: 0,
    droppedDanglingPreKeyRules: 0,
  };

  for (const src of loadedSources) {
    const sourceLabel = SHORT_AUTHOR[src.meta.author] || src.meta.author || src.meta.name;
    for (const rawGg of src.data.globalGroups || []) {
      stats.rawGlobalGroups++;
      if (toArray(rawGg.rules).length === 0) continue;

      const gg = sanitizeKeyRefs(structuredClone(rawGg), stats);
      const rules = toArray(gg.rules);
      if (rules.length === 0) continue;
      gg.name = ensureCategoryPrefix(gg.name);
      const catPrefix = getCategoryPrefix(gg.name);
      if (!seenStandaloneByCat.has(catPrefix)) {
        seenStandaloneByCat.set(catPrefix, new Set());
      }
      const catSeen = seenStandaloneByCat.get(catPrefix);

      const chained = isChainedGroup(gg);
      const ggEntries = canonicalChainedGroupEntries(gg, null);
      const ggEntrySet = new Set(ggEntries);

      // 1. Exact or subset match against any already-kept globalGroup (e.g. 奥怪 vs 梦念逍遥)
      const dupTarget = kept.find(
        (k) => k.catPrefix === catPrefix && [...ggEntrySet].every((e) => k.chainedSet.has(e))
      );
      if (dupTarget) {
        dupTarget.gg.apps = mergeGlobalApps(dupTarget.gg.apps, gg.apps);
        stats.droppedDuplicateGlobalGroups++;
        continue;
      }

      if (chained) {
        gg.apps = mergeGlobalApps(gg.apps, []);
        gg.enable = true;
        const rec = { gg, sourceLabel, catPrefix, chainedSet: ggEntrySet };
        kept.push(rec);
        if (!firstGroupByCat.has(catPrefix)) firstGroupByCat.set(catPrefix, rec);
      } else {
        const filteredRules = [];
        for (const r of rules) {
          const sig = canonicalRuleSig(r, gg, null);
          if (catSeen.has(sig)) {
            stats.droppedStandaloneGlobalRules++;
            continue;
          }
          catSeen.add(sig);
          filteredRules.push(r);
        }

        if (filteredRules.length === 0) {
          const fallbackTarget = firstGroupByCat.get(catPrefix);
          if (fallbackTarget) {
            fallbackTarget.gg.apps = mergeGlobalApps(fallbackTarget.gg.apps, gg.apps);
          }
          stats.droppedDuplicateGlobalGroups++;
          continue;
        }

        reindexStandaloneRules(gg, filteredRules);
        gg.apps = mergeGlobalApps(gg.apps, []);
        gg.enable = true;
        const newSet = new Set(canonicalChainedGroupEntries(gg, null));
        const rec = { gg, sourceLabel, catPrefix, chainedSet: newSet };
        kept.push(rec);
        if (!firstGroupByCat.has(catPrefix)) firstGroupByCat.set(catPrefix, rec);
      }
    }
  }

  // Disambiguate identical globalGroup names while preserving category prefix
  const nameCounts = new Map();
  for (const item of kept) {
    nameCounts.set(item.gg.name, (nameCounts.get(item.gg.name) || 0) + 1);
  }
  const usedNames = new Set();
  const finalGlobalGroups = kept.map((item, idx) => {
    const gg = item.gg;
    if ((nameCounts.get(gg.name) || 0) > 1) {
      let candidate = `${gg.name} (${item.sourceLabel})`;
      let n = 2;
      while (usedNames.has(candidate)) {
        candidate = `${gg.name} (${item.sourceLabel} #${n++})`;
      }
      gg.name = candidate;
    }
    usedNames.add(gg.name);
    gg.key = idx;
    return gg;
  });

  return { globalGroups: finalGlobalGroups, stats };
}

function deduplicateApps(loadedSources) {
  const appBuckets = new Map(); // appId -> { id, name, rawGroups: [{ group, sourceLabel }] }
  const stats = {
    rawApps: 0,
    rawGroups: 0,
    rawRules: 0,
    droppedChainedGroups: 0,
    droppedStandaloneRules: 0,
    droppedEmptyGroups: 0,
    droppedDanglingPreKeyRules: 0,
  };

  for (const src of loadedSources) {
    const sourceLabel = SHORT_AUTHOR[src.meta.author] || src.meta.author || src.meta.name;
    for (const app of src.data.apps || []) {
      if (!app || !app.id) continue;
      stats.rawApps++;
      let bucket = appBuckets.get(app.id);
      if (!bucket) {
        bucket = { id: app.id, name: app.name || app.id, rawGroups: [] };
        appBuckets.set(app.id, bucket);
      } else if ((!bucket.name || bucket.name === bucket.id) && app.name) {
        bucket.name = app.name;
      }

      for (const g of app.groups || []) {
        stats.rawGroups++;
        const rules = toArray(g?.rules);
        stats.rawRules += rules.length;
        if (rules.length > 0) {
          bucket.rawGroups.push({ group: g, sourceLabel });
        }
      }
    }
  }

  const finalApps = [];
  let finalGroups = 0;
  let finalRules = 0;

  for (const appId of [...appBuckets.keys()].sort()) {
    const bucket = appBuckets.get(appId);
    const seenStandaloneSigs = new Set();
    const keptChainedSets = [];
    const kept = []; // { group, sourceLabel }

    for (const { group: rawGroup, sourceLabel } of bucket.rawGroups) {
      if (toArray(rawGroup.rules).length === 0) continue;

      const group = sanitizeKeyRefs(structuredClone(rawGroup), stats);
      const rules = toArray(group.rules);
      if (rules.length === 0) {
        stats.droppedEmptyGroups++;
        continue;
      }
      group.name = ensureCategoryPrefix(group.name);

      if (isChainedGroup(group)) {
        const entries = canonicalChainedGroupEntries(group, appId);
        const entrySet = new Set(entries);
        const isDupOrSubset = keptChainedSets.some((existing) =>
          [...entrySet].every((e) => existing.has(e))
        );
        if (isDupOrSubset) {
          stats.droppedChainedGroups++;
          continue;
        }
        keptChainedSets.push(entrySet);
        kept.push({ group, sourceLabel, oldKey: rawGroup.key });
      } else {
        const filteredRules = [];
        for (const r of rules) {
          const sig = canonicalRuleSig(r, group, appId);
          if (seenStandaloneSigs.has(sig)) {
            stats.droppedStandaloneRules++;
            continue;
          }
          seenStandaloneSigs.add(sig);
          filteredRules.push(r);
        }

        if (filteredRules.length === 0) {
          stats.droppedEmptyGroups++;
          continue;
        }

        reindexStandaloneRules(group, filteredRules);
        kept.push({ group, sourceLabel, oldKey: rawGroup.key });
      }
    }

    if (kept.length === 0) continue;

    // Disambiguate duplicate group names within the same app while keeping category prefix intact
    const nameCounts = new Map();
    for (const item of kept) {
      nameCounts.set(item.group.name, (nameCounts.get(item.group.name) || 0) + 1);
    }
    const usedNames = new Set();
    const keyMapBySource = new Map();
    const finalAppGroups = kept.map((item, idx) => {
      const g = item.group;
      if ((nameCounts.get(g.name) || 0) > 1) {
        let candidate = `${g.name} (${item.sourceLabel})`;
        let n = 2;
        while (usedNames.has(candidate)) {
          candidate = `${g.name} (${item.sourceLabel} #${n++})`;
        }
        g.name = candidate;
      }
      usedNames.add(g.name);
      if (!keyMapBySource.has(item.sourceLabel)) {
        keyMapBySource.set(item.sourceLabel, new Map());
      }
      if (item.oldKey != null) {
        keyMapBySource.get(item.sourceLabel).set(item.oldKey, idx);
      }
      g.key = idx;
      delete g.enable;
      finalRules += toArray(g.rules).length;
      return g;
    });

    kept.forEach((item, idx) => {
      const g = finalAppGroups[idx];
      if (g.scopeKeys != null) {
        const srcMap = keyMapBySource.get(item.sourceLabel);
        const mapped = toArray(g.scopeKeys)
          .filter((k) => srcMap && srcMap.has(k))
          .map((k) => srcMap.get(k));
        if (mapped.length === 0) delete g.scopeKeys;
        else g.scopeKeys = mapped;
      }
    });

    finalGroups += finalAppGroups.length;
    finalApps.push({
      id: bucket.id,
      name: bucket.name,
      groups: finalAppGroups,
    });
  }

  return {
    apps: finalApps,
    stats: { ...stats, finalApps: finalApps.length, finalGroups, finalRules },
  };
}

async function computeVersion(newSubWithoutVersion, distGkdPath) {
  try {
    const oldText = await fs.readFile(distGkdPath, 'utf8');
    const oldObj = JSON5.parse(oldText);
    const oldVer = Number(oldObj.version) || 1;
    const oldComparable = JSON.stringify({ ...oldObj, version: 0 });
    const newComparable = JSON.stringify({ ...newSubWithoutVersion, version: 0 });
    if (oldComparable === newComparable) {
      console.log(`No content change detected; keeping version ${oldVer}.`);
      return oldVer;
    }
    console.log(`Content changed; bumping version ${oldVer} -> ${oldVer + 1}.`);
    return oldVer + 1;
  } catch {
    return 1;
  }
}

async function main() {
  const entries = sortSources(await discoverSources());
  const loadedSources = [];

  for (const entry of entries) {
    const candidates = buildCandidateUrls(entry);
    let loaded = null;
    const errors = [];
    for (const url of candidates) {
      try {
        const text = await fetchText(url);
        const data = JSON5.parse(text);
        if (!data || !Array.isArray(data.apps)) {
          throw new Error('Invalid GKD subscription payload (missing apps array)');
        }
        loaded = { meta: entry, url, bytes: text.length, data };
        break;
      } catch (e) {
        errors.push(`${url}: ${e.message}`);
      }
    }
    if (!loaded) {
      throw new Error(`Failed to fetch source "${entry.name}":\n  ${errors.join('\n  ')}`);
    }
    const gCnt = loaded.data.apps.reduce((s, a) => s + toArray(a.groups).length, 0);
    console.log(
      `[Fetched] ${loaded.meta.name} (active=${loaded.meta.active}, ver=${loaded.data.version}, apps=${loaded.data.apps.length}, groups=${gCnt}) <- ${loaded.url}`
    );
    loadedSources.push(loaded);
  }

  const { globalGroups, stats: ggStats } = deduplicateGlobalGroups(loadedSources);
  const { apps, stats: appStats } = deduplicateApps(loadedSources);

  const distDir = path.resolve(process.cwd(), 'dist');
  await fs.mkdir(distDir, { recursive: true });
  const distGkdPath = path.join(distDir, 'gkd.json5');
  const distVersionPath = path.join(distDir, 'gkd.version.json5');

  const baseSub = {
    id: SUBSCRIPTION_ID,
    name: 'GKD 第三方订阅整合版（去重）',
    version: 0,
    author: 'Yun-369 (整合自 Adpro-Team/GKD_THS_List)',
    supportUri: 'https://github.com/Yun-369/GKD_THS_Merged',
    checkUpdateUrl: './gkd.version.json5',
    categories: CATEGORIES,
    globalGroups,
    apps,
  };

  const version = await computeVersion(baseSub, distGkdPath);
  const finalSub = { ...baseSub, version };
  const serialized = JSON.stringify(finalSub);
  const versionObj = { id: SUBSCRIPTION_ID, version };

  await fs.writeFile(distGkdPath, serialized, 'utf8');
  await fs.writeFile(distVersionPath, JSON.stringify(versionObj), 'utf8');

  const sizeMb = (Buffer.byteLength(serialized, 'utf8') / (1024 * 1024)).toFixed(2);
  console.log('\n=== Merge & Deduplication Summary ===');
  console.log(`Sources merged: ${loadedSources.length}`);
  console.log(
    `GlobalGroups: ${ggStats.rawGlobalGroups} raw -> ${globalGroups.length} kept (dropped ${ggStats.droppedDuplicateGlobalGroups} dup groups, ${ggStats.droppedStandaloneGlobalRules} dup rules)`
  );
  console.log(
    `Apps: ${appStats.rawApps} raw entries -> ${appStats.finalApps} unique apps`
  );
  console.log(
    `App Groups: ${appStats.rawGroups} raw -> ${appStats.finalGroups} kept (dropped ${appStats.droppedChainedGroups} dup chained groups, ${appStats.droppedEmptyGroups} fully-dup standalone groups)`
  );
  console.log(
    `App Rules: ${appStats.rawRules} raw -> ${appStats.finalRules} kept (dropped ${appStats.droppedStandaloneRules} dup standalone rules, ${appStats.droppedDanglingPreKeyRules} dangling preKey rules)`
  );
  console.log(`Output: dist/gkd.json5 (${sizeMb} MB), version=${version}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
