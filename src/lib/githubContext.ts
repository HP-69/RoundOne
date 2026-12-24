import { z } from "zod";
import { ConfigError, env } from "@/server/config/env";
import { ApiError } from "@/server/http/apiError";
import { parseGithubUsername, type GithubBrief, type RepoBrief } from "./githubBrief";

const API = "https://api.github.com";
const TOP_REPOS = 5;
const EXCERPT_CHARS = 500;
const HIGHLIGHT_CHARS = 220;
const MAX_HIGHLIGHTS = 4;
const TIMEOUT_MS = 8_000;
const CACHE_MS = 10 * 60_000;
const CACHE_SIZE = 200;
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/** Only things worth an interview question: a named structure, protocol or architecture, not a library. */
const PATTERNS: [string, RegExp][] = [
  ["B+ tree", /\bb\+[ -]?trees?\b/i],
  ["B-tree", /\bb-trees?\b/i],
  ["LSM tree", /\blsm\b|log-structured merge/i],
  ["Write-ahead log", /\bwal\b|write-ahead log/i],
  ["MVCC", /\bmvcc\b|multi-?version concurrency/i],
  ["Buffer pool", /\bbuffer (?:pool|manager)\b/i],
  ["Raft", /\braft\b/i],
  ["Paxos", /\bpaxos\b/i],
  ["Consistent hashing", /\bconsistent hashing\b/i],
  ["Sharding", /\bshard(?:s|ed|ing)?\b/i],
  ["Replication", /\breplicat(?:ion|ed|es?)\b/i],
  ["Event sourcing", /\bevent[- ]sourc(?:ing|ed)\b/i],
  ["CQRS", /\bcqrs\b/i],
  ["Event-driven", /\bevent[- ]driven\b/i],
  ["Message queue", /\b(?:message|job|task) (?:queue|broker)s?\b/i],
  ["Microservices", /\bmicro-?services?\b/i],
  ["Hexagonal architecture", /\bhexagonal\b|ports and adapters/i],
  ["Clean architecture", /\bclean architecture\b/i],
  ["Serverless", /\bserverless\b/i],
  ["gRPC", /\bgrpc\b/i],
  ["GraphQL", /\bgraphql\b/i],
  ["WebSockets", /\bweb ?sockets?\b/i],
  ["WebRTC", /\bwebrtc\b/i],
  ["Caching", /\b(?:lru|lfu|cache|caching)\b/i],
  ["Rate limiting", /\brate[- ]limit(?:ing|er|s)?\b/i],
  ["Idempotency", /\bidempoten(?:t|cy)\b/i],
  ["Optimistic locking", /\boptimistic (?:lock(?:ing)?|concurrency)\b/i],
  ["Lock-free", /\block-free\b/i],
  ["Thread pool", /\b(?:thread|worker) pools?\b/i],
  ["Virtual DOM", /\bvirtual dom\b/i],
  ["Server components", /\bserver components?\b/i],
  ["RAG", /\brag\b|retrieval[- ]augmented/i],
  ["Vector search", /\b(?:vector (?:search|store|database)|embeddings?)\b/i],
  ["Transformer", /\btransformers?\b/i],
  ["Fine-tuning", /\bfine-?tun(?:e|ed|ing)\b/i],
  ["AI agents", /\b(?:langgraph|multi-agent|ai agents?)\b/i],
  ["CI/CD", /\bci\/cd\b/i],
  ["Kubernetes", /\bkubernetes\b|\bk8s\b/i],
  ["Infrastructure as code", /\bterraform\b|infrastructure as code/i],
  ["OAuth", /\boauth2?\b/i],
  ["Compiler", /\b(?:compiler|parser|lexer|bytecode|interpreter)\b/i],
];

export const findPatterns = (text: string): string[] =>
  PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);

/** README prose only: code, images, badges, tables and markup say nothing worth asking about. */
export function readmeProse(markdown: string): string {
  return (
    markdown
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/(```|~~~)[\s\S]*?(?:\1|$)/g, "\n")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, " ")
      .split("\n")
      .map((line) => (/^\s*(?:#{1,6}\s|\||[-=*_]{3,}\s*$)/.test(line) ? "" : line))
      // Each list item is its own paragraph. Any other single line break is only wrapping.
      .map((line) => line.replace(/^\s*(?:[-*+>]|\d+\.)\s+/, "\n").replace(/[*`]|__/g, ""))
      .join("\n")
      .split(/\n\s*\n/)
      .map((paragraph) => paragraph.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .join("\n")
      .trim()
  );
}

/** The sentences that name a technique or a figure, most specific first. */
export function findHighlights(prose: string): string[] {
  return prose
    .split(/\n|(?<=[.!?])\s+(?=[A-Z])/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 25 && sentence.length <= HIGHLIGHT_CHARS && !sentence.includes("://"))
    .map((sentence) => ({ sentence, weight: findPatterns(sentence).length * 2 + (/\d/.test(sentence) ? 1 : 0) }))
    .filter(({ weight }) => weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, MAX_HIGHLIGHTS)
    .map(({ sentence }) => sentence);
}

/* ---------- GitHub REST API ---------- */

const text = z
  .string()
  .nullish()
  .transform((value) => value?.trim() ?? "");
