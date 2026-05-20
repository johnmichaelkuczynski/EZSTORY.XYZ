import { db } from "./db";
import { coherenceJobs, coherenceChunks, type AIModel, type CoherenceSkeleton, type CoherenceChunkDelta } from "@shared/schema";
import { callAIStream } from "./ai-services";
import { eq, asc } from "drizzle-orm";

const CHUNK_TARGET_WORDS = 500;
const INTER_CHUNK_DELAY_MS = 400;

export type EngineMode = "fictionalize" | "defictionalize";

export interface EngineEvent {
  type: "phase" | "progress" | "chunk_done" | "skeleton" | "stitch" | "complete" | "error" | "log";
  [k: string]: any;
}

// ---------- utilities ----------

export function countWords(s: string): number {
  const t = (s || "").trim();
  if (!t) return 0;
  return t.split(/\s+/).length;
}

function stripMarkdown(text: string): string {
  let c = text.replace(/^#{1,6}\s+/gm, "");
  c = c.replace(/\*\*/g, "");
  c = c.replace(/\*/g, "");
  return c;
}

export function parseTargetLength(
  instructions: string,
  inputWords: number,
): { targetMin: number; targetMax: number } {
  // Normalize: lowercase AND strip commas/underscores from numbers ("5,000" -> "5000", "10_000" -> "10000")
  const lower = (instructions || "").toLowerCase().replace(/(\d)[,_](\d)/g, "$1$2").replace(/(\d)[,_](\d)/g, "$1$2");
  let m: RegExpMatchArray | null;
  const N = `(\\d{2,7})`; // up to 9,999,999

  // "X-Y words" or "X to Y words"
  if ((m = lower.match(new RegExp(`${N}\\s*(?:-|–|to)\\s*${N}\\s*words`)))) {
    return { targetMin: +m[1], targetMax: +m[2] };
  }
  if ((m = lower.match(new RegExp(`at\\s+least\\s+${N}\\s*words`)))) {
    const x = +m[1];
    return { targetMin: x, targetMax: Math.round(x * 1.3) };
  }
  if ((m = lower.match(new RegExp(`(?:no more than|at most|under)\\s+${N}\\s*words`)))) {
    const x = +m[1];
    return { targetMin: Math.round(x * 0.7), targetMax: x };
  }
  if ((m = lower.match(new RegExp(`(?:approximately|approx\\.?|around|about|roughly)\\s+${N}\\s*words`)))) {
    const x = +m[1];
    return { targetMin: Math.round(x * 0.9), targetMax: Math.round(x * 1.1) };
  }
  if ((m = lower.match(new RegExp(`(\\d{3,7})\\s*words`)))) {
    const x = +m[1];
    return { targetMin: Math.round(x * 0.9), targetMax: Math.round(x * 1.1) };
  }
  if (/\b(expand|enrich|elaborate|develop|lengthen)\b/.test(lower)) {
    return { targetMin: Math.round(inputWords * 1.2), targetMax: Math.round(inputWords * 1.5) };
  }
  if (/\b(compress|summari[sz]e|condense|shorten|abridge)\b/.test(lower)) {
    return { targetMin: Math.round(inputWords * 0.3), targetMax: Math.round(inputWords * 0.5) };
  }
  // default: roughly match input
  return { targetMin: Math.max(50, Math.round(inputWords * 0.9)), targetMax: Math.max(80, Math.round(inputWords * 1.2)) };
}

export function getLengthMode(ratio: number): string {
  if (ratio < 0.5) return "heavy_compression";
  if (ratio < 0.8) return "moderate_compression";
  if (ratio < 1.2) return "maintain";
  if (ratio < 1.8) return "moderate_expansion";
  return "heavy_expansion";
}

function getLengthGuidance(mode: string): string {
  switch (mode) {
    case "heavy_compression":
      return `LENGTH MODE: HEAVY COMPRESSION
You must significantly compress this chunk while preserving core arguments.
- Remove examples, keep only the most critical one
- Remove repetition and redundancy
- Convert detailed explanations to concise statements
- Preserve thesis statements and key claims verbatim
- Remove transitional phrases and rhetorical flourishes`;
    case "moderate_compression":
      return `LENGTH MODE: MODERATE COMPRESSION
You must compress this chunk while preserving argument structure.
- Keep the strongest 1-2 examples, remove weaker ones
- Tighten prose without losing meaning
- Preserve all key claims and their primary support
- Remove redundancy but keep necessary emphasis`;
    case "maintain":
      return `LENGTH MODE: MAINTAIN LENGTH
Your output should be approximately the same length as input.
- Improve clarity and coherence without changing length significantly
- Restructure for better flow
- Do not add or remove substantial content`;
    case "moderate_expansion":
      return `LENGTH MODE: MODERATE EXPANSION
You must expand this chunk while maintaining focus.
- Add 1-2 supporting examples or evidence for key claims
- Elaborate on implications of major points
- Add transitional sentences to improve flow
- Expand terse statements into fuller explanations
- Do NOT add tangential content or padding`;
    case "heavy_expansion":
      return `LENGTH MODE: HEAVY EXPANSION
You must significantly expand this chunk with substantive additions.
- Add 2-3 concrete examples (scenic, dialogic, or sensory for fiction; empirical or historical for nonfiction)
- Elaborate on each major claim with supporting development
- Add relevant context and background
- Develop implications and consequences
- Add appropriate qualifications and nuances
- Do NOT add filler or padding — all additions must be substantive`;
    default:
      return "";
  }
}

// Split text on paragraph boundaries, accumulating until ~targetWords per chunk.
// Never breaks mid-paragraph. Falls back to sentence splits for monster paragraphs.
export function chunkText(input: string, targetWords = CHUNK_TARGET_WORDS): string[] {
  const paragraphs = input.split(/\n\s*\n+/).map((p) => p.trim()).filter(Boolean);
  if (paragraphs.length === 0) return [];

  // Expand any paragraph larger than 2x target into sentence groups
  const units: string[] = [];
  for (const p of paragraphs) {
    if (countWords(p) <= targetWords * 2) {
      units.push(p);
      continue;
    }
    const sentences = p.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || [p];
    let buf = "";
    let bufW = 0;
    for (const s of sentences) {
      const sw = countWords(s);
      if (bufW + sw > targetWords && buf) {
        units.push(buf.trim());
        buf = s;
        bufW = sw;
      } else {
        buf += s;
        bufW += sw;
      }
    }
    if (buf.trim()) units.push(buf.trim());
  }

  // Greedy pack units into chunks
  const chunks: string[] = [];
  let cur = "";
  let curW = 0;
  for (const u of units) {
    const uw = countWords(u);
    if (curW + uw > targetWords * 1.3 && cur) {
      chunks.push(cur.trim());
      cur = u;
      curW = uw;
    } else {
      cur = cur ? cur + "\n\n" + u : u;
      curW += uw;
    }
  }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks;
}

// ---------- LLM helpers ----------

async function callOnce(model: AIModel, prompt: string): Promise<string> {
  let out = "";
  for await (const piece of callAIStream(model, prompt)) {
    out += piece;
  }
  return out;
}

function extractSection(text: string, marker: string): string {
  const re = new RegExp(`<<<${marker}>>>\\s*([\\s\\S]*?)(?=<<<[A-Z_]+>>>|$)`, "i");
  const m = text.match(re);
  return m ? m[1].trim() : "";
}

// ---------- Pass 1: skeleton ----------

function buildSkeletonPrompt(mode: EngineMode, originalText: string, instructions: string): string {
  const intent =
    mode === "fictionalize"
      ? "This document will be transformed into a coherent work of fiction."
      : "This document will be transformed into a coherent non-fiction academic essay.";

  return `You are extracting a structural skeleton from a source document.
This skeleton will constrain how every section of the transformed output is written, so it must be precise and lightweight. Do not rewrite the document. Extract structure only.

${intent}

USER INSTRUCTIONS (informs voice/audience but does NOT change skeleton extraction):
${instructions || "(none provided)"}

Return the skeleton using EXACTLY these section markers. Do not use any other formatting. Do not include explanatory text outside the markers.

<<<THESIS>>>
[One to three sentences naming the central claim, argument, or purpose of the source.]

<<<OUTLINE>>>
[8 to 20 numbered items. Each item is one sentence naming a discrete claim, section, or beat in the order it appears. Format: "1. ...", "2. ...", etc.]

<<<KEYTERMS>>>
[5 to 20 lines. Each line: "TERM: definition as used in this document." Pick terms whose meaning the output must preserve.]

<<<COMMITMENTS>>>
[3 to 15 lines. Each line starts with ASSERTS:, REJECTS:, or ASSUMES:. These are the load-bearing positions the transformed output must not contradict.]

<<<ENTITIES>>>
[List of named people, organizations, places, characters, or technical terms that must be referenced consistently. One per line. May be empty if none.]

<<<END>>>

SOURCE DOCUMENT:
${originalText}`;
}

function parseSkeleton(raw: string): CoherenceSkeleton {
  const thesis = extractSection(raw, "THESIS");
  const outlineRaw = extractSection(raw, "OUTLINE");
  const termsRaw = extractSection(raw, "KEYTERMS");
  const commitRaw = extractSection(raw, "COMMITMENTS");
  const entitiesRaw = extractSection(raw, "ENTITIES");

  const outline = outlineRaw
    .split(/\n+/)
    .map((l) => l.replace(/^\s*\d+[\.)]\s*/, "").trim())
    .filter(Boolean);

  const keyTerms: Record<string, string> = {};
  for (const line of termsRaw.split(/\n+/)) {
    const m = line.match(/^\s*([^:]{1,80}):\s*(.+)$/);
    if (m) keyTerms[m[1].trim()] = m[2].trim();
  }

  const commitments = commitRaw
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => /^(ASSERTS|REJECTS|ASSUMES):/i.test(l));

  const entities = entitiesRaw
    .split(/\n+/)
    .map((l) => l.replace(/^[\-•*]\s*/, "").trim())
    .filter(Boolean);

  return { thesis, outline, keyTerms, commitments, entities };
}

