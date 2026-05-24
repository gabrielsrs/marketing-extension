const API_INDICATORS = ['/api/', '/graphql/', '/voyager/'];

const PLATFORM_HOSTNAMES = {
  'x.com': 'x',
  'twitter.com': 'x',
  'instagram.com': 'instagram',
  'linkedin.com': 'linkedin',
};

function extractHostname(url) {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    try {
      return new URL(url, window.location.origin).hostname.replace(/^www\./, '');
    } catch {
      return null;
    }
  }
}

function isCapturable(url) {
  const hostname = extractHostname(url);
  return hostname && PLATFORM_HOSTNAMES[hostname] && API_INDICATORS.some(ind => url.includes(ind)) ? hostname : null;
}

function postCapture(platform, url, payload) {
  try {
    const target = window !== window.top ? window.top : window;
    target.postMessage({
      type: 'API_RESPONSE_CAPTURED',
      platform,
      url,
      payload,
    }, '*');
  } catch (e) {
    console.error('[Interceptor] postMessage failed:', e);
  }
}

const ORIGINAL_FETCH = window.fetch;

window.fetch = function(...args) {
  const [resource] = args;
  const url = typeof resource === 'string' ? resource : resource?.url || '';
  const hostname = isCapturable(url);

  if (hostname) {
    const platform = PLATFORM_HOSTNAMES[hostname];
    return ORIGINAL_FETCH.apply(this, args).then(async (response) => {
      try {
        const clone = response.clone();
        const payload = await clone.json();
        postCapture(platform, url, payload);
      } catch (e) {
        console.debug('[Interceptor] fetch parse error:', url, e.message);
      }
      return response;
    });
  }

  return ORIGINAL_FETCH.apply(this, args);
};

const ORIGINAL_XHR_OPEN = XMLHttpRequest.prototype.open;
const ORIGINAL_XHR_SEND = XMLHttpRequest.prototype.send;

XMLHttpRequest.prototype.open = function(method, url, ...rest) {  
  function absoluteUrl(){
    if (typeof url === 'string') {
      try {
        absoluteUrl = new URL(url, window.location.origin).href;
        url = absoluteUrl
        return absoluteUrl
      } catch {
        return String(url || '');
      }
    } else {
      return url?.href || String(url || '');
    }
  }

  const strUrl = absoluteUrl()
  const hostname = isCapturable(strUrl);

  this._xhrMethod = method;
  this._xhrUrl = strUrl;
  this._xhrCapture = hostname ? PLATFORM_HOSTNAMES[hostname] : null;

  return ORIGINAL_XHR_OPEN.call(this, method, url, ...rest);
};

XMLHttpRequest.prototype.send = function(...args) {
  if (this._xhrCapture) {
    const platform = this._xhrCapture;
    const url = this._xhrUrl;
    const captureResponseType = this.responseType;

    this.addEventListener('load', async function() {
      try {
        async function getRawResponse() {
          if (!captureResponseType || captureResponseType === 'text') {
            return this.responseText;
          }

          if (captureResponseType === 'json') {
            return JSON.stringify(this.response);
          }

          if (this.response instanceof Blob) {
            return await this.response.text();
          }

          return String(this.response);
        }
        
        const raw = await getRawResponse.call(this)
        const payload = JSON.parse(raw);
        postCapture(platform, url, payload);
      } catch (e) {
        console.debug('[Interceptor] XHR parse error:', url, captureResponseType, e.message);
      }
    });
  }
  return ORIGINAL_XHR_SEND.apply(this, args);
};
