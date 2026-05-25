export const PlatformLinkedin = {
  name: 'linkedin',
  displayName: 'LinkedIn',
  hostnames: ['linkedin.com'],
  urlPatterns: [/\/voyager\/api\//],

  initStore() {
    return {
      posts: {},
      reactions: {},
      reposts: {},
      comments: {},
      commentReactions: {},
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
    if (ep === 'socialDashReactions') {
      this._processReactions(payload, platformStore, url);
    }
    if (ep === 'feedDashReshareFeed') {
      this._processReposts(payload, platformStore, url);
    }
    if (ep === 'socialDashComments') {
      this._processComments(payload, platformStore, url);
    }
  },

  _extractEndpoint(url) {
    if (!url) return null;
    try {
      const u = new URL(url);
      const queryId = u.searchParams.get('queryId');
      if (!queryId) return null;
      const prefix = queryId.split('.')[0];
      const map = {
        'voyagerFeedDashOrganizationalPageUpdates': 'feedDashOrganizationalPageUpdates',
        'voyagerSocialDashReactions': 'socialDashReactions',
        'voyagerFeedDashReshareFeed': 'feedDashReshareFeed',
        'voyagerSocialDashComments': 'socialDashComments',
      };
      return map[prefix] || prefix;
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

  _processReactions(payload, platformStore, url) {
    const data = payload?.data?.data?.socialDashReactionsByReactionType;
    if (!data) return;

    let activityUrn = null;
    try {
      const u = new URL(url);
      const vars = u.searchParams.get('variables') || '';
      const match = vars.match(/threadUrn:(urn:li:comment:\([^)]+\))/) || vars.match(/threadUrn:([^,)]+)/);
      if (match) activityUrn = decodeURIComponent(match[1]);
    } catch { return; }
    if (!activityUrn) return;

    if (activityUrn.startsWith('urn:li:comment:')) {
      this._processCommentReactions(payload, platformStore, url, activityUrn);
      return;
    }

    const elements = data['*elements'] || [];
    const included = payload.included || [];
    const start = data.paging?.start ?? 0;
    const total = data.paging?.total ?? 0;

    const byEntityUrn = {};
    for (const item of included) {
      if (item.entityUrn) byEntityUrn[item.entityUrn] = item;
    }

    let shareUrn = null;
    for (const post of Object.values(platformStore.posts)) {
      if (post.activity_urn === activityUrn) {
        shareUrn = post.share_urn;
        break;
      }
    }
    if (!shareUrn) shareUrn = activityUrn;

    if (!platformStore.reactions[shareUrn]) {
      platformStore.reactions[shareUrn] = { users: [] };
    }
    const entry = platformStore.reactions[shareUrn];
    // if (start <= entry.lastStart) return;
    // entry.lastStart = start;
    // entry.total = total;

    const existingUrns = new Set(entry.users.map(u => u.urn));

    for (const elementUrn of elements) {
      const reaction = byEntityUrn[elementUrn];
      if (!reaction || reaction.$type !== 'com.linkedin.voyager.dash.social.Reaction') continue;

      const lockup = reaction.reactorLockup;
      if (!lockup) continue;

      const name = lockup.title?.text || '';
      const headline = lockup.subtitle?.text || '';
      const navUrl = lockup.navigationUrl || '';
      let avatarUrl = '';
      const imgAttr = lockup.image?.attributes?.[0];
      const detail = imgAttr?.detailData;
      if (detail) {
        if (detail.nonEntityProfilePicture?.vectorImage) avatarUrl = this._buildImageUrl(detail.nonEntityProfilePicture.vectorImage);
        if (!avatarUrl && detail.vectorImage) avatarUrl = this._buildImageUrl(detail.vectorImage);
      }
      const memberMatch = reaction.preDashEntityUrn?.match(/urn:li:member:(\d+)/);
      const urn = memberMatch ? `urn:li:member:${memberMatch[1]}` : reaction.actorUrn || '';
      if (!urn || existingUrns.has(urn)) continue;
      existingUrns.add(urn);

      entry.users.push({
        urn, name, headline, avatar_url: avatarUrl,
        navigation_url: navUrl,
        reaction_type: reaction.reactionType || null,
      });
    }
  },

  _processCommentReactions(payload, platformStore, url, threadUrn) {
    const data = payload?.data?.data?.socialDashReactionsByReactionType;
    if (!data) return;

    const elements = data['*elements'] || [];
    const included = payload.included || [];
    const start = data.paging?.start ?? 0;
    const total = data.paging?.total ?? 0;

    const byEntityUrn = {};
    for (const item of included) {
      if (item.entityUrn) byEntityUrn[item.entityUrn] = item;
    }

    if (!platformStore.commentReactions[threadUrn]) {
      platformStore.commentReactions[threadUrn] = { users: [] };
    }
    const entry = platformStore.commentReactions[threadUrn];
    // if (start <= entry.lastStart) return;
    // entry.lastStart = start;
    // entry.total = total;

    const existingUrns = new Set(entry.users.map(u => u.urn));

    for (const elementUrn of elements) {
      const reaction = byEntityUrn[elementUrn];
      if (!reaction || reaction.$type !== 'com.linkedin.voyager.dash.social.Reaction') continue;

      const lockup = reaction.reactorLockup;
      if (!lockup) continue;

      const name = lockup.title?.text || '';
      const headline = lockup.subtitle?.text || '';
      const navUrl = lockup.navigationUrl || '';
      let avatarUrl = '';
      const imgAttr = lockup.image?.attributes?.[0];
      const detail = imgAttr?.detailData;
      if (detail) {
        if (detail.nonEntityProfilePicture?.vectorImage) avatarUrl = this._buildImageUrl(detail.nonEntityProfilePicture.vectorImage);
        if (!avatarUrl && detail.vectorImage) avatarUrl = this._buildImageUrl(detail.vectorImage);
      }
      const memberMatch = reaction.preDashEntityUrn?.match(/urn:li:member:(\d+)/);
      const urn = memberMatch ? `urn:li:member:${memberMatch[1]}` : reaction.actorUrn || '';
      if (!urn || existingUrns.has(urn)) continue;
      existingUrns.add(urn);

      entry.users.push({
        urn, name, headline, avatar_url: avatarUrl,
        navigation_url: navUrl,
        reaction_type: reaction.reactionType || null,
      });
    }
  },

  _processReposts(payload, platformStore, url) {
    const data = payload?.data?.data?.feedDashReshareFeedByReshareFeed;
    if (!data) return;

    let shareUrn = null;
    try {
      const u = new URL(url);
      const vars = u.searchParams.get('variables') || '';
      const match = vars.match(/targetUrn:([^,)]+)/);
      if (match) shareUrn = decodeURIComponent(match[1]);
    } catch { return; }
    if (!shareUrn) return;

    const elements = data['*elements'] || [];
    const included = payload.included || [];
    const start = data.paging?.start ?? 0;
    const total = data.paging?.total ?? 0;

    const byEntityUrn = {};
    for (const item of included) {
      if (item.entityUrn) byEntityUrn[item.entityUrn] = item;
    }

    if (!platformStore.reposts[shareUrn]) {
      platformStore.reposts[shareUrn] = { users: [], total, lastStart: -1 };
    }
    const entry = platformStore.reposts[shareUrn];
    if (start <= entry.lastStart) return;
    entry.lastStart = start;
    entry.total = total;

    const existingUrns = new Set(entry.users.map(u => u.urn));
    const existingActivityUrns = new Set(entry.users.map(u => u.activity_urn).filter(Boolean));

    for (const elementUrn of elements) {
      const update = byEntityUrn[elementUrn];
      if (!update || update.$type !== 'com.linkedin.voyager.dash.feed.Update') continue;

      const actionsPos = update.metadata?.actionsPosition;

      if (actionsPos === 'HEADER_COMPONENT') {
        const header = update.header;
        if (!header) continue;

        const profileUrn = header.text?.attributesV2?.[0]?.detailData?.['*profileFullName'] || '';
        if (!profileUrn) continue;

        const profile = byEntityUrn[profileUrn];
        const name = `${profile?.firstName || ''} ${profile?.lastName || ''}`.trim()
          || header.text?.text?.replace(/\s+reposted this.*$/, '') || '';

        const navUrl = header.imageNavigationContext?.actionTarget || '';
        const profileLink = navUrl || (profile?.publicIdentifier ? `https://www.linkedin.com/in/${profile.publicIdentifier}` : '');

        let avatarUrl = '';
        const imgAttr = header.image?.attributes?.[0];
        const detail = imgAttr?.detailData;
        if (detail) {
          if (detail.nonEntityProfilePicture?.vectorImage) avatarUrl = this._buildImageUrl(detail.nonEntityProfilePicture.vectorImage);
          if (!avatarUrl && detail.vectorImage) avatarUrl = this._buildImageUrl(detail.vectorImage);
        }

        const user = { urn: profileUrn, name, avatar_url: avatarUrl, profile_link: profileLink };

        if (!user.urn || existingUrns.has(user.urn)) continue;
        existingUrns.add(user.urn);
        entry.users.push(user);
      } else if (actionsPos === 'ACTOR_COMPONENT') {
        const post = this._extractPost(update, elementUrn, byEntityUrn);
        let repostEntry;

        if (post) {
          repostEntry = { ...post, source: 'reshare_feed' };
        } else {
          repostEntry = {
            id: elementUrn,
            activity_urn: update.metadata?.backendUrn || '',
            share_urn: update.metadata?.shareUrn || '',
            text: update.commentary?.text?.text || '(post data not available)',
            type: 'repost',
            post_not_found: true,
            author: {
              name: update.actor?.name?.text || '',
              urn: update.actor?.backendUrn || '',
              headline: update.actor?.description?.text || '',
              avatar_url: '',
              vanity_name: '',
            },
            metrics: this._extractMetrics(update, byEntityUrn),
            hashtags: [],
            media: [],
            source: 'reshare_feed',
          };
        }

        const existingPost = Object.values(platformStore.posts)
          .find(p => p.activity_urn === repostEntry.activity_urn);
        if (existingPost) {
          if (existingUrns.has(existingPost.id)) continue;
          existingUrns.add(existingPost.id);
          entry.users.push({ reshare_ref: existingPost.id, activity_urn: repostEntry.activity_urn });
          continue;
        }

        if (existingActivityUrns.has(repostEntry.activity_urn)) continue;
        existingActivityUrns.add(repostEntry.activity_urn);
        entry.users.push(repostEntry);
      }
    }
  },

  _extractCommentItem(comment, byEntityUrn, existingIds, depth, maxDepth = 3) {
    const commenter = comment.commenter || {};
    const name = commenter.title?.text || '';
    const headline = commenter.subtitle?.text || '';
    const navUrl = commenter.navigationUrl || '';
    const urn = commenter.urn || '';

    let avatarUrl = '';
    const imgAttr = commenter.image?.attributes?.[0];
    const detail = imgAttr?.detailData;
    if (detail) {
      if (detail.nonEntityProfilePicture?.vectorImage) avatarUrl = this._buildImageUrl(detail.nonEntityProfilePicture.vectorImage);
      if (!avatarUrl && detail.vectorImage) avatarUrl = this._buildImageUrl(detail.vectorImage);
    }

    const commentId = comment.entityUrn || '';
    if (!commentId || existingIds.has(commentId)) return null;
    existingIds.add(commentId);

    let reactions = { total: 0, types: [] };
    let threadUrn = '';
    let socialDetail = null;
    const socialDetailRef = comment['*socialDetail'];
    if (socialDetailRef) {
      socialDetail = byEntityUrn[socialDetailRef];
      if (socialDetail) {
        threadUrn = socialDetail.threadUrn || '';
        const countsRef = socialDetail['*totalSocialActivityCounts'];
        if (countsRef) {
          const counts = byEntityUrn[countsRef];
          if (counts && counts.reactionTypeCounts) {
            let total = 0;
            const types = [];
            for (const r of counts.reactionTypeCounts) {
              total += r.count || 0;
              types.push({ type: r.reactionType, count: r.count });
            }
            reactions = { total, types };
          }
        }
      }
    }

    let replies = [];
    if (depth < maxDepth && socialDetail && socialDetail.comments) {
      const replyElements = socialDetail.comments['*elements'] || socialDetail.comments.elements || [];
      for (const replyUrn of replyElements) {
        if (typeof replyUrn !== 'string') continue;
        const replyComment = byEntityUrn[replyUrn];
        if (!replyComment || replyComment.$type !== 'com.linkedin.voyager.dash.social.Comment') continue;
        const replyItem = this._extractCommentItem(replyComment, byEntityUrn, existingIds, depth + 1, maxDepth);
        if (replyItem) replies.push(replyItem);
      }
    }

    return {
      comment_id: commentId,
      urn, name, headline, avatar_url: avatarUrl,
      navigation_url: navUrl,
      text: comment.commentary?.text || '',
      created_at: comment.createdAt || null,
      permalink: comment.permalink || '',
      thread_urn: threadUrn,
      reactions,
      replies,
    };
  },

  _processComments(payload, platformStore, url) {
    const data = payload?.data?.data?.socialDashCommentsBySocialDetail;
    if (!data) return;

    let shareUrn = null;
    try {
      const u = new URL(url);
      const vars = u.searchParams.get('variables') || '';
      const match = vars.match(/urn:li:activity:(\d+)/) || vars.match(/urn:li:ugcPost:(\d+)/);
      if (match) shareUrn = match[0];
    } catch { return; }
    if (!shareUrn) return;

    const elements = data['*elements'] || [];
    const included = payload.included || [];
    const start = data.paging?.start ?? 0;
    const total = data.paging?.total ?? 0;

    const byEntityUrn = {};
    for (const item of included) {
      if (item.entityUrn) byEntityUrn[item.entityUrn] = item;
    }

    if (!platformStore.comments[shareUrn]) {
      platformStore.comments[shareUrn] = { items: [], total, lastStart: -1 };
    }
    const entry = platformStore.comments[shareUrn];
    if (start <= entry.lastStart) return;
    entry.lastStart = start;
    entry.total = total;

    const existingIds = new Set(entry.items.map(c => c.comment_id));

    for (const elementUrn of elements) {
      const comment = byEntityUrn[elementUrn];
      if (!comment || comment.$type !== 'com.linkedin.voyager.dash.social.Comment') continue;

      const item = this._extractCommentItem(comment, byEntityUrn, existingIds, 0, 3);
      if (item) entry.items.push(item);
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

    const enrichComments = (comments) => (comments || []).map(c => ({
      ...c,
      reaction_users: platformStore.commentReactions?.[c.thread_urn]?.users || [],
      replies: enrichComments(c.replies || []),
    }));

    const computeEngagementMetrics = (comments, post) => {
      let realComments = 0, replies = 0, commentTotalReactions = 0;
      const commenterUrns = new Set(), reacterUrns = new Set(), allUrns = new Set();
      const commentReactionTypes = {};

      const walk = (items, depth) => {
        for (const c of (items || [])) {
          if (depth === 0) realComments++;
          else replies++;
          if (c.urn) { commenterUrns.add(c.urn); allUrns.add(c.urn); }
          for (const r of (c.reaction_users || [])) {
            if (r.urn) { reacterUrns.add(r.urn); allUrns.add(r.urn); }
          }
          if (c.reactions?.types) {
            for (const t of c.reactions.types) {
              commentTotalReactions += t.count || 0;
              commentReactionTypes[t.type] = (commentReactionTypes[t.type] || 0) + (t.count || 0);
            }
          }
          walk(c.replies, depth + 1);
        }
      };
      walk(comments, 0);

      const shareUrn = post.share_urn;
      const activityUrn = post.activity_urn;
      for (const r of (platformStore.reactions?.[shareUrn]?.users || platformStore.reactions?.[activityUrn]?.users || [])) {
        if (r.urn) { reacterUrns.add(r.urn); allUrns.add(r.urn); }
      }
      for (const r of (platformStore.reposts?.[shareUrn]?.users || [])) {
        if (r.urn) allUrns.add(r.urn);
      }

      const authorUrn = platformStore.accountInfo?.urn || post.author.urn || '';
      let audienceInteractions = 0;
      for (const urn of allUrns) {
        if (urn !== authorUrn) audienceInteractions++;
      }

      return {
        real_comments: realComments,
        replies,
        reaction_breakdown: commentReactionTypes,
        total_reactions: commentTotalReactions,
        unique_commenters_count: commenterUrns.size,
        unique_reacters_count: reacterUrns.size,
        unique_engagers_count: allUrns.size,
        audience_interactions: audienceInteractions,
      };
    };

    return (platformStore.feedOrder || [])
      .map(id => {
        const post = platformStore.posts[id];
        if (!post) return null;
        const shareUrn = post.share_urn;
        const activityUrn = post.activity_urn;
        const comments = enrichComments(
          platformStore.comments?.[shareUrn]?.items || platformStore.comments?.[activityUrn]?.items || [],
        );
        return {
          ...post,
          engagers: {
            reactions: platformStore.reactions?.[shareUrn]?.users || platformStore.reactions?.[activityUrn]?.users || [],
            reposts: platformStore.reposts?.[shareUrn]?.users || [],
            comments,
          },
          engagement_metrics: computeEngagementMetrics(comments, post),
        };
      })
      .filter(Boolean);
  },

  buildEngagements() {
    return {};
  },

  buildProfile(platformStore) {
    return platformStore.accountInfo || null;
  },

  computeSummary(platformStore) {
    const items = this.buildContentItems(platformStore);
    const totalReactors = Object.values(platformStore.reactions || {}).reduce((s, r) => s + (r.users?.length || 0), 0);
    const totalReposters = Object.values(platformStore.reposts || {}).reduce((s, r) => s + (r.users?.length || 0), 0);
    const totalComments = Object.values(platformStore.comments || {}).reduce((s, r) => s + (r.items?.length || 0), 0);
    const totalCommentReactors = Object.values(platformStore.commentReactions || {}).reduce((s, r) => s + (r.users?.length || 0), 0);
    const totalAudienceInteractions = items.reduce((s, p) => s + (p.engagement_metrics?.audience_interactions || 0), 0);
    return {
      content: items.length,
      like_count: items.reduce((s, p) => s + (p.metrics?.like_count || 0), 0),
      comment_count: items.reduce((s, p) => s + (p.metrics?.comment_count || 0), 0),
      share_count: items.reduce((s, p) => s + (p.metrics?.share_count || 0), 0),
      reaction_users: totalReactors,
      repost_users: totalReposters,
      comment_items: totalComments,
      comment_reaction_users: totalCommentReactors,
      audience_interactions: totalAudienceInteractions,
    };
  },

  metricsMapping: {
    likes: 'like_count',
    comments: 'comment_count',
    shares: 'share_count',
  },
};
