# portfolio2

Naw Victoria Ye Than's portfolio. A client-only static site (Vite, no server code, no API keys).
Live URL: https://victoria-ye02.github.io/portfolio2/

## Run locally
```bash
npm install
npm run dev        # http://localhost:5173/portfolio2/
npm run build      # outputs dist/
npm run preview    # serve the built site
```

## Deploy (GitHub Pages)
`vite.config.js` sets `base: '/portfolio2/'`, so assets load correctly at `/portfolio2/`.
1. Push this folder to the `portfolio2` repo (`main` branch).
2. In the repo: Settings -> Pages -> Source: **GitHub Actions**.
3. `.github/workflows/deploy.yml` builds and publishes automatically on every push.

## Edit content
All text and links are in `index.html`. Images are in `public/images/`. Styles are in `src/style.css`.