const userSchema = z.object({ login: z.string(), name: text, bio: text, html_url: z.string() });
const repoSchema = z.object({
  name: z.string(),
  html_url: z.string(),
  description: text,
  fork: z.boolean(),
  archived: z.boolean().default(false),
  size: z.number().default(0),
  stargazers_count: z.number().int(),
  pushed_at: text,
  language: text,
  topics: z.array(z.string()).default([]),
});
type Repo = z.infer<typeof repoSchema>;
const languagesSchema = z.record(z.string(), z.number());

/** Stars count for less the more there are, so that recent work is not buried under one old popular repository. */
export function rankRepos(repos: Repo[], username: string, now = Date.now()): Repo[] {
  const own = repos.filter((r) => r.size > 0 && r.name.toLowerCase() !== username.toLowerCase());
  const originals = own.filter((r) => !r.fork);
  const score = (r: Repo) => {
    const age = Math.max(0, now - (Date.parse(r.pushed_at) || 0)) / YEAR_MS;
    return Math.log2(1 + r.stargazers_count) + 3 / (1 + age) + (r.description ? 0.5 : 0) - (r.archived ? 1 : 0);
  };
  return (originals.length ? originals : own).sort((a, b) => score(b) - score(a)).slice(0, TOP_REPOS);
}

type Options = { fetch?: typeof fetch; token?: string; now?: number };

function createApi({ fetch: send = fetch, token }: Options) {
  return async function get(path: string, accept = "application/vnd.github+json"): Promise<Response | null> {
    let response: Response;
    try {
      response = await send(`${API}${path}`, {
        headers: {
          Accept: accept,
          "User-Agent": "mock-interviewer",
          "X-GitHub-Api-Version": "2022-11-28",
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ApiError(502, "GitHub isn't responding. Try again, or carry on without it.");
    }
    if (response.ok) return response;
    if (response.status === 404) return null;
    if (response.status === 401) throw new ConfigError("GitHub rejected GITHUB_TOKEN. Fix it or remove it from .env.");
    if (response.status === 403 || response.status === 429) {
      throw new ApiError(
        503,
        `GitHub's request limit is used up. Try again later, or carry on without it.${token ? "" : " Setting GITHUB_TOKEN in .env raises the limit."}`,
      );
    }
    throw new ApiError(502, "GitHub returned an error. Try again, or carry on without it.");
  };
}

async function parse<T>(response: Response, schema: z.ZodType<T>): Promise<T> {
  const result = schema.safeParse(await response.json().catch(() => null));
  if (!result.success) throw new ApiError(502, "GitHub sent a reply we couldn't read.");
  return result.data;
}

/** Reads a public profile and its best repositories. Facts are picked out by code, so nothing here is invented. */
export async function fetchGithubBrief(username: string, options: Options = {}): Promise<GithubBrief> {
  const get = createApi(options);
  const [userReply, reposReply] = await Promise.all([
    get(`/users/${username}`),
    get(`/users/${username}/repos?sort=pushed&per_page=100&type=owner`),
  ]);
  if (!userReply || !reposReply) throw new ApiError(404, `There is no GitHub user called ${username}.`);
  const user = await parse(userReply, userSchema);
  const top = rankRepos(await parse(reposReply, z.array(repoSchema)), user.login, options.now);

  const repos = await Promise.all(
    top.map(async (repo): Promise<RepoBrief> => {
      const path = `/repos/${user.login}/${encodeURIComponent(repo.name)}`;
      const [languagesReply, readmeReply] = await Promise.all([
        get(`${path}/languages`),
        get(`${path}/readme`, "application/vnd.github.raw+json"),
      ]);
      const bytes = languagesReply ? await parse(languagesReply, languagesSchema) : {};
      const languages = Object.keys(bytes).sort((a, b) => bytes[b] - bytes[a]);
      const prose = readmeProse(readmeReply ? await readmeReply.text() : "");
      const about = [repo.description, repo.topics.join(" "), prose].join("\n");
      return {
        name: repo.name,
        url: repo.html_url,
        description: repo.description.slice(0, HIGHLIGHT_CHARS),
        stars: repo.stargazers_count,
        updatedAt: repo.pushed_at,
        stack: [...new Set([...(languages.length ? languages : [repo.language]).slice(0, 4), ...repo.topics])]
          .filter(Boolean)
          .slice(0, 8),
        patterns: findPatterns(about).slice(0, 6),
        highlights: findHighlights(prose),
        readmeExcerpt: prose.slice(0, EXCERPT_CHARS),
      };
    }),
  );

  const uses = new Map<string, number>();
  for (const { language } of top) if (language) uses.set(language, (uses.get(language) ?? 0) + 1);
  return {
    username: user.login,
    name: user.name,
    bio: user.bio.slice(0, HIGHLIGHT_CHARS),
    profileUrl: user.html_url,
    languages: [...uses].sort((a, b) => b[1] - a[1]).map(([language]) => language),
    repos,
  };
}

const cache = new Map<string, { brief: GithubBrief; expires: number }>();

/** What someone typed as their profile, turned into a username. */
export function requireGithubUsername(profile: string): string {
  const username = parseGithubUsername(profile);
  if (!username) throw new ApiError(400, "Enter a GitHub username or a link such as github.com/username.");
  return username;
}

/** Cached, so that starting an interview uses what the candidate just previewed and spends no extra requests. */
export async function githubBriefFor(username: string): Promise<GithubBrief> {
  const key = username.toLowerCase();
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.brief;
  const brief = await fetchGithubBrief(username, { token: env().GITHUB_TOKEN });
  if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
  cache.set(key, { brief, expires: Date.now() + CACHE_MS });
  return brief;
}
