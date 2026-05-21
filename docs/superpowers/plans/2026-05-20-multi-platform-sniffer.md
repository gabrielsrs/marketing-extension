# Multi-Platform Sniffer Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor the He4rt Analytics extension from single-platform (X/Twitter) to a pluggable multi-platform sniffer supporting X, Instagram, and LinkedIn with per-platform handles, unified + raw export, and an extensible adapter interface.

**Architecture:** Single generic interceptor (MAIN world) captures fetch/XHR by `/api/`-like indicators, identifies platform by hostname, relays to background via content.js. Background routes payloads to per-platform ES module adapters registered in a central registry. Each adapter owns its parsing logic, sub-store, and export builders. Export produces three sections: `meta`, `per_platform` (raw native format), `unified` (normalized metrics glossary + cross-platform summary).

**Tech Stack:** Chrome Extension Manifest V3, ES modules in service worker (`"type": "module"`), no bundler/dependencies.

**Design decisions** (see CONTEXT.md for full glossary):
- One interceptor, one content script, multiple matches in manifest
- Per-platform adapter files in `platforms/`, registered via `registry.js`
- Per-platform handles (user configures `{ x: "He4rtDevs", instagram: "he4rtdevelopers" }`)
- Export: `meta` + `per_platform.{name}.content/engagements` + `unified.metrics_glossary/summary`
- Popup: tab per platform + "All" + "Settings"; auto-select by page URL

---

## File Structure

### Modified files
- `interceptor.js` — generic: detect `/api/` indicators, extract platform from hostname, post `API_RESPONSE_CAPTURED`
- `content.js` — relay with new message type + `platform` field
- `background.js` — store refactored per-platform, message router iterates PLATFORMS, export builder
- `manifest.json` — expand content_scripts matches, host_permissions, add `"type": "module"`
- `popup.html` — tabs per platform + All + Settings
- `popup.js` — SET_HANDLES, multi-tab rendering, auto-select platform
- `popup.css` — new tab styles

### Created files
- `platforms/registry.js` — `PLATFORMS` array + `registerPlatform()`
- `platforms/platform-x.js` — adapter for Twitter/X (extracted from current background.js)
- `platforms/platform-instagram.js` — adapter for Instagram (stub + basic extraction)
- `platforms/platform-linkedin.js` — adapter for LinkedIn (stub + basic extraction)

### Not modified
- `icons/` — unchanged
- `generate_icons.py` — unchanged

---

## Chunk 1: Interceptor + Content Script + Manifest

### Task 1.1: Generic interceptor

**Files:**
- Create: `interceptor.js` (overwrite)

- [ ] **Replace interceptor.js with generic version**

```js
const API_INDICATORS = ['/api/', '/graphql/', '/voyager/'];

const PLATFORM_HOSTNAMES = {
  'x.com': 'x',
  'twitter.com': 'x',
  'instagram.com': 'instagram',
  'linkedin.com': 'linkedin',
};

const ORIGINAL_FETCH = window.fetch;
window.fetch = function(...args) {
  const [resource] = args;
  const url = typeof resource === 'string' ? resource : resource?.url || '';
  const hostname = extractHostname(url);
  const platform = hostname ? PLATFORM_HOSTNAMES[hostname] : null;

  if (platform && API_INDICATORS.some(ind => url.includes(ind))) {
    return ORIGINAL_FETCH.apply(this, args).then(async (response) => {
      try {
        const clone = response.clone();
        const payload = await clone.json();
        window.postMessage({
          type: 'API_RESPONSE_CAPTURED',
          platform,
          url,
          payload,
        }, '*');
      } catch (e) { /* non-JSON response, skip */ }
      return response;
    });
  }

  return ORIGINAL_FETCH.apply(this, args);
};

const ORIGINAL_XHR_OPEN = XMLHttpRequest.prototype.open;
const ORIGINAL_XHR_SEND = XMLHttpRequest.prototype.send;

XMLHttpRequest.prototype.open = function(method, url, ...rest) {
  const strUrl = typeof url === 'string' ? url : (url || '');
  const hostname = extractHostname(strUrl);
  this._capture = hostname && PLATFORM_HOSTNAMES[hostname] && API_INDICATORS.some(ind => strUrl.includes(ind));
  this._platform = this._capture ? PLATFORM_HOSTNAMES[hostname] : null;
  this._url = strUrl;
  return ORIGINAL_XHR_OPEN.call(this, method, url, ...rest);
};

XMLHttpRequest.prototype.send = function(...args) {
  if (this._capture) {
    const platform = this._platform;
    const url = this._url;
    this.addEventListener('load', function() {
      try {
        const payload = JSON.parse(this.responseText);
        window.postMessage({
          type: 'API_RESPONSE_CAPTURED',
          platform,
          url,
          payload,
        }, '*');
      } catch (e) { /* skip non-JSON responses */ }
    });
  }
  return ORIGINAL_XHR_SEND.apply(this, args);
};

function extractHostname(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); }
  catch { return null; }
}
```

