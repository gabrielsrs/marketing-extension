# Exported Data Structure

This document describes the JSON structure returned by `GET_EXPORT`.

## Top-Level Shape

```json
{
  "meta": { ... },
  "per_platform": {
    "x": { ... },
    "instagram": { ... },
    "linkedin": { ... }
  },
  "unified": {
    "metrics_glossary": { ... },
    "summary": {
      "all": { ... },
      "by_platform": {
        "x": { ... },
        "instagram": { ... },
        "linkedin": { ... }
      }
    }
  }
}
```

---

## `meta`

```json
{
  "exported_at": "2026-05-25T12:00:00.000Z",
  "handles": {
    "x": "@handle",
    "instagram": "handle",
    "linkedin": "Company Name"
  },
  "profiles": {
    "x": { ... },
    "linkedin": { ...
    }
  }
}
```

| Field | Type | Description |
|---|---|---|
| `exported_at` | string | ISO 8601 timestamp of export |
| `handles` | object | Tracked handles per platform (set via settings) |
| `profiles` | object | Tracked account profiles, keyed by platform |

### Profile shapes

**X:**
```json
{
  "screen_name": "handle",
  "name": "Display Name",
  "rest_id": "123456789",
  "avatar_url": "https://pbs.twimg.com/...",
  "followers_count": 1500,
  "friends_count": 300,
  "statuses_count": 5000,
  "description": "Bio text",
  "is_blue_verified": true
}
```

**LinkedIn:**
```json
{
  "name": "Company Name",
  "urn": "urn:li:company:66183682",
  "vanity_name": "company",
  "avatar_url": "https://media.licdn.com/...",
  "headline": "3,020 followers"
}
```

**Instagram:** Not implemented yet.

---

## `per_platform`

Each platform entry contains `content` (array of post/tweet objects) and `engagements` (user interaction data).

---

### X (Twitter)

#### Content item

```json
{
  "tweet_id": "123456789",
  "text": "Tweet content",
  "created_at": "Mon May 25 12:00:00 +0000 2026",
  "type": "original",
  "lang": "en",
  "author": {
    "screen_name": "handle",
    "name": "Display Name",
    "rest_id": "123456789",
    "avatar_url": "https://pbs.twimg.com/...",
    "followers_count": 1500,
    "is_blue_verified": true
  },
  "metrics": {
    "favorite_count": 100,
    "retweet_count": 20,
    "reply_count": 5,
    "quote_count": 3,
    "bookmark_count": 10,
    "view_count": 5000
  },
  "hashtags": ["example"],
  "user_mentions": [{ "screen_name": "other", "name": "Other User" }],
  "media_count": 1,
  "urls": ["https://t.co/..."],
  "source": "Twitter for iPhone",
  "in_reply_to_tweet_id": null,
  "in_reply_to_screen_name": null,
  "quoted_tweet_id": null,
  "retweeted_tweet_id": null,
  "retweeted_tweet": null
}
```

| Field | Type | Description |
|---|---|---|
| `tweet_id` | string | Unique tweet identifier |
| `type` | string | One of: `original`, `retweet`, `reply`, `quote` |
| `in_reply_to_screen_name` | string/null | If reply, who it replied to |
| `retweeted_tweet` | object/null | If retweet, the original tweet data (nested) |
| `retweeted_tweet_id` | string/null | ID of retweeted tweet |

#### `type` detection

| Condition | `type` |
|---|---|
| Has `retweeted_status_result` | `retweet` |
| Has `in_reply_to_status_id_str` | `reply` |
| Has `quoted_status_id_str` (not retweet) | `quote` |
| Otherwise | `original` |

#### Engagements — Favoriters

```json
{
  "123456789": [
    {
      "rest_id": "987654321",
      "screen_name": "follower",
      "name": "Follower Name",
      "followers_count": 200,
      "is_blue_verified": false,
      "following": false,
      "followed_by": true
    }
  ]
}
```

Keyed by tweet ID. Each array contains users who favorited/liked the tweet.

#### Summary fields

| Field | Description |
|---|---|
| `content` | Number of tweets captured |
| `favorite_count` | Sum of likes across all tweets |
| `retweet_count` | Sum of retweets |
| `reply_count` | Sum of replies |
| `quote_count` | Sum of quotes |
| `bookmark_count` | Sum of bookmarks |
| `view_count` | Sum of views |
| `community_replies` | Count of replies from non-tracked users to tracked handle |

---

### Instagram

Currently a stub — no payload processing implemented. `content` and `engagements` return whatever was manually populated.

#### Content item

```json
{
  "id": "...",
  "text": "caption...",
  "metrics": {
    "like_count": 100,
    "comment_count": 10,
    "saved_count": 5,
    "play_count": 5000
  }
}
```

#### Summary fields

| Field | Description |
|---|---|
| `content` | Number of posts |
| `like_count` | Sum of likes |
| `comment_count` | Sum of comments |
| `saved_count` | Sum of saves |
| `play_count` | Sum of video plays |

---

### LinkedIn

#### Content item