function compactSkeleton(s: CoherenceSkeleton): string {
  const lines: string[] = [];
  if (s.thesis) lines.push(`THESIS: ${s.thesis}`);
  if (s.outline.length) {
    lines.push("OUTLINE:");
    s.outline.forEach((x, i) => lines.push(`  ${i + 1}. ${x}`));
  }
  if (Object.keys(s.keyTerms).length) {
    lines.push("KEY TERMS:");
    for (const [k, v] of Object.entries(s.keyTerms)) lines.push(`  ${k}: ${v}`);
  }
  if (s.commitments.length) {
    lines.push("COMMITMENTS:");
    s.commitments.forEach((c) => lines.push(`  ${c}`));
  }
  if (s.entities.length) {
    lines.push("ENTITIES: " + s.entities.join("; "));
  }
  return lines.join("\n");
}

// ---------- Pass 2: chunk processing ----------

function buildChunkPrompt(opts: {
  mode: EngineMode;
  chunkText: string;
  chunkIndex: number;
  totalChunks: number;
  skeleton: CoherenceSkeleton;
  instructions: string;
  styleSample: string;
  targetWords: number;
  minWords: number;
  maxWords: number;
  lengthGuidance: string;
}): string {
  const role =
    opts.mode === "fictionalize"
      ? "You are a master fiction writer transforming non-fiction source material into a unified work of fiction."
      : "You are a rigorous academic essayist transforming a fictional narrative into a coherent non-fiction essay.";

  const transformVerb =
    opts.mode === "fictionalize" ? "fictionalize" : "convert into rigorous non-fiction prose";

  return `${role}

You are processing CHUNK ${opts.chunkIndex + 1} of ${opts.totalChunks} from a long document. Your chunk must read as a seamless continuation of the same single voice and argument established by the skeleton. Do not restart, re-introduce, or re-title the work. Do not include framing remarks.

GLOBAL SKELETON (binding — do not contradict):
${compactSkeleton(opts.skeleton)}

USER INSTRUCTIONS:
${opts.instructions || "(none)"}

${opts.styleSample ? `STYLE SAMPLE (match this voice):\n${opts.styleSample}\n` : ""}
*** OUTPUT LENGTH REQUIREMENT ***
Your output for THIS chunk must be ${opts.minWords}-${opts.maxWords} words. Target: ~${opts.targetWords} words.
This is a HARD requirement. Count before finalizing.

${opts.lengthGuidance}
*** END LENGTH REQUIREMENT ***

CONSTRAINTS:
- Do NOT contradict any commitment in the skeleton.
- Use KEY TERMS exactly as defined.
- Reference entities consistently (same name, role, attributes).
- If you detect a conflict between the source chunk and the skeleton, write the closest faithful repair that preserves intent; flag the conflict in the DELTA section.
- Do NOT recap previous chunks. Do NOT preview future chunks. Write only this chunk's portion of the unified output.
- Do NOT use markdown formatting (no #, **, *, bullets). Plain prose only.

SOURCE CHUNK TO ${transformVerb.toUpperCase()}:
${opts.chunkText}

Respond using EXACTLY these markers:

<<<PROSE>>>
[Your transformed prose for this chunk, ${opts.minWords}-${opts.maxWords} words, no markdown.]

<<<DELTA>>>
NEW_CLAIMS: [comma-separated list of any new claims you introduced, or "none"]
TERMS_USED: [comma-separated list of skeleton key terms you used, or "none"]
CONFLICTS: [describe any skeleton conflict you encountered, or "none"]

<<<END>>>`;
}

