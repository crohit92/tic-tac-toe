// Fixture: relative imports and a declared third-party package are allowed (ENG-50).
import type { ZodType } from "zod";
import { helper } from "./helper";
import type { Helper } from "../src/helper";

export type Schema = ZodType;
export const ok: Helper = helper("value");
