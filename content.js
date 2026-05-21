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
