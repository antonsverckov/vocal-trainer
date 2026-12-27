// Cloudflare only. Two jobs: audio in pieces, and a spare road to the lyrics model.
// 1) static assets there ignore «Range» requests, but Safari (iPhone) refuses to play or seek
// audio without them. For /audio/* the asked piece is cut out of the file.
// 2) /hf/<file> passes through the one speech model the site uses, for when Hugging Face refuses the browser
//    (its cross-site header is sometimes wrong). Nothing else can be fetched through here.
const HF = "https://huggingface.co/onnx-community/whisper-small_timestamped/resolve/main/";
async function model(request, path) {
  const cors = { "Access-Control-Allow-Origin": "*" };
  if (request.method !== "GET" || !/^(onnx\/)?[\w.-]+\.(json|txt|onnx)$/.test(path)) return new Response("not found", { status: 404, headers: cors });
  const range = request.headers.get("Range");
  const res = await fetch(HF + path, { headers: range ? { Range: range } : {} });
  if (!res.ok) return new Response("model unavailable", { status: res.status === 404 ? 404 : 502, headers: cors });
  const h = new Headers({ ...cors, "Access-Control-Expose-Headers": "Content-Length, Content-Range, ETag", "Cache-Control": "public, max-age=86400" });
  for (const k of ["Content-Type", "Content-Range", "ETag"]) if (res.headers.get(k)) h.set(k, res.headers.get(k));
  if (!res.headers.get("Content-Encoding") && res.headers.get("Content-Length")) h.set("Content-Length", res.headers.get("Content-Length"));
  return new Response(res.body, { status: res.status, headers: h });
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/hf/")) return model(request, path.slice(4));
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
