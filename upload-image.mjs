import fs from "node:fs";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import dotenv from "dotenv";
import mime from "mime-types";

dotenv.config({ quiet: true });

const DEFAULT_BASE = "https://api.paperlesspaper.de/v1";

async function appendImage(form, field, filePath) {
  const type = mime.lookup(filePath) || "application/octet-stream";
  // Node 18 lacks openAsBlob, so it buffers the image in memory.
  const image = fs.openAsBlob
    ? await fs.openAsBlob(filePath, { type })
    : new Blob([await readFile(filePath)], { type });
  form.append(field, image, basename(filePath));
}

export async function uploadPaperImage(paperId, filePath, options = {}) {
  const apiKey = process.env.PAPERLESSPAPER_API_KEY;
  if (!apiKey) throw new Error("Missing env var: PAPERLESSPAPER_API_KEY");
  const base = (process.env.PAPERLESSPAPER_API_BASE || DEFAULT_BASE).replace(/\/+$/, "");

  const form = new FormData();
  await appendImage(form, "picture", filePath);
  if (options.pictureDevice !== undefined) {
    await appendImage(form, "pictureDevice", options.pictureDevice);
  }
  if (options.pictureEditable !== undefined) {
    form.append("pictureEditable", JSON.stringify(options.pictureEditable));
  }
  if (options.settings !== undefined) {
    if (!options.settings || typeof options.settings !== "object" || Array.isArray(options.settings)) {
      throw new TypeError("Expected a JSON object for settings");
    }
    form.append("settings", JSON.stringify(options.settings));
  }
  if (options.forceUpload) form.append("forceUpload", "true");
  if (options.snapshotCurrentFrame) form.append("snapshotCurrentFrame", "true");

  const res = await fetch(
    `${base}/papers/uploadSingleImage/${encodeURIComponent(paperId)}`,
    {
      method: "POST",
      headers: { "x-api-key": apiKey },
      body: form,
      redirect: "error",
    }
  );

  if (!res.ok) {
    throw new Error(`Upload failed (${res.status}): ${await res.text()}`);
  }
  return res.json();
}

const usage = `Usage: node upload-image.mjs <paperId> <imagePath> [options]
  --picture-device <path>    Device-ready image
  --picture-editable <path>  Editor state as a JSON file
  --settings <json>          Paper settings as a JSON object
  --force-upload             Send even if the image is unchanged
  --snapshot-current-frame   Only when the frame already shows this paper`;

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      "picture-device": { type: "string" },
      "picture-editable": { type: "string" },
      settings: { type: "string" },
      "force-upload": { type: "boolean" },
      "snapshot-current-frame": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) return console.log(usage);
  const [paperId, imagePath] = positionals;
  if (!paperId || !imagePath || positionals.length !== 2) {
    console.error(usage);
    process.exitCode = 2;
    return;
  }

  const editablePath = values["picture-editable"];
  const paper = await uploadPaperImage(paperId, imagePath, {
    pictureDevice: values["picture-device"],
    pictureEditable: editablePath === undefined
      ? undefined
      : JSON.parse(await readFile(editablePath, "utf8")),
    settings: values.settings === undefined ? undefined : JSON.parse(values.settings),
    forceUpload: values["force-upload"],
    snapshotCurrentFrame: values["snapshot-current-frame"],
  });
  console.log(JSON.stringify(paper, null, 2));
  if (paper?.imageUpdatedAt) console.log(`\nimageUpdatedAt: ${paper.imageUpdatedAt}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
