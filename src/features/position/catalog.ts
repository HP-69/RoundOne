export const FAMILIES = {
  backend: {
    label: "Backend",
    skills: ["API design", "Database indexing", "Caching", "Message queues", "Failure handling"],
  },
  frontend: {
    label: "Frontend",
    skills: ["Rendering", "State management", "Web performance", "Accessibility", "Browser security"],
  },
  fullstack: {
    label: "Full stack",
    skills: ["API design", "State management", "Database indexing", "Web performance", "Browser security"],
  },
  mobile: {
    label: "Mobile",
    skills: ["App lifecycle", "Offline and sync", "Mobile performance", "Navigation and state", "Release management"],
  },
  data: {
    label: "Data",
    skills: ["Data modelling", "SQL and query tuning", "Pipeline orchestration", "Data quality", "Batch and streaming"],
  },
  ml: {
    label: "Machine learning",
    skills: [
      "Model evaluation",
      "Feature engineering",
      "Training and overfitting",
      "Model serving",
      "Monitoring and drift",
    ],
  },
  devops: {
    label: "DevOps and SRE",
    skills: ["Delivery pipelines", "Containers", "Observability", "Infrastructure as code", "Incident response"],
  },
  security: {
    label: "Security",
    skills: [
      "Threat modelling",
      "Authentication and authorization",
      "Browser security",
      "Vulnerability management",
      "Incident response",
    ],
  },
  qa: {
    label: "Quality engineering",
    skills: ["Test strategy", "Test automation", "Flaky tests", "API testing", "Release management"],
  },
  other: {
    label: "Software",
    skills: ["API design", "Debugging", "Test strategy", "Code quality", "Failure handling"],
  },
} as const satisfies Record<string, { label: string; skills: readonly string[] }>;

export type Family = keyof typeof FAMILIES;

/** Suggested job titles. Any other title is accepted and analysed by the model. */
export const POSITIONS: Record<string, Family> = {
  "Backend Engineer": "backend",
  "Frontend Engineer": "frontend",
  "Full Stack Engineer": "fullstack",
  "iOS Engineer": "mobile",
  "Android Engineer": "mobile",
  "Data Engineer": "data",
  "Machine Learning Engineer": "ml",
  "DevOps Engineer": "devops",
  "Site Reliability Engineer": "devops",
  "Security Engineer": "security",
  "QA Engineer": "qa",
};

export const LEVELS = {
  junior: { label: "Junior", blurb: "0–2 years" },
  mid: { label: "Mid-level", blurb: "2–5 years" },
  senior: { label: "Senior", blurb: "5–8 years" },
  staff: { label: "Staff", blurb: "8+ years" },
} as const;
export type Level = keyof typeof LEVELS;

export const ROUNDS = {
  technical: { label: "Technical", blurb: "Skills the job asks for", skills: null },
  system_design: {
    label: "System design",
    blurb: "Architecture and scale",
    skills: ["Requirements and estimation", "Partitioning", "Consistency", "Real-time delivery", "Reliability"],
  },
  algorithms: {
    label: "Algorithms",
    blurb: "Problem solving, talked through",
    skills: ["Hash maps", "Two pointers and windows", "Trees and traversal", "Graphs", "Dynamic programming"],
  },
  behavioral: {
    label: "Behavioural",
    blurb: "How you work with others",
    skills: ["Ownership", "Disagreement", "Learning from failure", "Prioritisation", "Helping others grow"],
  },
} as const satisfies Record<string, { label: string; blurb: string; skills: readonly string[] | null }>;
export type Round = keyof typeof ROUNDS;

export const familyForTitle = (title: string): Family | null => {
  const wanted = title.trim().toLowerCase();
  const match = Object.entries(POSITIONS).find(([name]) => name.toLowerCase() === wanted);
  return match ? match[1] : null;
};

export const skillsFor = (family: Family, round: Round): readonly string[] =>
  ROUNDS[round].skills ?? FAMILIES[family].skills;
