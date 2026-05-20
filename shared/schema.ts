import { z } from "zod";
import { createInsertSchema } from "drizzle-zod";
import { pgTable, text, boolean, timestamp, varchar, index, jsonb, integer } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// Session storage table for Replit Auth
export const sessions = pgTable(
  "sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: jsonb("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)],
);

// User schema for database with simple auth and credits
export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: varchar("username").unique().notNull(),
  password: varchar("password"), // nullable for special users like 'jmk'
  email: varchar("email"),
  openaiCredits: varchar("openai_credits").default("0").notNull(),
  anthropicCredits: varchar("anthropic_credits").default("0").notNull(),
  perplexityCredits: varchar("perplexity_credits").default("0").notNull(),
  deepseekCredits: varchar("deepseek_credits").default("0").notNull(),
  stripeCustomerId: varchar("stripe_customer_id"),
  createdAt: timestamp("created_at").defaultNow(),
});

export type UpsertUser = typeof users.$inferInsert;
export type User = typeof users.$inferSelect;

// Login/Register schemas
export const loginSchema = z.object({
  username: z.string().min(1, "Username is required"),
  password: z.string().optional(),
});
export type LoginRequest = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  username: z.string().min(3, "Username must be at least 3 characters"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  email: z.string().email().optional(),
});
export type RegisterRequest = z.infer<typeof registerSchema>;

// AI Model types
export const aiModelSchema = z.enum(["zhi1", "zhi2", "zhi3", "zhi4", "zhi5"]);
export type AIModel = z.infer<typeof aiModelSchema>;

// Style preset types
export const stylePresetSchema = z.object({
  id: z.string(),
  name: z.string(),
  author: z.string(),
  content: z.string(),
});
export type StylePreset = z.infer<typeof stylePresetSchema>;

// Fictionalize request
export const fictionalizeRequestSchema = z.object({
  inputText: z.string().min(1, "Input text is required"),
  instructions: z.string(),
  styleSample: z.string(),
  model: aiModelSchema,
});
export type FictionalizeRequest = z.infer<typeof fictionalizeRequestSchema>;

// Fictionalize response
export const fictionalizeResponseSchema = z.object({
  output: z.string(),
});
export type FictionalizeResponse = z.infer<typeof fictionalizeResponseSchema>;

// Rewrite output request
export const rewriteRequestSchema = z.object({
  currentOutput: z.string().min(1, "Current output is required"),
  instructions: z.string().min(1, "Rewrite instructions are required"),
  model: aiModelSchema,
});
export type RewriteRequest = z.infer<typeof rewriteRequestSchema>;

