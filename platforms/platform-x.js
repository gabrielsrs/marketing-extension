export const PlatformX = {
  name: 'x',
  displayName: 'Twitter/X',
  hostnames: ['x.com', 'twitter.com'],
  urlPatterns: [/\/i\/api\/graphql\//],

  initStore() {
    return {
      tweets: {},
      communityReplies: {},
      favoriters: {},
      accountInfo: null,
    };
  },

  processPayload(payload, endpoint, platformStore, handles, url) {
    this._trackedHandle = (handles?.[this.name] || '').toLowerCase();
    const ep = endpoint || this._extractEndpoint(url);
    switch (ep) {
      case 'UserTweets':
        this._processUserTweets(payload, platformStore);
        break;
      case 'Favoriters':
        return this._processFavoriters(payload, platformStore, this._pageUrl);
      case 'UserByScreenName':
        this._processProfile(payload, platformStore);
        break;
    }
  },

  _extractEndpoint(url) {
    if (!url) return null;
    const idx = url.indexOf('/i/api/graphql/');
    if (idx === -1) return null;
    const after = url.substring(idx + 15);
    const parts = after.split('/');
    if (parts.length < 2) return null;
    return parts[1].split('?')[0];
  },

  setPageUrl(url) {
    this._pageUrl = url;
  },

  buildContentItems(platformStore) {
    if (!platformStore) return [];
    return Object.values(platformStore.tweets || {}).sort((a, b) => {
      return new Date(b.created_at) - new Date(a.created_at);
    });
  },

  buildEngagements(platformStore) {
    return platformStore?.favoriters || {};
  },

  buildProfile(platformStore) {
    return platformStore?.accountInfo || null;
  },

  computeSummary(platformStore) {
    const items = this.buildContentItems(platformStore);
    return {
      content: items.length,
      favorite_count: items.reduce((s, t) => s + (t.metrics?.favorite_count || 0), 0),
      retweet_count: items.reduce((s, t) => s + (t.metrics?.retweet_count || 0), 0),
      reply_count: items.reduce((s, t) => s + (t.metrics?.reply_count || 0), 0),
      quote_count: items.reduce((s, t) => s + (t.metrics?.quote_count || 0), 0),
      bookmark_count: items.reduce((s, t) => s + (t.metrics?.bookmark_count || 0), 0),
      view_count: items.reduce((s, t) => s + (t.metrics?.view_count || 0), 0),
      community_replies: Object.keys(platformStore.communityReplies || {}).length,
    };
  },

  metricsMapping: {
    likes: 'favorite_count',
    comments: 'reply_count',
    shares: 'retweet_count',
    views: 'view_count',
  },

  _processProfile(payload, platformStore) {
    const user = payload?.data?.user?.result;
    if (!user) return;
    const legacy = user.legacy || {};
    platformStore.accountInfo = {
      screen_name: user.core?.screen_name || '',
      name: user.core?.name || '',
      rest_id: user.rest_id || '',
      avatar_url: user.avatar?.image_url || '',
      followers_count: legacy.followers_count || 0,
      friends_count: legacy.friends_count || 0,
      statuses_count: legacy.statuses_count || 0,
      description: legacy.description || '',
      is_blue_verified: user.is_blue_verified || false,
    };
  },

  _processUserTweets(payload, platformStore) {
    const instructions = payload?.data?.user?.result?.timeline?.timeline?.instructions || [];
    for (const instruction of instructions) {
      if (instruction.type === 'TimelinePinEntry' && instruction.entry) {
        this._processEntry(instruction.entry, platformStore);
      }
      if (instruction.type === 'TimelineAddEntries') {
        for (const entry of (instruction.entries || [])) {
          this._processEntry(entry, platformStore);
        }
      }
    }
  },

  _processEntry(entry, platformStore) {
    const content = entry?.content;
    if (!content) return;

    if (content.__typename === 'TimelineTimelineItem' && content.itemContent?.tweet_results?.result) {
      this._processTweetResult(content.itemContent.tweet_results.result, platformStore);
    }

    if (content.__typename === 'TimelineTimelineModule' && content.items) {
      for (const item of content.items) {
        const result = item?.item?.itemContent?.tweet_results?.result;
        if (result) this._processTweetResult(result, platformStore);
      }
    }
  },

  _processTweetResult(result, platformStore) {
    const tweet = this._extractTweetData(result);
    if (!tweet) return;

    const handle = this._trackedHandle;
    const authorHandle = tweet.author.screen_name.toLowerCase();

    if (authorHandle === handle) {
      if (!platformStore.accountInfo && tweet.author.rest_id) {
        const authorResult = result.core?.user_results?.result;
        const authorLegacy = authorResult?.legacy || {};
        platformStore.accountInfo = {
          screen_name: tweet.author.screen_name,
          name: tweet.author.name,
          rest_id: tweet.author.rest_id,
          avatar_url: tweet.author.avatar_url,
          followers_count: authorLegacy.followers_count || 0,
          friends_count: authorLegacy.friends_count || 0,
          statuses_count: authorLegacy.statuses_count || 0,
          description: authorLegacy.description || '',
        };
      }

      if (tweet.type === 'retweet') {
        const original = result.legacy?.retweeted_status_result?.result;
        if (original) {
          const origTweet = this._extractTweetData(original);
          if (origTweet) {
            tweet.retweeted_tweet = {
              tweet_id: origTweet.tweet_id,
              text: origTweet.text,
              author: origTweet.author,
              metrics: origTweet.metrics,
            };
          }
        }
      }

      platformStore.tweets[tweet.tweet_id] = tweet;
    }

    if (tweet.in_reply_to_screen_name?.toLowerCase() === handle && authorHandle !== handle) {
      platformStore.communityReplies[tweet.tweet_id] = tweet;
    }
  },

  _extractTweetData(result) {
    if (!result || result.__typename !== 'Tweet') return null;
    const legacy = result.legacy || {};
    const authorResult = result.core?.user_results?.result;
    const authorCore = authorResult?.core || {};
    const authorLegacy = authorResult?.legacy || {};
    const views = result.views || {};

    const isRetweet = !!legacy.retweeted_status_result;
    const isReply = !!legacy.in_reply_to_status_id_str;
    const isQuote = legacy.is_quote_status && !!legacy.quoted_status_id_str && !isRetweet;

    let type = 'original';
    if (isRetweet) type = 'retweet';
    else if (isReply) type = 'reply';
    else if (isQuote) type = 'quote';

    const sourceMatch = (result.source || '').match(/>([^<]+)</);

    return {
      tweet_id: legacy.id_str || result.rest_id,
      text: legacy.full_text || '',
      created_at: legacy.created_at || '',
      type,
      lang: legacy.lang || '',
      author: {
        screen_name: authorCore.screen_name || '',
        name: authorCore.name || '',
        rest_id: authorResult?.rest_id || '',
        avatar_url: authorResult?.avatar?.image_url || '',
        followers_count: authorLegacy.followers_count || 0,
        is_blue_verified: authorResult?.is_blue_verified || false,
      },
      metrics: {
        favorite_count: legacy.favorite_count || 0,
        retweet_count: legacy.retweet_count || 0,
        reply_count: legacy.reply_count || 0,
        quote_count: legacy.quote_count || 0,
        bookmark_count: legacy.bookmark_count || 0,
        view_count: parseInt(views.count) || 0,
      },
      hashtags: (legacy.entities?.hashtags || []).map(h => h.text),
      user_mentions: (legacy.entities?.user_mentions || []).map(m => ({ screen_name: m.screen_name, name: m.name })),
      media_count: (legacy.extended_entities?.media || legacy.entities?.media || []).length,
      urls: (legacy.entities?.urls || []).map(u => u.expanded_url || u.display_url),
      source: sourceMatch ? sourceMatch[1] : '',
      in_reply_to_tweet_id: legacy.in_reply_to_status_id_str || null,
      in_reply_to_screen_name: legacy.in_reply_to_screen_name || null,
      quoted_tweet_id: legacy.quoted_status_id_str || null,
      retweeted_tweet_id: isRetweet ? (legacy.retweeted_status_result?.result?.rest_id || null) : null,
    };
  },

  _processFavoriters(payload, platformStore, pageUrl) {
    const instructions = payload?.data?.favoriters_timeline?.timeline?.instructions || [];
    const users = [];
    for (const instruction of instructions) {
      for (const entry of (instruction?.entries || [])) {
        const content = entry?.content;
        if (content?.__typename !== 'TimelineTimelineItem') continue;
        const result = content?.itemContent?.user_results?.result;
        if (!result || result?.__typename !== 'User') continue;
        const core = result?.core || {};
        const legacy = result?.legacy || {};
        const rel = result?.relationship_perspectives || {};
        users.push({
          rest_id: result.rest_id || '',
          screen_name: core.screen_name || '',
          name: core.name || '',
          followers_count: legacy.followers_count || 0,
          is_blue_verified: result.is_blue_verified || false,
          following: rel.following || false,
          followed_by: rel.followed_by || false,
        });
      }
    }

    if (users.length && pageUrl) {
      const tweetIdMatch = pageUrl.match(/status\/(\d+)/);
      if (tweetIdMatch) {
        const tweetId = tweetIdMatch[1];
        if (!platformStore.favoriters[tweetId]) platformStore.favoriters[tweetId] = [];
        const existing = new Set(platformStore.favoriters[tweetId].map(u => u.rest_id));
        platformStore.favoriters[tweetId].push(...users.filter(u => !existing.has(u.rest_id)));
      }
    }

    return users;
  },
};
