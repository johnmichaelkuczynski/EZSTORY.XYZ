# Design Guidelines: Non-Fiction to Fiction Converter

## Design Approach

**Selected Approach:** Design System - Modern Clean Interface
**Justification:** This is a utility-focused productivity tool requiring efficiency, clarity, and usability. The text-heavy nature demands excellent readability and clear information hierarchy.

**Core Principle:** Create a distraction-free writing and conversion environment that prioritizes content visibility while maintaining professional aesthetics.

---

## Color Palette

### Dark Mode (Primary)
- **Background:** 222 15% 8% (Deep charcoal)
- **Surface:** 222 15% 12% (Elevated surface)
- **Surface Elevated:** 222 15% 16% (Cards/boxes)
- **Border:** 222 15% 24% (Subtle divisions)
- **Text Primary:** 210 20% 98% (High contrast)
- **Text Secondary:** 215 15% 70% (Muted text)

### Light Mode
- **Background:** 0 0% 98% (Soft white)
- **Surface:** 0 0% 100% (Pure white)
- **Border:** 220 13% 85% (Subtle gray)
- **Text Primary:** 222 20% 15%
- **Text Secondary:** 220 10% 45%

### Brand & Accent Colors
- **Primary (Zhi Brand):** 250 75% 60% (Sophisticated purple-blue)
- **Primary Hover:** 250 75% 55%
- **Success:** 142 70% 45% (Green for confirmations)
- **Warning:** 38 92% 50% (Amber for notifications)

---

## Typography

### Font Stack
- **Primary:** Inter, system-ui, -apple-system, sans-serif (Clean, modern readability)
- **Monospace:** JetBrains Mono, 'Courier New', monospace (For code/technical elements)

### Type Scale
- **Display (H1):** text-4xl font-bold (36px)
- **Heading (H2):** text-2xl font-semibold (24px)
- **Subheading (H3):** text-xl font-medium (20px)
- **Body Large:** text-base (16px) - Main text boxes
- **Body:** text-sm (14px) - UI labels
- **Caption:** text-xs (12px) - Helper text

### Text Box Content
- **Font Size:** text-lg (18px) minimum for all content boxes
- **Line Height:** leading-relaxed (1.625) for optimal readability
- **Letter Spacing:** tracking-normal

---

## Layout System

### Spacing Primitives
**Core Units:** Use Tailwind units of **4, 6, 8, 12, 16** for consistent rhythm
- Small gaps: gap-4, p-4 (1rem)
- Medium spacing: p-6, gap-6 (1.5rem) 
- Standard padding: p-8, py-8 (2rem)
- Large sections: py-12, gap-12 (3rem)
- Major separations: py-16 (4rem)

### Grid Structure
- **Main Container:** max-w-7xl mx-auto px-6
- **Text Boxes Layout:** 2x2 grid on desktop (lg:grid-cols-2), stack on mobile
- **Box Dimensions:** Each box min-h-[400px] with overflow-y-auto
- **Chat Interface:** Full-width at bottom, max-h-[500px] with scroll

---

## Component Library

### Primary Components

**Text Input Boxes (1-4)**
- Background: Surface elevated with subtle border
- Padding: p-6 internal spacing
- Border: border-2 focus state with primary color
- Corner Radius: rounded-xl (12px)
- Shadow: shadow-lg on focus
- Placeholder: text-secondary italic
- Scrollbar: Custom styled, subtle on dark mode

**Action Buttons**
- **Primary (Fictionalize):** bg-primary text-white px-8 py-3 rounded-lg font-medium
- **Secondary (Copy, Download):** bg-surface border-2 hover:bg-surface-elevated
- **Icon Buttons:** p-2 rounded-lg hover:bg-surface
- **Size:** Generous touch targets (min 44px height)

**AI Model Selector**
- Dropdown with custom Zhi branding
- Radio button style selection
- Icons for each model (Zhi 1-4)
- Highlight selected with primary color accent