- [ ] **Verify no syntax errors**

Run: `node --check interceptor.js` (if node available) or manual review.

---

### Task 1.2: Update content.js

**Files:**
- Modify: `content.js`

- [ ] **Replace content.js message type filter**

```js
window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  if (event.data.type === 'API_RESPONSE_CAPTURED') {
    chrome.runtime.sendMessage({
      action: 'GRAPHQL_CAPTURED',
      platform: event.data.platform,
      endpoint: event.data.endpoint || null,
      url: event.data.url,
      payload: event.data.payload,
      timestamp: new Date().toISOString(),
      pageUrl: window.location.href,
    });
  }
});
```

---

### Task 1.3: Update manifest.json

**Files:**
- Modify: `manifest.json`

- [ ] **Expand content_scripts matches and host_permissions**

```json
{
  "manifest_version": 3,
  "permissions": ["storage"],
  "host_permissions": [
    "https://x.com/*",
    "https://twitter.com/*",
    "https://www.instagram.com/*",
    "https://www.linkedin.com/*"
  ],
  "background": {
    "service_worker": "background.js",
    "type": "module"
  },
  "content_scripts": [
    {
      "matches": [
        "https://x.com/*",
        "https://twitter.com/*",
        "https://www.instagram.com/*",
        "https://www.linkedin.com/*"
      ],
      "js": ["interceptor.js"],
      "run_at": "document_start",
      "world": "MAIN"
    },
    {
      "matches": [
        "https://x.com/*",
        "https://twitter.com/*",
        "https://www.instagram.com/*",
        "https://www.linkedin.com/*"
      ],
      "js": ["content.js"],
      "run_at": "document_start",
      "world": "ISOLATED"
    }
  ],
  "action": {
    "default_popup": "popup.html",
    "default_title": "He4rt Analytics",
    "default_icon": {
      "16": "icons/icon16.png",
      "48": "icons/icon48.png",
      "128": "icons/icon128.png"
    }
  },
  "icons": {
    "16": "icons/icon16.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  }
}
```

---

## Chunk 2: Platform Architecture (Registry + Adapters)

### Task 2.1: Create platform registry

**Files:**
- Create: `platforms/registry.js`

```js
export const PLATFORMS = [];

export function registerPlatform(platform) {
  if (PLATFORMS.some(p => p.name === platform.name)) {
    console.warn(`[Registry] Platform "${platform.name}" already registered`);
    return;
  }
  PLATFORMS.push(platform);
}

export function getPlatform(name) {
  return PLATFORMS.find(p => p.name === name);
}

export function getPlatformByHostname(hostname) {
  const clean = hostname.replace(/^www\./, '');
  return PLATFORMS.find(p => p.hostnames.some(h => clean.includes(h)));
}
```

---

### Task 2.2: Create platform-x adapter

**Files:**
- Create: `platforms/platform-x.js`

Extract from current background.js. The adapter exports:

```js
export const PlatformX = {
  name: 'x',
  displayName: 'Twitter/X',
  hostnames: ['x.com', 'twitter.com'],

  initStore() {
    return {
      tweets: {},
      communityReplies: {},
      favoriters: {},
      accountInfo: null,
    };
  },

  processPayload(payload, endpoint, platformStore) {
    switch (endpoint) {
      case 'UserTweets':
        this._processUserTweets(payload, platformStore);
        break;
      case 'Favoriters':
        return this._processFavoriters(payload, platformStore);
      case 'UserByScreenName':
        this._processProfile(payload, platformStore);
        break;
    }
  },

  buildContentItems(platformStore) {
    return Object.values(platformStore.tweets || {}).sort(...);
  },

  buildEngagements(platformStore) {
    return platformStore.favoriters || {};
  },

  buildProfile(platformStore) {
    return platformStore.accountInfo;
  },

  metricsMapping: {
    likes: 'favorite_count',
    comments: 'reply_count',
    shares: 'retweet_count',
    views: 'view_count',
  },

  // private helpers (moved from background.js)
  _processUserTweets(payload, store) { ... },
  _processFavoriters(payload, store) { ... },
  _processProfile(payload, store) { ... },
  _extractTweetData(result) { ... },
  _processEntry(entry, handle) { ... },
  _processTweetResult(result, handle, store) { ... },
};
```

- [ ] **Copy current background.js functions into PlatformX adapter**
- [ ] **Ensure all X-specific logic (extractTweetData, processUserTweetsPayload, etc.) is in this file only**

---

### Task 2.3: Create platform-instagram adapter (stub)

**Files:**
- Create: `platforms/platform-instagram.js`

```js
export const PlatformInstagram = {
  name: 'instagram',
  displayName: 'Instagram',
  hostnames: ['instagram.com'],

  initStore() {
    return {
      posts: {},
      likers: {},
      accountInfo: null,
    };
  },

  processPayload(payload, endpoint, platformStore) {
    // TODO: implement Instagram-specific parsing
  },

  buildContentItems(platformStore) {
    return Object.values(platformStore.posts || {});
  },

  buildEngagements(platformStore) {
    return platformStore.likers || {};
  },

  buildProfile(platformStore) {
    return platformStore.accountInfo;
  },

  metricsMapping: {
    likes: 'like_count',
    comments: 'comment_count',
    shares: 'saved_count',
    views: 'play_count',
  },
};
```

---

### Task 2.4: Create platform-linkedin adapter (stub)

**Files:**
- Create: `platforms/platform-linkedin.js`

```js
export const PlatformLinkedin = {
  name: 'linkedin',
  displayName: 'LinkedIn',
  hostnames: ['linkedin.com'],

  initStore() {
    return {
      posts: {},
      reactions: {},
      accountInfo: null,
    };
  },

  processPayload(payload, endpoint, platformStore) {
    // TODO: implement LinkedIn-specific parsing
  },

  buildContentItems(platformStore) {
    return Object.values(platformStore.posts || {});
  },

  buildEngagements(platformStore) {
    return platformStore.reactions || {};
  },

  buildProfile(platformStore) {
    return platformStore.accountInfo;
  },

  metricsMapping: {
    likes: 'reactionCount',
    comments: 'commentsSummary.total',
    shares: 'sharesSummary.total',
    views: 'impressionCount',
  },
};
```

---

## Chunk 3: Background Service Worker Refactor

### Task 3.1: Rewrite background.js

**Files:**
- Modify: `background.js`

- [ ] **Replace background.js with generic multi-platform version**

