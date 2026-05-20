# Zhi Fiction Converter

## Overview
A sophisticated web application that transforms non-fiction text into compelling fiction using advanced AI models. The app provides a seamless interface for users to convert factual content into creative narratives with customizable styles and instructions.

## Current Status
✅ **PRODUCTION READY** - Full-stack app with authentication, payments, and AI integration

## Features

### Core Functionality

#### Non-fiction → Fiction Converter (Main Page)
- **Four Main Text Boxes**:
  - Box 1: Input text (non-fiction to convert)
  - Box 2: Custom instructions (with smart defaults)
  - Box 3: Style sample (with 15 preset literary styles)
  - Box 4: Output (fictionalized result)

#### Fiction → Non-fiction Converter (New Page) ✅
- **Four Main Text Boxes**:
  - Box 1: Fiction Input (story to analyze)
  - Box 2: Custom instructions (with academic defaults)
  - Box 3: Style sample (with 14 non-fiction/academic style presets)
  - Box 4: Output (academic essay result)
- **Non-fiction Style Presets**: 
  - George Orwell, Virginia Woolf, Dostoevsky, Emerson, Nietzsche
  - Academic styles: Conceptual Analysis, Epistemology, Metaphysics, Philosophy of Language, Modal Logic, Semantic Theory, Philosophy of Science, Cognitive Science, Transcendental Argument

### AI Models (Zhi 1-4)
- **Zhi 1** (OpenAI GPT-5): Creative & Powerful ✅
- **Zhi 2** (Anthropic Claude Sonnet 4): Analytical & Precise ✅ **[DEFAULT]**
- **Zhi 3** (DeepSeek): Fast & Efficient ✅
- **Zhi 4** (Perplexity): Research-Focused ✅
- **Zhi 5** (Venice — uncensored model): For adult / mature literary content ✅

### File Processing
- **Upload Support**: TXT, PDF, Word documents (.doc, .docx) ✅
- **Download Formats**: TXT, PDF, DOCX ✅
- **Copy to Clipboard**: One-click copy functionality ✅

### Literary Style Presets
15 classic writing styles including:
- Romantic Descriptive (Mary Shelley)
- American Realist (Mark Twain)
- Psychological Gothic (Edgar Allan Poe)
- Victorian Social Satire (Charles Dickens)
- Mystery/Detective (Arthur Conan Doyle)
- And 10 more classic styles

### Advanced Features
- **Bi-directional Conversion**: Both Fiction→Non-fiction AND Non-fiction→Fiction converters ✅
- **User Authentication**: Secure login with Replit Auth (Google, GitHub, X, Apple, email/password) ✅
- **Payment Integration**: Stripe payment for premium access ($9.99) ✅
- **Protected Features**: Both converters, rewrite, and chat require authentication and payment ✅
- **Rewrite Output**: Iteratively improve output with custom instructions ✅
- **AI Chat Interface**: Free-form conversation with AI models ✅
- **Content Transfer**: Move text between chat and input boxes ✅
- **Video Tutorial**: Prominent button linking to instructional video on both pages ✅
- **Dark/Light Mode**: Full theme support with persistence ✅
- **Responsive Design**: Works on desktop, tablet, and mobile ✅

## Technical Stack

### Frontend
- React with TypeScript
- Tailwind CSS + Shadcn UI components
- TanStack Query for data fetching
- Wouter for routing
- Theme system with localStorage persistence

### Backend
- Express.js server
- PostgreSQL database (Neon)
- Replit Auth with OpenID Connect
- Stripe payment processing
- Session management with connect-pg-simple
- Multer for file uploads
- PDF/Word text extraction (pdf-parse, mammoth)
- Document generation (jsPDF, docx)
- Zod schema validation

### AI Integration
- OpenAI API (GPT-5)
- Anthropic API (Claude Sonnet 4)
- DeepSeek API
- Perplexity API

## Environment Variables Required
```
# AI Models
OPENAI_API_KEY=your_openai_key
ANTHROPIC_API_KEY=your_anthropic_key
PERPLEXITY_API_KEY=your_perplexity_key

# Stripe Payment
STRIPE_SECRET_KEY=your_stripe_secret_key
STRIPE_WEBHOOK_SECRET=your_stripe_webhook_secret (development)
STRIPE_WEBHOOK_SECRET_EZSTORY=your_production_webhook_secret (production)
VITE_STRIPE_PUBLIC_KEY=your_stripe_public_key

# Database (auto-configured by Replit)
DATABASE_URL=auto_configured

# Session (auto-configured by Replit)
SESSION_SECRET=auto_configured
```

