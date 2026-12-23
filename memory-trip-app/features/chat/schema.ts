import { z } from "zod";
import { MAX_MESSAGE_LENGTH } from "./types";

export const sendMessageSchema = z.object({
  content: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
  // The page the person is looking at says that messages go to an AI company. It may have been open since
  // before the real AI was switched on, and then it does not.
  realAi: z.boolean().default(false),
});
