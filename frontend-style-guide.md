# Frontend Style Guide

## Design Direction

The first version is a single-purpose briefing console, not a marketing landing page. The first screen should let the user send today's briefing immediately, inspect the generation state, and preview the resulting email.

The interface should feel like a compact editorial desk: calm, information-dense, precise, and readable in the morning. It should avoid oversized hero layouts, decorative cards, and vague product copy.

## Product Mood

Keywords:

- Editorial
- Fast
- Trustworthy
- Global
- Operational
- Morning-focused

The page should feel closer to a newsroom control panel than a newsletter signup page.

## First Screen Layout

The first viewport should contain the actual workflow:

1. Header bar with product name, current Beijing date, and system status.
2. Main send panel with recipient email input and a primary send button.
3. Progress rail showing the current step: search, generate, render, send.
4. Brief preview area split into three columns: Tech, World, Football.
5. Result panel showing success, failure, and returned email ID.

Desktop layout:

- Use a two-column layout.
- Left column: send controls and execution status.
- Right column: briefing preview.
- Keep controls visible without scrolling on common laptop screens.

Mobile layout:

- Stack controls first, preview second.
- Keep the send button visible near the email field.
- Avoid horizontal scrolling.

## Typography

Use a bilingual editorial pairing.

- Display and section titles: `Noto Serif SC`, `Source Han Serif SC`, `Songti SC`, serif.
- UI, forms, buttons, and dense text: `IBM Plex Sans`, `Noto Sans SC`, `Microsoft YaHei`, sans-serif.
- Code, IDs, timestamps, logs: `JetBrains Mono`, `SFMono-Regular`, Consolas, monospace.

Rules:

- Do not use viewport-based font scaling.
- Do not use negative letter spacing.
- Keep button text short.
- Use tabular numbers for dates, times, and IDs.
- Use serif type only where it improves editorial hierarchy.

## Color System

The palette should avoid a single-hue look. Use a neutral paper base, strong ink text, and three restrained signal colors for content categories.

Core colors:

- Ink: near-black text and primary UI.
- Paper: warm off-white page background.
- Mist: cool gray panels and borders.
- Tech: cobalt blue.
- World: deep green.
- Football: pitch red.
- Warning: amber.
- Danger: crimson.

Usage rules:

- The page background uses Paper.
- Primary text uses Ink.
- Panels use Paper or Mist, not pure white everywhere.
- Category accents are used as labels, borders, icons, and small highlights.
- Large gradients are not part of the base style.
- Purple should not be used as a dominant UI color.

## Components

### Header

The header is a narrow operational bar.

Required items:

- Product name.
- Current date.
- Environment label when in development.
- Last send status when available.

### Send Panel

The send panel is the primary interaction area.

Required controls:

- Recipient email input.
- Primary send button.
- Inline validation message.
- Loading state.
- Last result state.

The button should remain stable in size across idle, loading, success, and error states.

### Progress Rail

Use four fixed steps:

- Search
- Generate
- Render
- Send

Each step has these states:

- Pending
- Active
- Done
- Failed

### Brief Preview

Preview should be structured, not decorative.

Each category section should show:

- Category label.
- 3 to 5 headlines.
- Short summary.
- Source link.

On desktop, the three categories can appear as columns. On mobile, they become stacked sections.

### Result Panel

Result messages should be direct and technical enough for testing.

Examples:

- `Sent: email_abc123`
- `DeepSeek response was not valid JSON`
- `Missing RESEND_API_KEY`

Avoid vague error messages.

## Spacing

Use a 4px-based spacing scale.

- `--space-1`: 4px
- `--space-2`: 8px
- `--space-3`: 12px
- `--space-4`: 16px
- `--space-5`: 20px
- `--space-6`: 24px
- `--space-8`: 32px
- `--space-10`: 40px
- `--space-12`: 48px

Rules:

- Compact controls use 8px to 12px gaps.
- Major layout sections use 24px to 40px gaps.
- Do not create nested cards.
- Do not use decorative empty spacing when the screen should show useful status or preview content.

## Radius And Borders

Cards and panels should use small, practical radius values.

- Small controls: 4px
- Panels: 6px
- Repeated content cards: 8px maximum
- Pills and badges: 999px only when the shape communicates status or category

Borders should be visible but quiet. Prefer 1px borders using the Mist color scale.

## Shadows

Use shadows sparingly.

Allowed:

- One low shadow for elevated panels.
- Focus rings for keyboard navigation.
- No heavy floating shadows.

## Motion

Motion should clarify process state.

Allowed:

- Button loading spinner.
- Progress step transition.
- Preview fade-in after generation.
- Error shake is not recommended.

Rules:

- Respect `prefers-reduced-motion`.
- Keep transitions under 180ms for controls.
- Use motion only on state changes.

## Accessibility

Minimum standard:

- All controls must be keyboard accessible.
- Visible focus states are required.
- Color must not be the only state indicator.
- Form errors must be connected to the input.
- Button loading state must expose `aria-busy`.
- Success and error messages should use `aria-live`.

## CSS Architecture

Use this structure when the Next.js app is created:

```text
app/globals.css
styles/design-tokens.css
styles/base.css
styles/components.css
```

First version can import only `design-tokens.css` into `globals.css`, then add component styles as the UI grows.

Naming rules:

- Use semantic class names for reusable UI: `.send-panel`, `.brief-preview`, `.progress-rail`.
- Use data attributes for states: `[data-state="active"]`, `[data-status="error"]`.
- Avoid one-off class names that encode visual values.
- Keep API status names aligned with UI states.

## Tailwind Usage

Tailwind can be used for layout speed, but design tokens remain the source of truth.

Rules:

- Map CSS variables into Tailwind theme values later.
- Avoid arbitrary colors in component markup.
- Avoid long class strings for complex components.
- Extract repeated patterns into components.

## Responsive Breakpoints

Use these breakpoints:

- Mobile: below 640px
- Tablet: 640px to 1023px
- Desktop: 1024px and above
- Wide: 1280px and above

Layout behavior:

- Below 640px: single column.
- 640px to 1023px: stacked sections with denser preview.
- 1024px and above: two-column console layout.
- 1280px and above: constrain content width, do not stretch lines too wide.

## Email Preview Considerations

The web preview and email HTML do not need identical CSS, but they should share the same content hierarchy:

- Date
- Opening summary
- Tech
- World
- Football
- Final takeaway
- Sources

Email styling must be more conservative:

- Inline CSS where needed.
- Table-safe layout if necessary.
- No interactive states.
- No external font dependency.