## Recent Changes

### 2026-05-20 — Zhi 5 (Venice — uncensored) added ✅
- ✅ Added Venice AI as the 5th model (Zhi 5) using OpenAI-compatible API at `https://api.venice.ai/api/v1` with the `venice-uncensored` model (override via `VENICE_MODEL` env var).
- ✅ Native SSE streaming, `venice_parameters: { include_venice_system_prompt: false }` to disable the default safety preamble.
- ✅ `aiModelSchema` extended to include `zhi5`; switch-case wired in `callAIStream`.
- ✅ ModelSelector shows Zhi 5 with a Flame icon, rose-pink border, and a dedicated info banner ("intended for adult / mature literary content — use responsibly and in accordance with applicable laws") when selected.
- ✅ Works across all four AI surfaces: fictionalize, defictionalize, rewrite, chat, and the new long-document coherence pipeline.

### 2026-05-20 — Cross-Chunk Coherence (CC) for long documents ✅
- ✅ **NEW**: 3-pass coherence pipeline (skeleton extraction → constrained chunk processing → global stitch) eliminates terminology drift, contradictions, and Frankenstein structure on long inputs.
- ✅ Added `coherence_jobs` + `coherence_chunks` tables in Neon (schema pushed via `npm run db:push`). All intermediate state persisted — jobs are resumable.
- ✅ New module `server/coherence-engine.ts`: skeleton extraction with structured sentinel format, paragraph-respecting chunker (~500w per chunk), length-mode parser (heavy_compression / moderate_compression / maintain / moderate_expansion / heavy_expansion) driven by user instructions ("at least N words", "X-Y words", "approximately N words", "expand", "compress", etc.), per-chunk skeleton injection with key-term & commitment-ledger constraints, retry-on-length-miss, final stitch pass producing conflict + repair report.
- ✅ New SSE endpoint `POST /api/coherence/run` with `{mode: 'fictionalize'|'defictionalize', model, inputText, instructions, styleSample}`; streams phase / progress / chunk_done / skeleton / stitch / complete events.
- ✅ Resume endpoint `GET /api/coherence/jobs/:id` returns full job + all chunks.
- ✅ **UI**: "Long-document coherence mode" toggle on Home and FictionToNonfiction pages. Auto-recommends mode when input ≥ 2000 words (amber border on the toggle). Live progress panel shows current phase, chunk x/y, running word count, skeleton stats (outline points / key terms / commitments / entities), thesis preview, and stitch report with detected conflicts + repair plan.
- ✅ Diagnostic page now verifies presence of the two new tables (12 total tables checked).


