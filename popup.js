// Load current key
chrome.storage.local.get("openai_api_key", (r) => {
  if (r.openai_api_key) {
    document.getElementById("apikey").value = r.openai_api_key;
  }
});

// Load stats and session log
chrome.runtime.sendMessage({ type: "getStats" }, (stats) => {
  if (stats) {
    document.getElementById("hidden").textContent = stats.hidden;
    document.getElementById("kept").textContent = stats.kept;

    const list = document.getElementById("blocked-list");
    if (stats.sessionLog && stats.sessionLog.length > 0) {
      list.innerHTML = "";
      // Show most recent first
      const items = [...stats.sessionLog].reverse();
      items.forEach((entry) => {
        const div = document.createElement("div");
        div.className = "blocked-item";
        div.innerHTML = `
          <span class="blocked-title" title="${escapeHtml(entry.title)}">
            <a href="https://www.youtube.com/watch?v=${entry.videoId}" target="_blank">
              ${escapeHtml(entry.title)}
            </a>
          </span>
          <span class="blocked-reason">${escapeHtml(entry.reason)}</span>
        `;
        list.appendChild(div);
      });
    }
  }
});

// Get subscription count from active tab
chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  if (tabs[0]?.url?.includes("youtube.com")) {
    chrome.tabs.sendMessage(tabs[0].id, { getCount: true }, (r) => {
      if (r) {
        document.getElementById("subs").textContent = r.subscriptions;
      }
    });
  }
});

// Save key
document.getElementById("save").addEventListener("click", () => {
  const key = document.getElementById("apikey").value.trim();
  chrome.storage.local.set({ openai_api_key: key }, () => {
    document.getElementById("status").textContent = key ? "Key saved" : "Key removed";
  });
});

// Clear cache
document.getElementById("clear").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "clearCache" }, () => {
    document.getElementById("status").textContent = "Cache cleared";
    document.getElementById("hidden").textContent = "0";
    document.getElementById("kept").textContent = "0";
    document.getElementById("blocked-list").innerHTML =
      '<div class="empty">No videos blocked yet</div>';
  });
});

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
