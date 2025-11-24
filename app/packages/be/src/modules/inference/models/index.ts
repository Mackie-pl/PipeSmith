import Elysia from "elysia";
import { ModelsService } from "./service";

export const model = new Elysia({
  prefix: "/models",
}).get("/", async () => {
  return await ModelsService.getItems();
});
// .get("/item/:id", async ({ params }) => {
//   const response = await InferenceModelsService.getItem(parseInt(params.id));
//   return response;
// })
// .post(
//   "/",
//   async ({ body }) => {
//     const response = await InferenceModelsService.addItem(
//       body.name,
//       body.maxModelLen || null,
//       body.providerId
//     );
//     return response;
//   },
//   {
//     body: ModelModel.createBody,
//   }
// )
// .put(
//   "/item/:id",
//   async ({ body, params }) => {
//     const response = await InferenceModelsService.updateItem(
//       parseInt(params.id),
//       body
//     );
//     return response;
//   },
//   {
//     body: ModelInputUpdate,
//   }
// )
// .delete("/item/:id", async ({ params }) => {
//   const response = await InferenceModelsService.deleteItem(
//     parseInt(params.id)
//   );
//   return response;
// });
export type Model = typeof model;
