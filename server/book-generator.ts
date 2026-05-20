// Book Generator - NeuroText-inspired coherent long-form generation
// Two-tier outline + rolling Story Bible state + sequential section generation
import { type AIModel, type StoryBible, type BookOutline } from "@shared/schema";
import { callAIStream } from "./ai-services";
import { storage } from "./storage";

// ----------------------------------------------------------------------------
// LLM helpers
// ----------------------------------------------------------------------------

async function callJSON(model: AIModel, prompt: string, retries = 2): Promise<any> {
  let lastErr: any = null;
  let lastRaw = "";

  for (let attempt = 0; attempt <= retries; attempt++) {
    const usePrompt =
      attempt === 0
        ? prompt
        : `${prompt}\n\n[ATTEMPT ${attempt + 1}] Your previous response could not be parsed as JSON. Output ONLY a single valid JSON object. No prose, no markdown code fences, no commentary. Begin with { and end with }.`;

    let raw = "";
    try {
      for await (const chunk of callAIStream(model, usePrompt)) raw += chunk;
      lastRaw = raw;

      // Try fenced extraction first
      const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
      let jsonStr = fence ? fence[1].trim() : raw.trim();

      try {
        return JSON.parse(jsonStr);
      } catch {
        // Fall back to brace slicing
        const first = jsonStr.indexOf("{");
        const last = jsonStr.lastIndexOf("}");
        if (first >= 0 && last > first) {
          return JSON.parse(jsonStr.slice(first, last + 1));
        }
        throw new Error("Could not locate JSON object in response");
      }
    } catch (e: any) {
      lastErr = e;
      console.warn(`[BOOK] JSON parse attempt ${attempt + 1}/${retries + 1} failed: ${e.message}`);
    }
  }

  throw new Error(
    `Failed to parse JSON after ${retries + 1} attempts. Last response: ${lastRaw.slice(0, 300)}...`,
  );
}

function wordCount(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}

function lastWords(s: string, n: number): string {
  const words = s.trim().split(/\s+/);
  return words.slice(-n).join(" ");
}

function stripMarkdown(text: string): string {
  return text
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/^[-*]\s+/gm, "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`([^`]+)`/g, "$1");
}

// ----------------------------------------------------------------------------
// Prompts
// ----------------------------------------------------------------------------

function buildOutlinePrompt(
  premise: string,
  instructions: string,
  styleSample: string,
  targetWords: number,
): string {
  // Heuristic: ~1500 words/section, ~4 sections/chapter -> ~6000 words/chapter
  const wordsPerChapter = 6000;
  const numChapters = Math.max(3, Math.min(40, Math.round(targetWords / wordsPerChapter)));
  const sectionsPerChapter = 4;
  const wordsPerSection = Math.round(wordsPerChapter / sectionsPerChapter);

  return `You are a master novelist creating a detailed outline for a full-length novel.

PREMISE / SOURCE MATERIAL:
${premise}

AUTHOR INSTRUCTIONS:
${instructions || "Write a literary novel with strong characters, vivid prose, and meaningful thematic depth."}

${styleSample ? `STYLE REFERENCE (the prose should evoke this style):\n${styleSample}\n` : ""}

TARGET TOTAL LENGTH: ${targetWords.toLocaleString()} words
TARGET STRUCTURE: ${numChapters} chapters, ~${sectionsPerChapter} sections per chapter, ~${wordsPerSection} words per section.

Produce a single JSON object (no commentary, no markdown fences) of this exact shape:

{
  "title": "string - the novel's title",
  "genre": "string - genre or literary mode",
  "synopsis": "string - 2-3 paragraph synopsis with full arc (beginning, rising action, climax, resolution)",
  "themes": ["string", "..."],
  "characters": [
    { "name": "string", "role": "protagonist|antagonist|supporting", "description": "string - physical, psychological, voice", "arc": "string - how they change across the book" }
  ],
  "setting": { "time": "string", "place": "string", "world": "string - relevant world-building" },
  "chapters": [
    {
      "number": 1,
      "title": "string",
      "summary": "string - 4-7 sentences detailing what happens, who is present, what changes",
      "target_words": ${wordsPerChapter},
      "sections": [
        { "summary": "string - 2-4 sentences describing this scene/beat concretely (location, characters, action, what the section accomplishes for the chapter)", "target_words": ${wordsPerSection} }
      ]
    }
  ]
}

Plot must have a complete dramatic arc with rising tension, a true climax in the final third, and a resolution. Every chapter must advance the story; no filler. Section summaries must be SPECIFIC events, not vague abstractions. Output ONLY the JSON object.`;
}

