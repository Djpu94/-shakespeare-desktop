import { z } from "zod";
import { ApplicationErrorSchema } from "./ipc.schema.js";

export const UPDATE_STATES = [
  "unsupported",
  "idle",
  "checking",
  "not-available",
  "available",
  "downloading",
  "downloaded",
  "error",
] as const;

export const UpdateStateSchema = z.enum(UPDATE_STATES);

export const UpdateStatusSchema = z
  .object({
    state: UpdateStateSchema,
    currentVersion: z.string().min(1).max(64),
    availableVersion: z.string().min(1).max(64).nullable(),
    downloadProgress: z.number().min(0).max(100).nullable(),
    error: ApplicationErrorSchema.nullable(),
  })
  .strict();

export type UpdateState = z.infer<typeof UpdateStateSchema>;
export type UpdateStatus = z.infer<typeof UpdateStatusSchema>;

/** Minimal shape of `UpdateInfo` from electron-updater, validated before use. */
export const UpdaterVersionInfoSchema = z
  .object({ version: z.string().min(1).max(64) })
  .passthrough();

export type UpdaterVersionInfo = z.infer<typeof UpdaterVersionInfoSchema>;