```js
import { registerPlatform, PLATFORMS, getPlatformByHostname } from './platforms/registry.js';
import { PlatformX } from './platforms/platform-x.js';
import { PlatformInstagram } from './platforms/platform-instagram.js';
import { PlatformLinkedin } from './platforms/platform-linkedin.js';

registerPlatform(PlatformX);
registerPlatform(PlatformInstagram);
registerPlatform(PlatformLinkedin);

let store = {
  handles: {},
  platforms: {},    // populated lazily: { x: { tweets:{}, ... }, instagram: {...} }
  rawPayloads: {},  // { x: [payload, ...], instagram: [...] }
  lastUpdated: null,
};

chrome.storage.local.get(['handles'], (result) => {
  if (result.handles) store.handles = result.handles;
});

function getPlatformStore(platformName) {
  if (!store.platforms[platformName]) {
    const platform = PLATFORMS.find(p => p.name === platformName);
    if (!platform) return null;
    store.platforms[platformName] = platform.initStore();
  }
  return store.platforms[platformName];
}

function getRawPayloads(platformName) {
  if (!store.rawPayloads[platformName]) {
    store.rawPayloads[platformName] = [];
  }
  return store.rawPayloads[platformName];
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'GRAPHQL_CAPTURED') {
    const platform = getPlatformByHostname(new URL(request.url).hostname);
    if (!platform) { sendResponse({ success: false }); return true; }

    const platformStore = getPlatformStore(platform.name);
    getRawPayloads(platform.name).push(request.payload);

    platform.processPayload(request.payload, request.endpoint, platformStore);

    store.lastUpdated = request.timestamp;
    sendResponse({ success: true });
    return true;
  }

  if (request.action === 'SET_HANDLES') {
    const oldHandles = { ...store.handles };
    store.handles = request.handles;
    chrome.storage.local.set({ handles: request.handles });

    // Reprocess only changed platforms
    for (const platformName of Object.keys(store.platforms)) {
      if (oldHandles[platformName] !== store.handles[platformName]) {
        const payloads = getRawPayloads(platformName);
        store.platforms[platformName] = PLATFORMS.find(p => p.name === platformName).initStore();
        if (payloads.length && platformName === 'x') {
          // Reprocess X with new handle (other platforms need re-navigation to capture)
        }
      }
    }
    sendResponse({ success: true });
    return true;
  }

  if (request.action === 'GET_HANDLES') {
    sendResponse({ handles: store.handles });
    return true;
  }

  if (request.action === 'GET_PLATFORM_DATA') {
    const platformStore = getPlatformStore(request.platform);
    sendResponse(platformStore);
    return true;
  }

  if (request.action === 'GET_EXPORT') {
    sendResponse(buildExportJSON());
    return true;
  }

  if (request.action === 'CLEAR_PLATAFORM') {
    const platform = request.platform;
    delete store.platforms[platform];
    store.rawPayloads[platform] = [];
    sendResponse({ success: true });
    return true;
  }

  if (request.action === 'CLEAR_ALL') {
    const handles = store.handles;
    store = { handles, platforms: {}, rawPayloads: {}, lastUpdated: null };
    sendResponse({ success: true });
    return true;
  }

  return true;
});

function buildExportJSON() {
  const profiles = {};
  const contentItems = {};
  const engagements = {};
  const perPlatform = {};
  let totalMetrics = { content: 0, likes: 0, comments: 0, shares: 0, views: 0 };
  const uniqueEngagers = new Set();

  for (const platform of PLATFORMS) {
    const ps = store.platforms[platform.name];
    if (!ps) continue;

    const content = platform.buildContentItems(ps) || [];
    const engs = platform.buildEngagements(ps) || {};
    const profile = platform.buildProfile(ps);

    if (profile) profiles[platform.name] = profile;
    contentItems[platform.name] = content;
    engagements[platform.name] = engs;

    perPlatform[platform.name] = {
      content,
      engagements: engs,
    };

    // Aggregate for unified summary
    totalMetrics.content += content.length;
    if (platform.name === 'x') {
      // X-specific aggregate
    }

    // Collect unique engagers
    if (platform.name === 'x') {
      Object.values(engs).flat().forEach(u => uniqueEngagers.add(u.rest_id));
    }
  }

  return {
    meta: {
      exported_at: new Date().toISOString(),
      handles: store.handles,
      profiles,
    },
    per_platform: perPlatform,
    unified: {
      metrics_glossary: buildMetricsGlossary(),
      summary: {
        all: {
          total_content: totalMetrics.content,
          unique_engagers: uniqueEngagers.size,
        },
        by_platform: Object.fromEntries(
          PLATFORMS.filter(p => store.platforms[p.name]).map(p => [
            p.name,
            { content: (store.platforms[p.name] ? (p.buildContentItems(store.platforms[p.name]) || []).length : 0) }
          ])
        ),
      },
    },
  };
}

function buildMetricsGlossary() {
  const glossary = {};
  for (const platform of PLATFORMS) {
    glossary[platform.name] = platform.metricsMapping || {};
  }
  return glossary;
}
```

