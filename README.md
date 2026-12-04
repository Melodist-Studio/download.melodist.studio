# download.melodist.studio

One download link for Melodist Composer on every device. A Cloudflare Worker that counts each click, then redirects.

- **With `ONELINK_URL` set** (in `wrangler.jsonc`): forwards to the AppsFlyer OneLink with the query string intact, so AppsFlyer attributes the install and carries deep link data through it. The OneLink's own settings decide where each device goes.
- **Without it:** iPhone and iPad go to the App Store (with campaign tags if `APP_STORE_PROVIDER_TOKEN` is set), Android to Google Play with an install referrer, anything else to https://melodist.studio/composer.

## Link parameters

AppsFlyer's names, so links work in either mode:

| Parameter | Meaning |
| --- | --- |
| `c` | Campaign, e.g. `smart_banner` |
| `af_sub1` | The page the link was on, e.g. `/composer` |
| `pid` | Media source. The OneLink sets its own; direct links default to `melodist_web` |

The melodist.studio app banner links to `https://download.melodist.studio/?c=smart_banner&af_sub1=<page>`. Keep the two in step if the format changes.

## Click data

Each click is one data point in the Workers Analytics Engine dataset `melodist_download_clicks`. No IP address, user agent or cookie is stored.

| Column | Value |
| --- | --- |
| `index1`, `blob1` | Platform: `ios`, `android` or `other` |
| `blob2` | `pid` |
| `blob3` | `c` (campaign) |
| `blob4` | `af_sub1` (page) |
| `blob5` | Country |
| `blob6` | Referring site |
| `blob7` | `onelink` or `direct` |

Query it with the [Analytics Engine SQL API](https://developers.cloudflare.com/analytics/analytics-engine/sql-api/):

```sql
SELECT blob1 AS platform, blob3 AS campaign, blob4 AS page, SUM(_sample_interval) AS clicks
FROM melodist_download_clicks
WHERE timestamp > NOW() - INTERVAL '7' DAY
GROUP BY platform, campaign, page
ORDER BY clicks DESC
```

## Development

```sh
npm install
npm run dev        # http://localhost:8787
npm run typecheck
npm run types      # after changing wrangler.jsonc
npm run deploy
```

In Cloudflare Workers Builds, connect this repo with no build command and `npx wrangler deploy` as the deploy command. The first deploy creates the `download.melodist.studio` custom domain and the Analytics Engine dataset.
