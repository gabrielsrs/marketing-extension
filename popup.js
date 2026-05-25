const PLATFORMS = ['x', 'instagram', 'linkedin'];
const PLATFORM_LABELS = { x: 'Twitter/X', instagram: 'Instagram', linkedin: 'LinkedIn' };
const PLATFORM_HOSTS = { x: ['x.com', 'twitter.com'], instagram: ['instagram.com'], linkedin: ['linkedin.com'] };

document.addEventListener('DOMContentLoaded', () => {
  setupTabs();
  setupSettingsTab();
  setupPlatformTab();
  setupAllTab();

  loadHandles();
  autoSelectTab();
});

function setupTabs() {
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => switchTab(tab.dataset.platform));
  });
}

function switchTab(platform) {
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.platform === platform));

  document.querySelectorAll('.tab-content').forEach(c => c.classList.add('hidden'));

  if (PLATFORMS.includes(platform)) {
    const tab = document.getElementById('tab-platform');
    tab.classList.remove('hidden');
    tab.dataset.currentPlatform = platform;
    renderPlatformTab(platform);
  } else if (platform === 'all') {
    document.getElementById('tab-all').classList.remove('hidden');
    renderAllTab();
  } else if (platform === 'settings') {
    document.getElementById('tab-settings').classList.remove('hidden');
  }
}

function autoSelectTab() {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs[0]?.url) {
      switchTab('all');
      return;
    }
    const url = tabs[0].url;
    for (const platform of PLATFORMS) {
      if (PLATFORM_HOSTS[platform].some(h => url.includes(h))) {
        switchTab(platform);
        return;
      }
    }
    switchTab('all');
  });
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

  chrome.runtime.sendMessage({ action: 'GET_HANDLES' }, (r) => {
    const old = r?.handles || {};
    const changed = PLATFORMS.filter(p => old[p] !== handles[p]);

    if (changed.length > 0) {
      if (!confirm(`Changing handle${changed.length > 1 ? 's' : ''} for: ${changed.join(', ')}. Data for those platform${changed.length > 1 ? 's' : ''} will be cleared. Export first if needed. Continue?`)) return;
    }

    chrome.runtime.sendMessage({ action: 'SET_HANDLES', handles }, () => {
      if (PLATFORMS.includes(document.getElementById('tab-platform').dataset.currentPlatform)) {
        renderPlatformTab(document.getElementById('tab-platform').dataset.currentPlatform);
      }
    });
  });
}

function setupPlatformTab() {
  document.getElementById('exportBtn').addEventListener('click', handleExport);
  document.getElementById('clearPlatformBtn').addEventListener('click', () => {
    const platform = document.getElementById('tab-platform').dataset.currentPlatform;
    if (!confirm(`Clear all data for ${PLATFORM_LABELS[platform] || platform}?`)) return;
    chrome.runtime.sendMessage({ action: 'CLEAR_PLATAFORM', platform }, () => {
      renderPlatformTab(platform);
    });
  });
}

function renderPlatformTab(platform) {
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

function countComments(c) {
  if (!c || !c.length) return 0;
  let total = c.length;
  for (const item of c) {
    total += countComments(item.replies);
  }
  return total;
}

function renderItemCard(platform, item) {
  const text = item.text || item.caption || '(no text)';
  const date = item.created_at || item.taken_at || item.timestamp_text || '';
  const likes = item.metrics?.favorite_count || item.metrics?.like_count || 0;
  return `
    <div class="item-card item-${platform}">
      <div class="item-top">
        <span class="platform-badge badge-${platform}">${PLATFORM_LABELS[platform] || platform}</span>
        <span class="item-date">${formatDate(date, platform)}</span>
      </div>
      <div class="item-text">${escapeHtml(text)}</div>
      <div class="item-metrics">
        ${platform === 'linkedin' ? `
          <span title="Captured: ${item.engagers?.reactions?.length || 0} of ${item.metrics?.like_count || 0} total"><strong>${item.engagers?.reactions?.length || 0}/${item.metrics?.like_count || 0}</strong> reactions</span>
          <span title="Captured: ${item.engagers?.reposts?.length || 0} of ${item.metrics?.share_count || 0} total"><strong>${item.engagers?.reposts?.length || 0}/${item.metrics?.share_count || 0}</strong> reposts</span>
          <span title="Captured: ${countComments(item.engagers?.comments) || 0} of ${item.metrics?.comment_count || 0} total"><strong>${countComments(item.engagers?.comments) || 0}/${item.metrics?.comment_count || 0}</strong> comments</span>
        ` : `
          <span><strong>${fmt(likes)}</strong> likes</span>
        `}
      </div>
    </div>
  `;
}

function setupAllTab() {
  document.getElementById('exportAllBtn').addEventListener('click', handleExport);
}

function renderAllTab() {
  chrome.runtime.sendMessage({ action: 'GET_EXPORT' }, (data) => {
    if (!data) return;
    const summary = data.unified?.summary;

    document.getElementById('allContentCount').textContent = `${summary?.all?.total_content || 0} items total`;
    document.getElementById('allEngagerCount').textContent = `${summary?.all?.unique_engagers || 0} unique engagers`;

    const container = document.getElementById('allByPlatform');
    const platformSummary = summary?.by_platform || {};
    const platformNames = Object.keys(platformSummary);

    if (platformNames.length === 0) {
      container.innerHTML = '<div class="empty-state"><p>No data yet across any platform.</p></div>';
      return;
    }

    container.innerHTML = platformNames.map(p => `
      <div class="platform-summary">
        <span class="platform-badge badge-${p}">${PLATFORM_LABELS[p] || p}</span>
        <span class="platform-stat">${platformSummary[p].content || 0} items</span>
      </div>
    `).join('');
  });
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

function clearAll() {
  if (!confirm('Clear all data from all platforms? Handles will be preserved.')) return;
  chrome.runtime.sendMessage({ action: 'CLEAR_ALL' }, () => {
    if (document.getElementById('tab-platform').dataset.currentPlatform) {
      renderPlatformTab(document.getElementById('tab-platform').dataset.currentPlatform);
    }
  });
}

function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

function formatDate(str, platform) {
  if (platform === 'linkedin') {
    const strList = str.split(" ");
    const markerIndex = strList.findLastIndex(marker => marker === "•");
    return strList.slice(0, markerIndex).toString().replaceAll(",", " ");
  }

  try {
    const d = new Date(str);
    const day = d.getDate().toString().padStart(2, '0');
    const mon = (d.getMonth() + 1).toString().padStart(2, '0');
    const h = d.getHours().toString().padStart(2, '0');
    const m = d.getMinutes().toString().padStart(2, '0');
    return `${day}/${mon} ${h}:${m}`;
  } catch { return str; }
}

function fmt(n) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
  return String(n);
}

function escapeHtml(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}
