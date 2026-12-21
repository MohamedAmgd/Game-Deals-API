<h1 align="center">
	<img alt="Logo" src=".github/logo.png" width="200px" />
</h1>

<h3 align="center">
  Game Deals API
</h3>

<p align="center">REST API</p>

<p align="center">
  <img alt="GitHub top language" src="https://img.shields.io/github/languages/top/MohamedAmgd/Game-Deals-API">

  <a href="https://www.linkedin.com/in/mohamedamgd/">
    <img alt="Made by" src="https://img.shields.io/badge/made_by-Mohamed_Amgd-green">
  </a>

  <img alt="Repository size" src="https://img.shields.io/github/repo-size/MohamedAmgd/Game-Deals-API">

  <a href="https://github.com/MohamedAmgd/Game-Deals-API/commits/main">
    <img alt="GitHub last commit" src="https://img.shields.io/github/last-commit/MohamedAmgd/Game-Deals-API">
  </a>

  <a href="https://github.com/MohamedAmgd/Game-Deals-API/issues">
    <img alt="Repository issues" src="https://img.shields.io/github/issues/MohamedAmgd/Game-Deals-API">
  </a>

  <img alt="GitHub" src="https://img.shields.io/github/license/MohamedAmgd/Game-Deals-API?cacheSeconds=0">
</p>

<p align="center">
  <a href="#-about-the-project">About the project</a>&nbsp;&nbsp;&nbsp;|&nbsp;&nbsp;&nbsp;
  <a href="#-technologies">Technologies</a>&nbsp;&nbsp;&nbsp;|&nbsp;&nbsp;&nbsp;
  <a href="#-getting-started">Getting started</a>&nbsp;&nbsp;&nbsp;|&nbsp;&nbsp;&nbsp;
  <a href="#-how-to-contribute">How to contribute</a>&nbsp;&nbsp;&nbsp;|&nbsp;&nbsp;&nbsp;
  <a href="#-license">License</a>
</p>

## 👨🏻‍💻 About the project

