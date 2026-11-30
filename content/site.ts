/**
 * Everything the site says lives in this one file.
 * Replace each [bracketed prompt] with your own words and save.
 * Lists (facts, projects, skills, experience, profiles) can hold as many
 * entries as you like: the page lays itself out for one entry or for eight.
 */

/** One row in the project index. Leave `repo` or `demo` as "" to hide that link. */
export interface Project {
  title: string;
  year: string;
  description: string;
  built: string;
  stack: string[];
  repo: string;
  demo: string;
}

export const site = {
  // the intro greeting, the large name at the top of the page and the browser tab
  name: "[Your full name]",
  // one line under your name: the role you are applying for and your focus
  tagline: "[Your role and focus, e.g. Software engineer, backend and distributed systems]",

  // Your CV. Drop the PDF into the public/ folder as resume.pdf (or change
  // this path to match the file name). Set to "" to hide the Resume links.
  resumeUrl: "/resume.pdf",
  resumeLabel: "Resume (PDF)",

  // shown under your name; delete one to hide it
  profiles: [
    { label: "GitHub", href: "https://github.com/[your-username]" },
    { label: "LinkedIn", href: "https://www.linkedin.com/in/[your-profile]" },
  ],

  about: {
    heading: "About",
    // the first paragraph is set large, like the opening of a magazine feature
    paragraphs: [
      "[Two or three sentences on what kind of engineer you are: the problems you like, the scale you have worked at, and what you build best.]",
      "[A second paragraph on your background (degree, bootcamp, self-taught, career change), what you care about in code, and the role you are looking for next.]",
    ],
    // short facts beside the introduction; delete any you don't need
    facts: [
      { label: "Based in", value: "[Your city]" },
      { label: "Focus", value: "[e.g. Backend, frontend, infrastructure]" },
      { label: "Open to", value: "[e.g. Full-time, remote or hybrid]" },
    ],
  },

  projectsHeading: "Selected projects",
  // newest first; each project is one row in the index
  // `built` is one line on what you built yourself and what was hard about it.
  projects: [
    {
      title: "[Project name]",
      year: "[Year]",
      description: "[What it is, who uses it, and the one result you are proudest of, e.g. users, speed-up, uptime.]",
      built: "[What you built yourself and the hardest problem you solved along the way.]",
      stack: ["[Language]", "[Framework]", "[Database]", "[Hosting or infra]"],
      repo: "https://github.com/[your-username]/[repo]",
      demo: "https://[live-url]",
    },
    {
      title: "[Project name]",
      year: "[Year]",
      description: "[What it is, who uses it, and the one result you are proudest of.]",
      built: "[What you built yourself and the hardest problem you solved along the way.]",
      stack: ["[Language]", "[Framework]", "[Database]"],
      repo: "https://github.com/[your-username]/[repo]",
      demo: "https://[live-url]",
    },
    {
      title: "[Project name]",
      year: "[Year]",
      description: "[What it is, who uses it, and the one result you are proudest of.]",
      built: "[What you built yourself and the hardest problem you solved along the way.]",
      stack: ["[Language]", "[Library or tool]"],
      repo: "https://github.com/[your-username]/[repo]",
      demo: "", // no live version: the link is hidden
    },
  ] as Project[],
  // link labels used on every project
  projectLinks: { repo: "Code", demo: "Live demo" },

  skillsHeading: "Skills",
  // each group reads as one sentence: the group name, then its skills
  skills: [
    {
      group: "Languages",
      items: ["[The language you know best]", "[Another you use at work]", "[One you are learning now]"],
    },
    {
      group: "Frameworks and libraries",
      items: ["[e.g. React]", "[e.g. Node.js or Django]", "[e.g. a testing library]"],
    },
    {
      group: "Infrastructure and tools",
      items: ["[e.g. PostgreSQL]", "[e.g. Docker or Kubernetes]", "[e.g. AWS, GCP or CI you have set up]"],
    },
  ],

  // newest first
  experienceHeading: "Experience",
  experience: [
    {
      role: "[Your current job title]",
      place: "[Company or school]",
      period: "[2023 – present]",
      summary: "[One or two sentences on what you own, the stack, and one measurable thing you shipped or improved.]",
    },
    {
      role: "[Previous job title]",
      place: "[Company or school]",
      period: "[2020 – 2023]",
      summary: "[One or two sentences on what you built there and what you learned.]",
    },
  ],

  contact: {
    heading: "Contact",
    blurb: "[One line on what you would like to hear about, e.g. engineering roles, interviews, or a project you want help with.]",
    email: "[you@yourdomain.com]",
  },

  // labels for the navigation
  nav: {
    about: "About",
    projects: "Projects",
    skills: "Skills",
    experience: "Experience",
    contact: "Contact",
  },

  footer: {
    notesHeading: "Notes on this site",
    // Make this true to your own involvement before you publish it.
    notes:
      "The intro is a real-time WebGL scene built with Next.js and three.js. I designed and directed it and built it with AI coding agents: I set the art direction, reviewed each pass and made the calls on scope and performance. The sun is a hand-written shader, the bow’s limbs bend from a small beam solver driven by the string, and the sky and materials are photo scans from Poly Haven (CC0).",
    // a text link at the end of the note that plays the intro again
    replay: "Replay the intro",
  },
};