function buildSectionPrompt(
  bible: StoryBible,
  chapterIdx: number,
  sectionIdx: number,
  totalChapters: number,
  chapterTitle: string,
  chapterSummary: string,
  sectionSummary: string,
  prevTail: string,
  styleSample: string,
  targetSectionWords: number,
  isFirstSection: boolean,
): string {
  const charList = bible.characters
    .map((c) => `  - ${c.name} (${c.role}): ${c.description}${c.arc ? ` Arc: ${c.arc}` : ""}`)
    .join("\n");

  // Bible context windows - generous to preserve long-form coherence
  const recentEvents = bible.plot_events.slice(-60);
  const facts = bible.world_facts.slice(-30);
  const foreshadow = bible.foreshadowing.slice(-25);
  const motifs = bible.motifs.slice(-15);

  return `You are writing a novel titled "${bible.title}". You are continuing prose for Chapter ${chapterIdx + 1} of ${totalChapters} ("${chapterTitle}"), Section ${sectionIdx + 1}.

=== CANONICAL STORY BIBLE (do not contradict) ===
GENRE: ${bible.genre}
PREMISE: ${bible.premise}
THEMES: ${bible.themes.join("; ")}
SETTING: ${bible.setting.time} | ${bible.setting.place} | ${bible.setting.world}

CHARACTERS:
${charList}

PLOT EVENTS THAT HAVE ALREADY HAPPENED (chronological, do not repeat or contradict):
${recentEvents.length ? recentEvents.map((e, i) => `  ${i + 1}. ${e}`).join("\n") : "  (none yet — this is the very beginning)"}

ESTABLISHED WORLD FACTS:
${facts.length ? facts.map((f) => `  - ${f}`).join("\n") : "  (none yet)"}

UNRESOLVED FORESHADOWING (consider whether to develop or pay off):
${foreshadow.length ? foreshadow.map((f) => `  - ${f}`).join("\n") : "  (none yet)"}

RECURRING MOTIFS (weave in where natural):
${motifs.length ? motifs.map((m) => `  - ${m}`).join("\n") : "  (none yet)"}

=== CHAPTER ${chapterIdx + 1} CONTEXT ===
Chapter summary: ${chapterSummary}

=== THIS SECTION'S PLAN ===
${sectionSummary}

${
  isFirstSection
    ? "This is the OPENING of the novel. Establish voice, character, and tension immediately. Do not write a 'Chapter 1' header."
    : `=== END OF PREVIOUS SECTION (continue seamlessly from this) ===
"...${prevTail}"

Pick up immediately and naturally — same scene if the plan continues it, smooth transition if a new scene/time. Maintain voice and tense.`
}

${styleSample ? `=== STYLE REFERENCE (prose should evoke this voice) ===\n${styleSample}\n` : ""}

=== WRITING TASK ===
Write ONLY the prose for this section. Target length: ~${targetSectionWords} words.

Hard rules:
- Do NOT write "Chapter X", "Section Y", or any heading.
- Do NOT summarize what's happening — DRAMATIZE it through scene, dialogue, action, and interiority.
- Do NOT use markdown (no #, *, bullet points). Plain literary prose only.
- Do NOT contradict any bible fact above.
- Maintain a consistent narrative voice and tense with the previous section.
- Aim for the target word count — substantial scene work, not a sketch.

Begin the prose now:`;
}

