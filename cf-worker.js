// Cloudflare only: static assets there ignore «Range» requests, but Safari (iPhone) refuses to play or seek
// audio without them. This runs for /audio/* alone and cuts the asked piece out of the file.
export default {
  async fetch(request, env) {
    const range = request.headers.get("Range");
    const headers = new Headers(request.headers);
    headers.delete("Range"); headers.delete("If-Range");
    const res = await env.ASSETS.fetch(new Request(request.url, { method: request.method, headers }));
    if (res.status !== 200) return res;
    const h = new Headers(res.headers);
    h.set("Accept-Ranges", "bytes");
    const m = range && request.method === "GET" && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!m || (!m[1] && !m[2])) return new Response(res.body, { status: 200, headers: h });
    const buf = await res.arrayBuffer(), size = buf.byteLength;
    const start = m[1] ? +m[1] : Math.max(0, size - +m[2]);              // «-500» = the last 500 bytes
    const end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    h.set("Content-Range", `bytes ${start}-${end}/${size}`);
    h.set("Content-Length", String(end - start + 1));
    return new Response(new Uint8Array(buf, start, end - start + 1), { status: 206, headers: h });
  },
};