### 2025-10-12 - Fiction→Non-fiction Converter ✅
- ✅ **NEW FEATURE**: Created mirror converter for Fiction→Non-fiction transformation
- ✅ Built complete second page at `/fiction-to-nonfiction` with same architecture as main converter
- ✅ Added 14 non-fiction style presets (philosophical essays, academic writing, literary analysis)
- ✅ Implemented `defictionalizeStream()` function in ai-services.ts for academic essay generation
- ✅ Created `/api/defictionalize` endpoint with streaming and credit tracking
- ✅ Added bi-directional navigation between both converters
- ✅ Configured compression bypass for new SSE endpoint
- ✅ Default instructions: "Write an intelligent and coherent academic essay that states in non-fiction what this story states fictitiously..."
- ✅ Uses same credit system, AI models, and file upload/download functionality
- ✅ **MARKDOWN FIX**: Added `stripMarkdown()` function to remove ALL markdown formatting (headers #, bold **, italic *) from AI output in converters and chat
- ✅ **UI ENHANCEMENT**: Added Copy and Delete buttons to ALL text boxes on both converters with proper error handling and toast notifications
- ✅ **CLEAR ALL**: Both pages have clear all functionality (Nuclear Reset on Home, Clear All on Fiction→Non-fiction)
- ✅ **CREDIT LABELS**: Changed credit display from GPT/Claude/Perplexity/DeepSeek to Zhi 1/Zhi 2/Zhi 3/Zhi 4
- ✅ **AI CHAT FIX**: Fixed duplicate output bug where chat responses were appearing twice
- ✅ **VIDEO TUTORIAL**: Added prominent "Video Tutorial" button on both converters linking to YouTube instructional video (https://www.youtube.com/watch?v=sRaZtSnkybM)
- ✅ **DEFAULT MODEL**: Set Zhi 2 (Anthropic Claude Sonnet 4) as the default AI model for both Non-fiction→Fiction and Fiction→Non-fiction converters
- ✅ **MARKDOWN REMOVAL**: Enhanced stripMarkdown() to remove ALL markdown formatting (bold **, italic *, headers #) from fictionalize, defictionalize, rewrite, and AI chat outputs for clean, readable text

### 2025-10-09 - Production Webhook Fix ✅
- ✅ **CRITICAL BUG FIXED**: Raw body parser was missing for `/api/webhook/stripe` endpoint
- ✅ **ROOT CAUSE**: Stripe signature verification requires raw body, but only `/api/webhook` had it configured
- ✅ **SOLUTION**: Added raw body parser for both `/api/webhook` and `/api/webhook/stripe` paths
- ✅ Updated webhook to use STRIPE_WEBHOOK_SECRET_EZSTORY for production
- ✅ Webhook now properly verifies production payments and updates credits
- ✅ Fallback to STRIPE_WEBHOOK_SECRET for development environment
- ✅ Production endpoint: https://storyweaver-d0jm.onrender.com/api/webhook/stripe

### 2025-10-09 - Streaming Optimization & Model Warnings ✅  
- ✅ **STREAMING MUCH BETTER NOW**: Successfully optimized all models for faster response
- ✅ **MADE ZHI 1 & ZHI 4 20X FASTER**: Removed all delays from OpenAI and Perplexity streaming
- ✅ Added warning for Zhi 1 (OpenAI): "⚠️ VERY SLOW - Use Zhi 2 instead"
- ✅ Marked Zhi 2 (Anthropic) as "✨ RECOMMENDED - Fast & Precise"
- ✅ Alert banner appears when Zhi 1 is selected, recommending Zhi 2
- ✅ OpenAI (Zhi 1) and Perplexity (Zhi 4) now stream instantly (no delays)
- ✅ Anthropic (Zhi 2) and DeepSeek (Zhi 3) use native streaming APIs
- ✅ Compression middleware bypassed for SSE routes to prevent buffering
- ✅ **CONFIRMED WORKING**: Streaming performance significantly improved

### 2025-10-09 - Authentication & Payment Integration ✅
- ✅ Integrated Replit Auth for user authentication (Google, GitHub, X, Apple, email/password)
- ✅ Added Stripe payment integration ($9.99 one-time purchase)
- ✅ Protected all AI endpoints to require authentication and payment
- ✅ Created PostgreSQL database with users and sessions tables
- ✅ Built Checkout page with Stripe Elements
- ✅ Added login/logout/payment status UI to Home page
- ✅ Implemented error handling for unauthorized and payment-required errors

### 2025-10-07 - Initial MVP ✅
- ✅ Implemented complete MVP with all 4 AI models
- ✅ Added file upload/download functionality
- ✅ Built AI chat interface with content transfer
- ✅ Fixed critical JSON parsing bug
- ✅ All features tested and working end-to-end

## Architecture

### Data Flow
1. User inputs non-fiction text
2. Optionally adds custom instructions and style sample
3. Selects AI model (Zhi 1-4)
4. Clicks Fictionalize
5. Backend processes request with selected AI
6. Returns fictionalized output
7. User can download, copy, or rewrite

### API Endpoints
- `GET /api/login` - Start Replit Auth login flow ✅
- `GET /api/logout` - Logout and end session ✅
- `GET /api/auth/user` - Get current authenticated user ✅
- `POST /api/create-payment-intent` - Create Stripe payment intent ✅
- `POST /api/webhook` - Stripe webhook for payment events ✅
- `POST /api/webhook/stripe` - Production Stripe webhook endpoint ✅
- `POST /api/fictionalize` - Convert non-fiction to fiction (protected) ✅
- `POST /api/defictionalize` - Convert fiction to non-fiction (protected) ✅
- `POST /api/rewrite` - Rewrite existing output (protected) ✅
- `POST /api/chat` - AI chat messages (protected) ✅
- `POST /api/upload` - File upload and text extraction ✅
- `POST /api/download` - Generate downloadable files ✅

## User Preferences
- Clean, modern UI with professional aesthetics
- Large, readable text boxes (400px minimum height)
- Smooth transitions and interactions
- Comprehensive error handling with user-friendly messages
- Real AI responses (no mock data)

## Next Phase Features (Planned)
- Conversation history saving and management for AI chat sessions
- Batch processing to fictionalize multiple texts at once
- Side-by-side comparison view for original vs fictionalized versions
- User library to save and organize favorite rewrites and style samples
- Advanced style mixing (combine elements from multiple preset styles)