function buildBibleUpdatePrompt(bible: StoryBible, sectionText: string): string {
  return `You are a continuity editor extracting NEW canonical facts from a freshly-written novel section, so that future sections stay consistent.

CURRENT BIBLE STATE (already known — do NOT repeat anything already in here):
- Characters known: ${bible.characters.map((c) => c.name).join(", ") || "none"}
- Recent plot events: ${bible.plot_events.slice(-15).join(" | ") || "none"}
- World facts: ${bible.world_facts.slice(-10).join(" | ") || "none"}
- Open foreshadowing: ${bible.foreshadowing.slice(-10).join(" | ") || "none"}

JUST-WRITTEN SECTION:
"""
${sectionText}
"""

Extract ONLY genuinely new information from this section. Output a single JSON object (no fences, no commentary):

{
  "new_characters": [{"name": "string", "role": "protagonist|antagonist|supporting|minor", "description": "string"}],
  "new_plot_events": ["concise factual statement of what happened, past tense, 1 sentence each"],
  "new_world_facts": ["string - newly established facts about setting, rules, history"],
  "new_foreshadowing": ["string - hints/setups planted that should pay off later"],
  "resolved_foreshadowing": ["string - which previously-open foreshadowing was paid off, if any"],
  "new_motifs": ["string - new symbolic/imagistic motifs introduced"]
}

Be concise. Use empty arrays where nothing new applies. Output ONLY the JSON.`;
}

// ----------------------------------------------------------------------------
// Bible operations
// ----------------------------------------------------------------------------

function bibleFromOutline(outline: BookOutline, premise: string): StoryBible {
  return {
    title: outline.title,
    genre: outline.genre,
    premise: outline.synopsis || premise,
    themes: outline.themes || [],
    characters: outline.characters || [],
    setting: outline.setting || { time: "", place: "", world: "" },
    plot_events: [],
    world_facts: [],
    foreshadowing: [],
    motifs: [],
  };
}

function mergeBibleUpdate(bible: StoryBible, update: any): StoryBible {
  const known = new Set(bible.characters.map((c) => c.name.toLowerCase()));
  const newChars = (update.new_characters || []).filter(
    (c: any) => c?.name && !known.has(c.name.toLowerCase()),
  );

  const resolved = new Set(
    (update.resolved_foreshadowing || []).map((s: string) => s.toLowerCase()),
  );

  return {
    ...bible,
    characters: [...bible.characters, ...newChars],
    plot_events: [...bible.plot_events, ...(update.new_plot_events || [])],
    world_facts: [...bible.world_facts, ...(update.new_world_facts || [])],
    foreshadowing: [
      ...bible.foreshadowing.filter((f) => !resolved.has(f.toLowerCase())),
      ...(update.new_foreshadowing || []),
    ],
    motifs: [...new Set([...bible.motifs, ...(update.new_motifs || [])])],
  };
}

// ----------------------------------------------------------------------------
// Event types for SSE streaming
// ----------------------------------------------------------------------------

export type BookEvent =
  | { type: "status"; status: string; message: string }
  | { type: "outline_done"; outline: BookOutline }
  | { type: "section_start"; chapterIndex: number; sectionIndex: number; chapterTitle: string; plan: string; targetWords: number }
  | { type: "chunk"; text: string }
  | { type: "section_done"; chapterIndex: number; sectionIndex: number; wordCount: number; totalWords: number }
  | { type: "complete"; totalWords: number; projectId: string }
  | { type: "error"; message: string };

// ----------------------------------------------------------------------------
// Main book generation pipeline
// ----------------------------------------------------------------------------

export interface GenerateBookParams {
  projectId: string;
  premise: string;
  instructions: string;
  styleSample: string;
  model: AIModel;
  targetWords: number;
  abortSignal?: AbortSignal;
}

