import { registerPlatform, PLATFORMS, getPlatformByHostname } from './platforms/registry.js';
import { PlatformX } from './platforms/platform-x.js';
import { PlatformInstagram } from './platforms/platform-instagram.js';
import { PlatformLinkedin } from './platforms/platform-linkedin.js';

registerPlatform(PlatformX);
registerPlatform(PlatformInstagram);
registerPlatform(PlatformLinkedin);

let store;

(async () => {
  const [localStorage, sessionStore] = await Promise.all([
    chrome.storage.local.get(['handles']),
    chrome.storage.session.get(['capturedData']),
  ]);

  store = {
    handles: localStorage.handles || {},
    platforms: sessionStore.capturedData || {},
    lastUpdated: null,
  };
  
})();



function persistPlatforms() {
  chrome.storage.session.set({ capturedData: store.platforms });
}

function getPlatformStore(platformName) {
  if (!store.platforms[platformName]) {
    const platform = PLATFORMS.find(p => p.name === platformName);
    if (!platform) return null;
    store.platforms[platformName] = platform.initStore();
  }
  return store.platforms[platformName];
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('[Background] GRAPHQL_CAPTURED received:', request.platform, request.url?.substring(0, 80));
  if (request.action === 'GRAPHQL_CAPTURED') {
    try {
      const hostname = new URL(request.url).hostname.replace(/^www\./, '');
      const platform = getPlatformByHostname(hostname);
      if (!platform) {
        sendResponse({ success: false, error: 'unknown platform' });
        return true;
      }

      const platformStore = getPlatformStore(platform.name);
      platform.setPageUrl(request.pageUrl);
      platform.processPayload(request.payload, request.endpoint, platformStore, store.handles, request.url);

      store.lastUpdated = request.timestamp;
      persistPlatforms();
      sendResponse({ success: true });
    } catch (e) {
      console.error('[Analytics] Error processing payload:', e);
      sendResponse({ success: false, error: e.message });
    }
    return true;
  }

  if (request.action === 'SET_HANDLES') {
    const oldHandles = { ...store.handles };
    store.handles = request.handles;
    chrome.storage.local.set({ handles: request.handles });

    for (const platformName of Object.keys(store.platforms)) {
      if (oldHandles[platformName] !== store.handles[platformName]) {
        const platform = PLATFORMS.find(p => p.name === platformName);
        store.platforms[platformName] = platform ? platform.initStore() : undefined;
      }
    }

    persistPlatforms();
    sendResponse({ success: true });
    return true;
  }

  if (request.action === 'GET_HANDLES') {
    sendResponse({ handles: store.handles });
    return true;
  }

  if (request.action === 'GET_PLATFORM_DATA') {
    const ps = store.platforms[request.platform];
    if (!ps) {
      sendResponse({ contentItems: [], engagementCount: 0 });
      return true;
    }
    const platform = PLATFORMS.find(p => p.name === request.platform);
    if (!platform) {
      sendResponse({ contentItems: [], engagementCount: 0 });
      return true;
    }
    const items = platform.buildContentItems(ps);
    const engs = platform.buildEngagements(ps);
    const engCount = typeof engs === 'object' ? Object.keys(engs).length : 0;
    sendResponse({ contentItems: items, engagementCount: engCount, store: ps });
    return true;
  }

  if (request.action === 'GET_EXPORT') {
    sendResponse(buildExportJSON());
    return true;
  }

  if (request.action === 'CLEAR_PLATAFORM') {
    delete store.platforms[request.platform];
    persistPlatforms();
    sendResponse({ success: true });
    return true;
  }

  if (request.action === 'CLEAR_ALL') {
    const handles = store.handles;
    store = { handles, platforms: {}, lastUpdated: null };
    persistPlatforms();
    sendResponse({ success: true });
    return true;
  }

  return true;
});

function buildExportJSON() {
  const profiles = {};
  const perPlatform = {};
  const byPlatformSummary = {};
  const unifiedAgg = {};
  let totalContent = 0;
  const uniqueEngagers = new Set();

  for (const platform of PLATFORMS) {
    const ps = store.platforms[platform.name];
    if (!ps) continue;

    const content = platform.buildContentItems(ps);
    const engs = platform.buildEngagements(ps);
    const profile = platform.buildProfile(ps);
    const summary = platform.computeSummary ? platform.computeSummary(ps) : { content: (content || []).length };

    if (profile) profiles[platform.name] = profile;
    totalContent += (content || []).length;

    perPlatform[platform.name] = { content, engagements: engs };
    byPlatformSummary[platform.name] = summary;

    const mapping = platform.metricsMapping || {};
    for (const [unifiedName, fieldPath] of Object.entries(mapping)) {
      const val = getField(summary, fieldPath);
      if (typeof val === 'number') {
        unifiedAgg[unifiedName] = (unifiedAgg[unifiedName] || 0) + val;
      }
    }

    if (platform.name === 'x') {
      Object.values(engs || {}).flat().forEach(u => {
        if (u?.rest_id) uniqueEngagers.add(u.rest_id);
      });
      Object.values(ps.communityReplies || {}).forEach(r => {
        if (r?.author?.rest_id) uniqueEngagers.add(r.author.rest_id);
      });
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
          total_content: totalContent,
          ...unifiedAgg,
          unique_engagers: uniqueEngagers.size,
        },
        by_platform: byPlatformSummary,
      },
    },
  };
}

function getField(obj, path) {
  if (!path || !obj) return undefined;
  const parts = path.split('.');
  let val = obj;
  for (const part of parts) {
    if (val == null) return undefined;
    val = val[part];
  }
  return val;
}

function buildMetricsGlossary() {
  const glossary = {};
  for (const platform of PLATFORMS) {
    glossary[platform.name] = platform.metricsMapping || {};
  }
  return glossary;
}
