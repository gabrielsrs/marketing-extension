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
      } catch (e) {}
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
      } catch (e) {}
    });
  }
  return ORIGINAL_XHR_SEND.apply(this, args);
};

function extractHostname(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); }
  catch { return null; }
}
