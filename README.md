# Ishan's Daily (`ishansd.github.io`)

A lightweight, zero-build personal startpage designed for daily visits — featuring **NASA Astronomy Picture of the Day (APOD)**, **Wikipedia Daily**, **Hacker News**, and a customizable **RSS/Atom feed reader**.

## Features
- **NASA APOD Hero**: Today's space photo/video with previous/next day browsing, expandable explanation, and HD lightbox.
- **Wikipedia Daily**: Featured Article, On This Day, and Trending tabs via the Wikimedia REST API.
- **Hacker News**: Live top front-page stories with points and comment links.
- **Customizable RSS Reader**: Pre-loaded with arXiv (AI/ML), Hugging Face Blog, Quanta Magazine, MIT Tech Review, Ars Technica, and NASA Breaking News. Add/remove any RSS or Atom feed directly in the browser.
- **Quick Search & Shortcuts**: Multi-engine search bar (Google, DuckDuckGo, arXiv, Scholar, GitHub, Wikipedia) and keyboard shortcuts (`/` search, `r` refresh, `t` theme).
- **Dark & Light Themes**: Editorial dark mode and warm-paper light mode.
- **Zero Build Step**: Pure HTML, CSS, and vanilla JavaScript — drop straight into GitHub Pages.

## Customizing Your Default Feeds
- **In the browser**: Click **Customize** in the top-right corner to add/remove feeds, edit quick links, or set your own free [NASA API key](https://api.nasa.gov/). Changes save to `localStorage` and can be exported/imported as JSON.
- **In GitHub (synced across all devices)**: Edit `config.js` directly in your repository.

## Deploying to `ishansd.github.io`
1. Replace the contents of your `ishansd/ishansd.github.io` repository with these files (`index.html`, `styles.css`, `config.js`, `app.js`, `.nojekyll`, `README.md`).
2. Push to the `main` (or `master`) branch — `.nojekyll` tells GitHub Pages to serve the static files directly without running Jekyll.
3. Visit `https://ishansd.github.io/`.
