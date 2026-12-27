import { expect, it } from "vitest";
import { handlersFolder } from "./handlers-folder.ts";

it.each([
  [undefined, "server"],
  [2, "server"],
  [3, "nitro3"],
])("picks the handlers for Nitro major %s", (_nitroMajor, folder) => {
  expect(handlersFolder({ options: { _nitroMajor } } as never)).toBe(folder);
});