function parseChunkResponse(raw: string): { prose: string; delta: CoherenceChunkDelta } {
  const prose = stripMarkdown(extractSection(raw, "PROSE")).trim();
  const deltaRaw = extractSection(raw, "DELTA");
  const grab = (key: string) => {
    const m = deltaRaw.match(new RegExp(`${key}:\\s*(.+)`, "i"));
    return m ? m[1].trim() : "";
  };
  const splitList = (s: string) =>
    s && s.toLowerCase() !== "none"
      ? s.split(/[,;]/).map((x) => x.trim()).filter(Boolean)
      : [];

  const conflictsStr = grab("CONFLICTS");
  return {
    prose: prose || stripMarkdown(raw).trim(), // fallback if markers missing
    delta: {
      newClaims: splitList(grab("NEW_CLAIMS")),
      termsUsed: splitList(grab("TERMS_USED")),
      conflicts: conflictsStr && conflictsStr.toLowerCase() !== "none" ? [conflictsStr] : [],
    },
  };
}

function buildRetryPrompt(opts: {
  previousOutput: string;
  actualWords: number;
  targetWords: number;
  minWords: number;
  maxWords: number;
  direction: "expand" | "compress";
}): string {
  if (opts.direction === "expand") {
    return `Your previous output was ${opts.actualWords} words. The target is ${opts.minWords}-${opts.maxWords} words.
You must ADD approximately ${opts.targetWords - opts.actualWords} more words of substantive content.

PREVIOUS OUTPUT:
${opts.previousOutput}

Expand with: additional examples, more developed scenes or arguments, elaboration on implications, and connective tissue. No filler, no padding, no markdown. Output ONLY the expanded version as plain prose.`;
  }
  return `Your previous output was ${opts.actualWords} words. The target is ${opts.minWords}-${opts.maxWords} words.
You must REMOVE approximately ${opts.actualWords - opts.targetWords} words while preserving every load-bearing claim and scene.

PREVIOUS OUTPUT:
${opts.previousOutput}

Compress by: removing weaker examples, tightening prose, eliminating redundancy. No markdown. Output ONLY the compressed version as plain prose.`;
}

