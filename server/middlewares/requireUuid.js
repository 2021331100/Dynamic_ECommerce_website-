import ErrorHandler from "./errorMiddleware.js";
import { isUuid } from "../utils/validation.js";

export const requireUuid = (req, res, next, value) =>
  next(isUuid(value) ? undefined : new ErrorHandler("Invalid ID.", 400));