// Chat message
export const chatMessageSchema = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant"]),
  content: z.string(),
  timestamp: z.number(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

// Chat request
export const chatRequestSchema = z.object({
  message: z.string().min(1, "Message is required"),
  history: z.array(chatMessageSchema),
  model: aiModelSchema,
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;

// Chat response
export const chatResponseSchema = z.object({
  message: chatMessageSchema,
});
export type ChatResponse = z.infer<typeof chatResponseSchema>;

// File upload response
export const fileUploadResponseSchema = z.object({
  text: z.string(),
  filename: z.string(),
});
export type FileUploadResponse = z.infer<typeof fileUploadResponseSchema>;

// Default style samples
export const DEFAULT_STYLE_SAMPLES: StylePreset[] = [
  {
    id: "romantic-descriptive",
    name: "Romantic Descriptive",
    author: "Mary Shelley, Frankenstein, 1818",
    content: "It was on a dreary night of November that I beheld the accomplishment of my toils. With an anxiety that almost amounted to agony, I collected the instruments of life around me, that I might infuse a spark of being into the lifeless thing that lay at my feet. It was already one in the morning; the rain pattered dismally against the panes, and my candle was nearly burnt out, when, by the glimmer of the half-extinguished light, I saw the dull yellow eye of the creature open.",
  },
  {
    id: "american-realist",
    name: "American Realist",
    author: "Mark Twain, The Adventures of Huckleberry Finn, 1884",
    content: "You don't know about me without you have read a book by the name of The Adventures of Tom Sawyer; but that ain't no matter. That book was made by Mr. Mark Twain, and he told the truth, mainly. There was things which he stretched, but mainly he told the truth. That is nothing. I never seen anybody but lied one time or another, without it was Aunt Polly, or the widow, or maybe Mary.",
  },
  {
    id: "psychological-gothic",
    name: "Psychological Gothic",
    author: "Edgar Allan Poe, The Tell-Tale Heart, 1843",
    content: "True! — nervous — very, very dreadfully nervous I had been and am; but why will you say that I am mad? The disease had sharpened my senses — not destroyed — not dulled them. Above all was the sense of hearing acute. I heard all things in the heaven and in the earth. I heard many things in hell. How, then, am I mad? Listen! and observe how healthily — how calmly — I can tell you the whole story.",
  },
  {
    id: "victorian-social-satire",
    name: "Victorian Social Satire",
    author: "Charles Dickens, Bleak House, 1853",
    content: "London. Michaelmas term lately over, and the Lord Chancellor sitting in Lincoln's Inn Hall. Implacable November weather. As much mud in the streets as if the waters had but newly retired from the face of the earth, and it would not be wonderful to meet a Megalosaurus, forty feet long or so, waddling like an elephantine lizard up Holborn Hill.",
  },
  {
    id: "mystery-detective",
    name: "Mystery/Detective",
    author: "Arthur Conan Doyle, A Scandal in Bohemia, 1891",
    content: "To Sherlock Holmes she is always the woman. I have seldom heard him mention her under any other name. In his eyes she eclipses and predominates the whole of her sex. It was not that he felt any emotion akin to love for Irene Adler. All emotions, and that one particularly, were abhorrent to his cold, precise but admirably balanced mind.",
  },
  {
    id: "modernist-precision",
    name: "Modernist Precision",
    author: "Henry James, The Turn of the Screw, 1898",
    content: "The story had held us, round the fire, sufficiently breathless, but except the obvious remark that it was gruesome, as on Christmas Eve in an old house a strange tale should essentially be, I remember no comment uttered till somebody happened to say that it was the only case he had met in which such a visitation had fallen on a child.",
  },
  {
    id: "symbolic-allegory",
    name: "Symbolic Allegory",
    author: "Nathaniel Hawthorne, Young Goodman Brown, 1835",
    content: "He had taken a dreary road, darkened by all the gloomiest trees of the forest, which barely stood aside to let the narrow path creep through, and closed immediately behind. It was all as lonely as could be; and there is this peculiarity in such a solitude, that the traveller knows not who may be concealed by the innumerable trunks and the thick boughs overhead.",
  },
  {
    id: "adventure-narrative",
    name: "Adventure Narrative",
    author: "Robert Louis Stevenson, Treasure Island, 1883",
    content: "I remember him as if it were yesterday, as he came plodding to the inn door, his sea-chest following behind him in a hand-barrow — a tall, strong, heavy, nut-brown man, his tarry pigtail falling over the shoulder of his soiled blue coat, his hands ragged and scarred, with black, broken nails, and the sabre cut across one cheek, a dirty, livid white.",
  },
  {
    id: "domestic-realism",
    name: "Domestic Realism",
    author: "Jane Austen, Pride and Prejudice, 1813",
    content: "It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife. However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered as the rightful property of someone or other of their daughters.",
  },
  {
    id: "dark-allegorical-satire",
    name: "Dark Allegorical Satire",
    author: "Franz Kafka, The Metamorphosis, 1915",
    content: "When Gregor Samsa woke from troubled dreams, he found himself transformed in his bed into a gigantic insect. He lay on his armour-like back, and if he lifted his head a little he could see his brown belly, slightly domed and divided by arching ridges into stiff sections. The bedding was hardly able to cover it and seemed ready to slide off any moment.",
  },
  {
    id: "moral-fable",
    name: "Moral Fable",
    author: "Aesop, The Fox and the Grapes, 6th century B.C.E.",
    content: "A hungry fox saw some fine bunches of grapes hanging from a vine that was trained along a high trellis, and did his best to reach them by jumping as high as he could into the air. But it was all in vain, for they were just out of reach; so at last he had to give up, and walked away with an air of dignity and unconcern, remarking, \"I thought those grapes were ripe, but I see now they are quite sour.\"",
  },
  {
    id: "urban-irony",
    name: "Urban Irony",
    author: "O. Henry, The Gift of the Magi, 1905",
    content: "There was nothing to do but flop down on the shabby little couch and howl. So Della did it. Which instigates the moral reflection that life is made up of sobs, sniffles, and smiles, with sniffles predominating. While the mistress of the home is gradually subsiding from the first stage to the second, take a look at the home. A furnished flat at $8 per week. It did not exactly beggar description, but it certainly had that word on the lookout for the mendicancy squad.",
  },
  {
    id: "scientific-romance",
    name: "Scientific Romance",
    author: "H. G. Wells, The Time Machine, 1895",
    content: "I told some of you last Thursday of the principles of the Time Machine, and showed you the actual thing itself, incomplete in the workshop. There it is now, a little travel-worn, truly; and one of the ivory bars is cracked, and a brass rail bent, but the rest of it's sound enough. I came back last night, and am bringing the machine to a full stop here. I assure you it's all right—perfectly all right.",
  },
  {
    id: "moral-realism",
    name: "Moral Realism",
    author: "Leo Tolstoy, How Much Land Does a Man Need?, 1886",
    content: "\"Land is the one thing we need,\" said Pahom. \"If I had plenty of land, I shouldn't fear the Devil himself.\" The Devil, who happened to be sitting behind the stove, heard all this and was delighted. \"All right,\" he thought, \"we shall have a tussle. I'll give him land enough; and by means of that land I will get him into my power.\"",
  },
  {
    id: "wilderness-epic",
    name: "Wilderness Epic",
    author: "Jack London, The Call of the Wild, 1903",
    content: "Buck did not read the newspapers, or he would have known that trouble was brewing, not alone for himself, but for every tide-water dog, strong of muscle and with warm, long hair, from Puget Sound to San Diego. Because men, groping in the Arctic darkness, had found a yellow metal, and because steamship and transportation companies were booming the find, thousands of men were rushing into the Northland.",
  },
];

export const DEFAULT_INSTRUCTIONS = "Convert into concise and impactful short story in the style of Aesop or O'Henry or Rod Serling.";

export const DEFAULT_STYLE_SAMPLE = DEFAULT_STYLE_SAMPLES[10].content; // Moral Fable (Aesop) as default

// Credit pricing for Stripe purchases (amount in dollars → words)
export const CREDIT_PRICING = {
  openai: {
    5: 4275000,
    10: 8977500,
    25: 23512500,
    50: 51300000,
    100: 115425000,
  },
  anthropic: {
    5: 106840,
    10: 224360,
    25: 587625,
    50: 1282100,
    100: 2883400,
  },
  perplexity: {
    5: 702000,
    10: 1474200,
    25: 3861000,
    50: 8424000,
    100: 18954000,
  },
  deepseek: {
    5: 6410255,
    10: 13461530,
    25: 35256400,
    50: 76923050,
    100: 173176900,
  },
} as const;

// Purchase request schema
export const purchaseCreditsSchema = z.object({
  model: z.enum(["openai", "anthropic", "perplexity", "deepseek"]),
  amount: z.enum(["5", "10", "25", "50", "100"]),
});
export type PurchaseCreditsRequest = z.infer<typeof purchaseCreditsSchema>;

// ============================================================================
// BOOK GENERATION (NeuroText-inspired coherent long-form generation)
// ============================================================================

// Story Bible - rolling state tracked across chapters/sections for coherence
export interface StoryBible {
  title: string;
  genre: string;
  premise: string;
  themes: string[];
  characters: { name: string; role: string; description: string; arc?: string }[];
  setting: { time: string; place: string; world: string };
  plot_events: string[];      // chronological list of important events that have occurred
  world_facts: string[];      // canonical world-building facts to maintain
  foreshadowing: string[];    // setups that need eventual payoff
  motifs: string[];           // recurring images/symbols
}

// Book Outline - generated up-front (Tier 1), guides all section writing
export interface BookOutline {
  title: string;
  genre: string;
  synopsis: string;
  themes: string[];
  characters: { name: string; role: string; description: string; arc: string }[];
  setting: { time: string; place: string; world: string };
  chapters: {
    number: number;
    title: string;
    summary: string;
    target_words: number;
    sections: { summary: string; target_words: number }[];
  }[];
}

export const bookProjects = pgTable("book_projects", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  title: text("title").notNull().default("Untitled"),
  premise: text("premise").notNull(),
  instructions: text("instructions").notNull().default(""),
  styleSample: text("style_sample").notNull().default(""),
  model: varchar("model").notNull().default("zhi2"),
  targetWords: integer("target_words").notNull().default(50000),
  status: varchar("status").notNull().default("pending"), // pending|outlining|writing|complete|error|cancelled
  outline: jsonb("outline").$type<BookOutline | null>(),
  bible: jsonb("bible").$type<StoryBible | null>(),
  fullText: text("full_text").notNull().default(""),
  totalWords: integer("total_words").notNull().default(0),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const bookSections = pgTable("book_sections", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  projectId: varchar("project_id").notNull(),
  chapterIndex: integer("chapter_index").notNull(),
  sectionIndex: integer("section_index").notNull(),
  plannedSummary: text("planned_summary").notNull(),
  generatedText: text("generated_text").notNull().default(""),
  wordCount: integer("word_count").notNull().default(0),
  status: varchar("status").notNull().default("pending"), // pending|writing|complete|error
  createdAt: timestamp("created_at").defaultNow(),
});

export type BookProject = typeof bookProjects.$inferSelect;
export type InsertBookProject = typeof bookProjects.$inferInsert;
export type BookSection = typeof bookSections.$inferSelect;
export type InsertBookSection = typeof bookSections.$inferInsert;

export const startBookSchema = z.object({
  premise: z.string().min(20, "Premise must be at least 20 characters"),
  instructions: z.string().default(""),
  styleSample: z.string().default(""),
  model: aiModelSchema.default("zhi2"),
  targetWords: z.number().int().min(2000).max(200000).default(50000),
});
export type StartBookRequest = z.infer<typeof startBookSchema>;

// ============================================================================
// PROJECTS + TRACTATUS TREE LONG-TERM MEMORY (ported from LLM Plus)
// ============================================================================

// Tractatus tree: { "1.0": "ASSERTS: ...", "1.1": "DECISION: ...", ... }
export type TractatusTree = Record<string, string>;

export interface MemoryTier {
  tier: number;
  label: string;
  nodes: number;
  tree: TractatusTree;
}

export interface TranscriptEntry {
  role: "user" | "assistant";
  content: string;
  ts: number;
}

// chat_projects holds the per-project tractatus tree.
// Tier 1 is the live project; tier > 1 are auto-generated summary rows
// linked back via parent_project_id, hidden from the main project list.
export const chatProjects = pgTable("chat_projects", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  tractatusTree: jsonb("tractatus_tree")
    .$type<TractatusTree>()
    .notNull()
    .default(sql`'{}'::jsonb`),
  tractatusTier: integer("tractatus_tier").notNull().default(1),
  parentProjectId: varchar("parent_project_id"),
  lastTreeUpdate: timestamp("last_tree_update").defaultNow(),
  compressionCount: integer("compression_count").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
});

export const chatSessions = pgTable("chat_sessions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  projectId: varchar("project_id").notNull(),
  title: text("title").notNull().default("Untitled chat"),
  transcript: jsonb("transcript")
    .$type<TranscriptEntry[]>()
    .notNull()
    .default(sql`'[]'::jsonb`),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const tractatusArchives = pgTable("tractatus_archives", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  projectId: varchar("project_id").notNull(),
  tier: integer("tier").notNull(),
  tree: jsonb("tree").$type<TractatusTree>().notNull(),
  nodeCount: integer("node_count").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export type ChatProject = typeof chatProjects.$inferSelect;
export type InsertChatProject = typeof chatProjects.$inferInsert;
export type ChatSession = typeof chatSessions.$inferSelect;
export type InsertChatSession = typeof chatSessions.$inferInsert;
export type TractatusArchive = typeof tractatusArchives.$inferSelect;
export type InsertTractatusArchive = typeof tractatusArchives.$inferInsert;

export const createProjectSchema = z.object({
  name: z.string().min(1, "Project name is required").max(200),
  description: z.string().default(""),
});
export type CreateProjectRequest = z.infer<typeof createProjectSchema>;

// ============================================================================
// CROSS-CHUNK COHERENCE (CC) — long-document 3-pass pipeline
// ============================================================================

export interface CoherenceSkeleton {
  thesis: string;
  outline: string[];
  keyTerms: Record<string, string>;
  commitments: string[];
  entities: string[];
}

export interface CoherenceChunkDelta {
  newClaims: string[];
  termsUsed: string[];
  conflicts: string[];
}

export const coherenceJobs = pgTable("coherence_jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  mode: varchar("mode").notNull(), // 'fictionalize' | 'defictionalize'
  model: varchar("model").notNull(),
  originalText: text("original_text").notNull(),
  customInstructions: text("custom_instructions").notNull().default(""),
  styleSample: text("style_sample").notNull().default(""),
  totalInputWords: integer("total_input_words").notNull(),
  targetMinWords: integer("target_min_words").notNull(),
  targetMaxWords: integer("target_max_words").notNull(),
  targetMidWords: integer("target_mid_words").notNull(),
  lengthRatioPct: integer("length_ratio_pct").notNull(), // ratio * 100
  lengthMode: varchar("length_mode").notNull(),
  numChunks: integer("num_chunks").notNull(),
  chunkTargetWords: integer("chunk_target_words").notNull(),
  globalSkeleton: jsonb("global_skeleton").$type<CoherenceSkeleton | null>(),
  status: varchar("status").notNull().default("pending"),
  // 'pending'|'skeleton_extraction'|'chunk_processing'|'stitching'|'complete'|'failed'|'cancelled'
  currentChunk: integer("current_chunk").notNull().default(0),
  finalOutput: text("final_output").notNull().default(""),
  finalWordCount: integer("final_word_count").notNull().default(0),
  stitchReport: text("stitch_report"),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const coherenceChunks = pgTable("coherence_chunks", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  jobId: varchar("job_id").notNull(),
  chunkIndex: integer("chunk_index").notNull(),
  chunkInputText: text("chunk_input_text").notNull(),
  chunkInputWords: integer("chunk_input_words").notNull(),
  targetWords: integer("target_words").notNull(),
  minWords: integer("min_words").notNull(),
  maxWords: integer("max_words").notNull(),
  chunkOutputText: text("chunk_output_text").notNull().default(""),
  actualWords: integer("actual_words").notNull().default(0),
  chunkDelta: jsonb("chunk_delta").$type<CoherenceChunkDelta | null>(),
  retryCount: integer("retry_count").notNull().default(0),
  status: varchar("status").notNull().default("pending"),
  // 'pending'|'processing'|'complete'|'retry'|'failed'
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export type CoherenceJob = typeof coherenceJobs.$inferSelect;
export type InsertCoherenceJob = typeof coherenceJobs.$inferInsert;
export type CoherenceChunk = typeof coherenceChunks.$inferSelect;
export type InsertCoherenceChunk = typeof coherenceChunks.$inferInsert;

export const coherenceRunRequestSchema = z.object({
  mode: z.enum(["fictionalize", "defictionalize"]),
  model: aiModelSchema,
  inputText: z.string().min(1, "Input text is required").max(500_000, "Input text too large (max ~80,000 words)"),
  instructions: z.string().max(10_000).default(""),
  styleSample: z.string().max(50_000).default(""),
});
export type CoherenceRunRequest = z.infer<typeof coherenceRunRequestSchema>;

export const updateProjectSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().optional(),
});

export const createChatSessionSchema = z.object({
  title: z.string().default("Untitled chat"),
});

export const updateChatSessionSchema = z.object({
  title: z.string().min(1).max(200),
});

export const projectChatRequestSchema = z.object({
  message: z.string().min(1, "Message is required"),
  model: aiModelSchema,
});
export type ProjectChatRequest = z.infer<typeof projectChatRequestSchema>;