```json
{
  "id": "urn:li:fsd_update:(...)",
  "activity_urn": "urn:li:activity:...",
  "share_urn": "urn:li:ugcPost:...",
  "text": "Post content...",
  "type": "original",
  "timestamp_text": "1w • Edited •",
  "created_at": null,
  "author": {
    "name": "Company Name",
    "urn": "urn:li:company:66183682",
    "headline": "3,020 followers",
    "avatar_url": "https://media.licdn.com/...",
    "vanity_name": "company"
  },
  "reposted_by": null,
  "metrics": {
    "like_count": 207,
    "comment_count": 12,
    "share_count": 5,
    "total_reactions": 207,
    "reaction_breakdown": {
      "LIKE": 155,
      "PRAISE": 26,
      "EMPATHY": 26
    }
  },
  "hashtags": ["laravel", "php"],
  "media": [
    {
      "type": "image",
      "url": "https://media.licdn.com/...",
      "width": 1280,
      "height": 853
    }
  ],
  "source": "company_feed",
  "engagers": {
    "reactions": [ ... ],
    "reposts": [ ... ],
    "comments": [ ... ]
  },
  "engagement_metrics": { ... }
}
```

| Field | Type | Description |
|---|---|---|
| `id` | string | Feed element URN |
| `activity_urn` | string | LinkedIn activity URN |
| `share_urn` | string | LinkedIn share/ugcPost URN |
| `text` | string | Post body text |
| `type` | string | `original` or `repost` |
| `timestamp_text` | string | Display timestamp (e.g. "1w • Edited •") |
| `created_at` | null | Always null (not available from API) |
| `author` | object | Post author (company or member) |
| `reposted_by` | object/null | If repost, who reposted |
| `metrics` | object | API-reported totals |
| `hashtags` | string[] | Hashtags from post text |
| `media` | array | Images attached to post |
| `source` | string | Always `company_feed` |
| `engagers` | object | Captured user interactions |
| `engagement_metrics` | object | Tree-walked interaction metrics |

#### `reposted_by` (only for repost type)

```json
{
  "name": "Company Name",
  "original_author": "Original Author",
  "original_urn": "urn:li:member:...",
  "text": "Company Name reposted this"
}
```

#### `metrics` (from API `SocialActivityCounts`)

| Field | Type | Description |
|---|---|---|
| `like_count` | number | Total likes (API total) |
| `comment_count` | number | Total comments (API total) |
| `share_count` | number | Total shares (API total) |
| `total_reactions` | number | Alias for `like_count` |
| `reaction_breakdown` | object | Breakdown by reaction type, e.g. `{ "LIKE": 155, "PRAISE": 26 }` |

#### `engagers.reactions`

Array of individual users who reacted to the post. Each entry:

```json
{
  "urn": "urn:li:member:...",
  "name": "User Name",
  "headline": "Job Title",
  "avatar_url": "https://media.licdn.com/...",
  "navigation_url": "https://www.linkedin.com/in/...",
  "reaction_type": "LIKE"
}
```

#### `engagers.reposts`

Mixed array — two entry types:

**HEADER_COMPONENT** (user reposted):
```json
{
  "urn": "urn:li:member:...",
  "name": "User Name",
  "avatar_url": "https://media.licdn.com/...",
  "profile_link": "https://www.linkedin.com/in/..."
}
```

**ACTOR_COMPONENT** (reshared post — full post data):
```json
{
  "id": "urn:li:fsd_update:(...)",
  "activity_urn": "urn:li:activity:...",
  "share_urn": "urn:li:share:...",
  "text": "Reshared post text",
  "type": "original",
  "author": { ... },
  "metrics": { "like_count": 10, ... },
  "hashtags": [...],
  "media": [...],
  "source": "reshare_feed"
}
```

**ACTOR_COMPONENT duplicate reference** (when same activity_urn already in feed):
```json
{
  "reshare_ref": "urn:li:fsd_update:(...)",
  "activity_urn": "urn:li:activity:..."
}
```

**ACTOR_COMPONENT fallback** (when `_extractPost` fails):
```json
{
  "id": "urn:li:fsd_update:(...)",
  "activity_urn": "urn:li:activity:...",
  "share_urn": "urn:li:share:...",
  "text": "Reshared post text or '(post data not available)'",
  "type": "repost",
  "post_not_found": true,
  "author": { "name": "...", "urn": "...", ... },
  "metrics": { ... },
  "hashtags": [],
  "media": [],
  "source": "reshare_feed"
}
```

#### `engagers.comments` — enriched comment tree

Each comment is a recursive object. Top-level array contains depth-0 comments; replies nest inside.

```json
[
  {
    "comment_id": "urn:li:fsd_comment:(...,...)",
    "urn": "urn:li:member:...",
    "name": "Commenter Name",
    "headline": "Job Title",
    "avatar_url": "https://media.licdn.com/...",
    "navigation_url": "https://www.linkedin.com/in/...",
    "text": "Comment text",
    "created_at": 1777515256277,
    "permalink": "https://www.linkedin.com/feed/update/...",
    "thread_urn": "urn:li:comment:(activity:...,...)",
    "reactions": {
      "total": 1,
      "types": [
        { "type": "EMPATHY", "count": 1 }
      ]
    },
    "reaction_users": [
      {
        "urn": "urn:li:member:...",
        "name": "Reactor Name",
        "headline": "...",
        "avatar_url": "...",
        "navigation_url": "...",
        "reaction_type": "EMPATHY"
      }
    ],
    "replies": [
      {
        "comment_id": "...",
        "name": "...",
        "text": "...",
        "reactions": { ... },
        "reaction_users": [...],
        "replies": []
      }
    ]
  }
]
```

