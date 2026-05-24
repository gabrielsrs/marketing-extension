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
      feedOrder: [],
    };
  },

  setPageUrl(url) {
    this._pageUrl = url;
  },

  processPayload(payload, endpoint, platformStore, handles, url) {   
    this._trackedHandle = (handles?.[this.name] || '').toLowerCase();
    const ep = endpoint || this._extractEndpoint(url);
    if (ep === 'feedDashOrganizationalPageUpdates') {
      this._processFeedUpdates(payload, platformStore);
    }
  },

  _extractEndpoint(url) {
    if (!url) return null;
    try {
      const u = new URL(url);
      const queryId = u.searchParams.get('queryId');
      if (!queryId) return null;
      const prefix = queryId.split('.')[0];
      if (prefix === 'voyagerFeedDashOrganizationalPageUpdates') {
        return 'feedDashOrganizationalPageUpdates';
      }
      return prefix;
    } catch {
      return null;
    }
  },

  _processFeedUpdates(payload, platformStore) {
    const data = payload?.data?.data;
    if (!data) return;

    const feedKey = Object.keys(data).find(k => data[k]?.['*elements']);
    if (!feedKey) return;

    const feed = data[feedKey];
    const elements = feed['*elements'] || [];
    const included = payload.included || [];
    if (!elements.length) return;

    const byEntityUrn = {};
    for (const item of included) {
      if (item.entityUrn) byEntityUrn[item.entityUrn] = item;
    }

    for (const elementUrn of elements) {
      const update = byEntityUrn[elementUrn];
      if (!update || update.$type !== 'com.linkedin.voyager.dash.feed.Update') continue;
      if (platformStore.posts[elementUrn]) continue;

      const activityIdMatch = elementUrn.match(/urn:li:activity:(\d+)/);
      if (!activityIdMatch) continue;
      const activityId = activityIdMatch[1];

      const post = this._extractPost(update, elementUrn, byEntityUrn);
      if (!post) continue;

      const handle = this._trackedHandle;
      if (handle) {
        const authorMatch = post.author.name.toLowerCase().includes(handle);
        const repostMatch = post.reposted_by && post.reposted_by.name.toLowerCase().includes(handle);
        if (!authorMatch && !repostMatch) continue;
      }

      if (!platformStore.accountInfo && post.author.name) {
        platformStore.accountInfo = {
          name: post.author.name,
          urn: post.author.urn,
          vanity_name: post.author.vanity_name || '',
          avatar_url: post.author.avatar_url || '',
          headline: post.author.headline || '',
        };
      }

      platformStore.posts[elementUrn] = post;
      platformStore.feedOrder.push(elementUrn);
    }
  },

  _extractPost(update, elementUrn, byEntityUrn) {
    const actor = update.actor || {};
    const commentary = update.commentary;
    const header = update.header;
    const content = update.content || {};

    const isRepost = !!(header?.text?.text && header.text.text.includes('reposted'));

    const authorName = actor.name?.text || '';
    const authorUrn = actor.backendUrn || '';

    let companyUrn = '';
    let avatarVectorImage = null;
    const imgDetail = actor.image?.attributes?.[0]?.detailData;
    if (imgDetail) {
      const companyLogo = imgDetail.nonEntityCompanyLogo;
      if (companyLogo) {
        companyUrn = companyLogo['*company'] || '';
        avatarVectorImage = companyLogo.vectorImage;
      }
      if (!avatarVectorImage) {
        const profilePic = imgDetail.nonEntityProfilePicture || imgDetail.profilePicture;
        avatarVectorImage = profilePic?.vectorImage;
      }
    }

    const company = companyUrn ? byEntityUrn[companyUrn] : null;
    const vanityName = company?.url ? company.url.replace(/\/$/, '').split('/').pop() || '' : '';

    const avatarUrl = this._buildImageUrl(avatarVectorImage);

    const text = commentary?.text?.text || '';

    const actorDescription = actor.description?.text || '';
    const actorSubDesc = actor.subDescription?.text || '';

    const metrics = this._extractMetrics(update, byEntityUrn);

    const hashtags = this._extractHashtags(commentary, byEntityUrn);

    const media = this._extractMedia(content.imageComponent);

    const post = {
      id: elementUrn,
      activity_urn: update.metadata?.backendUrn || `urn:li:activity:${elementUrn.match(/urn:li:activity:(\d+)/)?.[1] || ''}`,
      share_urn: update.metadata?.shareUrn || '',
      text,
      type: isRepost ? 'repost' : 'original',
      timestamp_text: actorSubDesc,
      created_at: null,
      author: {
        name: authorName,
        urn: authorUrn,
        headline: actorDescription,
        avatar_url: avatarUrl,
        vanity_name: vanityName,
      },
      metrics,
      hashtags,
      media,
      source: 'company_feed',
    };

    if (isRepost) {
      const headerText = header.text?.text || '';
      const reposterName = headerText.replace(/\s+reposted this.*$/, '');
      post.reposted_by = {
        name: reposterName || authorName,
        original_author: authorName,
        original_urn: authorUrn,
        text: headerText,
      };
    }

    return post;
  },

  _extractMetrics(update, byEntityUrn) {
    const metrics = { like_count: 0, comment_count: 0, share_count: 0, total_reactions: 0, reaction_breakdown: {} };

    const socialDetailRef = update['*socialDetail'];
    if (!socialDetailRef) return metrics;

    const socialDetail = byEntityUrn[socialDetailRef];
    if (!socialDetail) return metrics;

    const countsRef = socialDetail['*totalSocialActivityCounts'];
    if (!countsRef) return metrics;

    const counts = byEntityUrn[countsRef];
    if (!counts) return metrics;

    metrics.like_count = counts.numLikes || 0;
    metrics.comment_count = counts.numComments || 0;
    metrics.share_count = counts.numShares || 0;
    metrics.total_reactions = counts.numLikes || 0;

    if (counts.reactionTypeCounts) {
      const breakdown = {};
      for (const r of counts.reactionTypeCounts) {
        breakdown[r.reactionType] = r.count;
      }
      metrics.reaction_breakdown = breakdown;
    }

    return metrics;
  },

  _extractHashtags(commentary, byEntityUrn) {
    if (!commentary?.text?.attributesV2) return [];
    const tags = new Set();
    for (const attr of commentary.text.attributesV2) {
      const hashtagRef = attr.detailData?.['*hashtag'];
      if (hashtagRef) {
        const entity = byEntityUrn[hashtagRef];
        if (entity?.trackingUrn) {
          const tag = entity.trackingUrn.replace(/^urn:li:hashtag:/, '');
          tags.add(tag);
        }
      }
    }
    return [...tags];
  },

  _extractMedia(imageComponent) {
    if (!imageComponent?.images) return [];
    return imageComponent.images.map(img => {
      const attr = img.attributes?.[0];
      const vectorImage = attr?.detailData?.vectorImage;
      const url = this._buildImageUrl(vectorImage);
      let width = 0;
      let height = 0;
      if (vectorImage?.artifacts?.length) {
        const best = vectorImage.artifacts.reduce((a, b) => (a.width > b.width ? a : b));
        width = best.width || 0;
        height = best.height || 0;
      }
      return { type: 'image', url, width, height };
    });
  },

  _buildImageUrl(vectorImage) {
    if (!vectorImage?.rootUrl || !vectorImage?.artifacts?.length) return '';
    const preferredPrefixes = ['image-high-res', 'shrink_1280', 'shrink_800', 'shrink_480', 'shrink_160'];
    for (const prefix of preferredPrefixes) {
      const art = vectorImage.artifacts.find(a => a.fileIdentifyingUrlPathSegment.startsWith(prefix));
      if (art) return vectorImage.rootUrl + art.fileIdentifyingUrlPathSegment;
    }
    return vectorImage.rootUrl + vectorImage.artifacts[0].fileIdentifyingUrlPathSegment;
  },

  buildContentItems(platformStore) {
    if (!platformStore) return [];
    return (platformStore.feedOrder || [])
      .map(id => platformStore.posts[id])
      .filter(Boolean);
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
      like_count: items.reduce((s, p) => s + (p.metrics?.like_count || 0), 0),
      comment_count: items.reduce((s, p) => s + (p.metrics?.comment_count || 0), 0),
      share_count: items.reduce((s, p) => s + (p.metrics?.share_count || 0), 0),
    };
  },

  metricsMapping: {
    likes: 'like_count',
    comments: 'comment_count',
    shares: 'share_count',
  },
};