---

## Chunk 4: Popup Refactor

### Task 4.1: Update popup.html

**Files:**
- Modify: `popup.html`

- [ ] **Add tabs per platform: X, Instagram, LinkedIn, All, Settings**

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>He4rt Analytics</title>
  <link rel="stylesheet" href="popup.css">
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>He4rt Analytics</h1>
    </div>

    <div class="tabs">
      <button class="tab active" data-platform="x">X</button>
      <button class="tab" data-platform="instagram">Instagram</button>
      <button class="tab" data-platform="linkedin">LinkedIn</button>
      <button class="tab" data-platform="all">All</button>
      <button class="tab" data-platform="settings">⚙</button>
    </div>

    <!-- Platform tab templates: X, Instagram, LinkedIn -->
    <div id="tab-platform" class="tab-content platform-content">
      <div class="toolbar">
        <div class="stats-col">
          <span id="platformContentCount" class="stats-label">0 items</span>
          <span id="platformEngagementCount" class="stats-sub">0 engagements</span>
        </div>
        <div class="actions">
          <button id="exportBtn" class="btn btn-sm btn-export" disabled>Export JSON</button>
          <button id="clearPlatformBtn" class="btn btn-sm btn-danger" disabled>Clear</button>
        </div>
      </div>

      <div id="emptyPlatform" class="empty-state">
        <p>No data captured for this platform yet.</p>
        <p class="hint">Set a handle in Settings, then visit the profile on that platform and scroll.</p>
      </div>

      <div id="platformContentList" class="content-list hidden"></div>
    </div>

    <!-- All tab -->
    <div id="tab-all" class="tab-content hidden">
      <div class="toolbar">
        <div class="stats-col">
          <span id="allContentCount" class="stats-label">0 items total</span>
          <span id="allEngagerCount" class="stats-sub">0 unique engagers</span>
        </div>
        <div class="actions">
          <button id="exportAllBtn" class="btn btn-sm btn-export">Export Unified</button>
        </div>
      </div>
      <div id="allSummary" class="all-summary"></div>
      <div id="allByPlatform" class="all-by-platform"></div>
    </div>

    <!-- Settings tab -->
    <div id="tab-settings" class="tab-content hidden">
      <div class="settings-form">
        <div class="handle-row">
          <span class="platform-label">X (Twitter)</span>
          <span class="at-sign">@</span>
          <input type="text" id="handleX" placeholder="He4rtDevs">
        </div>
        <div class="handle-row">
          <span class="platform-label">Instagram</span>
          <span class="at-sign">@</span>
          <input type="text" id="handleInstagram" placeholder="he4rtdevelopers">
        </div>
        <div class="handle-row">
          <span class="platform-label">LinkedIn</span>
          <span class="at-sign">@</span>
          <input type="text" id="handleLinkedin" placeholder="he4rtdevelopers">
        </div>
        <button id="saveHandlesBtn" class="btn">Save Handles</button>
        <button id="clearAllBtn" class="btn btn-danger">Clear All Data</button>
      </div>
    </div>
  </div>

  <script src="popup.js"></script>
</body>
</html>
```

---

### Task 4.2: Rewrite popup.js

**Files:**
- Modify: `popup.js`

- [ ] **Implement multi-tab popup logic**

```js
const PLATFORMS = ['x', 'instagram', 'linkedin'];
const PLATFORM_LABELS = { x: 'Twitter/X', instagram: 'Instagram', linkedin: 'LinkedIn' };

let currentPlatform = 'all';

document.addEventListener('DOMContentLoaded', () => {
  loadHandles();
  setupTabs();
  setupPlatformContentTab();
  setupAllTab();
  setupSettingsTab();
  autoSelectTab();
});

function autoSelectTab() {
  // Try to detect current platform from URL
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs[0]?.url) return;
    const url = tabs[0].url;
    for (const platform of PLATFORMS) {
      const hosts = { x: ['x.com', 'twitter.com'], instagram: ['instagram.com'], linkedin: ['linkedin.com'] };
      if (hosts[platform].some(h => url.includes(h))) {
        switchTab(platform);
        return;
      }
    }
    // Fallback: find platform with most data
    switchTab('all');
  });
}

