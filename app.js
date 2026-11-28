(() => {
  "use strict";

  const STORAGE_KEYS = {
    config: "ishansd_daily_config_v4",
    theme: "ishansd_daily_theme_v1",
    cachePrefix: "ishansd_daily_cache_v3:"
  };

  const CACHE_TTL_MS = {
    apod: 12 * 60 * 60 * 1000,   // 12 hours per date
    wiki: 6 * 60 * 60 * 1000,    // 6 hours
    hn: 10 * 60 * 1000,          // 10 minutes
    rss: 20 * 60 * 1000          // 20 minutes
  };

  const SEARCH_URLS = {
    google: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
    ddg: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}`,
    arxiv: (q) => `https://arxiv.org/search/?query=${encodeURIComponent(q)}&searchtype=all`,
    scholar: (q) => `https://scholar.google.com/scholar?q=${encodeURIComponent(q)}`,
    github: (q) => `https://github.com/search?q=${encodeURIComponent(q)}`,
    wiki: (q) => `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(q)}`
  };

  const DOT_COLORS = ["indigo", "amber", "emerald", "sky", "orange", "rose"];

  const HERO_RSS_SOURCES = {
    iotd: {
      badge: "NASA Image of the Day",
      url: "https://www.nasa.gov/feeds/iotd-feed/",
      siteUrl: "https://www.nasa.gov/image-of-the-day/",
      credit: "NASA Image of the Day",
      linkLabel: "Open on NASA ↗"
    },
    earth: {
      badge: "NASA Earth Observatory",
      url: "https://earthobservatory.nasa.gov/feeds/image-of-the-day.rss",
      siteUrl: "https://earthobservatory.nasa.gov/topic/image-of-the-day",
      credit: "NASA Earth Observatory",
      linkLabel: "Open on NASA ↗"
    },
    astronomy: {
      badge: "Astronomy.com POD",
      url: "",
      siteUrl: "https://www.astronomy.com/picture-of-the-day/",
      credit: "Astronomy.com",
      linkLabel: "Open on Astronomy.com ↗"
    }
  };

  const WILDLIFE_SOURCES = {
    guardian: {
      badge: "Guardian Wildlife",
      url: "https://www.theguardian.com/environment/wildlife/rss",
      siteUrl: "https://www.theguardian.com/environment/wildlife",
      credit: "The Guardian Wildlife"
    },
    mongabay: {
      badge: "Mongabay Nature",
      url: "https://news.mongabay.com/feed/",
      siteUrl: "https://news.mongabay.com/",
      credit: "Mongabay Conservation"
    },
    bing: {
      badge: "Daily Earth",
      url: "",
      siteUrl: "https://www.bing.com/",
      credit: "Daily Earth Photo"
    },
    natgeo: {
      badge: "NatGeo Photo of the Day",
      url: "",
      siteUrl: "https://www.natgeotv.com/ca/photo-of-the-day",
      credit: "National Geographic"
    }
  };

  // State
  let config = loadConfig();
  let activeCategory = "All";
  let activeWikiTab = "tfa";
  let wikiData = null;
  let activeHeroSource = "apod"; // "apod" | "iotd" | "earth" | "astronomy"
  let apodOffsetDays = 0; // 0 = today, -1 = yesterday, etc.
  let heroRssIndex = { iotd: 0, earth: 0, astronomy: 0 };
  let heroRssItems = { iotd: null, earth: null, astronomy: null };
  let currentHeroItem = null;
  let activeWildlifeSource = "guardian"; // "guardian" | "mongabay" | "bing" | "natgeo"
  let wildlifeIndex = { guardian: 0, mongabay: 0, bing: 0, natgeo: 0 };
  let wildlifeItems = { guardian: null, mongabay: null, bing: null, natgeo: null };
  let currentWildlifeItem = null;
  let serverCache = null;

  async function loadServerCache(force = false) {
    if (serverCache && !force) return serverCache;
    try {
      const res = await fetch(`feeds-cache.json?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return null;
      serverCache = await res.json();
      return serverCache;
    } catch {
      return null;
    }
  }

  async function fetchWithTimeout(url, timeoutMs = 6000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      return await fetch(url, { signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  // =========================================================================
  // Config & Cache Helpers
  // =========================================================================

  function loadConfig() {
    const defaults = structuredClone(window.DAILY_DEFAULTS);
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.config);
      if (!saved) return defaults;
      const parsed = JSON.parse(saved);
      return {
        ...defaults,
        ...parsed,
        feeds: Array.isArray(parsed.feeds) ? parsed.feeds : defaults.feeds,
        quickLinks: Array.isArray(parsed.quickLinks) ? parsed.quickLinks : defaults.quickLinks
      };
    } catch {
      return defaults;
    }
  }

  function saveConfig() {
    localStorage.setItem(STORAGE_KEYS.config, JSON.stringify(config));
  }

  function readCache(key, ttlMs) {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.cachePrefix + key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (Date.now() - parsed.ts > ttlMs) return null;
      return parsed.data;
    } catch {
      return null;
    }
  }

  function writeCache(key, data) {
    try {
      localStorage.setItem(
        STORAGE_KEYS.cachePrefix + key,
        JSON.stringify({ ts: Date.now(), data })
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  function clearFeedCaches() {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORAGE_KEYS.cachePrefix)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  }

  // =========================================================================
  // Date, Clock & Theme
  // =========================================================================

  function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    const preferred = saved || (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
    document.documentElement.setAttribute("data-theme", preferred);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme");
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem(STORAGE_KEYS.theme, next);
  }

  function updateClockAndGreeting() {
    const now = new Date();
    const hour = now.getHours();
    const greetWord = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

    document.getElementById("greeting").textContent = `${greetWord}, ${config.ownerName || "Ishan"}`;
    document.getElementById("date-label").textContent = now.toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric"
    });
    document.getElementById("clock").textContent = now.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function formatRelativeTime(dateInput) {
    const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(date.getTime())) return "";
    const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
    if (diffSec < 60) return "just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 14) return `${diffDay}d ago`;
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function formatYMD(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function getHost(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // =========================================================================
  // Quick Links
  // =========================================================================

  function renderQuickLinks() {
    const container = document.getElementById("quick-links-list");
    container.innerHTML = config.quickLinks
      .map((link) => {
        const host = getHost(link.url);
        const favicon = host ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32` : "";
        return `
          <a class="quick-link" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">
            ${favicon ? `<img src="${favicon}" alt="" loading="lazy" />` : ""}
            <span>${escapeHtml(link.label)}</span>
          </a>
        `;
      })
      .join("");
  }

  // =========================================================================
  // NASA APOD
  // =========================================================================

  async function fetchApodFallbackFromRss() {
    const res = await fetch(
      `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent("https://apod.nasa.gov/apod.rss")}`
    );
    if (!res.ok) throw new Error("APOD RSS unavailable");
    const json = await res.json();
    const items = Array.isArray(json.items) ? json.items : [];
    const item = items.find((it) => /^APOD\b/i.test(it.title || "")) || items[0];
    if (!item) throw new Error("Empty APOD RSS");

    const html = item.content || item.description || "";
    const doc = new DOMParser().parseFromString(html, "text/html");
    const imgEl = doc.querySelector("img");
    const rawImg = imgEl?.getAttribute("src") || item.thumbnail || item.enclosure?.link || "";
    const imgUrl = rawImg.replace(/&amp;/g, "&").replace(/^http:\/\//i, "https://");

    const paragraphs = Array.from(doc.querySelectorAll("p"))
      .map((p) => p.textContent.replace(/\s+/g, " ").trim())
      .filter(Boolean);
    const expPara =
      paragraphs.find((t) => /^Explanation:/i.test(t)) ||
      paragraphs.find((t) => t.length > 120) ||
      "";
    const explanation = expPara
      .replace(/^Explanation:\s*/i, "")
      .replace(/Tomorrow[’']s picture:.*$/i, "")
      .trim();

    const cleanTitle = (item.title || "Astronomy Picture of the Day")
      .replace(/^APOD:\s*\d{4}\s+\w+\s+\d{1,2}\s*[–—-]\s*/i, "")
      .trim();

    return {
      title: cleanTitle || item.title || "Astronomy Picture of the Day",
      date: item.pubDate ? item.pubDate.slice(0, 10) : formatYMD(new Date()),
      explanation: explanation || "View the full explanation on NASA APOD.",
      media_type: "image",
      url: imgUrl,
      hdurl: imgUrl || item.link || "https://apod.nasa.gov/apod/astropix.html",
      copyright: "NASA APOD"
    };
  }

  async function loadApod(offsetDays = 0, force = false) {
    apodOffsetDays = Math.min(0, offsetDays);
    const targetDate = new Date();
    targetDate.setDate(targetDate.getDate() + apodOffsetDays);
    const dateStr = formatYMD(targetDate);

    const mediaWrap = document.getElementById("apod-media-wrap");
    const titleEl = document.getElementById("apod-title");
    const dateEl = document.getElementById("apod-date");
    const expEl = document.getElementById("apod-explanation");
    const creditEl = document.getElementById("apod-credit");
    const hdBtn = document.getElementById("apod-hd-btn");
    const expandBtn = document.getElementById("apod-expand-btn");
    const todayBtn = document.getElementById("apod-today");
    const nextBtn = document.getElementById("apod-next");

    const badgeEl = document.getElementById("apod-badge");
    const sourceLinkEl = document.getElementById("apod-source-link");
    const prevBtn = document.getElementById("apod-prev");

    badgeEl.textContent = "NASA APOD";
    sourceLinkEl.href = "https://apod.nasa.gov/apod/astropix.html";
    sourceLinkEl.textContent = "Open on NASA ↗";
    prevBtn.disabled = false;
    todayBtn.hidden = apodOffsetDays === 0;
    nextBtn.disabled = apodOffsetDays === 0;

    const cacheKey = `apod:${apodOffsetDays === 0 ? "latest" : dateStr}`;
    let data = !force ? readCache(cacheKey, CACHE_TTL_MS.apod) : null;

    if (!data && apodOffsetDays === 0) {
      const sc = await loadServerCache(false);
      if (sc?.hero?.apod?.url) {
        data = sc.hero.apod;
      }
    }

    if (!data) {
      mediaWrap.innerHTML = `<div class="skeleton skeleton-media"></div>`;
      dateEl.textContent = apodOffsetDays === 0 ? "Fetching today…" : dateStr;

      try {
        const apiKey = encodeURIComponent(config.nasaApiKey || "DEMO_KEY");
        const dateParam = apodOffsetDays === 0 ? "" : `&date=${dateStr}`;
        const url = `https://api.nasa.gov/planetary/apod?api_key=${apiKey}&thumbs=true${dateParam}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`NASA API HTTP ${res.status}`);
        const candidate = await res.json();
        if (!candidate.url || /nasa-logo/i.test(candidate.url) || /^nasa science$/i.test(candidate.title || "")) {
          throw new Error("NASA API returned placeholder logo");
        }
        data = candidate;
        writeCache(cacheKey, data);
      } catch (primaryErr) {
        if (apodOffsetDays === 0) {
          try {
            data = await fetchApodFallbackFromRss();
            if (data.url) writeCache(cacheKey, data);
          } catch {
            // Fall through to error UI
          }
        }
        if (!data || !data.url) {
          if (activeHeroSource !== "apod") return;
          mediaWrap.innerHTML = `
            <div class="feed-error apod-error-box">
              <p>Could not load NASA APOD (${escapeHtml(primaryErr.message)}).</p>
              <a class="btn-secondary btn-sm" href="https://apod.nasa.gov/apod/astropix.html" target="_blank" rel="noopener noreferrer">Open APOD on NASA.gov ↗</a>
            </div>
          `;
          dateEl.textContent = "Unavailable";
          titleEl.textContent = "Astronomy Picture of the Day";
          expEl.textContent = "NASA's API returned an error or rate limit. You can add your own free API key in Customize, or open APOD directly.";
          creditEl.textContent = "";
          hdBtn.hidden = true;
          expandBtn.hidden = true;
          return;
        }
      }
    }

    if (activeHeroSource !== "apod") return;
    renderHeroItem({
      title: data.title || "Astronomy Picture of the Day",
      date: data.date || dateStr,
      explanation: data.explanation || "",
      media_type: data.media_type || "image",
      url: data.url || data.hdurl,
      hdurl: data.hdurl || data.url,
      sourceUrl: "https://apod.nasa.gov/apod/astropix.html",
      credit: data.copyright ? `© ${data.copyright.trim()}` : "Public Domain / NASA"
    });
  }

  async function loadHeroRss(sourceKey, force = false) {
    const meta = HERO_RSS_SOURCES[sourceKey];
    if (!meta) return;

    const mediaWrap = document.getElementById("apod-media-wrap");
    const badgeEl = document.getElementById("apod-badge");
    const dateEl = document.getElementById("apod-date");
    const titleEl = document.getElementById("apod-title");
    const expEl = document.getElementById("apod-explanation");
    const creditEl = document.getElementById("apod-credit");
    const sourceLinkEl = document.getElementById("apod-source-link");
    const hdBtn = document.getElementById("apod-hd-btn");
    const expandBtn = document.getElementById("apod-expand-btn");
    const prevBtn = document.getElementById("apod-prev");
    const nextBtn = document.getElementById("apod-next");
    const todayBtn = document.getElementById("apod-today");

    badgeEl.textContent = meta.badge;
    sourceLinkEl.href = meta.siteUrl;
    sourceLinkEl.textContent = meta.linkLabel || "Open source ↗";

    let items = !force ? heroRssItems[sourceKey] : null;
    if (!items) {
      const sc = await loadServerCache(false);
      if (Array.isArray(sc?.hero?.[sourceKey]) && sc.hero[sourceKey].length > 0) {
        items = sc.hero[sourceKey];
        heroRssItems[sourceKey] = items;
      }
    }
    if (!items && meta.url) {
      mediaWrap.innerHTML = `<div class="skeleton skeleton-media"></div>`;
      dateEl.textContent = "Loading…";
      titleEl.textContent = meta.badge;
      expEl.textContent = "Loading latest imagery…";
      creditEl.textContent = "";
      hdBtn.hidden = true;
      expandBtn.hidden = true;
      try {
        items = await fetchRssFeed({ url: meta.url, limit: 10 }, force);
        heroRssItems[sourceKey] = items;
      } catch {
        // Fall through to unavailable UI
      }
    }
    if (!items || items.length === 0) {
      if (activeHeroSource !== sourceKey) return;
      mediaWrap.innerHTML = `
        <div class="feed-error apod-error-box">
          <p>Could not load ${escapeHtml(meta.badge)} right now.</p>
          <a class="btn-secondary btn-sm" href="${escapeHtml(meta.siteUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(meta.linkLabel || "Open site ↗")}</a>
        </div>
      `;
      dateEl.textContent = "Unavailable";
      titleEl.textContent = meta.badge;
      expEl.textContent = "";
      creditEl.textContent = "";
      hdBtn.hidden = true;
      expandBtn.hidden = true;
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      todayBtn.hidden = true;
      return;
    }

    if (activeHeroSource !== sourceKey) return;
    const maxIdx = Math.max(0, items.length - 1);
    const idx = Math.min(Math.max(0, heroRssIndex[sourceKey] || 0), maxIdx);
    heroRssIndex[sourceKey] = idx;

    prevBtn.disabled = idx >= maxIdx;
    nextBtn.disabled = idx <= 0;
    todayBtn.hidden = idx === 0;

    const item = items[idx];
    const dateLabel = item.pubDate ? item.pubDate.slice(0, 16) : "";
    sourceLinkEl.href = item.link || meta.siteUrl;
    renderHeroItem({
      title: item.title || meta.badge,
      date: dateLabel,
      explanation: item.summary || "",
      media_type: "image",
      url: item.image,
      hdurl: item.image,
      sourceUrl: item.link || meta.siteUrl,
      credit: meta.credit
    });
  }

  function renderHeroItem(item) {
    const mediaWrap = document.getElementById("apod-media-wrap");
    const titleEl = document.getElementById("apod-title");
    const dateEl = document.getElementById("apod-date");
    const expEl = document.getElementById("apod-explanation");
    const creditEl = document.getElementById("apod-credit");
    const hdBtn = document.getElementById("apod-hd-btn");
    const expandBtn = document.getElementById("apod-expand-btn");

    currentHeroItem = item;
    titleEl.textContent = item.title;
    dateEl.textContent = item.date;
    expEl.textContent = item.explanation;
    expEl.classList.add("clamped");
    expandBtn.hidden = !(item.explanation && item.explanation.length > 260);
    expandBtn.textContent = "Read more";
    creditEl.textContent = item.credit;

    if (item.media_type === "video") {
      mediaWrap.innerHTML = `<iframe src="${escapeHtml(item.url)}" title="${escapeHtml(item.title)}" allowfullscreen loading="lazy"></iframe>`;
      hdBtn.hidden = true;
    } else if (item.url) {
      mediaWrap.innerHTML = `<img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.title)}" id="apod-img" />`;
      hdBtn.hidden = false;
      document.getElementById("apod-img").addEventListener("click", openHeroLightbox);
    } else {
      mediaWrap.innerHTML = `
        <div class="feed-error apod-error-box">
          <p>No image preview available for this entry.</p>
          <a class="btn-secondary btn-sm" href="${escapeHtml(item.sourceUrl)}" target="_blank" rel="noopener noreferrer">Open on NASA.gov ↗</a>
        </div>
      `;
      hdBtn.hidden = true;
    }
  }

  async function loadHero(force = false) {
    if (activeHeroSource === "apod") {
      return loadApod(apodOffsetDays, force);
    }
    return loadHeroRss(activeHeroSource, force);
  }

  function openImageLightbox(imgUrl, titleText, sourceUrl) {
    if (!imgUrl) return;
    const modal = document.getElementById("lightbox-modal");
    const img = document.getElementById("lightbox-img");
    const title = document.getElementById("lightbox-title");
    const source = document.getElementById("lightbox-source");

    img.src = imgUrl;
    img.alt = titleText || "Image preview";
    title.textContent = titleText || "";
    source.href = sourceUrl || imgUrl;
    modal.hidden = false;
  }

  function openHeroLightbox() {
    if (!currentHeroItem || currentHeroItem.media_type === "video" || !currentHeroItem.url) return;
    const fullUrl = currentHeroItem.hdurl || currentHeroItem.url;
    const label = currentHeroItem.date ? `${currentHeroItem.title} (${currentHeroItem.date})` : currentHeroItem.title;
    openImageLightbox(fullUrl, label, currentHeroItem.sourceUrl || fullUrl);
  }

  // =========================================================================
  // Wildlife & Nature Hero Card
  // =========================================================================

  async function loadWildlife(force = false) {
    const sourceKey = activeWildlifeSource;
    const meta = WILDLIFE_SOURCES[sourceKey];
    if (!meta) return;

    const mediaWrap = document.getElementById("wildlife-media-wrap");
    const badgeEl = document.getElementById("wildlife-badge");
    const dateEl = document.getElementById("wildlife-date");
    const titleEl = document.getElementById("wildlife-title");
    const expEl = document.getElementById("wildlife-explanation");
    const creditEl = document.getElementById("wildlife-credit");
    const sourceLinkEl = document.getElementById("wildlife-source-link");
    const hdBtn = document.getElementById("wildlife-hd-btn");
    const expandBtn = document.getElementById("wildlife-expand-btn");
    const prevBtn = document.getElementById("wildlife-prev");
    const nextBtn = document.getElementById("wildlife-next");
    const todayBtn = document.getElementById("wildlife-today");

    badgeEl.textContent = meta.badge;
    sourceLinkEl.href = meta.siteUrl;
    sourceLinkEl.textContent = "Read story ↗";

    let items = !force ? wildlifeItems[sourceKey] : null;
    if (!items) {
      const sc = await loadServerCache(false);
      if (Array.isArray(sc?.wildlife?.[sourceKey]) && sc.wildlife[sourceKey].length > 0) {
        items = sc.wildlife[sourceKey];
        wildlifeItems[sourceKey] = items;
      }
    }
    if (!items && meta.url) {
      mediaWrap.innerHTML = `<div class="skeleton skeleton-media"></div>`;
      dateEl.textContent = "Loading…";
      titleEl.textContent = meta.badge;
      expEl.textContent = "Loading latest wildlife photography…";
      creditEl.textContent = "";
      hdBtn.hidden = true;
      expandBtn.hidden = true;
      try {
        items = await fetchRssFeed({ url: meta.url, limit: 10 }, force);
        wildlifeItems[sourceKey] = items;
      } catch {
        // Fall through to unavailable UI
      }
    }

    if (activeWildlifeSource !== sourceKey) return;

    if (!items || items.length === 0) {
      mediaWrap.innerHTML = `
        <div class="feed-error apod-error-box">
          <p>Could not load ${escapeHtml(meta.badge)} right now.</p>
          <a class="btn-secondary btn-sm" href="${escapeHtml(meta.siteUrl)}" target="_blank" rel="noopener noreferrer">Open site ↗</a>
        </div>
      `;
      dateEl.textContent = "Unavailable";
      titleEl.textContent = meta.badge;
      expEl.textContent = "";
      creditEl.textContent = "";
      hdBtn.hidden = true;
      expandBtn.hidden = true;
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      todayBtn.hidden = true;
      return;
    }

    const maxIdx = Math.max(0, items.length - 1);
    const idx = Math.min(Math.max(0, wildlifeIndex[sourceKey] || 0), maxIdx);
    wildlifeIndex[sourceKey] = idx;

    prevBtn.disabled = idx >= maxIdx;
    nextBtn.disabled = idx <= 0;
    todayBtn.hidden = idx === 0;

    const item = items[idx];
    const dateLabel = item.pubDate ? item.pubDate.slice(0, 16) : "";
    sourceLinkEl.href = item.link || meta.siteUrl;
    renderWildlifeItem({
      title: item.title || meta.badge,
      date: dateLabel,
      explanation: item.summary || "",
      url: item.image,
      sourceUrl: item.link || meta.siteUrl,
      credit: meta.credit
    });
  }

  function renderWildlifeItem(item) {
    const mediaWrap = document.getElementById("wildlife-media-wrap");
    const titleEl = document.getElementById("wildlife-title");
    const dateEl = document.getElementById("wildlife-date");
    const expEl = document.getElementById("wildlife-explanation");
    const creditEl = document.getElementById("wildlife-credit");
    const hdBtn = document.getElementById("wildlife-hd-btn");
    const expandBtn = document.getElementById("wildlife-expand-btn");

    currentWildlifeItem = item;
    titleEl.textContent = item.title;
    dateEl.textContent = item.date;
    expEl.textContent = item.explanation;
    expEl.classList.add("clamped");
    expandBtn.hidden = !(item.explanation && item.explanation.length > 220);
    expandBtn.textContent = "Read more";
    creditEl.textContent = item.credit;

    if (item.url) {
      mediaWrap.innerHTML = `<img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.title)}" id="wildlife-img" />`;
      hdBtn.hidden = false;
      document.getElementById("wildlife-img").addEventListener("click", openWildlifeLightbox);
    } else {
      mediaWrap.innerHTML = `
        <div class="feed-error apod-error-box">
          <p>No image preview available for this story.</p>
          <a class="btn-secondary btn-sm" href="${escapeHtml(item.sourceUrl)}" target="_blank" rel="noopener noreferrer">Read story ↗</a>
        </div>
      `;
      hdBtn.hidden = true;
    }
  }

  function openWildlifeLightbox() {
    if (!currentWildlifeItem || !currentWildlifeItem.url) return;
    const label = currentWildlifeItem.date
      ? `${currentWildlifeItem.title} (${currentWildlifeItem.date})`
      : currentWildlifeItem.title;
    openImageLightbox(currentWildlifeItem.url, label, currentWildlifeItem.sourceUrl || currentWildlifeItem.url);
  }

  // =========================================================================
  // Wikipedia Daily (Native CORS Wikimedia REST API)
  // =========================================================================

  async function loadWikipedia(force = false) {
    const container = document.getElementById("wiki-content");
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    const cacheKey = `wiki:${yyyy}-${mm}-${dd}`;

    let data = !force ? readCache(cacheKey, CACHE_TTL_MS.wiki) : null;
    if (!data) {
      try {
        const res = await fetch(`https://en.wikipedia.org/api/rest_v1/feed/featured/${yyyy}/${mm}/${dd}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        data = await res.json();
        writeCache(cacheKey, data);
      } catch (err) {
        container.innerHTML = `<div class="feed-error"><p>Could not load Wikipedia Daily (${escapeHtml(err.message)}).</p></div>`;
        return;
      }
    }

    wikiData = data;
    renderWikipediaTab();
  }

  function renderWikipediaTab() {
    const container = document.getElementById("wiki-content");
    if (!wikiData) return;

    if (activeWikiTab === "tfa" && wikiData.tfa) {
      const tfa = wikiData.tfa;
      const thumb = tfa.thumbnail?.source;
      const url = tfa.content_urls?.desktop?.page || "https://en.wikipedia.org/wiki/Main_Page";
      container.innerHTML = `
        <div class="wiki-featured">
          ${thumb ? `<img class="wiki-thumb" src="${escapeHtml(thumb)}" alt="" loading="lazy" />` : ""}
          <div>
            <h3><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(tfa.titles?.normalized || tfa.title)}</a></h3>
            <p>${escapeHtml(tfa.extract || "")}</p>
          </div>
        </div>
      `;
      return;
    }

    if (activeWikiTab === "onthisday" && Array.isArray(wikiData.onthisday)) {
      const items = wikiData.onthisday.slice(0, 4);
      container.innerHTML = `
        <ul class="compact-list">
          ${items
            .map((ev) => {
              const firstPage = ev.pages?.[0];
              const url = firstPage?.content_urls?.desktop?.page || "https://en.wikipedia.org/wiki/Main_Page";
              return `
                <li class="compact-item">
                  <span class="item-index">${escapeHtml(ev.year)}</span>
                  <div class="item-main">
                    <a class="item-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ev.text)}</a>
                  </div>
                </li>
              `;
            })
            .join("")}
        </ul>
      `;
      return;
    }

    if (activeWikiTab === "mostread" && Array.isArray(wikiData.mostread?.articles)) {
      const items = wikiData.mostread.articles.slice(0, 5);
      container.innerHTML = `
        <ul class="compact-list">
          ${items
            .map((art, i) => {
              const url = art.content_urls?.desktop?.page || "https://en.wikipedia.org/wiki/Main_Page";
              const views = art.views ? `${Math.round(art.views / 1000)}k views` : "";
              return `
                <li class="compact-item">
                  <span class="item-index">0${i + 1}</span>
                  <div class="item-main">
                    <a class="item-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(art.titles?.normalized || art.title)}</a>
                    <div class="item-sub">
                      <span>${escapeHtml(art.description || views)}</span>
                    </div>
                  </div>
                </li>
              `;
            })
            .join("")}
        </ul>
      `;
    }
  }

  // =========================================================================
  // Hacker News (Native CORS Algolia API)
  // =========================================================================

  async function loadHackerNews(force = false) {
    const container = document.getElementById("hn-content");
    let hits = !force ? readCache("hn:front", CACHE_TTL_MS.hn) : null;

    if (!hits) {
      try {
        const res = await fetch("https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=6");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        hits = json.hits || [];
        writeCache("hn:front", hits);
      } catch (err) {
        container.innerHTML = `<div class="feed-error"><p>Could not load Hacker News (${escapeHtml(err.message)}).</p></div>`;
        return;
      }
    }

    container.innerHTML = `
      <ul class="compact-list">
        ${hits
          .map((item, idx) => {
            const hnUrl = `https://news.ycombinator.com/item?id=${item.objectID}`;
            const targetUrl = item.url || hnUrl;
            const host = item.url ? getHost(item.url) : "news.ycombinator.com";
            return `
              <li class="compact-item">
                <span class="item-index">0${idx + 1}</span>
                <div class="item-main">
                  <a class="item-link" href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a>
                  <div class="item-sub">
                    <span>${item.points ?? 0} pts</span>
                    <a href="${hnUrl}" target="_blank" rel="noopener noreferrer">${item.num_comments ?? 0} comments</a>
                    <span>${escapeHtml(host)}</span>
                  </div>
                </div>
              </li>
            `;
          })
          .join("")}
      </ul>
    `;
  }

  // =========================================================================
  // RSS / Atom Feeds (Multi-strategy CORS fetch + XML parser)
  // =========================================================================

  function extractImageAndSummary(htmlStr) {
    if (!htmlStr) return { image: "", summary: "" };
    const doc = new DOMParser().parseFromString(htmlStr, "text/html");
    const imgEl = doc.querySelector("img");
    const rawImg = imgEl?.getAttribute("src") || "";
    const image = rawImg.replace(/&amp;/g, "&").replace(/^http:\/\//i, "https://");

    const paragraphs = Array.from(doc.querySelectorAll("p"))
      .map((p) => p.textContent.replace(/\s+/g, " ").trim())
      .filter((t) => t.length > 40 && !/^The post\b/i.test(t));
    const fallbackText = doc.body?.textContent?.replace(/\s+/g, " ").trim() || "";
    const summary = paragraphs[0] || (fallbackText.length > 20 ? fallbackText : "");
    return { image, summary };
  }

  function parseRssXml(xmlText) {
    const doc = new DOMParser().parseFromString(xmlText, "text/xml");
    if (doc.querySelector("parsererror")) {
      throw new Error("Invalid XML feed");
    }

    const rssItems = Array.from(doc.querySelectorAll("item"));
    if (rssItems.length > 0) {
      return rssItems.map((el) => {
        const contentEncoded =
          el.getElementsByTagNameNS("http://purl.org/rss/1.0/modules/content/", "encoded")[0]?.textContent || "";
        const desc = el.querySelector("description")?.textContent || "";
        const enclosureUrl = el.querySelector("enclosure")?.getAttribute("url") || "";
        const mediaContent =
          el.getElementsByTagNameNS("http://search.yahoo.com/mrss/", "content")[0]?.getAttribute("url") ||
          el.getElementsByTagNameNS("http://search.yahoo.com/mrss/", "thumbnail")[0]?.getAttribute("url") ||
          "";
        const parsed = extractImageAndSummary(contentEncoded || desc);
        const image = (enclosureUrl || mediaContent || parsed.image)
          .replace(/&amp;/g, "&")
          .replace(/^http:\/\//i, "https://");

        return {
          title: el.querySelector("title")?.textContent?.trim() || "Untitled",
          link: el.querySelector("link")?.textContent?.trim() || "#",
          pubDate:
            el.querySelector("pubDate")?.textContent?.trim() ||
            el.getElementsByTagNameNS("http://purl.org/dc/elements/1.1/", "date")[0]?.textContent?.trim() ||
            "",
          image,
          summary: parsed.summary
        };
      });
    }

    // Atom fallback
    const atomEntries = Array.from(doc.querySelectorAll("entry"));
    if (atomEntries.length > 0) {
      return atomEntries.map((el) => {
        const linkEl =
          el.querySelector('link[rel="alternate"]') || el.querySelector("link");
        const content = el.querySelector("content")?.textContent || el.querySelector("summary")?.textContent || "";
        const parsed = extractImageAndSummary(content);
        return {
          title: el.querySelector("title")?.textContent?.trim() || "Untitled",
          link: linkEl?.getAttribute("href") || linkEl?.textContent?.trim() || "#",
          pubDate:
            el.querySelector("published")?.textContent?.trim() ||
            el.querySelector("updated")?.textContent?.trim() ||
            "",
          image: parsed.image,
          summary: parsed.summary
        };
      });
    }

    throw new Error("No items found in feed");
  }

  async function fetchRssFeed(feed, force = false) {
    const cacheKey = `rss:${feed.url}`;
    if (!force) {
      const cached = readCache(cacheKey, CACHE_TTL_MS.rss);
      if (cached) return cached;
    }

    const limit = feed.limit || 5;

    // Strategy 0: Same-origin pre-fetched cache (GitHub Action feeds-cache.json)
    const sc = await loadServerCache(false);
    if (sc?.feeds?.[feed.url]?.length > 0) {
      return sc.feeds[feed.url].slice(0, limit);
    }

    // Strategy 1: rss2json (fast JSON conversion)
    try {
      const res = await fetchWithTimeout(
        `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(feed.url)}`,
        5500
      );
      if (res.ok) {
        const json = await res.json();
        if (json.status === "ok" && Array.isArray(json.items) && json.items.length > 0) {
          const items = json.items.slice(0, limit).map((it) => {
            const parsed = extractImageAndSummary(it.content || it.description || "");
            const rawImg = it.enclosure?.link || it.thumbnail || parsed.image || "";
            return {
              title: it.title,
              link: it.link,
              pubDate: it.pubDate,
              image: rawImg.replace(/&amp;/g, "&").replace(/^http:\/\//i, "https://"),
              summary: parsed.summary
            };
          });
          writeCache(cacheKey, items);
          return items;
        }
      }
    } catch {
      // Fall through to XML proxy
    }

    // Strategy 2: AllOrigins raw XML proxy + DOMParser
    const proxies = [
      (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`
    ];

    for (const makeUrl of proxies) {
      try {
        const res = await fetchWithTimeout(makeUrl(feed.url), 6000);
        if (!res.ok) continue;
        const xml = await res.text();
        const items = parseRssXml(xml).slice(0, limit);
        if (items.length > 0) {
          writeCache(cacheKey, items);
          return items;
        }
      } catch {
        // Try next proxy
      }
    }

    throw new Error("Feed temporarily unreachable");
  }

  function renderCategoryFilters() {
    const container = document.getElementById("category-filters");
    const categories = ["All", ...new Set(config.feeds.map((f) => f.category || "General"))];
    if (!categories.includes(activeCategory)) activeCategory = "All";

    container.innerHTML = categories
      .map(
        (cat) => `
          <button class="filter-pill ${cat === activeCategory ? "active" : ""}" data-cat="${escapeHtml(cat)}">
            ${escapeHtml(cat)}
          </button>
        `
      )
      .join("");

    container.querySelectorAll(".filter-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeCategory = btn.dataset.cat;
        renderCategoryFilters();
        renderFeedsGrid(false);
      });
    });
  }

  function renderFeedsGrid(force = false) {
    const grid = document.getElementById("feeds-grid");
    const visibleFeeds =
      activeCategory === "All"
        ? config.feeds
        : config.feeds.filter((f) => (f.category || "General") === activeCategory);

    if (visibleFeeds.length === 0) {
      grid.innerHTML = `<div class="card"><div class="card-body feed-error"><p>No feeds in this category yet. Click "+ Add RSS Feed" to add one.</p></div></div>`;
      return;
    }

    grid.innerHTML = visibleFeeds
      .map((feed, i) => {
        const color = feed.color || DOT_COLORS[i % DOT_COLORS.length];
        const siteHref = feed.siteUrl || feed.url;
        return `
          <article class="card feed-card" data-feed-id="${escapeHtml(feed.id)}">
            <div class="card-header">
              <div class="card-title-group">
                <span class="dot dot-${escapeHtml(color)}"></span>
                <h3 class="card-title">
                  <a href="${escapeHtml(siteHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(feed.name)}</a>
                </h3>
              </div>
              <span class="feed-category-tag">${escapeHtml(feed.category || "General")}</span>
            </div>
            <div class="card-body" id="feed-body-${escapeHtml(feed.id)}">
              <div class="skeleton skeleton-line"></div>
              <div class="skeleton skeleton-line short"></div>
              <div class="skeleton skeleton-line"></div>
              <div class="skeleton skeleton-line short"></div>
            </div>
          </article>
        `;
      })
      .join("");

    visibleFeeds.forEach((feed) => loadSingleFeedCard(feed, force));
  }

  async function loadSingleFeedCard(feed, force = false) {
    const body = document.getElementById(`feed-body-${feed.id}`);
    if (!body) return;

    try {
      const items = await fetchRssFeed(feed, force);

      if (feed.visual && items.some((it) => it.image)) {
        const [lead, ...rest] = items;
        const leadRel = formatRelativeTime(lead.pubDate);
        body.innerHTML = `
          <div class="visual-feed">
            <div class="visual-lead">
              ${lead.image ? `
                <div class="visual-lead-img-wrap">
                  <img
                    class="visual-lead-img"
                    src="${escapeHtml(lead.image)}"
                    alt="${escapeHtml(lead.title)}"
                    loading="lazy"
                    data-lightbox-img="${escapeHtml(lead.image)}"
                    data-lightbox-title="${escapeHtml(lead.title)}"
                    data-lightbox-source="${escapeHtml(lead.link)}"
                  />
                </div>
              ` : ""}
              <a class="visual-lead-title" href="${escapeHtml(lead.link)}" target="_blank" rel="noopener noreferrer">
                ${escapeHtml(lead.title)}
              </a>
              ${lead.summary ? `<p class="visual-lead-summary">${escapeHtml(lead.summary)}</p>` : ""}
              ${leadRel ? `<div class="feed-article-meta"><span>${escapeHtml(leadRel)}</span></div>` : ""}
            </div>
            ${rest.length > 0 ? `
              <div class="visual-thumbs">
                ${rest
                  .map((item) => `
                    <div class="visual-thumb-card">
                      ${item.image ? `
                        <img
                          class="visual-thumb-img"
                          src="${escapeHtml(item.image)}"
                          alt="${escapeHtml(item.title)}"
                          loading="lazy"
                          data-lightbox-img="${escapeHtml(item.image)}"
                          data-lightbox-title="${escapeHtml(item.title)}"
                          data-lightbox-source="${escapeHtml(item.link)}"
                        />
                      ` : ""}
                      <a class="visual-thumb-title" href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer">
                        ${escapeHtml(item.title)}
                      </a>
                    </div>
                  `)
                  .join("")}
              </div>
            ` : ""}
          </div>
        `;

        body.querySelectorAll("[data-lightbox-img]").forEach((imgEl) => {
          imgEl.addEventListener("click", () => {
            openImageLightbox(
              imgEl.dataset.lightboxImg,
              imgEl.dataset.lightboxTitle,
              imgEl.dataset.lightboxSource
            );
          });
        });
        return;
      }

      body.innerHTML = `
        <ul class="feed-articles">
          ${items
            .map((item) => {
              const rel = formatRelativeTime(item.pubDate);
              return `
                <li class="feed-article">
                  <a class="feed-article-title" href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer">
                    ${escapeHtml(item.title)}
                  </a>
                  ${rel ? `<div class="feed-article-meta"><span>${escapeHtml(rel)}</span></div>` : ""}
                </li>
              `;
            })
            .join("")}
        </ul>
      `;
    } catch (err) {
      body.innerHTML = `
        <div class="feed-error">
          <p>${escapeHtml(err.message)}</p>
          <button class="chip-btn retry-feed-btn">Retry</button>
          <a class="chip-btn" href="${escapeHtml(feed.siteUrl || feed.url)}" target="_blank" rel="noopener noreferrer">Open site ↗</a>
        </div>
      `;
      body.querySelector(".retry-feed-btn")?.addEventListener("click", () => {
        body.innerHTML = `<div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line short"></div>`;
        loadSingleFeedCard(feed, true);
      });
    }
  }

  // =========================================================================
  // Refresh All
  // =========================================================================

  async function refreshAll(force = false) {
    const btn = document.getElementById("refresh-all-btn");
    const status = document.getElementById("sync-status");
    btn.classList.add("spinning");
    if (force) clearFeedCaches();

    await Promise.allSettled([
      loadHero(force),
      loadWildlife(force),
      loadWikipedia(force),
      loadHackerNews(force)
    ]);
    renderFeedsGrid(force);

    btn.classList.remove("spinning");
    const nowStr = new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    status.textContent = `Updated ${nowStr}`;
  }

  // =========================================================================
  // Settings / Customize Modal
  // =========================================================================

  function renderSettingsLists() {
    const feedsList = document.getElementById("manage-feeds-list");
    feedsList.innerHTML = config.feeds
      .map(
        (f, idx) => `
          <li class="manage-item">
            <div class="manage-item-info">
              <span class="manage-item-name">${escapeHtml(f.name)}</span>
              <span class="feed-category-tag" style="margin-left: 6px;">${escapeHtml(f.category || "General")}</span>
              <span class="manage-item-url">${escapeHtml(f.url)}</span>
            </div>
            <button class="remove-btn" data-remove-feed="${idx}" title="Remove feed">Remove</button>
          </li>
        `
      )
      .join("");

    feedsList.querySelectorAll("[data-remove-feed]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.removeFeed);
        config.feeds.splice(idx, 1);
        saveConfig();
        renderSettingsLists();
        renderCategoryFilters();
        renderFeedsGrid(false);
      });
    });

    const linksList = document.getElementById("manage-links-list");
    linksList.innerHTML = config.quickLinks
      .map(
        (l, idx) => `
          <li class="manage-item">
            <div class="manage-item-info">
              <span class="manage-item-name">${escapeHtml(l.label)}</span>
              <span class="manage-item-url">${escapeHtml(l.url)}</span>
            </div>
            <button class="remove-btn" data-remove-link="${idx}" title="Remove link">Remove</button>
          </li>
        `
      )
      .join("");

    linksList.querySelectorAll("[data-remove-link]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.removeLink);
        config.quickLinks.splice(idx, 1);
        saveConfig();
        renderSettingsLists();
        renderQuickLinks();
      });
    });

    document.getElementById("nasa-api-key-input").value = config.nasaApiKey || "DEMO_KEY";
  }

  function openSettings() {
    renderSettingsLists();
    document.getElementById("settings-modal").hidden = false;
  }

  function closeModals() {
    document.getElementById("settings-modal").hidden = true;
    document.getElementById("lightbox-modal").hidden = true;
  }

  // =========================================================================
  // Event Wiring
  // =========================================================================

  function initEvents() {
    // Search
    document.getElementById("search-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const q = document.getElementById("search-input").value.trim();
      if (!q) return;
      const engine = document.getElementById("search-engine").value;
      const url = (SEARCH_URLS[engine] || SEARCH_URLS.google)(q);
      window.open(url, "_blank", "noopener,noreferrer");
    });

    // Theme & Refresh
    document.getElementById("theme-toggle-btn").addEventListener("click", toggleTheme);
    document.getElementById("refresh-all-btn").addEventListener("click", () => refreshAll(true));

    // NASA Hero Source Switcher & Controls
    document.querySelectorAll("[data-hero-source]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeHeroSource = btn.dataset.heroSource;
        document.querySelectorAll("[data-hero-source]").forEach((b) => {
          const isAct = b === btn;
          b.classList.toggle("active", isAct);
          b.setAttribute("aria-selected", String(isAct));
        });
        loadHero(false);
      });
    });

    document.getElementById("apod-prev").addEventListener("click", () => {
      if (activeHeroSource === "apod") {
        loadApod(apodOffsetDays - 1);
      } else {
        heroRssIndex[activeHeroSource] = (heroRssIndex[activeHeroSource] || 0) + 1;
        loadHeroRss(activeHeroSource, false);
      }
    });
    document.getElementById("apod-next").addEventListener("click", () => {
      if (activeHeroSource === "apod") {
        if (apodOffsetDays < 0) loadApod(apodOffsetDays + 1);
      } else if ((heroRssIndex[activeHeroSource] || 0) > 0) {
        heroRssIndex[activeHeroSource] -= 1;
        loadHeroRss(activeHeroSource, false);
      }
    });
    document.getElementById("apod-today").addEventListener("click", () => {
      if (activeHeroSource === "apod") {
        loadApod(0);
      } else {
        heroRssIndex[activeHeroSource] = 0;
        loadHeroRss(activeHeroSource, false);
      }
    });
    document.getElementById("apod-hd-btn").addEventListener("click", openHeroLightbox);
    document.getElementById("apod-expand-btn").addEventListener("click", (e) => {
      const exp = document.getElementById("apod-explanation");
      const clamped = exp.classList.toggle("clamped");
      e.target.textContent = clamped ? "Read more" : "Show less";
    });

    // Wildlife Hero Source Switcher & Controls
    document.querySelectorAll("[data-wildlife-source]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeWildlifeSource = btn.dataset.wildlifeSource;
        document.querySelectorAll("[data-wildlife-source]").forEach((b) => {
          const isAct = b === btn;
          b.classList.toggle("active", isAct);
          b.setAttribute("aria-selected", String(isAct));
        });
        loadWildlife(false);
      });
    });

    document.getElementById("wildlife-prev").addEventListener("click", () => {
      wildlifeIndex[activeWildlifeSource] = (wildlifeIndex[activeWildlifeSource] || 0) + 1;
      loadWildlife(false);
    });
    document.getElementById("wildlife-next").addEventListener("click", () => {
      if ((wildlifeIndex[activeWildlifeSource] || 0) > 0) {
        wildlifeIndex[activeWildlifeSource] -= 1;
        loadWildlife(false);
      }
    });
    document.getElementById("wildlife-today").addEventListener("click", () => {
      wildlifeIndex[activeWildlifeSource] = 0;
      loadWildlife(false);
    });
    document.getElementById("wildlife-hd-btn").addEventListener("click", openWildlifeLightbox);
    document.getElementById("wildlife-expand-btn").addEventListener("click", (e) => {
      const exp = document.getElementById("wildlife-explanation");
      const clamped = exp.classList.toggle("clamped");
      e.target.textContent = clamped ? "Read more" : "Show less";
    });

    // Wikipedia Tabs
    document.querySelectorAll("[data-wiki-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeWikiTab = btn.dataset.wikiTab;
        document.querySelectorAll("[data-wiki-tab]").forEach((b) => {
          const isAct = b === btn;
          b.classList.toggle("active", isAct);
          b.setAttribute("aria-selected", String(isAct));
        });
        renderWikipediaTab();
      });
    });

    // Modals
    document.getElementById("open-settings-btn").addEventListener("click", openSettings);
    document.getElementById("quick-add-feed-btn").addEventListener("click", () => {
      openSettings();
      setTimeout(() => document.getElementById("new-feed-name").focus(), 50);
    });
    document.getElementById("settings-close").addEventListener("click", closeModals);
    document.getElementById("lightbox-close").addEventListener("click", closeModals);

    ["settings-modal", "lightbox-modal"].forEach((id) => {
      document.getElementById(id).addEventListener("click", (e) => {
        if (e.target.id === id) closeModals();
      });
    });

    // Add RSS Feed form
    document.getElementById("add-feed-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = document.getElementById("new-feed-name").value.trim();
      const url = document.getElementById("new-feed-url").value.trim();
      const category = document.getElementById("new-feed-category").value.trim() || "General";
      if (!name || !url) return;

      const id = `custom-${Date.now()}`;
      const color = DOT_COLORS[config.feeds.length % DOT_COLORS.length];
      let siteUrl = url;
      try {
        siteUrl = new URL(url).origin;
      } catch {
        // keep url
      }

      config.feeds.push({ id, name, url, siteUrl, category, color, limit: 5 });
      saveConfig();
      e.target.reset();
      document.getElementById("new-feed-category").value = "General";
      renderSettingsLists();
      renderCategoryFilters();
      renderFeedsGrid(false);
    });

    // Add Quick Link form
    document.getElementById("add-link-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const label = document.getElementById("new-link-label").value.trim();
      const url = document.getElementById("new-link-url").value.trim();
      if (!label || !url) return;

      config.quickLinks.push({ label, url });
      saveConfig();
      e.target.reset();
      renderSettingsLists();
      renderQuickLinks();
    });

    // NASA API Key form
    document.getElementById("nasa-key-form").addEventListener("submit", (e) => {
      e.preventDefault();
      config.nasaApiKey = document.getElementById("nasa-api-key-input").value.trim() || "DEMO_KEY";
      saveConfig();
      loadApod(apodOffsetDays, true);
      closeModals();
    });

    // Export / Import / Reset
    document.getElementById("export-config-btn").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(config, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "ishansd-daily-config.json";
      a.click();
      URL.revokeObjectURL(url);
    });

    document.getElementById("import-config-input").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed.feeds)) {
          config = { ...config, ...parsed };
          saveConfig();
          renderSettingsLists();
          renderQuickLinks();
          renderCategoryFilters();
          renderFeedsGrid(true);
        }
      } catch {
        alert("Could not parse config JSON.");
      }
      e.target.value = "";
    });

    document.getElementById("reset-config-btn").addEventListener("click", () => {
      if (!confirm("Reset feeds, quick links, and settings to defaults?")) return;
      localStorage.removeItem(STORAGE_KEYS.config);
      config = loadConfig();
      renderSettingsLists();
      renderQuickLinks();
      renderCategoryFilters();
      renderFeedsGrid(true);
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      const tag = document.activeElement?.tagName;
      const inInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

      if (e.key === "Escape") {
        closeModals();
        return;
      }
      if (inInput) return;

      if (e.key === "/") {
        e.preventDefault();
        document.getElementById("search-input").focus();
      } else if (e.key === "r" || e.key === "R") {
        refreshAll(true);
      } else if (e.key === "t" || e.key === "T") {
        toggleTheme();
      }
    });
  }

  // =========================================================================
  // Boot
  // =========================================================================

  initTheme();
  updateClockAndGreeting();
  setInterval(updateClockAndGreeting, 30_000);
  renderQuickLinks();
  renderCategoryFilters();
  initEvents();
  refreshAll(false);
})();
