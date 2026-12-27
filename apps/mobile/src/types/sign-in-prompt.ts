/** What a signed-out guest tapped that needs an account. */
export type SignInPromptReason =
  | "event"
  | "favorite"
  | "tickets"
  | "matches"
  | "inbox"
  | "profile";

export interface SignInPromptRequest {
  reason: SignInPromptReason;
  /** The event tapped: it opens once the guest is signed in. */
  eventId?: string;
}