// ---------- Pass 3: stitch ----------

function buildStitchPrompt(skeleton: CoherenceSkeleton, deltas: { index: number; delta: CoherenceChunkDelta; words: number }[]): string {
  const deltaText = deltas
    .map((d) => {
      const parts: string[] = [`Chunk ${d.index + 1} (${d.words}w):`];
      if (d.delta.newClaims.length) parts.push(`  new claims: ${d.delta.newClaims.join("; ")}`);
      if (d.delta.termsUsed.length) parts.push(`  terms used: ${d.delta.termsUsed.join(", ")}`);
      if (d.delta.conflicts.length) parts.push(`  conflicts: ${d.delta.conflicts.join("; ")}`);
      return parts.join("\n");
    })
    .join("\n");

  return `You are reviewing the per-chunk delta reports from a long-document transformation for cross-chunk coherence.

GLOBAL SKELETON:
${compactSkeleton(skeleton)}

CHUNK DELTA REPORTS:
${deltaText}

Review for:
1. CONTRADICTIONS — chunks that contradict each other or the skeleton
2. TERM DRIFT — key terms used inconsistently across chunks
3. REDUNDANCIES — multiple chunks making the same point unnecessarily
4. GAPS — anything in the skeleton missing from the chunks

Respond using EXACTLY these markers:

<<<CONFLICTS>>>
[List specific issues with chunk numbers, or "none"]

<<<REPAIR_PLAN>>>
[For each conflict: which chunk needs what minimal change, or "no repairs needed"]

<<<END>>>`;
}

// ---------- main runner ----------