PC game discounts and limited-time giveaways for the
[Game Deals App](https://github.com/MohamedAmgd/Game-Deals). No API keys required.

## Finding deals

| Request | Result |
| --- | --- |
| `GET /` | Ranked PC deals, up to 48 per page |
| `GET /?free=true` | Limited-time free game offers |
| `GET /?title=witcher&page=2` | Search by title and select a page (starts at 1) |
| `GET /health` | Process liveness, independent of deal providers |

Combine `free` (`true`, `1`, `false`, `0`), `title` (up to 150 characters) and
`page`. Invalid parameters return 400. The response is an array; an empty
array means no matches in the available data.

```json
[
  {
    "name": "Example Game",
    "old_price": "$16.99",
    "new_price": "Free",
    "discount_percentage": "-100%",
    "expiry_date": "2026-12-22T16:00:00.000Z",
    "image_url": "https://example.com/game.jpg",
    "original_image_url": "https://example.com/game.jpg",
    "discount_url": "https://example.com/game",
    "is_historical_low": false
  }
]
```

### Sources and coverage

- [CheapShark](https://apidocs.cheapshark.com/) supplies the ranked general
  feed. If unavailable, the API requests discounted games from GOG. Page one
  also draws on Steam specials, Epic promotions and [GamerPower](https://www.gamerpower.com/).
  Rankings and page boundaries can change during outages.
- Free searches combine CheapShark's first 60 zero-price offers, GOG's first 48,
  Epic's active US promotions, dated PC game giveaways from GamerPower, and
  the independent [FreeSteamGames.now catalog](https://www.freesteamgames.now/feeds/).
  Recent catalog deadlines and DLC/trial classifications help filter older
  listings from aggregators. See [public feed terms](https://www.freesteamgames.now/terms/).
  Results are merged by title and store before filtering and pagination.
  GOG, Steam and Epic storefront endpoints may change without notice.
- The filter targets games you can keep. It checks available price, promotion
  and expiry data and skips recognizable DLC, demos, trials and subscriptions.
  Providers can lag or misclassify offers. Check the store before claiming.
  Regional availability varies; prices use US dollars for the default feeds.
- Store deadlines take priority. GamerPower dates without a timezone are
  interpreted as UTC; its `worth` is an estimate. Missing prices or deadlines
  are empty strings. `is_historical_low: false` means no confirmed historical low.
- Preserve CheapShark redirect URLs. Credit [GamerPower](https://www.gamerpower.com/)
  with a visible link when displaying its data. See [GamerPower's terms](https://www.gamerpower.com/api-read).
- New sources use direct image links. The original `/image` proxy remains
  restricted to `https://img.gg.deals`. Set `ENABLE_GG_DEALS=true` only where
  the GG.deals HTML listing is accessible to add it as a general feed backup.

### Outages and logging

Each upstream request has a four-second timeout. General searches try the
primary first, then backups concurrently. Free searches run concurrently.
Each process shares identical in-flight requests and caches up to 128 results
for two minutes (ten minutes for FreeSteamGames.now). On failure it can reuse data up to 15 minutes old, excluding
known expired offers and stale GG.deals HTML. Caches reset on restart.

Partial results return 200. `X-Deals-Unavailable` lists failed providers without
a snapshot; `X-Deals-Stale` lists providers using older snapshots. If all
applicable sources fail and no usable data remains, the API returns 503.

Look for `provider_failed` in JSON logs to see the provider, HTTP status when
available, reason, request duration, retry delay and fallback. A failing provider
normally gets a 30-second cooldown, extended by `Retry-After`. The next request
after cooldown can retry it. `provider_recovered` records recovery, `partial_deals`
marks limited results and `all_providers_failed` identifies complete failures.
Search titles and upstream response bodies are excluded from these logs.

## 🚀 Technologies

Technologies that I used to develop this REST API

- [Node JS v22](https://nodejs.org/)
- [TypeScript](https://www.typescriptlang.org/)
- [Express](https://expressjs.com/)
- [Nest JS](https://docs.nestjs.com/)
- [Axios](https://axios-http.com/)
- [Rx JS](https://rxjs.dev/)
- [Cheerio](https://cheerio.js.org/)

## 💻 Getting started

### Requirements

- Make sure nodejs is installed, you could check using this command

```bash
$ node --version
# v22.x
```

## Installation

#### Using npm

```bash
$ npm install
```

#### Using yarn

```bash
$ yarn install
```

## Running the app

#### Using npm

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

#### Using yarn

```bash
# development
$ yarn run start

# watch mode
$ yarn run start:dev

# production mode
$ yarn run start:prod
```

## Running with Docker

### Docker Compose

From the repository root, with Docker and Docker Compose installed:

```bash
docker compose up --build -d
curl http://localhost:3000/health
# {"status":"ok"}
```

The API is available at `http://localhost:3000`. View logs or stop it with:

```bash
docker compose logs -f api
docker compose down
```

Configuration is optional: copy `.env.example` to `.env` and adjust `PORT` and
`APP_URL`. `PORT` controls the host port; the container still listens on port 3000.
For the optional GG.deals fallback, `APP_URL` should be the public URL clients
can reach because it is used to generate image links. For example:

```bash
PORT=8080 APP_URL=http://localhost:8080 docker compose up --build -d
```

For a public deployment, set `APP_URL` to the API's HTTPS domain.

### Docker without Compose

```bash
docker build --pull -t game-deals-api .
docker run --rm --init --name game-deals-api \
  -p 3000:3000 \
  -e APP_URL=http://localhost:3000 \
  game-deals-api
```

The multi-stage image uses Node.js 22, runs as a non-root user, and includes only
production dependencies and compiled application files. It checks `/health`
automatically. Compose additionally uses a read-only filesystem and drops Linux
capabilities. Local `.env` files, Git metadata, and `node_modules` are excluded
from the build context; configuration is supplied at runtime.

### Publishing release images

The workflow in `.github/workflows/publish-image.yml` builds and pushes the
production image to GitHub Container Registry whenever a GitHub release is
**published**, including prereleases. It checks out the release tag and uses that
exact tag as the image version, preserving any `v` prefix. For example, release
`v1.2.3` publishes:

```text
ghcr.io/mohamedamgd/game-deals-api:v1.2.3
```

Commit the workflow and Docker files before creating the release, and make sure
the release tag includes the Dockerfile. Authentication uses the repository's
automatic `GITHUB_TOKEN` with `packages: write`; no additional registry secret is
required. The release tag must be a valid Docker tag (for example `v1.2.3` or
`v1.2.3-rc.1`, without `/` or `+`).

Only the versioned image tag is published; there is no automatic `latest` tag.
The workflow summary includes the published image name and digest.

## Deploying to Vercel

Vercel detects `src/main.ts` as the NestJS entry point and deploys the API as a
Node.js function. Import the repository into Vercel and deploy it with the
default build settings; no output directory or route rewrites are required.

The deployment uses Node.js 22. Use `GET /health` as a deployment health check.

`APP_URL` is optional on Vercel because generated image links use the automatic
`VERCEL_URL`. Set `APP_URL` in the Vercel project environment only when links
should always use a custom domain, for example `https://api.example.com`.

## 🤔 How to contribute

**Make a fork of this repository**

```bash
# Fork using GitHub official command line
# If you don't have the GitHub CLI, use the web site to do that.

$ gh repo fork MohamedAmgd/Game-Deals-API
```

**Follow the steps below**

```bash
# Clone your fork
$ git clone your-fork-url && cd Game-Deals-API

# Create a branch with your feature
$ git checkout -b my-feature

# Make the commit with your changes
$ git commit -m 'feat: My new feature'

# Send the code to your remote branch
$ git push origin my-feature
```

After your pull request is merged, you can delete your branch

## 📝 License

This project is licensed under the GPLv3 License - see the [LICENSE](LICENSE) file for details.

---

Made by Mohamed Amgd 👋 [See my linkedin](https://www.linkedin.com/in/mohamedamgd/)
