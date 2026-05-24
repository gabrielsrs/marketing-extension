const BPR_FEED_PREFIX = 'feedDashOrganizationalPageUpdates';
const PROCESSED_GUIDS = new Set();

function unescapeHtml(str) {
  return str.replace(/&quot;/g, '"').replace(/&#92;u/g, '\\u').replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c)).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'");
}

function normalizeKeys(obj) {
  if (obj === null || obj === undefined || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(normalizeKeys);
  const normalized = {};
  for (const [key, value] of Object.entries(obj)) {
    normalized[key.trim()] = normalizeKeys(value);
  }
  return normalized;
}

function processBprElement(codeEl) {
  const id = codeEl.id;
  if (!id || !id.startsWith('bpr-guid-')) return;
  const guid = id.replace('bpr-guid-', '');
  if (PROCESSED_GUIDS.has(guid)) return;
  PROCESSED_GUIDS.add(guid);

  try {
    const raw = codeEl.textContent;
    if (!raw || raw.length < 50) return;
    const unescaped = unescapeHtml(raw);
    const parsed = JSON.parse(unescaped);
    const normalized = normalizeKeys(parsed);

    const innerData = normalized?.data?.data;
    if (!innerData) return;

    const feedKey = Object.keys(innerData).find(k =>
      k.startsWith(BPR_FEED_PREFIX) && innerData[k]?.['*elements']
    );
    if (!feedKey) return;

    const elements = innerData[feedKey]?.['*elements'];
    if (!elements || !elements.length) return;

    chrome.runtime.sendMessage({
      action: 'GRAPHQL_CAPTURED',
      platform: 'linkedin',
      endpoint: 'feedDashOrganizationalPageUpdates',
      url: `https://www.linkedin.com/bpr/${feedKey}`,
      payload: normalized,
      timestamp: new Date().toISOString(),
      pageUrl: window.location.href,
    });
  } catch (e) {
    console.debug('[Content] BPR parse error:', guid, e.message);
  }
}

function scanBprElements() {
  const codes = document.querySelectorAll('code[id^="bpr-guid-"]');
  for (const el of codes) processBprElement(el);
}

const observer = new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    for (const node of mutation.addedNodes) {
      if (node.nodeType === 1) {
        if (node.tagName === 'CODE' && node.id?.startsWith('bpr-guid-')) {
          processBprElement(node);
        } else if (node.querySelectorAll) {
          const nested = node.querySelectorAll('code[id^="bpr-guid-"]');
          for (const el of nested) processBprElement(el);
        }
      }
    }
  }
});

if (document.documentElement) {
  observer.observe(document.documentElement, { childList: true, subtree: true });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', scanBprElements);
} else {
  scanBprElements();
}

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
