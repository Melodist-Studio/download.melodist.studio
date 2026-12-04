/**
 * download.melodist.studio: one link for every device.
 *
 * Logs the click to Workers Analytics Engine, then redirects. With a OneLink
 * configured it forwards there with the query string intact, so AppsFlyer
 * attributes the install and carries deep link data through it. Without one
 * it sniffs the user agent and goes straight to the right store.
 *
 * Query parameters use AppsFlyer's names, so links work either way:
 *   pid       media source; set on the OneLink itself, and "melodist_web"
 *             for direct store links
 *   c         campaign, e.g. "smart_banner"
 *   af_sub1   the page the link was on
 */

// Env (the vars and the MELODIST_DOWNLOADS binding) is generated from wrangler.jsonc by
// `npm run types` into worker-configuration.d.ts.

type Platform = "ios" | "android" | "other";

const APP_STORE = "https://apps.apple.com/app/id6757950909";
const PLAY_STORE = "https://play.google.com/store/apps/details?id=studio.melodist.composer";
const DESKTOP = "https://melodist.studio/composer";
const DEFAULT_PID = "melodist_web";

function platformOf(userAgent: string): Platform {
	if (/android/i.test(userAgent)) return "android";
	// iPadOS Safari reports itself as a Mac; the server can't tell them apart,
	// so a Mac goes to the desktop page, which has both store badges.
	if (/iphone|ipad|ipod/i.test(userAgent)) return "ios";
	return "other";
}

/** Where to send a click when there's no OneLink. */
function storeUrl(platform: Platform, params: URLSearchParams, env: Env): string {
	const pid = params.get("pid") ?? DEFAULT_PID;
	const campaign = params.get("c") ?? "";

	if (platform === "ios") {
		const url = new URL(APP_STORE);
		if (env.APP_STORE_PROVIDER_TOKEN) {
			url.searchParams.set("pt", env.APP_STORE_PROVIDER_TOKEN);
			url.searchParams.set("ct", campaign || pid);
			url.searchParams.set("mt", "8");
		}
		return url.toString();
	}

	if (platform === "android") {
		// The Play Install Referrer API hands this to the app after install.
		const referrer = new URLSearchParams({ utm_source: pid, utm_medium: "web" });
		if (campaign) referrer.set("utm_campaign", campaign);
		const page = params.get("af_sub1");
		if (page) referrer.set("utm_content", page);
		const url = new URL(PLAY_STORE);
		url.searchParams.set("referrer", referrer.toString());
		return url.toString();
	}

	const url = new URL(DESKTOP);
	url.searchParams.set("utm_source", pid);
	if (campaign) url.searchParams.set("utm_campaign", campaign);
	return url.toString();
}

function destination(request: Request, env: Env): { platform: Platform; location: string } {
	const incoming = new URL(request.url);
	const platform = platformOf(request.headers.get("user-agent") ?? "");

	if (env.ONELINK_URL) {
		const url = new URL(env.ONELINK_URL);
		// The short link carries its own media source, so only what the click
		// adds is passed on, overriding the link's defaults.
		for (const [key, value] of incoming.searchParams) url.searchParams.set(key, value);
		return { platform, location: url.toString() };
	}

	return { platform, location: storeUrl(platform, incoming.searchParams, env) };
}

export default {
	async fetch(request, env): Promise<Response> {
		const { pathname, searchParams } = new URL(request.url);
		if (pathname === "/robots.txt") {
			return new Response("User-agent: *\nDisallow: /\n", { headers: { "content-type": "text/plain" } });
		}
		if (pathname === "/favicon.ico") return Response.redirect("https://melodist.studio/favicon.ico", 301);

		const { platform, location } = destination(request, env);

		// No IP address, no user agent string and no identifier: just enough
		// to count clicks by platform, campaign, page and country.
		const country = String(request.cf?.country ?? "");
		let referrerHost = "";
		try {
			referrerHost = new URL(request.headers.get("referer") ?? "").host;
		} catch {}
		try {
			env.MELODIST_DOWNLOADS.writeDataPoint({
				indexes: [platform],
				blobs: [
					platform,
					searchParams.get("pid") ?? (env.ONELINK_URL ? "" : DEFAULT_PID),
					searchParams.get("c") ?? "",
					searchParams.get("af_sub1") ?? "",
					country,
					referrerHost,
					env.ONELINK_URL ? "onelink" : "direct",
				],
				doubles: [1],
			});
		} catch {}

		return new Response(null, {
			status: 302,
			headers: {
				location,
				"cache-control": "no-store",
				vary: "user-agent",
				"referrer-policy": "no-referrer",
			},
		});
	},
} satisfies ExportedHandler<Env>;