**Style Presets Dropdown**
- Searchable select menu
- Preview on hover (first 100 chars)
- Categorized: Classic, Modern, Genre-specific
- Clear visual indicator for custom vs preset

**File Upload Zone**
- Dashed border drag-and-drop area
- Upload icon with supporting text
- File type badges (PDF, TXT, WORD)
- Progress indicator for uploads

**Chat Interface**
- Message bubbles: User (primary color) vs AI (surface elevated)
- Input bar: Sticky bottom with send button
- Transfer buttons: Clear icons to move content to/from boxes
- Auto-scroll to latest message

### Navigation & Header
- Top bar: App logo "Zhi Fiction Converter", model selector, settings
- Breadcrumb/status indicator showing current model
- Minimal, fixed header (h-16) with backdrop blur

### Utility Components
- **Loading States:** Skeleton loaders matching box dimensions
- **Notifications:** Toast messages top-right corner
- **Modals:** Settings, help documentation overlays
- **Tooltips:** Contextual help on hover (200ms delay)

---

## Visual Hierarchy & Layout Flow

### Page Structure (Top to Bottom)
1. **Header Bar** (h-16): Model selector, branding, settings
2. **Main Grid** (2x2): Four text boxes with labels and actions
   - Box 1 (Input) | Box 2 (Instructions)
   - Box 3 (Style) | Box 4 (Output)
3. **Fictionalize Button**: Centered between grid and chat, prominent
4. **AI Chat Interface**: Full-width collapsible section

### Visual Separations
- Subtle dividers (1px border-t) between major sections
- Generous whitespace (py-12) between grid and chat
- Clear box labels (font-semibold text-sm mb-2) above each text area
- Action buttons grouped logically (Download/Copy above Box 4)

---

## Interaction Patterns

### Micro-interactions
- Button press: Scale down slightly (scale-95) on active
- Focus states: 2px primary color ring with offset
- Hover states: Subtle background lift (bg-opacity change)
- File upload: Pulsing border on drag-over
- Success feedback: Brief green highlight on copy/download

### Content Transfer
- Dedicated arrow icons (→) to show direction of content flow
- One-click transfers between chat ↔ Box 1 and Box 4 ↔ chat
- Visual feedback (highlight destination) during transfer

### Scroll Behavior
- Smooth scroll within boxes
- Sticky headers for long content
- Scroll-to-top button appears after 300px scroll in boxes

---

## Responsive Behavior

### Desktop (lg: 1024px+)
- 2x2 grid layout for boxes
- Side-by-side chat and controls
- Full feature set visible

### Tablet (md: 768px)
- 2x1 grid (stack Box 1-2, then 3-4)
- Condensed controls
- Chat interface full-width

### Mobile (base: <768px)
- Single column stack
- Boxes: min-h-[300px] to save vertical space
- Collapsible sections for instructions/style
- Bottom sheet chat interface

---

## Accessibility & Polish

### Focus Management
- Clear tab order: Box 1 → 2 → 3 → Style dropdown → Fictionalize → Box 4 → Chat
- Skip links for keyboard users
- ARIA labels on all interactive elements

### Reading Experience
- Text boxes: Comfortable line length (max-w-prose within boxes)
- High contrast ratios (WCAG AAA where possible)
- Dark mode consistency across all form inputs
- Reduced motion preference respected

### Performance
- Lazy load style preset content
- Debounced auto-save in boxes (500ms)
- Optimistic UI updates for transfers
- Loading states for AI generation

---

## Brand Expression

**Zhi Identity:**
- Wordmark: Custom typography with subtle gradient
- Model badges: Each Zhi 1-4 has subtle color variation (hue shift of primary)
- Professional yet approachable tone
- Eastern wisdom meets modern AI aesthetics

**Iconography:**
- Use Heroicons (outline style) for clean, consistent icons
- Custom Zhi logo for branding
- Symbolic icons for style presets (quill, typewriter, etc.)