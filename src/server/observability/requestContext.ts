import { AsyncLocalStorage } from "node:async_hooks";

const storage = new AsyncLocalStorage<{ requestId: string }>();

/** Everything logged inside `run`, however deep, carries the same request id. */
export const withRequestId = <T>(requestId: string, run: () => Promise<T>): Promise<T> =>
  storage.run({ requestId }, run);

export const currentRequestId = () => storage.getStore()?.requestId;
