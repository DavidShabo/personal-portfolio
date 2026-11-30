# Portfolio

A Next.js portfolio with a three.js intro: draw the bow, shoot the arrow into the sun, arrive at the page.

## Run it

Needs Node.js 20 or newer. Run these inside this folder (the one with `package.json`).

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. The intro plays on a first visit only; add `?intro` to the address
(http://localhost:3000/?intro) or use "Replay the intro" in the footer to see it again.

## Put your content in

Everything the site says is in **`content/site.ts`**. Replace each `[bracketed prompt]` with your own text.
Lists (projects, skills, experience, links) take as many entries as you like, and any optional field left
as `""` is hidden.

For the Resume link, save your PDF as `public/resume.pdf` (or set `resumeUrl` to `""` to hide the link).

## Publish it

The simplest route is Vercel (free):

1. Put this folder in a GitHub repository.
2. At vercel.com, choose "Add New Project", import the repository, and accept the defaults.

Or build and serve it yourself:

```bash
npm run build
```

```bash
npm start
```

## Where things are

| Path | What it is |
|---|---|
| `content/site.ts` | All the text on the site |
| `components/Portfolio.tsx`, `app/globals.css` | The portfolio page and its styling |
| `components/intro/Intro.tsx` | Intro overlay text, skip button, first-visit logic |
| `components/intro/scene.ts` | Sets up the renderer and wires the parts together |
| `components/intro/director.ts`, `framing.ts` | Camera moves, input, the flight, idle demo and auto-fire |
| `components/intro/sun.ts`, `post.ts` | The sun shader and final image grading |
| `components/intro/environment/` | Terrace, ruins, props, lights |
| `components/intro/landscape/` | Sky, mountains, cloud sea, birds |
| `components/intro/bow/` | Bow limb solver, string, arrow, their textures |
| `components/intro/math.ts`, `glsl.ts` | Shared maths and shader helpers |
| `public/assets/` | Scanned textures, sky and models |

## Credits

Textures, sky and scanned models are from Poly Haven (CC0). The full list is in
`public/assets/intro/CREDITS.md`. The code is MIT licensed (see `LICENSE`; put your name in it).
