// Renders assets/cards/listening.svg (ListenBrainz) and assets/cards/wakatime.svg
// (WakaTime). Run by .github/workflows/profile-cards.yml once a week.
//
// Missing settings are not an error: the checked-in placeholder SVG is left alone,
// so the profile never shows a broken image.

import { readFile, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import path from "node:path"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
const CARDS = path.join(ROOT, "assets/cards")

const FONT = "ui-monospace, SFMono-Regular, Menlo, monospace"
const INK = "#CFC3F5"
const MUTED = "#6C6094"
const FAINT = "#4B4270"
const ACCENT = "#8E7FD8"
const BG = "#0D0A1C"
const EDGE = "#2C2452"
const BAR = "#1B1536"
const FILL = "#6F5BB5"

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")

// Rough display width: CJK and full-width forms take two cells in a mono face.
const wide = (ch) => {
  const c = ch.codePointAt(0)
  return (c >= 0x1100 && c <= 0x115f) ||
    (c >= 0x2e80 && c <= 0xa4cf) ||
    (c >= 0xac00 && c <= 0xd7a3) ||
    (c >= 0xf900 && c <= 0xfaff) ||
    (c >= 0xfe30 && c <= 0xfe6f) ||
    (c >= 0xff00 && c <= 0xff60) ||
    (c >= 0xffe0 && c <= 0xffe6)
    ? 2
    : 1
}

const clip = (s, cells) => {
  let out = ""
  let used = 0
  for (const ch of String(s)) {
    const w = wide(ch)
    if (used + w > cells) return out + "…"
    out += ch
    used += w
  }
  return out
}

const frame = (
  body,
  label,
) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 168" width="460" height="168" role="img" aria-label="${esc(label)}">
  <rect x="0.5" y="0.5" width="459" height="167" rx="10" fill="${BG}" stroke="${EDGE}"/>
${body}
</svg>
`

const head = (title) =>
  `  <text x="20" y="30" font-family="${FONT}" font-size="9" letter-spacing="3.2" fill="${ACCENT}">${esc(title)}</text>`

const foot = (note) =>
  `  <text x="20" y="150" font-family="${FONT}" font-size="8" letter-spacing="2.2" fill="${FAINT}">${esc(note)}</text>`

const when = () => new Date().toISOString().slice(0, 10).replace(/-/g, ".")

const num = (n) => Math.round(n).toLocaleString("en-US")

// ----------------------------------------------------------- ListenBrainz ---
// Public listening data needs no token. Prefer last week's most-played
// recordings; stats are computed in batches, so a fresh account gets 204 for a
// while — fall back to the most recent listens then.

const LB = "https://api.listenbrainz.org/1"

const lbGet = async (url) => {
  const res = await fetch(url, { headers: { "user-agent": "siriusuna-profile" } })
  if (res.status === 204) return null
  if (!res.ok) throw new Error(`listenbrainz responded ${res.status} for ${new URL(url).pathname}`)
  return res.json()
}

const listening = async (user) => {
  const u = encodeURIComponent(user)
  const stats = await lbGet(`${LB}/stats/user/${u}/recordings?range=week&count=3`)
  const top = stats?.payload?.recordings ?? []
  if (top.length) {
    return {
      mode: "week",
      tracks: top.map((r) => ({
        title: r.track_name,
        artist: r.artist_name,
        plays: r.listen_count,
      })),
    }
  }

  const recent = await lbGet(`${LB}/user/${u}/listens?count=25`)
  const seen = new Set()
  const tracks = []
  for (const l of recent?.payload?.listens ?? []) {
    const m = l?.track_metadata ?? {}
    const title = m.track_name ?? ""
    const artist = m.artist_name ?? ""
    const id = `${title}\u0000${artist}`
    if (!title || seen.has(id)) continue
    seen.add(id)
    tracks.push({ title, artist })
    if (tracks.length === 3) break
  }
  return { mode: "recent", tracks }
}

const listeningCard = ({ mode, tracks }) => {
  const rows = tracks.length
    ? tracks
        .map((t, i) => {
          const y = 66 + i * 28
          const plays = t.plays
            ? `\n  <text x="440" y="${y}" text-anchor="end" font-family="${FONT}" font-size="9" letter-spacing="1.2" fill="${FAINT}">×${num(t.plays)}</text>`
            : ""
          const artistX = t.plays ? 404 : 440
          return `  <text x="20" y="${y}" font-family="${FONT}" font-size="9" letter-spacing="1.4" fill="${FAINT}">${String(i + 1).padStart(2, "0")}</text>
  <text x="46" y="${y}" font-family="${FONT}" font-size="11.5" letter-spacing="0.4" fill="${INK}">${esc(clip(t.title, 40))}</text>
  <text x="${artistX}" y="${y}" text-anchor="end" font-family="${FONT}" font-size="9" letter-spacing="1.2" fill="${MUTED}">${esc(clip(t.artist, 20))}</text>${plays}`
        })
        .join("\n")
    : `  <text x="20" y="94" font-family="${FONT}" font-size="11" fill="${MUTED}">nothing listened to yet</text>`

  return frame(
    [
      head(mode === "week" ? "LAST WEEK · LISTENBRAINZ" : "RECENTLY · LISTENBRAINZ"),
      rows,
      foot(`SYNCED ${when()} · LISTENBRAINZ`),
    ].join("\n"),
    mode === "week"
      ? "Most played last week, from ListenBrainz"
      : "Recently played, from ListenBrainz",
  )
}

// --------------------------------------------------------------- WakaTime ---

// WakaTime sits behind a bot filter that rejects some GitHub Actions requests
// with 403 unless they look like a browser (the same workaround athul/waka-readme
// uses). 202 means the stats are still being computed. Both are retried.
const BROWSER_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0 Safari/537.36"

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const summaries = async (key) => {
  const url = "https://wakatime.com/api/v1/users/current/stats/last_7_days"
  const headers = {
    authorization: `Basic ${Buffer.from(key).toString("base64")}`,
    "user-agent": BROWSER_UA,
    accept: "application/json",
  }
  let last = ""
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(url, { headers })
    if (res.status === 200) {
      const data = (await res.json())?.data ?? {}
      const total = data.total_seconds ?? 0
      const top = (data.languages ?? [])
        .slice()
        .sort((a, b) => (b.total_seconds ?? 0) - (a.total_seconds ?? 0))
        .slice(0, 3)
        .map((l) => ({ name: l.name, share: (l.percent ?? 0) / 100 }))
      return { total, top }
    }
    const body = (await res.text()).replace(/\s+/g, " ").slice(0, 160)
    last = `${res.status} ${res.headers.get("content-type") ?? ""} ${body}`
    console.log(`wakatime attempt ${attempt}: ${last}`)
    if (![202, 403, 429, 500, 502, 503, 504].includes(res.status)) break
    await sleep(attempt * 5000)
  }
  throw new Error(`wakatime responded ${last}`)
}

const duration = (seconds) => {
  const h = Math.floor(seconds / 3600)
  const m = Math.round((seconds % 3600) / 60)
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`
}

