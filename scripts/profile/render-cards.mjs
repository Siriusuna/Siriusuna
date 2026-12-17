// Renders the profile README cards into assets/cards/ (each in dark & light
// variants, switched via <picture> + prefers-color-scheme in README.md):
//
//   listening-{dark,light}.svg   ListenBrainz weekly top tracks + 7d activity
//   wakatime-{dark,light}.svg    WakaTime weekly coding time + top languages
//   metrics-{dark,light}.svg     GitHub activity, languages & 52-week sky grid
//
// Run weekly by .github/workflows/profile-cards.yml. Missing tokens/settings
// are not an error: checked-in SVGs are left untouched so the profile never
// shows a broken image.

import { readFile, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import path from "node:path"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
const CARDS = path.join(ROOT, "assets/cards")

const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
// Font names use single quotes: these strings are interpolated into
// double-quoted font-family="..." attributes.
const SERIF = "Georgia, 'Times New Roman', 'Hiragino Mincho ProN', 'Yu Mincho', serif"
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Hiragino Sans', sans-serif"

// Palette matched directly to assets/profile/sky-*.svg and records/*.svg.
const THEMES = {
  dark: {
    bgTop: "#090714",
    bgBot: "#120D24",
    panel: "#0E0A1E",
    edge: "#2E2556",
    rule: "#231C42",
    tick: "#4C407C",
    ink: "#EAE4FF",
    sub: "#BDB1E8",
    muted: "#7E72AC",
    faint: "#51477A",
    accent: "#B8A6F5",
    accentSoft: "#7D6BC6",
    barBg: "#1A1434",
    barFillTop: "#C6B5FF",
    barFillMid: "#8D79D9",
    barFillLow: "#5E4EA2",
    starCore: "#FFFFFF",
    starGlow: "#CBD9FF",
    heat: ["#181230", "#3D3173", "#6451AD", "#9480DF", "#D7CCFF"],
    heatEdge: "#231B45",
  },
  light: {
    bgTop: "#FBF9FF",
    bgBot: "#F0EBFA",
    panel: "#F5F1FC",
    edge: "#D8CFF0",
    rule: "#E3DCF5",
    tick: "#B3A4DC",
    ink: "#221A3B",
    sub: "#473B6D",
    muted: "#7568A1",
    faint: "#9D91C4",
    accent: "#5D4B9E",
    accentSoft: "#8876C4",
    barBg: "#E6DFF6",
    barFillTop: "#5C499E",
    barFillMid: "#7F6CC0",
    barFillLow: "#A696DB",
    starCore: "#2B2148",
    starGlow: "#A38BEA",
    heat: ["#EAE4F7", "#CBBEEF", "#9E8BD9", "#6F59B6", "#3E2F76"],
    heatEdge: "#DFD7F2",
  },
}

// Four-point Sirius mark (24x24 viewBox, same curve as assets/profile/sirius-mark.svg).
const SIRIUS_PATH =
  "M12 0l1.75 8.3a3.6 3.6 0 0 0 1.95 1.95L24 12l-8.3 1.75a3.6 3.6 0 0 0-1.95 1.95L12 24l-1.75-8.3a3.6 3.6 0 0 0-1.95-1.95L0 12l8.3-1.75a3.6 3.6 0 0 0 1.95-1.95z"

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")

// Rough display width: CJK and full-width forms take ~1.85 cells.
const wide = (ch) => {
  const c = ch.codePointAt(0)
  return (c >= 0x1100 && c <= 0x115f) ||
    (c >= 0x2e80 && c <= 0xa4cf) ||
    (c >= 0xac00 && c <= 0xd7a3) ||
    (c >= 0xf900 && c <= 0xfaff) ||
    (c >= 0xfe30 && c <= 0xfe6f) ||
    (c >= 0xff00 && c <= 0xff60) ||
    (c >= 0xffe0 && c <= 0xffe6)
    ? 1.85
    : 1
}

const clip = (s, cells) => {
  let out = ""
  let used = 0
  for (const ch of String(s ?? "")) {
    const w = wide(ch)
    if (used + w > cells) return out.trimEnd() + "…"
    out += ch
    used += w
  }
  return out
}

const when = () => new Date().toISOString().slice(0, 10).replace(/-/g, ".")

const num = (n) => Math.round(n).toLocaleString("en-US")

// Deterministic PRNG for subtle background starfield dust (same card = same stars).
const mulberry32 = (seed) => {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Observatory log-sheet shell shared by all three cards.
const sheet = ({ w, h, id, theme, logNo, title, rightMeta, footLeft, footRight, seed, body }) => {
  const c = THEMES[theme]
  const rnd = mulberry32(seed)

  // Sparse, quiet star dust concentrated in the upper-right margin.
  const stars = []
  for (let i = 0; i < 24; i++) {
    const sx = (24 + rnd() * (w - 48)).toFixed(1)
    const sy = (14 + rnd() * (h - 28)).toFixed(1)
    const r = (0.45 + rnd() * 0.75).toFixed(2)
    const op = (theme === "dark" ? 0.1 + rnd() * 0.28 : 0.12 + rnd() * 0.22).toFixed(2)
    stars.push(`    <circle cx="${sx}" cy="${sy}" r="${r}" fill="${c.starCore}" opacity="${op}"/>`)
  }

  // Fine reticle ticks along the top edge (celestial chart scale).
  const ticks = []
  for (let x = 36; x <= w - 36; x += 28) {
    const major = (x - 36) % 112 === 0
    const len = major ? 5 : 2.5
    ticks.push(
      `    <line x1="${x}" y1="0.5" x2="${x}" y2="${0.5 + len}" stroke="${c.tick}" stroke-width="0.7" opacity="${major ? 0.55 : 0.3}"/>`,
    )
  }

  // Corner registration hairlines (observatory plate marks).
  const cm = 9
  const corners = [
    `M 10 ${10 + cm} V 10 H ${10 + cm}`,
    `M ${w - 10 - cm} 10 H ${w - 10} V ${10 + cm}`,
    `M 10 ${h - 10 - cm} V ${h - 10} H ${10 + cm}`,
    `M ${w - 10 - cm} ${h - 10} H ${w - 10} V ${h - 10 - cm}`,
  ].join(" ")

  const footY = h - 18

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(title)}">
  <defs>
    <linearGradient id="${id}-bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${c.bgTop}"/>
      <stop offset="1" stop-color="${c.bgBot}"/>
    </linearGradient>
    <radialGradient id="${id}-halo" cx="0.88" cy="0.14" r="0.55">
      <stop offset="0" stop-color="${c.starGlow}" stop-opacity="${theme === "dark" ? 0.12 : 0.16}"/>
      <stop offset="1" stop-color="${c.starGlow}" stop-opacity="0"/>
    </radialGradient>
  </defs>

  <rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="6" fill="url(#${id}-bg)" stroke="${c.edge}"/>
  <rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="6" fill="url(#${id}-halo)"/>

  <g>
${stars.join("\n")}
  </g>
  <g>
${ticks.join("\n")}
  </g>
  <path d="${corners}" fill="none" stroke="${c.tick}" stroke-width="0.8" opacity="0.55"/>

  <!-- Header band -->
  <g transform="translate(26, 22) scale(0.46)">
    <path d="${SIRIUS_PATH}" fill="${c.accent}"/>
  </g>
  <text x="44" y="31" font-family="${MONO}" font-size="9" letter-spacing="2.8" fill="${c.accent}">${esc(logNo)}</text>
  <text x="114" y="31" font-family="${MONO}" font-size="9" letter-spacing="2.4" fill="${c.muted}">${esc(title)}</text>
  <text x="${w - 26}" y="31" text-anchor="end" font-family="${MONO}" font-size="8.5" letter-spacing="2.0" fill="${c.faint}">${esc(rightMeta)}</text>
  <line x1="26" y1="43" x2="${w - 26}" y2="43" stroke="${c.rule}" stroke-width="0.8"/>

${body}

  <!-- Footer band -->
  <line x1="26" y1="${footY - 14}" x2="${w - 26}" y2="${footY - 14}" stroke="${c.rule}" stroke-width="0.8"/>
  <text x="26" y="${footY}" font-family="${MONO}" font-size="8" letter-spacing="2.0" fill="${c.faint}">${esc(footLeft)}</text>
  <text x="${w - 26}" y="${footY}" text-anchor="end" font-family="${MONO}" font-size="8" letter-spacing="2.0" fill="${c.faint}">${esc(footRight)}</text>
</svg>
`
}

// ----------------------------------------------------------- ListenBrainz ---
// Public listening data needs no token. Prefer last week's most-played
// recordings + daily activity; fall back to recent listens if stats are 204.

const LB = "https://api.listenbrainz.org/1"

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const lbGet = async (url) => {
  let last = ""
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url, {
      headers: { "user-agent": "siriusuna-profile", accept: "application/json" },
    })
    if (res.status === 204) return null
    const ct = res.headers.get("content-type") ?? ""
    if (res.ok && ct.includes("json")) return res.json()
    const body = (await res.text()).replace(/\s+/g, " ").slice(0, 120)
    last = `${res.status} ${ct} ${body}`
    if (![429, 500, 502, 503, 504].includes(res.status) && !ct.includes("html")) break
    await sleep(attempt * 3000)
  }
  throw new Error(`listenbrainz responded ${last} for ${new URL(url).pathname}`)
}

const fmtShortDate = (ts) => {
  if (!ts) return ""
  const d = new Date(ts * 1000)
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0")
  const dd = String(d.getUTCDate()).padStart(2, "0")
  return `${mm}.${dd}`
}

const listening = async (user) => {
  const u = encodeURIComponent(user)
  const [stats, act] = await Promise.all([
    lbGet(`${LB}/stats/user/${u}/recordings?range=week&count=3`),
    lbGet(`${LB}/stats/user/${u}/listening-activity?range=week`).catch(() => null),
  ])

  const activity = (act?.payload?.listening_activity ?? []).slice(-7).map((d) => ({
    label:
      String(d.time_range ?? "")
        .slice(0, 3)
        .toUpperCase() || "DAY",
    count: d.listen_count ?? 0,
  }))
  const totalListens = activity.reduce((s, d) => s + d.count, 0)

  const top = stats?.payload?.recordings ?? []
  if (top.length) {
    const from = stats?.payload?.from_ts
    const to = stats?.payload?.to_ts ? stats.payload.to_ts - 1 : null
    const rangeLabel = from && to ? `${fmtShortDate(from)}–${fmtShortDate(to)}` : "7D"
    return {
      mode: "week",
      rangeLabel,
      totalListens,
      uniqueTracks: stats?.payload?.total_recording_count ?? null,
      activity,
      tracks: top.map((r) => ({
        title: r.track_name,
        artist: r.artist_name,
        release: r.release_name ?? "",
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
    const release = m.release_name ?? ""
    const id = `${title}\u0000${artist}`
    if (!title || seen.has(id)) continue
    seen.add(id)
    tracks.push({ title, artist, release })
    if (tracks.length === 3) break
  }
  return {
    mode: "recent",
    rangeLabel: "RECENT",
    totalListens,
    uniqueTracks: null,
    activity,
    tracks,
  }
}

const listeningCard = (data, theme = "dark") => {
  const c = THEMES[theme]
  const W = 720
  const H = 204
  const { mode, rangeLabel, totalListens, uniqueTracks, activity = [], tracks = [] } = data

  // Left column: 7d acoustic pulse + total plays (x: 26..206)
  // Vertical divider at x = 224
  // Right column: Top 3 tracks with subtle magnitude bar (x: 246..694)
  const leftLines = []
  const bigCount = totalListens > 0 ? num(totalListens) : String(tracks.length)
  const bigUnit = totalListens > 0 ? "SCROBBLES" : "TRACKS"

  leftLines.push(
    `  <text x="26" y="72" font-family="${SERIF}" font-size="30" letter-spacing="0.5" fill="${c.ink}">${esc(bigCount)}</text>`,
    `  <text x="26" y="89" font-family="${MONO}" font-size="8" letter-spacing="2.4" fill="${c.muted}">${bigUnit}${uniqueTracks ? ` · ${num(uniqueTracks)} UNIQUE` : ""}</text>`,
  )

  // 7-day cadence bars (x: 26..202, baseline y = 148)
  const days =
    activity.length === 7
      ? activity
      : [
          { label: "M", count: 0 },
          { label: "T", count: 0 },
          { label: "W", count: 0 },
          { label: "T", count: 0 },
          { label: "F", count: 0 },
          { label: "S", count: 0 },
          { label: "S", count: 0 },
        ]
  const maxDay = Math.max(1, ...days.map((d) => d.count))
  const barBaseY = 144
  const barMaxH = 38
  const barW = 14
  const barStep = 26

  leftLines.push(
    `  <line x1="26" y1="${barBaseY}" x2="202" y2="${barBaseY}" stroke="${c.rule}" stroke-width="0.8"/>`,
  )
  days.forEach((d, idx) => {
    const bx = 28 + idx * barStep
    const bh = d.count > 0 ? Math.max(3, Math.round((d.count / maxDay) * barMaxH)) : 2
    const isPeak = d.count > 0 && d.count === maxDay
    const fill = d.count === 0 ? c.barBg : isPeak ? c.barFillTop : c.barFillMid
    leftLines.push(
      `  <rect x="${bx}" y="${barBaseY - bh}" width="${barW}" height="${bh}" rx="1.5" fill="${fill}" opacity="${d.count === 0 ? 0.6 : isPeak ? 0.95 : 0.72}"/>`,
      `  <text x="${bx + barW / 2}" y="${barBaseY + 12}" text-anchor="middle" font-family="${MONO}" font-size="7.5" letter-spacing="0.6" fill="${isPeak ? c.accent : c.faint}">${esc(d.label.slice(0, 1))}</text>`,
    )
  })

  // Divider between left summary and right track ledger
  const divider = `  <line x1="224" y1="54" x2="224" y2="162" stroke="${c.rule}" stroke-width="0.8"/>`

  // Right column: track ledger
  const maxPlays = Math.max(1, ...tracks.map((t) => t.plays ?? 0))
  const trackLines = []
  if (tracks.length) {
    tracks.forEach((t, i) => {
      const rowY = 74 + i * 36
      const barY = rowY + 11
      const isTop = i === 0
      const playsStr = t.plays ? `×${num(t.plays)}` : "—"
      const subText = t.release ? `${t.artist} · ${t.release}` : t.artist
      const fillW = t.plays ? Math.max(10, Math.round((t.plays / maxPlays) * 418)) : 0

      if (i > 0) {
        trackLines.push(
          `  <line x1="246" y1="${rowY - 19}" x2="694" y2="${rowY - 19}" stroke="${c.rule}" stroke-width="0.6" opacity="0.7"/>`,
        )
      }

      trackLines.push(
        `  <text x="246" y="${rowY}" font-family="${MONO}" font-size="9" letter-spacing="1.4" fill="${isTop ? c.accent : c.faint}">${String(i + 1).padStart(2, "0")}</text>`,
        `  <text x="276" y="${rowY}" font-family="${SANS}" font-size="12.5" font-weight="${isTop ? "600" : "500"}" fill="${c.ink}">${esc(clip(t.title, 26))}</text>`,
        `  <text x="646" y="${rowY}" text-anchor="end" font-family="${SANS}" font-size="9.5" fill="${c.muted}">${esc(clip(subText, 24))}</text>`,
        `  <text x="694" y="${rowY}" text-anchor="end" font-family="${MONO}" font-size="9.5" letter-spacing="0.8" fill="${isTop ? c.accent : c.muted}">${esc(playsStr)}</text>`,
      )

      if (t.plays) {
        trackLines.push(
          `  <rect x="276" y="${barY - 2}" width="418" height="2" rx="1" fill="${c.barBg}"/>`,
          `  <rect x="276" y="${barY - 2}" width="${fillW}" height="2" rx="1" fill="${isTop ? c.barFillTop : i === 1 ? c.barFillMid : c.barFillLow}"/>`,
        )
      }
    })
  } else {
    trackLines.push(
      `  <text x="246" y="108" font-family="${MONO}" font-size="11" fill="${c.muted}">no listening record in range</text>`,
    )
  }

  return sheet({
    w: W,
    h: H,
    id: `lb-${theme}`,
    theme,
    logNo: "LOG 01",
    title: mode === "week" ? "ACOUSTIC RECORD · LISTENBRAINZ" : "RECENT SIGNAL · LISTENBRAINZ",
    rightMeta: rangeLabel,
    footLeft: `OBSERVATORY LOG · LISTENBRAINZ`,
    footRight: `SYNCED ${when()}`,
    seed: 1013,
    body: [...leftLines, divider, ...trackLines].join("\n"),
  })
}

// --------------------------------------------------------------- WakaTime ---

const summaries = async (token) => {
  const url = "https://wakatime.com/api/v1/users/current/stats/last_7_days"
  const headers = {
    authorization: `Bearer ${token}`,
    "user-agent": "siriusuna-profile",
    accept: "application/json",
  }
  let last = ""
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(url, { headers })
    if (res.status === 200) {
      const data = (await res.json())?.data ?? {}
      const total = data.total_seconds ?? 0
      const dailyAvg = data.daily_average ?? Math.round(total / 7)
      const bestDay = data.best_day
        ? {
            date: data.best_day.date,
            text: data.best_day.text,
            seconds: data.best_day.total_seconds,
          }
        : null
      const top = (data.languages ?? [])
        .filter((l) => l.name !== "Other")
        .sort((a, b) => (b.total_seconds ?? 0) - (a.total_seconds ?? 0))
        .slice(0, 4)
        .map((l) => ({
          name: l.name,
          share: (l.percent ?? 0) / 100,
          seconds: l.total_seconds ?? 0,
        }))
      return { total, dailyAvg, bestDay, top }
    }
    const body = (await res.text()).replace(/\s+/g, " ").slice(0, 160)
    last = `${res.status} ${res.headers.get("content-type") ?? ""} ${body}`
    console.log(`wakatime attempt ${attempt}: ${last}`)
    if (![202, 429, 500, 502, 503, 504].includes(res.status)) break
    await sleep(attempt * 5000)
  }
  throw new Error(`wakatime responded ${last}`)
}

const duration = (seconds) => {
  const h = Math.floor(seconds / 3600)
  const m = Math.round((seconds % 3600) / 60)
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`
}

const wakatimeCard = (data, theme = "dark") => {
  const c = THEMES[theme]
  const W = 720
  const H = 204
  const { total = 0, dailyAvg = Math.round(total / 7), bestDay = null, top = [] } = data

  // Left column: headline duration + daily average + peak day (x: 26..228)
  const leftLines = [
    `  <text x="26" y="78" font-family="${SERIF}" font-size="31" letter-spacing="0.4" fill="${c.ink}">${esc(duration(total))}</text>`,
    `  <text x="26" y="96" font-family="${MONO}" font-size="8" letter-spacing="2.4" fill="${c.muted}">TOTAL CODED · 7 DAYS</text>`,
    `  <line x1="26" y1="112" x2="210" y2="112" stroke="${c.rule}" stroke-width="0.7"/>`,
    `  <text x="26" y="131" font-family="${MONO}" font-size="8" letter-spacing="2.0" fill="${c.faint}">DAILY AVG</text>`,
    `  <text x="210" y="131" text-anchor="end" font-family="${MONO}" font-size="10.5" fill="${c.sub}">${esc(duration(dailyAvg))}</text>`,
  ]

  if (bestDay?.seconds) {
    const bd = bestDay.date ? bestDay.date.slice(5).replace("-", ".") : ""
    leftLines.push(
      `  <text x="26" y="152" font-family="${MONO}" font-size="8" letter-spacing="2.0" fill="${c.faint}">PEAK${bd ? ` (${bd})` : ""}</text>`,
      `  <text x="210" y="152" text-anchor="end" font-family="${MONO}" font-size="10.5" fill="${c.accent}">${esc(duration(bestDay.seconds))}</text>`,
    )
  } else {
    leftLines.push(
      `  <text x="26" y="152" font-family="${MONO}" font-size="8" letter-spacing="2.0" fill="${c.faint}">TOP LANG</text>`,
      `  <text x="210" y="152" text-anchor="end" font-family="${MONO}" font-size="10.5" fill="${c.accent}">${esc(top[0]?.name ?? "—")}</text>`,
    )
  }

  const divider = `  <line x1="234" y1="54" x2="234" y2="162" stroke="${c.rule}" stroke-width="0.8"/>`

  // Right column: spectrum bar + language breakdown (x: 258..694)
  const rightLines = []
  const specX = 258
  const specW = 436
  const shades = [c.barFillTop, c.barFillMid, c.barFillLow, c.tick]

  // Composite spectrum ribbon along top of right column
  rightLines.push(
    `  <rect x="${specX}" y="60" width="${specW}" height="5" rx="2.5" fill="${c.barBg}"/>`,
  )
  let cursor = specX
  top.forEach((l, i) => {
    const segW = Math.max(4, Math.round(l.share * specW))
    const clamped = Math.min(segW, specX + specW - cursor)
    if (clamped > 0) {
      rightLines.push(
        `  <rect x="${cursor}" y="60" width="${clamped}" height="5" rx="${i === 0 ? 2.5 : 1}" fill="${shades[i % shades.length]}"/>`,
      )
      cursor += clamped + 2
    }
  })

  // Language rows with hairline ticks and percentages
  const shown = top.slice(0, 4)
  const rowStartY = shown.length <= 3 ? 96 : 88
  const rowStepY = shown.length <= 3 ? 28 : 23
  shown.forEach((l, i) => {
    const y = rowStartY + i * rowStepY
    const trackX = 368
    const trackW = 226
    const fillW = Math.max(3, Math.round(l.share * trackW))
    const pct = `${Math.round(l.share * 100)}%`
    const hrs = l.seconds ? duration(l.seconds) : ""

    rightLines.push(
      `  <circle cx="262" cy="${y - 3.5}" r="2.6" fill="${shades[i % shades.length]}"/>`,
      `  <text x="274" y="${y}" font-family="${MONO}" font-size="10" letter-spacing="0.6" fill="${i === 0 ? c.ink : c.sub}">${esc(clip(l.name, 11))}</text>`,
      `  <rect x="${trackX}" y="${y - 6}" width="${trackW}" height="4" rx="2" fill="${c.barBg}"/>`,
      `  <rect x="${trackX}" y="${y - 6}" width="${fillW}" height="4" rx="2" fill="${shades[i % shades.length]}"/>`,
      `  <text x="694" y="${y}" text-anchor="end" font-family="${MONO}" font-size="9.5" letter-spacing="0.6" fill="${i === 0 ? c.accent : c.muted}">${esc(pct)}</text>`,
    )
    if (hrs) {
      rightLines.push(
        `  <text x="656" y="${y}" text-anchor="end" font-family="${MONO}" font-size="8.5" fill="${c.faint}">${esc(hrs)}</text>`,
      )
    }
  })

  return sheet({
    w: W,
    h: H,
    id: `wt-${theme}`,
    theme,
    logNo: "LOG 02",
    title: "TELEMETRY · WAKATIME",
    rightMeta: "LAST 7D",
    footLeft: "OBSERVATORY LOG · WAKATIME",
    footRight: `SYNCED ${when()}`,
    seed: 2029,
    body: [...leftLines, divider, ...rightLines].join("\n"),
  })
}

// ----------------------------------------------------------- GitHub Status ---
// Queries GitHub GraphQL directly (replaces unmaintained lowlighter/metrics).
// Uses METRICS_TOKEN (PAT with `repo` scope) when present so private repos are
// counted too; degrades gracefully with GITHUB_TOKEN for public activity.

const GH_GRAPHQL = "https://api.github.com/graphql"

const ghQuery = async (token, query, variables = {}) => {
  const res = await fetch(GH_GRAPHQL, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "user-agent": "siriusuna-profile",
    },
    body: JSON.stringify({ query, variables }),
  })
  if (!res.ok) throw new Error(`github graphql responded ${res.status}`)
  const json = await res.json()
  if (json.errors?.length) {
    throw new Error(`github graphql error: ${json.errors[0].message}`)
  }
  return json.data
}

