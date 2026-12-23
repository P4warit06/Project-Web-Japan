/** The code exists in readable form only here, on its way to the person who asked for it. */
export type NewInvite = { code: string; expiresAt: Date };

/** Someone has entered the code and waits for an answer. */
export type JoinRequest = { id: string; name: string };

export type BookPeople = {
  /** One or two names, the owner's first. */
  names: string[];
  joinRequest: JoinRequest | null;
  /** There is a code that nobody has used yet. */
  inviteWaiting: boolean;
  /** The last thing that happened: somebody left (and nobody has joined since). */
  partnerLeft: boolean;
  partnerLeftRecently: boolean;
};
