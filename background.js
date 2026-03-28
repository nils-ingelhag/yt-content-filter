const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_CACHE_ENTRIES = 5000;

const SYSTEM_PROMPT = `You classify YouTube videos as "keep" or "hide" based on their title and thumbnail.

Hide these categories:
- Brainrot: clickbait, rage-bait, drama, reaction slop, "sigma" content, low-effort shorts-style content, cringe compilations, prank videos, gossip, celebrity drama
- News clips: political news, current events segments, breaking news, pundit commentary, partisan content, geopolitical hot-takes

Keep these categories:
- Educational content (science, history, engineering, programming, math, essays)
- Tutorials and how-tos
- Technology reviews and deep-dives
- Documentary-style content
- Music, art, creative content
- Comedy and entertainment that isn't rage-bait or drama
- Sports highlights and analysis
- Gaming content that isn't drama/rage
- Cooking, travel, fitness, hobbies
- Thoughtful commentary, video essays, interviews

Respond with ONLY a JSON object: {"verdict": "keep" | "hide", "reason": "<5 words max>"}`;

async function getApiKey() {
  const result = await chrome.storage.local.get("openai_api_key");
  return result.openai_api_key || null;
}

async function getCache() {
  const result = await chrome.storage.local.get("classification_cache");
  return result.classification_cache || {};
}

async function setCache(cache) {
  // Evict old entries if cache is too large
  const entries = Object.entries(cache);
  if (entries.length > MAX_CACHE_ENTRIES) {
    entries.sort((a, b) => a[1].ts - b[1].ts);
    cache = Object.fromEntries(entries.slice(entries.length - MAX_CACHE_ENTRIES));
  }
  await chrome.storage.local.set({ classification_cache: cache });
}

async function classifyVideo(apiKey, title, thumbnailUrl) {
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content: [
        { type: "text", text: `Title: ${title}` },
        { type: "image_url", image_url: { url: thumbnailUrl, detail: "low" } },
      ],
    },
  ];

  const resp = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages,
      max_tokens: 30,
      temperature: 0,
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`OpenAI API error ${resp.status}: ${err}`);
  }

  const data = await resp.json();
  const raw = data.choices[0].message.content.trim();

  try {
    const parsed = JSON.parse(raw);
    return { verdict: parsed.verdict, reason: parsed.reason || "" };
  } catch {
    // Fallback: look for keep/hide in the response
    if (/hide/i.test(raw)) return { verdict: "hide", reason: "unparseable response" };
    return { verdict: "keep", reason: "unparseable response" };
  }
}

// Session log of blocked videos (resets when service worker restarts)
let sessionLog = [];

// Handle messages from content script
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "classify") {
    handleClassify(msg).then(sendResponse);
    return true; // async response
  }
  if (msg.type === "getStats") {
    chrome.storage.local.get("stats", (r) => {
      sendResponse({
        ...(r.stats || { hidden: 0, kept: 0 }),
        sessionLog,
      });
    });
    return true;
  }
  if (msg.type === "clearCache") {
    chrome.storage.local.remove("classification_cache", () => {
      chrome.storage.local.set({ stats: { hidden: 0, kept: 0 } }, () => {
        sessionLog = [];
        sendResponse({ ok: true });
      });
    });
    return true;
  }
});

function logHidden(videoId, title, reason) {
  // Avoid duplicates in session log
  if (sessionLog.some((e) => e.videoId === videoId)) return;
  sessionLog.push({ videoId, title, reason, time: Date.now() });
  // Cap at 500 entries
  if (sessionLog.length > 500) sessionLog = sessionLog.slice(-500);
}

async function handleClassify({ videoId, title, thumbnailUrl }) {
  const apiKey = await getApiKey();
  if (!apiKey) return { verdict: "keep", reason: "no API key", cached: false };

  // Check cache
  const cache = await getCache();
  const cached = cache[videoId];
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    if (cached.verdict === "hide") logHidden(videoId, title, cached.reason);
    return { verdict: cached.verdict, reason: cached.reason, cached: true };
  }

  try {
    const result = await classifyVideo(apiKey, title, thumbnailUrl);

    // Update cache
    cache[videoId] = { verdict: result.verdict, reason: result.reason, ts: Date.now() };
    await setCache(cache);

    // Update stats
    const statsResult = await chrome.storage.local.get("stats");
    const stats = statsResult.stats || { hidden: 0, kept: 0 };
    if (result.verdict === "hide") {
      stats.hidden++;
      logHidden(videoId, title, result.reason);
    } else {
      stats.kept++;
    }
    await chrome.storage.local.set({ stats });

    return { verdict: result.verdict, reason: result.reason, cached: false };
  } catch (err) {
    console.error("YouTube Focus: classification error", err);
    return { verdict: "keep", reason: "api error", cached: false };
  }
}
