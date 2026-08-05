// src/modules/files/index.ts
import { Elysia, t } from "elysia";
import { fileStorageService, resolveStoragePath, UPLOAD_DIR } from "./service";
import fs from "fs";
import path from "path";

// Serves stored assets at /uploads/<storageKey>. Storage keys can contain
// spaces and non-ASCII characters, so the path has to be decoded before it is
// resolved against the uploads directory.
export const uploads = new Elysia({ prefix: "/uploads" }).get(
  "/*",
  async ({ params, set }) => {
    let storageKey: string;
    try {
      storageKey = decodeURIComponent(params["*"]);
    } catch {
      set.status = 400;
      return { error: "Malformed file path" };
    }

    const filePath = path.resolve(resolveStoragePath(storageKey));

    // Never serve anything outside the uploads directory
    if (!filePath.startsWith(UPLOAD_DIR + path.sep)) {
      set.status = 404;
      return { error: "File not found" };
    }

    const file = Bun.file(filePath);
    if (!(await file.exists())) {
      set.status = 404;
      return { error: "File not found" };
    }

    set.headers["Cache-Control"] = "public, max-age=86400";
    return file;
  }
);

export const files = new Elysia({ prefix: "/api/files" })
  // Upload a local file
  .post(
    "/upload",
    async ({ body, set }) => {
      try {
        const file = await fileStorageService.saveLocalFile(
          {
            filename: body.filename,
            buffer: Buffer.from(body.data, "base64"),
            mimeType: body.mimeType,
          },
          body.benchmarkItemId
        );

        return { success: true, file };
      } catch (error) {
        set.status = 500;
        return { success: false, error: "Failed to upload file" };
      }
    },
    {
      body: t.Object({
        filename: t.String(),
        data: t.String(), // Base64 encoded file content
        mimeType: t.String(),
        benchmarkItemId: t.Optional(t.Number()),
      }),
    }
  )
  // Register a remote URL without downloading
  // .post(
  //   "/register-url",
  //   async ({ body, set }) => {
  //     try {
  //       const file = await fileStorageService.registerRemoteFile(
  //         body.url,
  //         body.filename || "",
  //         body.benchmarkItemId
  //       );

  //       return { success: true, file };
  //     } catch (error) {
  //       set.status = 500;
  //       return { success: false, error: "Failed to register URL" };
  //     }
  //   },
  //   {
  //     body: t.Object({
  //       url: t.String(),
  //       filename: t.Optional(t.String()),
  //       benchmarkItemId: t.Optional(t.Number()),
  //     }),
  //   }
  // )
  // Download a remote file
  .post("/download/:id", async ({ params, set }) => {
    const id = parseInt(params.id);
    const file = await fileStorageService.downloadRemoteFile(id);

    if (!file) {
      set.status = 404;
      return { success: false, error: "File not found or download failed" };
    }

    return { success: true, file };
  })
  // Get file contents (if downloaded)
  .get("/:id", async ({ params, set }) => {
    const id = parseInt(params.id);
    const filePath = await fileStorageService.getFilePath(id);

    if (!filePath) {
      set.status = 404;
      return { error: "File not found or not downloaded" };
    }

    try {
      const file = await fileStorageService.getFile(id);
      const content = await fs.promises.readFile(filePath);

      set.headers["Content-Type"] =
        file?.mimeType || "application/octet-stream";
      set.headers["Content-Disposition"] =
        `inline; filename="${file?.filename}"`;

      return content;
    } catch (error) {
      set.status = 500;
      return { error: "Failed to retrieve file" };
    }
  })
  // Get just the URL (either remote or path to local file)
  .get("/url/:id", async ({ params, set }) => {
    const id = parseInt(params.id);
    const url = await fileStorageService.getFileUrl(id);

    if (!url) {
      set.status = 404;
      return { error: "File URL not found" };
    }

    return { url };
  })
  .delete("/:id", async ({ params, set }) => {
    const id = parseInt(params.id);
    const success = await fileStorageService.deleteFile(id);

    if (!success) {
      set.status = 404;
      return { error: "File not found" };
    }

    return { success: true };
  });

export type Files = typeof files;
