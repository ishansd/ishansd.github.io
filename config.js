/**
 * Default configuration for Ishan's Daily Dashboard.
 * Edit this file directly in your GitHub repo to change your synced defaults,
 * or customize live in the browser via the "Customize" button (stored in localStorage).
 */
window.DAILY_DEFAULTS = {
  ownerName: "Ishan",
  nasaApiKey: "DEMO_KEY",

  quickLinks: [
    { label: "GitHub", url: "https://github.com/ishansd" },
    { label: "arXiv CS", url: "https://arxiv.org/list/cs.AI/recent" },
    { label: "Google Scholar", url: "https://scholar.google.com/" },
    { label: "Hacker News", url: "https://news.ycombinator.com/" },
    { label: "NASA APOD", url: "https://apod.nasa.gov/apod/astropix.html" },
    { label: "Wikipedia", url: "https://en.wikipedia.org/wiki/Main_Page" }
  ],

  feeds: [
    {
      id: "nasa-breaking",
      name: "NASA Breaking News",
      url: "https://www.nasa.gov/rss/dyn/breaking_news.rss",
      siteUrl: "https://www.nasa.gov/news/",
      category: "Space",
      color: "amber",
      limit: 5
    },
    {
      id: "space-com",
      name: "Space.com",
      url: "https://www.space.com/feeds/all",
      siteUrl: "https://www.space.com/",
      category: "Space",
      color: "sky",
      limit: 5
    },
    {
      id: "ieee-robotics",
      name: "IEEE Spectrum — Robotics",
      url: "https://spectrum.ieee.org/feeds/topic/robotics.rss",
      siteUrl: "https://spectrum.ieee.org/topic/robotics/",
      category: "Robotics",
      color: "indigo",
      limit: 5
    },
    {
      id: "robot-report",
      name: "The Robot Report",
      url: "https://www.therobotreport.com/feed/",
      siteUrl: "https://www.therobotreport.com/",
      category: "Robotics",
      color: "orange",
      limit: 5
    },
    {
      id: "smithsonian",
      name: "Smithsonian Magazine",
      url: "https://www.smithsonianmag.com/rss/latest_articles/",
      siteUrl: "https://www.smithsonianmag.com/",
      category: "Nature & Discovery",
      color: "emerald",
      limit: 5
    },
    {
      id: "quanta",
      name: "Quanta Magazine",
      url: "https://api.quantamagazine.org/feed/",
      siteUrl: "https://www.quantamagazine.org/",
      category: "Nature & Discovery",
      color: "rose",
      limit: 5
    }
  ]
};
