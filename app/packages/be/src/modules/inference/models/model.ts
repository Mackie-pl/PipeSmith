import { t } from "elysia";
import { ModelInputCreate } from "@prismabox/Model";

export namespace ModelModel {
  export const createBody = t.Composite([
    t.Omit(ModelInputCreate, ["providers"]),
    t.Object({
      providerId: t.Optional(t.Integer()),
    }),
  ]);

  // Define it as TypeScript type
  export type createBody = typeof createBody.static;
}