export async function* generateBook(
  params: GenerateBookParams,
): AsyncGenerator<BookEvent> {
  const { projectId, premise, instructions, styleSample, model, targetWords, abortSignal } = params;

  const checkAbort = () => {
    if (abortSignal?.aborted) throw new Error("ABORTED");
  };

  try {
    // ---------- TIER 1: OUTLINE ----------
    yield { type: "status", status: "outlining", message: "Generating novel outline..." };
    await storage.updateBookProject(projectId, { status: "outlining" });

    checkAbort();
    const outlinePrompt = buildOutlinePrompt(premise, instructions, styleSample, targetWords);
    const outlineRaw = await callJSON(model, outlinePrompt);
    const outline: BookOutline = outlineRaw;

    // Validate outline
    if (!outline.chapters || !Array.isArray(outline.chapters) || outline.chapters.length === 0) {
      throw new Error("Outline generation failed: no chapters produced");
    }

    let bible = bibleFromOutline(outline, premise);

    await storage.updateBookProject(projectId, {
      title: outline.title || "Untitled",
      outline,
      bible,
      status: "writing",
    });
    yield { type: "outline_done", outline };

    // ---------- TIER 2: SECTION-BY-SECTION GENERATION ----------
    let fullText = "";
    let totalWords = 0;
    let isFirstSection = true;

    for (let cIdx = 0; cIdx < outline.chapters.length; cIdx++) {
      const chapter = outline.chapters[cIdx];

      // Insert a chapter heading into the assembled text (for the user-facing output)
      const chapterHeading = `\n\nChapter ${chapter.number}${chapter.title ? `: ${chapter.title}` : ""}\n\n`;
      fullText += chapterHeading;

      for (let sIdx = 0; sIdx < (chapter.sections || []).length; sIdx++) {
        checkAbort();
        const section = chapter.sections[sIdx];
        const targetSectionWords = section.target_words || 1500;

        yield {
          type: "section_start",
          chapterIndex: cIdx,
          sectionIndex: sIdx,
          chapterTitle: chapter.title,
          plan: section.summary,
          targetWords: targetSectionWords,
        };

        // Persist section as 'writing'
        const sectionRow = await storage.createBookSection({
          projectId,
          chapterIndex: cIdx,
          sectionIndex: sIdx,
          plannedSummary: section.summary,
          status: "writing",
        });

        // Larger context window for stylistic continuity (prev section tail)
        const prevTail = lastWords(fullText, 700);
        const sectionPrompt = buildSectionPrompt(
          bible,
          cIdx,
          sIdx,
          outline.chapters.length,
          chapter.title,
          chapter.summary,
          section.summary,
          prevTail,
          styleSample,
          targetSectionWords,
          isFirstSection,
        );

        let sectionText = "";
        for await (const chunk of callAIStream(model, sectionPrompt)) {
          checkAbort();
          const clean = stripMarkdown(chunk);
          sectionText += clean;
          yield { type: "chunk", text: clean };
        }

        const sectionWC = wordCount(sectionText);
        totalWords += sectionWC;
        fullText += sectionText.trim() + "\n\n";
        isFirstSection = false;

        // Persist section results + project running totals
        await storage.updateBookSection(sectionRow.id, {
          generatedText: sectionText,
          wordCount: sectionWC,
          status: "complete",
        });
        await storage.updateBookProject(projectId, {
          fullText,
          totalWords,
        });

        yield {
          type: "section_done",
          chapterIndex: cIdx,
          sectionIndex: sIdx,
          wordCount: sectionWC,
          totalWords,
        };

        // ---------- BIBLE UPDATE (rolling state) ----------
        try {
          checkAbort();
          const updatePrompt = buildBibleUpdatePrompt(bible, sectionText);
          const update = await callJSON(model, updatePrompt);
          bible = mergeBibleUpdate(bible, update);
          await storage.updateBookProject(projectId, { bible });
        } catch (err) {
          // Non-fatal: bible update failures shouldn't kill the book
          console.warn("[BOOK] Bible update failed for section", cIdx, sIdx, err);
        }
      }
    }

    await storage.updateBookProject(projectId, { status: "complete", fullText, totalWords });
    yield { type: "complete", totalWords, projectId };
  } catch (err: any) {
    if (err.message === "ABORTED") {
      await storage.updateBookProject(projectId, { status: "cancelled" });
      yield { type: "error", message: "Generation cancelled" };
    } else {
      console.error("[BOOK] Generation error:", err);
      await storage.updateBookProject(projectId, {
        status: "error",
        errorMessage: err.message || String(err),
      });
      yield { type: "error", message: err.message || "Generation failed" };
    }
  }
}
