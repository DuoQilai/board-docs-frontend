import assert from "node:assert/strict";
import test from "node:test";
import { onRequest } from "../functions/course-assets/[file].js";

function serve(range, options = {}) {
  const headers = new Headers(options.headers);
  if (range) headers.set("Range", range);
  const request = new Request("https://example.org/course-assets/demo.mp4", { headers });
  const next = () => options.asset ?? new Response("0123456789", {
    headers: { "Content-Type": "video/mp4", "Content-Length": "10", ETag: '"demo"' },
  });
  return onRequest({ request, next });
}

test("serve the requested video bytes when Pages returns the whole file", async () => {
  for (const [range, expected, content] of [
    ["bytes=0-", "0-9", "0123456789"],
    ["bytes=3-5", "3-5", "345"],
    ["bytes=7-", "7-9", "789"],
    ["bytes=-2", "8-9", "89"],
    ["bytes=8-99", "8-9", "89"],
  ]) {
    const res = await serve(range);
    assert.equal(res.status, 206);
    assert.equal(res.headers.get("Accept-Ranges"), "bytes");
    assert.equal(res.headers.get("Content-Range"), `bytes ${expected}/10`);
    assert.equal(res.headers.get("Content-Length"), String(content.length));
    assert.equal(res.headers.get("Content-Type"), "video/mp4");
    assert.equal(await res.text(), content);
  }
});

test("reject unsatisfiable ranges with the original video size", async () => {
  for (const range of ["bytes=10-", "bytes=7-2", "bytes=-0"]) {
    const res = await serve(range);
    assert.equal(res.status, 416);
    assert.equal(res.headers.get("Content-Range"), "bytes */10");
    assert.equal(await res.text(), "");
  }
});

test("preserve full downloads, stale If-Range requests and non-video responses", async () => {
  for (const res of [await serve(), await serve("bytes=2-", { headers: { "If-Range": '"old"' } })]) {
    assert.equal(res.status, 200);
    assert.equal(await res.text(), "0123456789");
  }
  for (const asset of [new Response("page"), new Response(null, { status: 404 }),
    new Response("89", { status: 206, headers: { "Content-Type": "video/mp4", "Content-Range": "bytes 8-9/10" } })]) {
    assert.equal(await serve("bytes=8-", { asset }), asset);
  }
});

test("slice a video even when the static response omits Content-Length", async () => {
  const asset = new Response("0123456789", { headers: { "Content-Type": "video/mp4" } });
  const res = await serve("bytes=2-4", { asset });
  assert.equal(res.status, 206);
  assert.equal(res.headers.get("Content-Range"), "bytes 2-4/10");
  assert.equal(await res.text(), "234");
});
