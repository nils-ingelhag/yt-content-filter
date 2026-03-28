(function () {
  "use strict";

  const subscribedChannels = new Set();
  let guideScanned = false;

  // ── Subscription whitelist ──────────────────────────────────────────────────
  function scanSubscriptions() {
    const entries = document.querySelectorAll(
      "ytd-guide-section-renderer ytd-guide-entry-renderer"
    );
    let inSubsSection = false;
    entries.forEach((entry) => {
      const sectionTitle = entry
        .closest("ytd-guide-section-renderer")
        ?.querySelector("#guide-section-title")
        ?.textContent?.trim();
      if (sectionTitle && /subscriptions/i.test(sectionTitle)) {
        inSubsSection = true;
      }
      if (inSubsSection) {
        const title = entry.querySelector("#endpoint .title")?.textContent?.trim();
        if (title) subscribedChannels.add(title.toLowerCase());
      }
    });

    document.querySelectorAll("ytd-mini-guide-entry-renderer").forEach((entry) => {
      const title = entry.querySelector(".guide-entry-title")?.textContent?.trim();
      if (title) subscribedChannels.add(title.toLowerCase());
    });

    document.querySelectorAll("ytd-guide-collapsible-section-entry-renderer ytd-guide-entry-renderer").forEach((entry) => {
      const title = entry.querySelector("#endpoint .title")?.textContent?.trim();
      if (title) subscribedChannels.add(title.toLowerCase());
    });

    if (subscribedChannels.size > 0) guideScanned = true;
  }

  function isSubscribed(channelName) {
    if (!channelName) return false;
    return subscribedChannels.has(channelName.toLowerCase().replace(/^@/, ""));
  }

  // ── Selectors ─────────────────────────────────────────────────────────────
  const VIDEO_SELECTORS = [
    "ytd-rich-item-renderer",           // Home page grid
    "ytd-compact-video-renderer",       // Watch page sidebar (old style)
    "ytd-video-renderer",              // Search results
    "yt-lockup-view-model",            // Watch page sidebar (new style)
  ];

  const SHORTS_SELECTORS = [
    "ytd-reel-item-renderer",
    "ytd-rich-section-renderer",
    "ytd-reel-shelf-renderer",
    "ytm-shorts-lockup-view-model-v2", // New Shorts items
    "ytm-shorts-lockup-view-model",    // New Shorts items (inner)
  ];

  // ── Extraction helpers ────────────────────────────────────────────────────
  function getTextContent(el, selectors) {
    for (const sel of selectors) {
      const child = el.querySelector(sel);
      if (child?.textContent?.trim()) return child.textContent.trim();
    }
    return "";
  }

  function extractVideoId(el) {
    // New lockup style: video ID in CSS class "content-id-XXXXXXXXXXX"
    const innerDiv = el.querySelector("div[class*='content-id-']") || el;
    for (const cls of innerDiv.classList || []) {
      const m = cls.match(/^content-id-(.+)$/);
      if (m) return m[1];
    }

    // Try link href
    const links = el.querySelectorAll("a[href]");
    for (const link of links) {
      const href = link.getAttribute("href") || "";
      const m = href.match(/[?&]v=([a-zA-Z0-9_-]{11})/) ||
                href.match(/\/video\/([a-zA-Z0-9_-]{11})/);
      if (m) return m[1];
    }

    // Try the element's data attributes
    const data = el.data;
    if (data?.videoId) return data.videoId;
    if (data?.content?.videoRenderer?.videoId) return data.content.videoRenderer.videoId;

    return null;
  }

  function extractVideoInfo(el) {
    const title = getTextContent(el, [
      "#video-title",
      "span#video-title",
      "h3 a#video-title",
      // New lockup style
      "a.yt-lockup-metadata-view-model__title span",
      "h3.yt-lockup-metadata-view-model__heading-reset a span",
      "h3",
      "[id='video-title']",
    ]);

    const channel = getTextContent(el, [
      "ytd-channel-name #text",
      "#channel-name #text",
      "#channel-name",
      "ytd-channel-name",
      // New lockup style: first metadata row contains channel name
      ".yt-content-metadata-view-model__metadata-row:first-child span.yt-core-attributed-string",
      ".ytd-channel-name",
      "#text.ytd-channel-name",
    ]);

    const videoId = extractVideoId(el);

    // Thumbnail URL
    let thumbnailUrl = null;
    const thumbSelectors = [
      "ytd-thumbnail img",
      "a#thumbnail img",
      // New lockup style
      "yt-thumbnail-view-model img.ytCoreImageLoaded",
      "yt-thumbnail-view-model img[src]",
      "img[src*='i.ytimg.com']",
      "img[src*='img.youtube.com']",
    ];
    for (const sel of thumbSelectors) {
      const img = el.querySelector(sel);
      if (img?.src && !img.src.startsWith("data:") && img.src !== "") {
        thumbnailUrl = img.src;
        break;
      }
    }

    return { title, channel, videoId, thumbnailUrl };
  }

  function isShorts(el) {
    const tag = el.tagName?.toUpperCase();
    if (tag === "YTD-REEL-ITEM-RENDERER") return true;
    if (tag === "YTM-SHORTS-LOCKUP-VIEW-MODEL-V2") return true;
    if (tag === "YTM-SHORTS-LOCKUP-VIEW-MODEL") return true;
    if (el.querySelector("a[href*='/shorts/']")) return true;
    if (el.querySelector("[overlay-style='SHORTS']")) return true;
    return false;
  }

  // ── Classification ──────────────────────────────────────────────────────────
  const pendingClassifications = new Set();

  async function processVideo(el) {
    if (el.dataset.ytFocusProcessed &&
        el.dataset.ytFocusProcessed !== "retry") return;

    // Hide Shorts immediately
    if (isShorts(el)) {
      el.dataset.ytFocusProcessed = "hidden";
      el.style.display = "none";
      return;
    }

    const { title, channel, videoId, thumbnailUrl } = extractVideoInfo(el);

    // Not enough info yet — mark for retry
    if (!title || !videoId) {
      el.dataset.ytFocusProcessed = "retry";
      return;
    }

    // Whitelist subscribed channels
    if (isSubscribed(channel)) {
      el.dataset.ytFocusProcessed = "whitelisted";
      return;
    }

    // Don't double-queue
    if (pendingClassifications.has(videoId)) return;

    // Mark as processing — dim slightly while classifying
    el.dataset.ytFocusProcessed = "pending";
    el.style.opacity = "0.4";
    el.style.transition = "opacity 0.3s";
    pendingClassifications.add(videoId);

    try {
      const result = await chrome.runtime.sendMessage({
        type: "classify",
        videoId,
        title,
        thumbnailUrl: thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      });

      if (result.verdict === "hide") {
        el.style.display = "none";
        el.dataset.ytFocusProcessed = "hidden";
      } else {
        el.style.opacity = "1";
        el.dataset.ytFocusProcessed = "kept";
      }
    } catch (err) {
      console.error("YouTube Focus: error classifying", videoId, err);
      el.style.opacity = "1";
      el.dataset.ytFocusProcessed = "error";
    } finally {
      pendingClassifications.delete(videoId);
    }
  }

  function hideShortsShelf(el) {
    if (el.dataset.ytFocusProcessed) return;
    el.dataset.ytFocusProcessed = "1";

    const tag = el.tagName?.toUpperCase();

    // New Shorts lockup items — hide directly
    if (tag === "YTM-SHORTS-LOCKUP-VIEW-MODEL-V2" ||
        tag === "YTM-SHORTS-LOCKUP-VIEW-MODEL") {
      el.style.display = "none";
      return;
    }

    const shelfTitle = getTextContent(el, ["#title-text", ".title"]);
    if (/shorts/i.test(shelfTitle) || el.querySelector("ytd-reel-shelf-renderer")) {
      el.style.display = "none";
    }
  }

  // ── Scan loop ───────────────────────────────────────────────────────────────
  function scanPage() {
    if (!guideScanned) scanSubscriptions();

    SHORTS_SELECTORS.forEach((sel) => {
      document.querySelectorAll(sel).forEach(hideShortsShelf);
    });

    const allSelectors = VIDEO_SELECTORS.join(", ");
    document.querySelectorAll(allSelectors).forEach((el) => {
      const state = el.dataset.ytFocusProcessed;
      if (!state || state === "retry") processVideo(el);
    });
  }

  // Reset processed state on SPA navigation
  function onNavigate() {
    document.querySelectorAll("[data-yt-focus-processed]").forEach((el) => {
      const state = el.dataset.ytFocusProcessed;
      if (state === "pending" || state === "retry") {
        delete el.dataset.ytFocusProcessed;
      }
    });
    scanPage();
  }

  // Listen for YouTube SPA navigation events
  window.addEventListener("yt-navigate-finish", onNavigate);
  window.addEventListener("yt-page-data-updated", onNavigate);

  // Observe DOM changes (YouTube SPA)
  let scanTimeout = null;
  const observer = new MutationObserver(() => {
    if (scanTimeout) clearTimeout(scanTimeout);
    scanTimeout = setTimeout(scanPage, 200);
  });
  observer.observe(document.body, { childList: true, subtree: true });

  // Periodic re-scan for late-rendered content
  setInterval(scanPage, 2000);

  // Re-scan subscriptions when guide opens
  const guideObserver = new MutationObserver(() => scanSubscriptions());
  const guide = document.querySelector("tp-yt-app-drawer");
  if (guide) guideObserver.observe(guide, { childList: true, subtree: true });

  // Initial scan
  scanPage();

  // Listen for popup queries
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.getCount) {
      const hidden = document.querySelectorAll("[data-yt-focus-processed='hidden']").length;
      sendResponse({ hiddenCount: hidden, subscriptions: subscribedChannels.size });
    }
  });
})();
