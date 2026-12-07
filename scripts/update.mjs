import fs from "node:fs";

const cfg = JSON.parse(fs.readFileSync("config.json", "utf8"));
let prev = { creators: [], videos: [] };
try { prev = JSON.parse(fs.readFileSync("live.json", "utf8")); } catch {}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const kv = a => Object.fromEntries((a || []).map(x => [x.value, x.count]));

async function get(url) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { "user-agent": "blueyyvfx-updater" }, signal: AbortSignal.timeout(15000) });
      if (r.ok) return await r.json();
    } catch {}
    await sleep(1500 * (i + 1));
  }
  return null;
}

async function tiktok(user) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`https://www.tiktok.com/@${user}`, {
        headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36", "accept-language": "en-US,en;q=0.9" },
        signal: AbortSignal.timeout(15000)
      });
      const html = await r.text();
      const m = html.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/);
      if (m) {
        const ui = JSON.parse(m[1]).__DEFAULT_SCOPE__?.["webapp.user-detail"]?.userInfo;
        const st = ui?.stats || ui?.statsV2 || {};
        if (st.followerCount != null) return { followers: Number(st.followerCount), likes: Number(st.heartCount ?? 0) };
      }
    } catch {}
    await sleep(2000 * (i + 1));
  }
  console.log(`TikTok @${user}: no data, keeping previous`);
  return null;
}

const creators = [];
for (const c of cfg.creators) {
  const old = (prev.creators || []).find(o => o.id === c.id) || {};
  const j = await get(`https://mixerno.space/api/youtube-channel-counter/user/${c.id}`);
  const u = kv(j?.user), n = kv(j?.counts);
  const entry = { ...c, name: u.name || old.name || c.handle, pfp: u.pfp || old.pfp || "", subs: n.apisubscribers || n.subscribers || old.subs || null };
  if (c.tiktok) entry.tt = (await tiktok(c.tiktok)) || old.tt || null;
  creators.push(entry);
  await sleep(400);
}

const videos = [];
for (const v of cfg.videos) {
  const old = (prev.videos || []).find(o => o.id === v.id) || {};
  const [m, e] = await Promise.all([
    get(`https://mixerno.space/api/youtube-video-counter/user/${v.id}`),
    get(`https://noembed.com/embed?url=https://www.youtube.com/watch?v=${v.id}`)
  ]);
  const n = kv(m?.counts);
  videos.push({ ...v, title: e?.title || kv(m?.user).name || old.title || "", channel: e?.author_name || old.channel || "", channelUrl: e?.author_url || old.channelUrl || "", views: n.apiviews || n.views || old.views || null });
  await sleep(400);
}

const next = { updated: new Date().toISOString().replace(/\.\d+Z$/, "Z"), creators, videos };
const same = JSON.stringify({ ...next, updated: 0 }) === JSON.stringify({ ...prev, updated: 0 });
if (same) console.log("No changes");
else { fs.writeFileSync("live.json", JSON.stringify(next, null, 1) + "\n"); console.log("live.json updated"); }
