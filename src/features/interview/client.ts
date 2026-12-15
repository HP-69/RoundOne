import { requestJson } from "@/shared/lib/http";
import type { SessionView, StartRequest, TurnRequest } from "./schemas";

export const startInterview = (body: StartRequest) => requestJson<SessionView>("/api/interview/start", body);
export const sendTurn = (body: TurnRequest) => requestJson<SessionView>("/api/interview/turn", body);
export const fetchSession = (id: string) => requestJson<SessionView>(`/api/interview/${id}`);
