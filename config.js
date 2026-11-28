/**
 * Default configuration for Ishan's Daily Dashboard.
 * Edit this file directly in your GitHub repo to change your synced defaults,
 * or customize live in the browser via the "Customize" button (stored in localStorage).
 */
window.DAILY_DEFAULTS = {
  ownerName: "Ishan",
  nasaApiKey: "DEMO_KEY",

  quickLinks: [
    { label: "Hacker News", url: "https://news.ycombinator.com/" },
    { label: "NASA APOD", url: "https://apod.nasa.gov/apod/astropix.html" },
    { label: "Wikipedia", url: "https://en.wikipedia.org/wiki/Main_Page" }
  ],

  feeds: [
    {
      id: "nasa-iotd",
      name: "NASA Image of the Day",
      url: "https://www.nasa.gov/feeds/iotd-feed/",
      siteUrl: "https://www.nasa.gov/image-of-the-day/",
      category: "NASA & Space",
      color: "amber",
      visual: true,
      limit: 3
    },
    {
      id: "nasa-earth-obs",
      name: "NASA Earth Observatory",
      url: "https://earthobservatory.nasa.gov/feeds/image-of-the-day.rss",
      siteUrl: "https://earthobservatory.nasa.gov/topic/image-of-the-day",
      category: "NASA & Space",
      color: "sky",
      visual: true,
      limit: 3
    },
    {
      id: "bbc-science",
      name: "BBC Science & Environment",
      url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml",
      siteUrl: "https://www.bbc.com/news/science_and_environment",
      category: "Science & Discovery",
      color: "emerald",
      limit: 5
    },
    {
      id: "bbc-tech",
      name: "BBC Technology",
      url: "https://feeds.bbci.co.uk/news/technology/rss.xml",
      siteUrl: "https://www.bbc.com/news/technology",
      category: "Tech & Robotics",
      color: "rose",
      limit: 5
    },
    {
      id: "live-science",
      name: "Live Science",
      url: "https://www.livescience.com/feeds/all",
      siteUrl: "https://www.livescience.com/",
      category: "Science & Discovery",
      color: "amber",
      limit: 5
    },
    {
      id: "ieee-robotics",
      name: "IEEE Spectrum — Robotics",
      url: "https://spectrum.ieee.org/feeds/topic/robotics.rss",
      siteUrl: "https://spectrum.ieee.org/topic/robotics/",
      category: "Tech & Robotics",
      color: "indigo",
      limit: 5
    },
    {
      id: "robot-report",
      name: "The Robot Report",
      url: "https://www.therobotreport.com/feed/",
      siteUrl: "https://www.therobotreport.com/",
      category: "Tech & Robotics",
      color: "orange",
      limit: 5
    },
    {
      id: "smithsonian",
      name: "Smithsonian Magazine",
      url: "https://www.smithsonianmag.com/rss/latest_articles/",
      siteUrl: "https://www.smithsonianmag.com/",
      category: "Science & Discovery",
      color: "emerald",
      limit: 5
    },
    {
      id: "quanta",
      name: "Quanta Magazine",
      url: "https://api.quantamagazine.org/feed/",
      siteUrl: "https://www.quantamagazine.org/",
      category: "Science & Discovery",
      color: "sky",
      limit: 5
    }
  ]
};
