import { LEVELS, ROUNDS } from "./catalog";
import type { Position } from "./schemas";

export const roleName = ({ title, company }: Pick<Position, "title" | "company">) =>
  company ? `${title} at ${company}` : title;

export const roundName = ({ level, round }: Pick<Position, "level" | "round">) =>
  `${LEVELS[level].label}, ${ROUNDS[round].label.toLowerCase()} round`;
