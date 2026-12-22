interface CardStates {
  proposalStates?: Record<string, "pending" | "applying" | "applied" | "dismissed">
  proposalUndoable?: Record<string, boolean>
  proposalUndone?: Record<string, boolean>
}

/** A draft goes back to waiting on its day; any other card says it was undone. */
export function withCardUndone<M extends CardStates>(
  message: M,
  proposalId: string,
  outcome: "waiting" | "undone",
): M {
  if (outcome === "undone") {
    return { ...message, proposalUndone: { ...message.proposalUndone, [proposalId]: true } }
  }
  return {
    ...message,
    proposalStates: { ...message.proposalStates, [proposalId]: "pending" },
    proposalUndoable: { ...message.proposalUndoable, [proposalId]: false },
  }
}
