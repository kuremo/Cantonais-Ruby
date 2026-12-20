// Lecteur YouTube intégré (API IFrame). Nécessite Internet.
let apiPromise = null;

export function parseVideoId(input) {
  if (!input) return null;
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (/youtu\.be$/.test(u.hostname)) return u.pathname.slice(1, 12) || null;
    if (u.searchParams.get("v")) return u.searchParams.get("v").slice(0, 11);
    const m = /\/(?:shorts|embed|live|v)\/([\w-]{11})/.exec(u.pathname);
    return m ? m[1] : null;
  } catch {
    const m = /(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/.exec(s);
    return m ? m[1] : null;
  }
}

function loadApi() {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    if (window.YT && window.YT.Player) return resolve(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev && prev(); resolve(window.YT); };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = () => { apiPromise = null; reject(new Error("YouTube inaccessible (connexion ?)")); };
    document.head.appendChild(s);
  });
  return apiPromise;
}

/**
 * Crée (ou recrée) le lecteur dans l'élément `hostId`.
 * onProgress(timeSeconds, title) est appelé régulièrement pendant la lecture et à la pause.
 */
export async function mountPlayer(hostId, videoId, startSeconds, onProgress) {
  const YT = await loadApi();
  const host = document.getElementById(hostId);
  host.innerHTML = '<div id="' + hostId + '-inner"></div>';
  let timer = null;
  const report = (p) => {
    try {
      const data = p.getVideoData ? p.getVideoData() : {};
      onProgress(Math.floor(p.getCurrentTime() || 0), data.title || "");
    } catch {}
  };
  const player = new YT.Player(hostId + "-inner", {
    videoId,
    width: "100%",
    height: "100%",
    playerVars: { start: Math.max(0, Math.floor(startSeconds || 0)), playsinline: 1, rel: 0, origin: location.origin },
    events: {
      onReady: (e) => report(e.target),
      onStateChange: (e) => {
        clearInterval(timer);
        if (e.data === YT.PlayerState.PLAYING) timer = setInterval(() => report(e.target), 3000);
        report(e.target);
      },
    },
  });
  return {
    player,
    destroy() {
      clearInterval(timer);
      try { report(player); } catch {}
      try { player.destroy(); } catch {}
    },
  };
}
