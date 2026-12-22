import { z } from "zod";
import { MAX_MESSAGE_LENGTH } from "./types";

export const sendMessageSchema = z.object({
  content: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
});
