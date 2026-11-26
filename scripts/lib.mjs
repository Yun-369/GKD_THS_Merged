export const SUBSCRIPTION_ID = 82566686;

export const CATEGORIES = [
  { key: 0, name: '开屏广告', enable: true },
  { key: 1, name: '青少年模式', enable: false },
  { key: 2, name: '更新提示', enable: false },
  { key: 3, name: '评价提示', enable: false },
  { key: 4, name: '通知提示', enable: false },
  { key: 5, name: '权限提示', enable: false },
  { key: 6, name: '定位提示', enable: false },
  { key: 7, name: '局部广告', enable: false },
  { key: 8, name: '全屏广告', enable: false },
  { key: 9, name: '分段广告', enable: false },
  { key: 10, name: '综合广告', enable: false },
  { key: 11, name: '功能类', enable: false },
  { key: 12, name: '其他', enable: false },
  { key: 13, name: '未分类', enable: false },
];

// Longest names first to avoid accidental prefix ambiguity if any
const CATEGORY_NAMES_SORTED = [...CATEGORIES]
  .map((c) => c.name)
  .sort((a, b) => b.length - a.length);

export function toArray(v) {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

export function getCategoryPrefix(name) {
  if (typeof name !== 'string') return null;
  for (const cat of CATEGORY_NAMES_SORTED) {
    if (name.startsWith(cat)) return cat;
  }
  return null;
}

export function ensureCategoryPrefix(name) {
  const raw = typeof name === 'string' && name.trim() ? name.trim() : '未命名规则';
  if (getCategoryPrefix(raw)) return raw;
  return `其他-${raw}`;
}

/**
 * Normalize GKD selector whitespace outside single/double-quoted string literals.
 */
export function normalizeSelector(sel) {
  if (typeof sel !== 'string') return String(sel ?? '');
  let out = '';
  let quote = null;
  let escaped = false;
  let buf = '';

  const flushOutside = (s) =>
    s
      .replace(/\s*(\|\||&&|>|\+|-|<)\s*/g, '$1')
      .replace(/\[\s+/g, '[')
      .replace(/\s+\]/g, ']')
      .replace(/\(\s+/g, '(')
      .replace(/\s+\)/g, ')')
      .replace(/\s{2,}/g, ' ');

  for (let i = 0; i < sel.length; i++) {
    const ch = sel[i];
    if (quote) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
    } else if (ch === '"' || ch === "'") {
      out += flushOutside(buf);
      buf = '';
      quote = ch;
      out += ch;
    } else {
      buf += ch;
    }
  }
  if (buf) out += flushOutside(buf);
  return out.trim();
}

export function normalizeActivityIds(ids, appId) {
  const arr = toArray(ids)
    .filter((x) => typeof x === 'string' && x.length > 0)
    .map((id) => (appId && id.startsWith('.') ? `${appId}${id}` : id));
  return [...new Set(arr)].sort();
}

function sortDeep(val) {
  if (Array.isArray(val)) return val.map(sortDeep);
  if (val && typeof val === 'object') {
    const res = {};
    for (const k of Object.keys(val).sort()) {
      if (val[k] !== undefined) res[k] = sortDeep(val[k]);
    }
    return res;
  }
  return val;
}

export function canonicalRuleSig(rule, group = {}, appId = null) {
  const r = typeof rule === 'string' ? { matches: rule } : rule || {};
  const activityIds = normalizeActivityIds(
    r.activityIds !== undefined ? r.activityIds : group.activityIds,
    appId
  );
  const excludeActivityIds = normalizeActivityIds(
    r.excludeActivityIds !== undefined ? r.excludeActivityIds : group.excludeActivityIds,
    appId
  );
  const fastQuery = Boolean(
    r.fastQuery !== undefined ? r.fastQuery : group.fastQuery ?? false
  );
  const matchRoot = Boolean(
    r.matchRoot !== undefined ? r.matchRoot : group.matchRoot ?? false
  );

  // Ordered matches array because multi-step matches in GKD represent selector chains
  const matches = toArray(r.matches).map(normalizeSelector);
  const anyMatches = toArray(r.anyMatches).map(normalizeSelector).sort();
  const excludeMatches = toArray(r.excludeMatches).map(normalizeSelector).sort();

  const payload = {
    matches,
    anyMatches,
    excludeMatches,
    activityIds,
    excludeActivityIds,
    fastQuery,
    matchRoot,
    action: r.action ?? null,
    position: r.position !== undefined ? sortDeep(r.position) : null,
    swipeArg: r.swipeArg !== undefined ? sortDeep(r.swipeArg) : null,
    versionCode: r.versionCode !== undefined ? sortDeep(r.versionCode) : null,
    versionNames: r.versionNames !== undefined ? sortDeep(r.versionNames) : null,
    excludeVersionNames:
      r.excludeVersionNames !== undefined ? sortDeep(r.excludeVersionNames) : null,
  };
  return JSON.stringify(payload);
}

export function isChainedGroup(group) {
  if (!group) return false;
  if (group.scopeKeys != null) return true;
  return toArray(group.rules).some(
    (r) =>
      r &&
      typeof r === 'object' &&
      (r.preKeys != null || r.actionMaximumKey != null || r.actionCdKey != null)
  );
}

export function canonicalChainedGroupEntries(group, appId = null) {
  const rules = toArray(group.rules);
  const sigByKey = new Map();
  rules.forEach((r) => {
    if (r && typeof r === 'object' && r.key != null) {
      sigByKey.set(r.key, canonicalRuleSig(r, group, appId));
    }
  });

  const resolveKeyList = (v) =>
    toArray(v)
      .map((k) => sigByKey.get(k) ?? `missing:${k}`)
      .sort();

  const entries = rules.map((r) => {
    const sig = canonicalRuleSig(r, group, appId);
    if (!r || typeof r !== 'object') {
      return JSON.stringify({ sig, preKeys: [], actionMaximumKey: [], actionCdKey: [] });
    }
    return JSON.stringify({
      sig,
      preKeys: resolveKeyList(r.preKeys),
      actionMaximumKey: resolveKeyList(r.actionMaximumKey),
      actionCdKey: resolveKeyList(r.actionCdKey),
    });
  });

  return entries.sort();
}