const githubStats = async (token, login) => {
  const since = new Date(Date.now() - 365 * 86400 * 1000).toISOString()

  const userRes = await ghQuery(
    token,
    `query($login: String!) {
      user(login: $login) {
        id
        name
        createdAt
        followers { totalCount }
        starredRepositories { totalCount }
        pullRequests { totalCount }
        issues { totalCount }
        repositories(first: 100, ownerAffiliations: OWNER) {
          totalCount
          nodes {
            name
            isFork
            isPrivate
            stargazerCount
            languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
              edges { size node { name color } }
            }
          }
        }
        contributionsCollection {
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                date
                contributionCount
                contributionLevel
              }
            }
          }
        }
      }
    }`,
    { login },
  )

  const u = userRes?.user
  if (!u) throw new Error(`github user ${login} not found`)

  // Pull commit timestamps authored by this user across owned non-fork repos
  // (captures private repo commits even when private contributions are hidden
  // on the public calendar, as long as token has `repo` scope).
  const repoCommits = new Map()
  let authoredCommitsYear = 0
  try {
    const commitRes = await ghQuery(
      token,
      `query($login: String!, $authorId: ID!, $since: GitTimestamp!) {
        user(login: $login) {
          repositories(first: 100, ownerAffiliations: OWNER, isFork: false) {
            nodes {
              defaultBranchRef {
                target {
                  ... on Commit {
                    history(first: 100, author: { id: $authorId }, since: $since) {
                      totalCount
                      nodes { committedDate }
                    }
                  }
                }
              }
            }
          }
        }
      }`,
      { login, authorId: u.id, since },
    )
    for (const r of commitRes?.user?.repositories?.nodes ?? []) {
      const h = r?.defaultBranchRef?.target?.history
      if (!h) continue
      authoredCommitsYear += h.totalCount ?? 0
      for (const node of h.nodes ?? []) {
        // Shift to Asia/Shanghai (+08:00) to match local calendar days.
        const dt = new Date(new Date(node.committedDate).getTime() + 8 * 3600 * 1000)
          .toISOString()
          .slice(0, 10)
        repoCommits.set(dt, (repoCommits.get(dt) ?? 0) + 1)
      }
    }
  } catch (err) {
    console.warn(`github repo commit merge skipped: ${err.message}`)
  }

  // Build 52/53-week calendar grid, merging public calendar + private commits.
  const weeks = (u.contributionsCollection?.contributionCalendar?.weeks ?? []).map((w) =>
    w.contributionDays.map((d) => {
      const merged = Math.max(d.contributionCount ?? 0, repoCommits.get(d.date) ?? 0)
      return { date: d.date, count: merged }
    }),
  )
  const allDays = weeks.flat()
  const totalYear = allDays.reduce((s, d) => s + d.count, 0)
  let activeDays = 0
  let bestStreak = 0
  let curStreak = 0
  let peakDay = 0
  for (const d of allDays) {
    if (d.count > 0) {
      activeDays++
      curStreak++
      if (curStreak > bestStreak) bestStreak = curStreak
      if (d.count > peakDay) peakDay = d.count
    } else {
      curStreak = 0
    }
  }

  // Aggregate language bytes across owned non-fork repos.
  const langBytes = new Map()
  let starsReceived = 0
  for (const r of u.repositories?.nodes ?? []) {
    starsReceived += r.stargazerCount ?? 0
    if (r.isFork) continue
    for (const e of r.languages?.edges ?? []) {
      const name = e?.node?.name
      if (!name) continue
      langBytes.set(name, (langBytes.get(name) ?? 0) + (e.size ?? 0))
    }
  }
  const totalBytes = [...langBytes.values()].reduce((a, b) => a + b, 0) || 1
  const languages = [...langBytes.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, size]) => ({ name, share: size / totalBytes }))

  return {
    login,
    sinceYear: u.createdAt ? u.createdAt.slice(0, 4) : "2024",
    repos: u.repositories?.totalCount ?? 0,
    commitsYear: Math.max(authoredCommitsYear, totalYear),
    prs: u.pullRequests?.totalCount ?? 0,
    issues: u.issues?.totalCount ?? 0,
    starred: u.starredRepositories?.totalCount ?? 0,
    followers: u.followers?.totalCount ?? 0,
    starsReceived,
    totalYear,
    activeDays,
    bestStreak,
    peakDay,
    languages,
    weeks,
  }
}