const wakatimeCard = ({ total, top }) => {
  const rows = top.length
    ? top
        .map((l, i) => {
          const y = 96 + i * 20
          const w = Math.max(2, Math.round(l.share * 250))
          return `  <text x="20" y="${y}" font-family="${FONT}" font-size="9" letter-spacing="1.2" fill="${MUTED}">${esc(clip(l.name, 12))}</text>
  <rect x="150" y="${y - 7}" width="250" height="4" rx="2" fill="${BAR}"/>
  <rect x="150" y="${y - 7}" width="${w}" height="4" rx="2" fill="${FILL}"/>
  <text x="440" y="${y}" text-anchor="end" font-family="${FONT}" font-size="9" letter-spacing="1.2" fill="${FAINT}">${Math.round(l.share * 100)}%</text>`
        })
        .join("\n")
    : ""

  return frame(
    [
      head("THIS WEEK · WAKATIME"),
      `  <text x="440" y="30" text-anchor="end" font-family="${FONT}" font-size="9" letter-spacing="2.4" fill="${FAINT}">7d</text>`,
      `  <text x="20" y="66" font-family="${FONT}" font-size="22" letter-spacing="1" fill="${INK}">${esc(duration(total))}</text>`,
      `  <text x="150" y="64" font-family="${FONT}" font-size="9" letter-spacing="2.2" fill="${FAINT}">CODED</text>`,
      rows,
      foot(`SYNCED ${when()} · WAKATIME`),
    ].join("\n"),
    "Weekly WakaTime summary",
  )
}

// -------------------------------------------------------------------- main ---

const writeIfChanged = async (file, content) => {
  const target = path.join(CARDS, file)
  const before = await readFile(target, "utf8").catch(() => null)
  if (before === content) {
    console.log(`${file}: unchanged`)
    return
  }
  await writeFile(target, content)
  console.log(`${file}: updated`)
}

const main = async () => {
  const { LISTENBRAINZ_USER: lbUser, WAKATIME_API_KEY: wakatimeKey } = process.env

  if (lbUser) {
    try {
      await writeIfChanged("listening.svg", listeningCard(await listening(lbUser)))
    } catch (err) {
      console.error(`listening card skipped: ${err.message}`)
    }
  } else {
    console.log("listening card skipped: LISTENBRAINZ_USER not set")
  }

  if (wakatimeKey) {
    try {
      await writeIfChanged("wakatime.svg", wakatimeCard(await summaries(wakatimeKey)))
    } catch (err) {
      console.error(`wakatime card skipped: ${err.message}`)
    }
  } else {
    console.log("wakatime card skipped: WAKATIME_API_KEY not set")
  }
}

export { listening, summaries, listeningCard, wakatimeCard, writeIfChanged }

const invokedDirectly =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href

if (invokedDirectly) main()
