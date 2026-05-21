# He4rt Analytics

Browser extension that passively intercepts social network API responses to track community engagement. Designed to export structured JSON for ingestion into the He4rt Hub Laravel app.

## Language

**Interceptor**:
A single generic fetch/XHR monkey-patch injected in MAIN world. Captures API responses from any supported social network domain by matching hostname-based URL patterns, then routes raw payloads to the content script via `postMessage`.
_Avoid_: Per-platform interceptors, multiple patches

**Platform**:
A supported social network whose API responses can be passively captured. Currently: Twitter/X. Target: Instagram, LinkedIn.
_Avoid_: Social network, site, service

**Sniffer**:
The passive interception pattern: monkey-patch browser APIs (fetch, XHR), clone the response without consuming it, extract relevant data, forward via message passing. Runs entirely in the page context to avoid detection by anti-bot measures.

**Export envelope**:
The JSON object returned by `GET_EXPORT`. Contains two parallel sections: a **unified schema** (normalized across platforms for Laravel ingestion) and **per-platform payloads** (raw, full-fidelity data for archival/debugging). Either section can be removed without affecting the other.

**Platform adapter**:
A self-contained ES module (one file per platform, e.g. `platforms/platform-x.js`) that exports hostnames, URL matchers, payload processors, content extractors, and export builders. Registered into a central `PLATFORMS` array at import time. Each adapter maintains its own sub-store of parsed data.

**Handle**:
The username/screen name used to identify the tracked community on a specific platform. Configured per-platform — e.g., `"He4rtDevs"` on X, `"he4rtdevelopers"` on Instagram. Stored in `store.handles[x]` etc.

**Account info**:
Metadata about the tracked community's profile on a platform, discovered passively by the sniffer (screen_name, name, description, followers, avatar). Stored per-platform in each adapter's sub-store, distinct from the handle configuration.

## Message protocol

| Action | From | Purpose |
|---|---|---|
| `API_RESPONSE_CAPTURED` | interceptor → content | Raw payload, includes `platform` field |
| `GRAPHQL_CAPTURED` | content → bg | Same payload relayed; `pageUrl` added |
| `SET_HANDLES` | popup → bg | Per-platform handle map (replaces `SET_HANDLE`) |
| `GET_HANDLES` | popup → bg | Returns current per-platform handles |
| `CLEAR_PLATAFORM` | popup → bg | Clears data for a specific platform |
| `GET_EXPORT` | popup → bg | Unified + per-platform export sections |
| `GET_TWEETS` | popup → bg | Kept for backwards compat, may be generalized |

*`CLEAR_ALL` kept for clearing everything except handles.*

**Platform registry**:
A module (`platforms/registry.js`) maintaining the `PLATFORMS` array and providing `registerPlatform()`. The background imports all platform adapters as ES modules and registers them at initialization. Background iterates the registry to route incoming payloads and build exports.