| Field | Type | Description |
|---|---|---|
| `comment_id` | string | Comment entity URN |
| `urn` | string | Commenter's member URN |
| `thread_urn` | string | Thread URN used to match comment reactions |
| `reactions` | object | Aggregate reaction counts from API (always available) |
| `reaction_users` | array | Individual reactors (only if reaction API was captured) |
| `replies` | array | Nested reply comments (recursive, same shape) |
| `created_at` | number/null | Epoch ms timestamp |
| `permalink` | string | Direct URL to comment |

#### `engagement_metrics`

Tree-walked metrics derived from the captured interaction data (comments + reactions + reposts). All fields are computed from captured data, NOT from API totals.

| Field | Type | Description |
|---|---|---|
| `real_comments` | number | Count of depth-0 (top-level) comments |
| `replies` | number | Count of all nested reply comments (all depths) |
| `reaction_breakdown` | object | Aggregated reaction types from comments only, e.g. `{ "EMPATHY": 2, "LIKE": 1 }` |
| `total_reactions` | number | Sum of all comment-level reactions |
| `unique_commenters_count` | number | Unique commenter URNs (all depths) |
| `unique_reacters_count` | number | Unique reactor URNs (post reactions + comment reaction_users) |
| `unique_engagers_count` | number | Unique URNs across all interaction types |
| `audience_interactions` | number | `unique_engagers_count` minus the tracked account's own URN |

#### Summary fields

| Field | Description |
|---|---|
| `content` | Number of posts |
| `like_count` | Sum of API like_count |
| `comment_count` | Sum of API comment_count |
| `share_count` | Sum of API share_count |
| `reaction_users` | Total captured post-level reaction users |
| `repost_users` | Total captured repost entries (HEADER + ACTOR) |
| `comment_items` | Total captured comment items (top-level only) |
| `comment_reaction_users` | Total captured comment-level reaction users |
| `audience_interactions` | Sum of `engagement_metrics.audience_interactions` across posts |

---

## `unified`

### `unified.metrics_glossary`

Maps each platform's unified metric names to their platform-specific field paths:

```json
{
  "x": {
    "likes": "favorite_count",
    "comments": "reply_count",
    "shares": "retweet_count",
    "views": "view_count"
  },
  "instagram": {
    "likes": "like_count",
    "comments": "comment_count",
    "shares": "saved_count",
    "views": "play_count"
  },
  "linkedin": {
    "likes": "like_count",
    "comments": "comment_count",
    "shares": "share_count"
  }
}
```

### `unified.summary.all`

```json
{
  "total_content": 15,
  "likes": 500,
  "comments": 30,
  "shares": 15,
  "views": 5000,
  "unique_engagers": 42
}
```

| Field | Description |
|---|---|
| `total_content` | Total items across all platforms |
| `likes` | Cross-platform sum |
| `comments` | Cross-platform sum |
| `shares` | Cross-platform sum |
| `views` | Cross-platform sum (X + Instagram only) |
| `unique_engagers` | Unique X user IDs across all engagement types (X-only; other platforms TBD) |

### `unified.summary.by_platform`

Raw pass-through of each platform's `computeSummary()` output. See per-platform summary fields above.

```json
{
  "x": { "content": 5, "favorite_count": 200, ... },
  "instagram": { "content": 3, "like_count": 100, ... },
  "linkedin": { "content": 7, "like_count": 200, ... }
}
```

---

## Endpoint Mapping

### LinkedIn GraphQL endpoints

| queryId prefix | Internal name | Data captured |
|---|---|---|
| `voyagerFeedDashOrganizationalPageUpdates` | `feedDashOrganizationalPageUpdates` | Feed posts |
| `voyagerSocialDashReactions` | `socialDashReactions` | Post reactions + comment reactions |
| `voyagerFeedDashReshareFeed` | `feedDashReshareFeed` | Repost users + reshared posts |
| `voyagerSocialDashComments` | `socialDashComments` | Comments with nested replies |

### X GraphQL endpoints

| URL pattern | Data captured |
|---|---|
| `/UserTweets` | User's tweets with retweet/reply/quote detection |
| `/Favoriters` | Users who favorited a tweet |
| `/UserByScreenName` | Profile metadata |

### Instagram endpoints

Not yet implemented. Placeholder structure exists.

---

## Reaction Types (LinkedIn)

| Value | Meaning |
|---|---|
| `LIKE` | 👍 Like |
| `PRAISE` | 👏 Praise |
| `EMPATHY` | ❤️ Empathy |
| `INTEREST` | 💡 Interest |
| `ENTERTAINMENT` | 😂 Entertainment |