export async function* runCoherenceJob(opts: {
  userId: string;
  mode: EngineMode;
  model: AIModel;
  inputText: string;
  instructions: string;
  styleSample: string;
}): AsyncGenerator<EngineEvent> {
  const { userId, mode, model, inputText, instructions, styleSample } = opts;

  // ---- initialize ----
  const totalInputWords = countWords(inputText);
  const { targetMin, targetMax } = parseTargetLength(instructions, totalInputWords);
  const targetMid = Math.floor((targetMin + targetMax) / 2);
  const lengthRatio = targetMid / Math.max(1, totalInputWords);
  const lengthMode = getLengthMode(lengthRatio);

  const splitChunks = chunkText(inputText, CHUNK_TARGET_WORDS);
  const numChunks = splitChunks.length || 1;
  const chunkTargetWords = Math.max(50, Math.ceil(targetMid / numChunks));

  const [job] = await db
    .insert(coherenceJobs)
    .values({
      userId,
      mode,
      model,
      originalText: inputText,
      customInstructions: instructions,
      styleSample,
      totalInputWords,
      targetMinWords: targetMin,
      targetMaxWords: targetMax,
      targetMidWords: targetMid,
      lengthRatioPct: Math.round(lengthRatio * 100),
      lengthMode,
      numChunks,
      chunkTargetWords,
      status: "pending",
    })
    .returning();

  yield {
    type: "log",
    message: `Job ${job.id} initialized: ${totalInputWords}w input → target ${targetMin}-${targetMax}w (${lengthMode}), ${numChunks} chunks @ ~${chunkTargetWords}w each.`,
    jobId: job.id,
  };

  // Persist chunk rows
  for (let i = 0; i < splitChunks.length; i++) {
    const inputWords = countWords(splitChunks[i]);
    const chunkTarget = Math.max(40, Math.ceil(inputWords * lengthRatio));
    await db.insert(coherenceChunks).values({
      jobId: job.id,
      chunkIndex: i,
      chunkInputText: splitChunks[i],
      chunkInputWords: inputWords,
      targetWords: chunkTarget,
      minWords: Math.max(30, Math.floor(chunkTarget * 0.85)),
      maxWords: Math.ceil(chunkTarget * 1.15),
    });
  }

  try {
    // ============ PASS 1: SKELETON ============
    yield { type: "phase", phase: "skeleton", jobId: job.id, numChunks };
    await db.update(coherenceJobs).set({ status: "skeleton_extraction", updatedAt: new Date() }).where(eq(coherenceJobs.id, job.id));

    const skeletonRaw = await callOnce(model, buildSkeletonPrompt(mode, inputText, instructions));
    const skeleton = parseSkeleton(skeletonRaw);

    await db.update(coherenceJobs).set({ globalSkeleton: skeleton, updatedAt: new Date() }).where(eq(coherenceJobs.id, job.id));

    yield {
      type: "skeleton",
      thesis: skeleton.thesis,
      outlineCount: skeleton.outline.length,
      termCount: Object.keys(skeleton.keyTerms).length,
      commitmentCount: skeleton.commitments.length,
      entityCount: skeleton.entities.length,
    };

    // ============ PASS 2: CHUNK PROCESSING ============
    yield { type: "phase", phase: "chunks", jobId: job.id, numChunks };
    await db.update(coherenceJobs).set({ status: "chunk_processing", updatedAt: new Date() }).where(eq(coherenceJobs.id, job.id));

    const lengthGuidance = getLengthGuidance(lengthMode);
    const chunkRows = await db.select().from(coherenceChunks).where(eq(coherenceChunks.jobId, job.id)).orderBy(asc(coherenceChunks.chunkIndex));

    const finalParts: string[] = [];
    let runningWords = 0;

    for (const ch of chunkRows) {
      if (INTER_CHUNK_DELAY_MS) await new Promise((r) => setTimeout(r, INTER_CHUNK_DELAY_MS));

      await db.update(coherenceChunks).set({ status: "processing", updatedAt: new Date() }).where(eq(coherenceChunks.id, ch.id));

      let prompt = buildChunkPrompt({
        mode,
        chunkText: ch.chunkInputText,
        chunkIndex: ch.chunkIndex,
        totalChunks: numChunks,
        skeleton,
        instructions,
        styleSample,
        targetWords: ch.targetWords,
        minWords: ch.minWords,
        maxWords: ch.maxWords,
        lengthGuidance,
      });

      let raw = await callOnce(model, prompt);
      let parsed = parseChunkResponse(raw);
      let actualWords = countWords(parsed.prose);
      let retries = 0;

      // Retry expand if too short
      if (actualWords < Math.floor(ch.minWords * 0.8)) {
        retries++;
        const retryPrompt = buildRetryPrompt({
          previousOutput: parsed.prose,
          actualWords,
          targetWords: ch.targetWords,
          minWords: ch.minWords,
          maxWords: ch.maxWords,
          direction: "expand",
        });
        const retryRaw = await callOnce(model, retryPrompt);
        const retryProse = stripMarkdown(retryRaw).trim();
        const retryWords = countWords(retryProse);
        if (retryWords >= actualWords) {
          parsed.prose = retryProse;
          actualWords = retryWords;
        }
      }
      // Retry compress if too long
      if (actualWords > Math.ceil(ch.maxWords * 1.2)) {
        retries++;
        const retryPrompt = buildRetryPrompt({
          previousOutput: parsed.prose,
          actualWords,
          targetWords: ch.targetWords,
          minWords: ch.minWords,
          maxWords: ch.maxWords,
          direction: "compress",
        });
        const retryRaw = await callOnce(model, retryPrompt);
        const retryProse = stripMarkdown(retryRaw).trim();
        const retryWords = countWords(retryProse);
        if (retryWords > 0 && retryWords <= actualWords) {
          parsed.prose = retryProse;
          actualWords = retryWords;
        }
      }

      await db
        .update(coherenceChunks)
        .set({
          chunkOutputText: parsed.prose,
          actualWords,
          chunkDelta: parsed.delta,
          retryCount: retries,
          status: "complete",
          updatedAt: new Date(),
        })
        .where(eq(coherenceChunks.id, ch.id));

      await db
        .update(coherenceJobs)
        .set({ currentChunk: ch.chunkIndex + 1, updatedAt: new Date() })
        .where(eq(coherenceJobs.id, job.id));

      finalParts.push(parsed.prose);
      runningWords += actualWords;

      yield {
        type: "chunk_done",
        index: ch.chunkIndex,
        total: numChunks,
        words: actualWords,
        targetWords: ch.targetWords,
        retries,
        text: parsed.prose,
        runningWords,
      };
      yield { type: "progress", current: ch.chunkIndex + 1, total: numChunks, words: runningWords };
    }

    // ============ PASS 3: STITCH ============
    yield { type: "phase", phase: "stitch", jobId: job.id, numChunks };
    await db.update(coherenceJobs).set({ status: "stitching", updatedAt: new Date() }).where(eq(coherenceJobs.id, job.id));

    const completeChunks = await db.select().from(coherenceChunks).where(eq(coherenceChunks.jobId, job.id)).orderBy(asc(coherenceChunks.chunkIndex));
    const deltaInputs = completeChunks.map((c) => ({
      index: c.chunkIndex,
      delta: (c.chunkDelta as CoherenceChunkDelta) || { newClaims: [], termsUsed: [], conflicts: [] },
      words: c.actualWords,
    }));

    let stitchReport = "";
    try {
      stitchReport = await callOnce(model, buildStitchPrompt(skeleton, deltaInputs));
    } catch (e: any) {
      stitchReport = `(stitch pass failed: ${e?.message || e})`;
    }

    const conflictsSection = extractSection(stitchReport, "CONFLICTS");
    const repairSection = extractSection(stitchReport, "REPAIR_PLAN");

    const finalOutput = finalParts.join("\n\n");
    const finalWordCount = countWords(finalOutput);

    await db
      .update(coherenceJobs)
      .set({
        finalOutput,
        finalWordCount,
        stitchReport,
        status: "complete",
        updatedAt: new Date(),
      })
      .where(eq(coherenceJobs.id, job.id));

    yield {
      type: "stitch",
      conflicts: conflictsSection || "none",
      repairPlan: repairSection || "no repairs needed",
    };

    yield {
      type: "complete",
      jobId: job.id,
      finalWordCount,
      targetMin,
      targetMax,
      lengthMode,
      numChunks,
    };
  } catch (err: any) {
    const msg = err?.message || String(err);
    await db
      .update(coherenceJobs)
      .set({ status: "failed", errorMessage: msg, updatedAt: new Date() })
      .where(eq(coherenceJobs.id, job.id));
    yield { type: "error", message: msg, jobId: job.id };
  }
}
