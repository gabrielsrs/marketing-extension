export const PlatformLinkedin = {
  name: 'linkedin',
  displayName: 'LinkedIn',
  hostnames: ['linkedin.com'],
  urlPatterns: [/\/voyager\/api\//],

  initStore() {
    return {
      posts: {},
      reactions: {},
      accountInfo: null,
    };
  },

  processPayload(payload, endpoint, platformStore) {
    // TODO: LinkedIn payload parsing
    // Endpoints to investigate:
    // - /voyager/api/feed/updates (feed posts)
    // - /voyager/api/graphql (some LinkedIn GraphQL)
    // - /voyager/api/identity/profiles/{id}/profileView
  },

  buildContentItems(platformStore) {
    return Object.values(platformStore.posts || {});
  },

  buildEngagements(platformStore) {
    return platformStore.reactions || {};
  },

  buildProfile(platformStore) {
    return platformStore.accountInfo || null;
  },

  computeSummary(platformStore) {
    const items = this.buildContentItems(platformStore);
    return {
      content: items.length,
      reactionCount: items.reduce((s, t) => s + (t.metrics?.reactionCount || 0), 0),
      impressionCount: items.reduce((s, t) => s + (t.metrics?.impressionCount || 0), 0),
    };
  },

  metricsMapping: {
    likes: 'reactionCount',
    comments: 'commentsSummary.total',
    shares: 'sharesSummary.total',
    views: 'impressionCount',
  },
};
