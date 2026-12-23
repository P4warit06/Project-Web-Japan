/** The switch on the page of one memory. */
export type MemoryPermission = {
  /** The main switch in Settings. While it is off, the bot gets no memories at all. */
  on: boolean;
  allowed: boolean;
};

/** The chatbot part of Settings. */
export type ChatbotMemories = {
  on: boolean;
  allowed: { id: string; title: string; tripTitle: string; happenedAt: string }[]; // ISO datetime
};
