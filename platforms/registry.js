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