const heatLevel = (count, peak) => {
  if (count <= 0) return 0
  const ratio = count / Math.max(peak, 4)
  if (count === 1 || ratio <= 0.2) return 1
  if (ratio <= 0.45) return 2
  if (ratio <= 0.75) return 3
  return 4
}

const metricsCard = (data, theme = "dark") => {
  const c = THEMES[theme]
  const W = 720
  const H = 336
  const {
    sinceYear = "2024",
    repos = 0,
    prs = 0,
    issues = 0,
    starred = 0,
    totalYear = 0,
    activeDays = 0,
    bestStreak = 0,
    peakDay = 0,
    languages = [],
    weeks = [],
  } = data

  const parts = []

  // Top KPI strip: 4 observatory telemetry columns (y: 58..112)
  const kpis = [
    { label: "CONTRIBUTIONS · 1Y", val: num(totalYear), sub: `${activeDays} active days` },
    { label: "BEST STREAK", val: `${bestStreak}d`, sub: `peak ${peakDay} / day` },
    { label: "REPOSITORIES", val: num(repos), sub: `${num(starred)} starred` },
    { label: "COLLABORATION", val: `${prs} PR`, sub: `${issues} issues` },
  ]
  const colW = (W - 52) / 4
  kpis.forEach((k, i) => {
    const x = 26 + i * colW
    if (i > 0) {
      parts.push(
        `  <line x1="${x - 10}" y1="56" x2="${x - 10}" y2="112" stroke="${c.rule}" stroke-width="0.7"/>`,
      )
    }
    parts.push(
      `  <text x="${x}" y="66" font-family="${MONO}" font-size="7.5" letter-spacing="2.0" fill="${c.faint}">${esc(k.label)}</text>`,
      `  <text x="${x}" y="95" font-family="${SERIF}" font-size="25" fill="${i === 0 ? c.ink : c.sub}">${esc(k.val)}</text>`,
      `  <text x="${x}" y="111" font-family="${MONO}" font-size="8.5" letter-spacing="0.8" fill="${c.muted}">${esc(k.sub)}</text>`,
    )
  })

  // Middle section: 52-week contribution starfield grid (y: 126..234)
  parts.push(
    `  <line x1="26" y1="124" x2="${W - 26}" y2="124" stroke="${c.rule}" stroke-width="0.8"/>`,
    `  <text x="26" y="140" font-family="${MONO}" font-size="8" letter-spacing="2.2" fill="${c.muted}">ANNUAL ORBIT · 52 WEEKS</text>`,
  )

  // Legend on the right of the calendar header
  const legStart = W - 122
  parts.push(
    `  <text x="${legStart - 10}" y="140" text-anchor="end" font-family="${MONO}" font-size="7.5" letter-spacing="1.2" fill="${c.faint}">LESS</text>`,
  )
  c.heat.forEach((col, lvl) => {
    parts.push(
      `  <rect x="${legStart + lvl * 12}" y="133" width="8" height="8" rx="1.8" fill="${col}" stroke="${c.heatEdge}" stroke-width="0.5"/>`,
    )
  })
  parts.push(
    `  <text x="${W - 26}" y="140" text-anchor="end" font-family="${MONO}" font-size="7.5" letter-spacing="1.2" fill="${c.faint}">MORE</text>`,
  )

  // Render up to 53 weeks centered inside 26..694 (668px available -> step 12.6px)
  const displayWeeks = weeks.slice(-53)
  const step = 12.5
  const cell = 9.2
  const gridW = displayWeeks.length * step
  const gridX = Math.round((W - gridW) / 2)
  const gridY = 151

  const MONTHS = [
    "JAN",
    "FEB",
    "MAR",
    "APR",
    "MAY",
    "JUN",
    "JUL",
    "AUG",
    "SEP",
    "OCT",
    "NOV",
    "DEC",
  ]
  let lastMonth = -1

  displayWeeks.forEach((week, wi) => {
    const wx = gridX + wi * step
    const first = week[0]?.date
    if (first) {
      const m = Number(first.slice(5, 7)) - 1
      if (m !== lastMonth && wi < displayWeeks.length - 2) {
        lastMonth = m
        parts.push(
          `  <text x="${wx.toFixed(1)}" y="${gridY + 7 * step + 10}" font-family="${MONO}" font-size="7" letter-spacing="1.0" fill="${c.faint}">${MONTHS[m]}</text>`,
        )
      }
    }
    week.forEach((d, di) => {
      const lvl = heatLevel(d.count, peakDay)
      const cy = gridY + di * step
      parts.push(
        `  <rect x="${wx.toFixed(1)}" y="${cy.toFixed(1)}" width="${cell}" height="${cell}" rx="2" fill="${c.heat[lvl]}"${lvl === 0 ? ` stroke="${c.heatEdge}" stroke-width="0.4"` : ""}/>`,
      )
    })
  })

  // Bottom section: language spectrum across owned repositories (y: 258..296)
  parts.push(
    `  <line x1="26" y1="258" x2="${W - 26}" y2="258" stroke="${c.rule}" stroke-width="0.8"/>`,
    `  <text x="26" y="274" font-family="${MONO}" font-size="8" letter-spacing="2.2" fill="${c.muted}">LANGUAGE SPECTRUM</text>`,
  )

  const specX = 178
  const specW = W - 26 - specX
  const langShades =
    theme === "dark"
      ? ["#D6C8FF", "#A994EE", "#826EC9", "#6250A6", "#4A3C84", "#372C66"]
      : ["#3F307A", "#5C49A1", "#7965BE", "#9886D6", "#B6A7E6", "#CFC4F2"]

  parts.push(
    `  <rect x="${specX}" y="268" width="${specW}" height="5" rx="2.5" fill="${c.barBg}"/>`,
  )
  let lx = specX
  languages.forEach((l, i) => {
    const sw = Math.max(4, Math.round(l.share * specW))
    const clamped = Math.min(sw, specX + specW - lx)
    if (clamped > 0) {
      parts.push(
        `  <rect x="${lx}" y="268" width="${clamped}" height="5" rx="${i === 0 ? 2.5 : 1}" fill="${langShades[i % langShades.length]}"/>`,
      )
      lx += clamped + 2
    }
  })

  // Language labels row (5 items fit cleanly with breathing room)
  const shownLangs = languages.slice(0, 5)
  const itemStep = (W - 52) / Math.max(1, shownLangs.length)
  shownLangs.forEach((l, i) => {
    const ix = 26 + i * itemStep
    const pct = `${Math.round(l.share * 100)}%`
    parts.push(
      `  <circle cx="${(ix + 3).toFixed(1)}" cy="291.5" r="2.6" fill="${langShades[i % langShades.length]}"/>`,
      `  <text x="${(ix + 11).toFixed(1)}" y="295" font-family="${MONO}" font-size="9" fill="${i < 2 ? c.ink : c.sub}">${esc(clip(l.name, 11))}</text>`,
      `  <text x="${(ix + itemStep - 16).toFixed(1)}" y="295" text-anchor="end" font-family="${MONO}" font-size="8.5" fill="${c.faint}">${esc(pct)}</text>`,
    )
  })

  return sheet({
    w: W,
    h: H,
    id: `gh-${theme}`,
    theme,
    logNo: "LOG 03",
    title: "GITHUB OBSERVATORY · @SIRIUSUNA",
    rightMeta: `SINCE ${sinceYear}`,
    footLeft: "OBSERVATORY LOG · GITHUB GRAPHQL",
    footRight: `SYNCED ${when()}`,
    seed: 3041,
    body: parts.join("\n"),
  })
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

const writePair = async (stem, render, data) => {
  await writeIfChanged(`${stem}-dark.svg`, render(data, "dark"))
  await writeIfChanged(`${stem}-light.svg`, render(data, "light"))
}

const main = async () => {
  const {
    LISTENBRAINZ_USER: lbUser,
    WAKATIME_TOKEN: wakatimeToken,
    GITHUB_METRICS_TOKEN: ghToken,
    GITHUB_USER: ghUser = "Siriusuna",
  } = process.env

  if (lbUser) {
    try {
      await writePair("listening", listeningCard, await listening(lbUser))
    } catch (err) {
      console.error(`listening card skipped: ${err.message}`)
    }
  } else {
    console.log("listening card skipped: LISTENBRAINZ_USER not set")
  }

  if (wakatimeToken) {
    try {
      await writePair("wakatime", wakatimeCard, await summaries(wakatimeToken))
    } catch (err) {
      console.error(`wakatime card skipped: ${err.message}`)
    }
  } else {
    console.log("wakatime card skipped: WAKATIME_TOKEN not set")
  }

  if (ghToken) {
    try {
      await writePair("metrics", metricsCard, await githubStats(ghToken, ghUser))
    } catch (err) {
      console.error(`metrics card skipped: ${err.message}`)
    }
  } else {
    console.log("metrics card skipped: GITHUB_METRICS_TOKEN not set")
  }
}

export {
  listening,
  summaries,
  githubStats,
  listeningCard,
  wakatimeCard,
  metricsCard,
  writeIfChanged,
  writePair,
}

const invokedDirectly =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href

if (invokedDirectly) main()
