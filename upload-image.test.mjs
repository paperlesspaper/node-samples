import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import test from "node:test";
import { promisify } from "node:util";

const run = promisify(execFile);
const paperId = "682fd0d7d4a6325d9d45b870";
const paper = { id: paperId, imageUpdatedAt: "2026-01-15T00:00:00Z" };

test("the two-argument upload sends just the source image to the default API", async () => {
  process.env.PAPERLESSPAPER_API_KEY = "test-key";
  process.env.PAPERLESSPAPER_API_BASE = "";
  const { uploadPaperImage } = await import("./upload-image.mjs");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, { method, headers, body }) => {
    assert.equal(url, `https://api.paperlesspaper.de/v1/papers/uploadSingleImage/${paperId}`);
    assert.equal(method, "POST");
    assert.equal(headers["x-api-key"], "test-key");
    assert.deepEqual([...body.keys()], ["picture"]);
    const image = body.get("picture");
    assert.equal(image.type, "image/png");
    assert.equal(image.name, "cow.png");
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), await readFile("cow.png"));
    return new Response(JSON.stringify(paper));
  };
  try {
    assert.deepEqual(await uploadPaperImage(paperId, "cow.png"), paper);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("CLI sends optional multipart fields and reports API failures", async () => {
  const dir = await mkdtemp(join(tmpdir(), "paper-upload-"));
  const source = join(dir, "source.jpg");
  const editor = join(dir, "editor.json");
  let request;
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    request = { url: req.url, headers: req.headers, body: Buffer.concat(chunks) };
    if (req.url.endsWith("/denied")) {
      res.writeHead(403).end("Forbidden");
    } else {
      res.end(JSON.stringify(paper));
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const env = {
    PAPERLESSPAPER_API_KEY: "local-key",
    PAPERLESSPAPER_API_BASE: `http://127.0.0.1:${server.address().port}/v1/`,
  };
  const upload = (...args) => run(process.execPath, ["upload-image.mjs", ...args], { env });
  try {
    await writeFile(source, "source image");
    await writeFile(editor, '{ "objects": [] }');
    await assert.rejects(upload(paperId, source, "--settings", "[]"), /Expected a JSON object/);
    assert.equal(request, undefined);
    const { stdout } = await upload(
      paperId, source, "--picture-device", "cow.png",
      "--picture-editable", editor, "--settings", '{"orientation":"portrait"}',
      "--force-upload", "--snapshot-current-frame"
    );
    assert.ok(stdout.includes(`imageUpdatedAt: ${paper.imageUpdatedAt}`));
    assert.equal(request.url, `/v1/papers/uploadSingleImage/${paperId}`);
    assert.equal(request.headers["x-api-key"], "local-key");
    assert.match(request.headers["content-type"], /^multipart\/form-data; boundary=/);
    const body = request.body.toString("latin1");
    assert.ok(body.includes('name="picture"; filename="source.jpg"\r\nContent-Type: image/jpeg'));
    assert.ok(body.includes('name="pictureDevice"; filename="cow.png"\r\nContent-Type: image/png'));
    assert.ok(body.includes('name="settings"\r\n\r\n{"orientation":"portrait"}'));
    assert.ok(body.includes('name="pictureEditable"\r\n\r\n{"objects":[]}'));
    assert.ok(body.includes('name="forceUpload"\r\n\r\ntrue'));
    assert.ok(body.includes('name="snapshotCurrentFrame"\r\n\r\ntrue'));

    await assert.rejects(upload("denied", "cow.png"), /Upload failed \(403\): Forbidden/);
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("CLI rejects a missing API key before opening the image", async () => {
  await assert.rejects(
    run(process.execPath, ["upload-image.mjs", paperId, "missing.png"], {
      env: { PAPERLESSPAPER_API_KEY: "", PAPERLESSPAPER_API_BASE: "http://127.0.0.1:1" },
    }),
    /Missing env var: PAPERLESSPAPER_API_KEY/
  );
});
