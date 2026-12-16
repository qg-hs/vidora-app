import type { CanvasToolCall, QuestionRequest, ToolCall } from "@vidora/tools-scaffold/runtime";
import type { ThinkingLevel } from "../../lib/modelReasoning";

export type AgentToolCall = ToolCall & { question?: QuestionRequest & { callId: string } };

export type AgentMention = {
  id: string;
  label: string;
  source:
    | { kind: "canvas"; canvasId: string; canvasName: string; nodeId: string; nodeName: string; outputId?: string; outputName?: string }
    | { kind: "asset"; path: string };
  dataType: string;
  value: unknown;
};

export type AgentStats = {
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number; total: number };
  tokensPerSecond?: number;
};

export type AgentContext = { tokens: number | null; contextWindow: number; percent: number | null };

export type AgentQueue = {
  runId: string;
  revision: number;
  steering: string[];
  followUp: string[];
};

export type AgentPendingQuestion = { sessionFile: string; callId: string };
export type CanvasClaimResult = { claimed: false } | { claimed: true; remainingMs: number };
export type CanvasReceiptStatus = "accepted" | "duplicate" | "expired" | "closed";
export type AgentWorkspaceChanges = { runId: string; revision: number; paths: string[]; full?: true };

export type AgentSessionStatus = {
  running: boolean;
  runId?: string;
  compacting: boolean;
  queue: AgentQueue;
  revision?: number;
  waitingForUser?: boolean;
  pendingQuestion?: AgentPendingQuestion;
  recentFailure?: { runId: string; message: string };
  workspaceChanges?: AgentWorkspaceChanges;
  workspaceFilesStale?: boolean;
  canvasCalls?: (Extract<AgentEvent, { type: "canvasCall" }> & { canvasId: string })[];
  waitingCanvasReceipt?: true;
};

export type AgentSubAgent = {
  file: string;
  runId?: string;
  parentFile: string;
  name: string;
  task: string;
  status: "running" | "completed" | "error" | "limited" | "cancelled" | "inputRequired";
  result?: string;
  providerId?: string;
  modelId?: string;
  thinkingLevel?: ThinkingLevel;
};

export type AgentPeerMessage = {
  id: string;
  fromFile: string;
  fromName: string;
  toFile: string;
  toName: string;
  content: string;
  startsTurn?: boolean;
};

export type AgentEvent =
  | { type: "text" | "thinking"; blockId: string; delta?: string; content?: string; done?: boolean }
  | { type: "retry"; blockPrefix: string; replyTo?: string }
  | { type: "compaction"; active: boolean }
  | { type: "tool"; blockId: string; tool: AgentToolCall }
  | { type: "workspaceFilesChanged"; paths: string[]; revision?: number; runId?: string }
  | ({ type: "canvasCall"; callId: string; canvasId?: string } & CanvasToolCall)
  | ({ type: "question"; callId: string; toolCallId: string } & QuestionRequest)
  | { type: "error"; message: string }
  | { type: "session"; file: string; runId: string }
  | { type: "userMessage"; id: string; content?: string; attachments?: { name: string; path: string; mimeType: string }[]; mentions?: AgentMention[] }
  | { type: "subAgent"; agent: AgentSubAgent }
  | { type: "subAgentEvent"; file: string; runId: string; event: AgentEvent }
  | { type: "report"; parentFile: string; file: string; name: string; content: string; id: string }
  | ({ type: "agentMessage" } & AgentPeerMessage)
  | { type: "accepted"; runId: string }
  | ({ type: "queue" } & AgentQueue)
  | { type: "stats"; stats: AgentStats; contextUsage?: AgentContext }
  | { type: "done" };