function setupTabs() {
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => switchTab(tab.dataset.platform));
  });
}

function switchTab(platform) {
  currentPlatform = platform;
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.platform === platform));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.add('hidden'));

  if (PLATFORMS.includes(platform)) {
    document.getElementById('tab-platform').classList.remove('hidden');
    document.getElementById('tab-platform').dataset.currentPlatform = platform;
    renderPlatformTab(platform);
  } else if (platform === 'all') {
    document.getElementById('tab-all').classList.remove('hidden');
    renderAllTab();
  } else if (platform === 'settings') {
    document.getElementById('tab-settings').classList.remove('hidden');
  }
}

function loadHandles() {
  chrome.runtime.sendMessage({ action: 'GET_HANDLES' }, (r) => {
    if (!r?.handles) return;
    for (const platform of PLATFORMS) {
      const el = document.getElementById(`handle${capitalize(platform)}`);
      if (el && r.handles[platform]) el.value = r.handles[platform];
    }
  });
}

function setupSettingsTab() {
  document.getElementById('saveHandlesBtn').addEventListener('click', saveHandles);
  document.getElementById('clearAllBtn').addEventListener('click', clearAll);

  for (const platform of PLATFORMS) {
    const el = document.getElementById(`handle${capitalize(platform)}`);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveHandles(); });
  }
}

function saveHandles() {
  const handles = {};
  for (const platform of PLATFORMS) {
    const el = document.getElementById(`handle${capitalize(platform)}`);
    handles[platform] = el.value.trim().replace(/^@/, '');
  }

  // Check which platforms changed
  chrome.runtime.sendMessage({ action: 'GET_HANDLES' }, (r) => {
    const old = r?.handles || {};
    const changed = PLATFORMS.filter(p => old[p] !== handles[p]);

    if (changed.length > 0) {
      const msg = `Changing handle${changed.length > 1 ? 's' : ''} for: ${changed.join(', ')}. Data for those platform${changed.length > 1 ? 's' : ''} will be cleared. Continue?`;
      if (!confirm(msg)) return;
    }

    chrome.runtime.sendMessage({ action: 'SET_HANDLES', handles }, () => {
      renderPlatformTab(currentPlatform);
    });
  });
}

function clearAll() {
  if (!confirm('Clear all data from all platforms? Handles will be preserved.')) return;
  chrome.runtime.sendMessage({ action: 'CLEAR_ALL' }, () => {
    renderPlatformTab(currentPlatform);
  });
}

function clearPlatform(platform) {
  if (!confirm(`Clear all data for ${PLATFORM_LABELS[platform] || platform}?`)) return;
  chrome.runtime.sendMessage({ action: 'CLEAR_PLATAFORM', platform }, () => {
    renderPlatformTab(platform);
  });
}

function renderPlatformTab(platform) {
  // Request platform-specific data
  chrome.runtime.sendMessage({ action: 'GET_PLATFORM_DATA', platform }, (data) => {
    const items = data?.contentItems || [];
    const engageCount = data?.engagementCount || 0;

    document.getElementById('platformContentCount').textContent = `${items.length} item${items.length !== 1 ? 's' : ''}`;
    document.getElementById('platformEngagementCount').textContent = `${engageCount} engagements`;
    document.getElementById('exportBtn').disabled = items.length === 0;
    document.getElementById('clearPlatformBtn').disabled = items.length === 0;

    const empty = document.getElementById('emptyPlatform');
    const list = document.getElementById('platformContentList');
    if (items.length === 0) {
      empty.classList.remove('hidden');
      list.classList.add('hidden');
      return;
    }
    empty.classList.add('hidden');
    list.classList.remove('hidden');
    list.innerHTML = items.map(item => renderItemCard(platform, item)).join('');
  });
}

