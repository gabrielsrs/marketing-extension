export const PlatformInstagram = {
  name: 'instagram',
  displayName: 'Instagram',
  hostnames: ['instagram.com'],
  urlPatterns: [/\/api\/v1\//, /\/graphql\/query/],

  initStore() {
    return {
      posts: {},
      likers: {},
      accountInfo: null,
    };
  },

  processPayload(payload, endpoint, platformStore) {
    // TODO: Instagram payload parsing
    // Endpoints to investigate:
    // - /api/v1/users/{id}/feed/  (user posts)
    // - /api/v1/media/{id}/likers/  (likers list)
    // - /api/v1/users/{id}/info/  (profile metadata)
    // - /graphql/query with query_hash for web feed
  },

  buildContentItems(platformStore) {
    return Object.values(platformStore.posts || {});
  },

  buildEngagements(platformStore) {
    return platformStore.likers || {};
  },

  buildProfile(platformStore) {
    return platformStore.accountInfo || null;
  },

  computeSummary(platformStore) {
    const items = this.buildContentItems(platformStore);
    return {
      content: items.length,
      like_count: items.reduce((s, t) => s + (t.metrics?.like_count || 0), 0),
      comment_count: items.reduce((s, t) => s + (t.metrics?.comment_count || 0), 0),
      saved_count: items.reduce((s, t) => s + (t.metrics?.saved_count || 0), 0),
      play_count: items.reduce((s, t) => s + (t.metrics?.play_count || 0), 0),
    };
  },

  metricsMapping: {
    likes: 'like_count',
    comments: 'comment_count',
    shares: 'saved_count',
    views: 'play_count',
  },
};
