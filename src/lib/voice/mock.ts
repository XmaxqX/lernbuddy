import "server-only";

import { randomUUID } from "node:crypto";

import type { VoiceProvider } from "./provider";

/** A scripted call without any outside service, for development and tests. */
export const mockProvider: VoiceProvider = {
  id: "mock",
  reportsCalls: false,
  async connect(briefing) {
    return { conversationId: `mock_${randomUUID()}`, token: "mock", variables: { greeting: briefing.greeting } };
  },
  async getCall() {
    return null;
  },
  async deleteCall() {},
};