function renderItemCard(platform, item) {
  // Simplified card rendering per platform
  const text = item.text || item.caption || '(no text)';
  const date = item.created_at || item.taken_at || '';
  const likes = item.metrics?.likes ?? item.favorite_count ?? 0;
  return `
    <div class="item-card item-${platform}">
      <div class="item-top">
        <span class="item-platform-badge">${PLATFORM_LABELS[platform] || platform}</span>
        <span class="item-date">${formatDate(date)}</span>
      </div>
      <div class="item-text">${escapeHtml(text)}</div>
      <div class="item-metrics">
        <span><strong>${fmt(likes)}</strong> likes</span>
      </div>
    </div>
  `;
}

function renderAllTab() {
  chrome.runtime.sendMessage({ action: 'GET_EXPORT' }, (data) => {
    if (!data) return;
    const unified = data.unified;
    const summary = unified?.summary;

    document.getElementById('allContentCount').textContent = `${summary?.all?.total_content || 0} items total`;
    document.getElementById('allEngagerCount').textContent = `${summary?.all?.unique_engagers || 0} unique engagers`;

    const container = document.getElementById('allByPlatform');
    container.innerHTML = Object.entries(summary?.by_platform || {}).map(([platform, stats]) => `
      <div class="platform-summary">
        <strong>${PLATFORM_LABELS[platform] || platform}</strong>: ${stats.content || 0} items
      </div>
    `).join('');
  });
}

function setupPlatformContentTab() {
  document.getElementById('exportBtn').addEventListener('click', handleExport);
  document.getElementById('clearPlatformBtn').addEventListener('click', () => {
    const platform = document.getElementById('tab-platform').dataset.currentPlatform;
    clearPlatform(platform);
  });
  document.getElementById('exportAllBtn').addEventListener('click', handleExport);
}

function handleExport() {
  chrome.runtime.sendMessage({ action: 'GET_EXPORT' }, (data) => {
    if (!data) return;
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const handle = data.meta?.handles?.x || 'export';
    a.href = url;
    a.download = `analytics-${handle}-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });
}

function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function formatDate(str) { /* from current popup.js */ }
function fmt(n) { /* from current popup.js */ }
function escapeHtml(s) { /* from current popup.js */ }
```

- [ ] **Keep existing utility functions** (formatDate, fmt, escapeHtml) unchanged

---

## Chunk 5: Popup CSS Updates

### Task 5.1: Update popup.css

**Files:**
- Modify: `popup.css`

- [ ] **Add platform badges and settings form styles**

```css
/* Platform tabs */
.tab { /* keep existing, no change needed */ }

/* Platform badge on items */
.item-platform-badge {
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 4px;
  background: #333;
  color: #ccc;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

/* Settings tab */
.settings-form {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.settings-form .handle-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.settings-form .platform-label {
  width: 80px;
  font-size: 11px;
  color: #888;
  text-align: right;
}

/* All tab */
.all-summary {
  padding: 12px;
}

.all-by-platform {
  padding: 0 12px;
}

.platform-summary {
  padding: 6px 0;
  border-bottom: 1px solid #222;
}
```

---

## Chunk 6: Final Integration

### Task 6.1: Verify manifest and module system

- [ ] **Verify `type: module` is compatible**
  - Chrome MV3 supports `type: module` in service workers since Chrome 106+.
  - Confirm background.js starts correctly: load extension, check `chrome://extensions` service worker status.

- [ ] **Verify imports work at runtime**
  - After loading the unpacked extension, open dev tools for the service worker and check console for import errors.

- [ ] **Test basic interception on x.com**
  - Set handle for X, navigate to x.com/He4rtDevs, scroll, confirm data appears in popup.

### Task 6.2: Clean up CONTEXT.md

- [ ] Ensure CONTEXT.md glossary is accurate with all terms settled
  
---

## Verification

1. Load extension in `chrome://extensions/` with developer mode
2. Open service worker console — check for import/registration errors
3. Visit `x.com/He4rtDevs` — confirm interception works (tweets captured)
4. Open popup — confirm X tab shows tweets, All tab shows summary
5. Set Instagram handle — confirm it saves and doesn't clear X data
6. Clear X data via `CLEAR_PLATAFORM` — confirm only X data is cleared
7. Export — confirm JSON has `meta`, `per_platform.x`, `per_platform.instagram`, `unified`
8. Visit `instagram.com` — confirm interceptor fires (check raw endpoint tab)
