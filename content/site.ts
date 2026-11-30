/**
 * Everything the site says lives in this one file.
 * Lists (facts, projects, skills, experience, profiles) can hold as many
 * entries as you like: the page lays itself out for one entry or for eight.
 */

/** One row in the project index. Leave `year`, `built`, `repo` or `demo` as "" to hide it. */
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
  name: "David Shabo",
  // one line under your name: your role and focus
  tagline: "Full stack developer, working across web applications and AI",

  // Your CV. The PDF lives in the public/ folder as resume.pdf.
  // Set to "" to hide the Resume links.
  resumeUrl: "/resume.pdf",
  resumeLabel: "Resume (PDF)",

  // shown under your name; delete one to hide it
  profiles: [{ label: "GitHub", href: "https://github.com/DavidShabo" }],

  about: {
    heading: "About",
    // the first paragraph is set large, like the opening of a magazine feature
    paragraphs: [
      "Computer Science graduate from the University of Windsor with a passion for full-stack development, AI, and problem-solving.",
      "Currently working as a Systems Analyst at Magna International, on the company's manufacturing execution system and internal full-stack applications, and open to new opportunities.",
    ],
    // short facts beside the introduction; delete any you don't need
    facts: [
      { label: "Based in", value: "Windsor, ON, Canada" },
      { label: "Focus", value: "Full-stack development and AI" },
      {
        label: "Education",
        value: "Bachelor of Computer Science (Honours), Machine Learning specialization, University of Windsor, 2026",
      },
    ],
  },

  projectsHeading: "Selected projects",
  // each project is one row in the index
  // `built` is one line on what you built yourself and what was hard about it.
  projects: [
    {
      title: "Multi-Agent RL Traffic System",
      year: "",
      description:
        "A multi-agent reinforcement learning system that simulates a driving environment with MetaDrive. Trains coordinated traffic agents with RLlib to navigate, avoid collisions, and optimize flow in a realistic simulated world.",
      built: "",
      stack: ["Python", "MetaDrive", "RLlib", "Reinforcement Learning", "Multi-Agent Systems"],
      repo: "https://github.com/DavidShabo/MARL-Traffic-System",
      demo: "",
    },
    {
      title: "Pixi",
      year: "In progress",
      description:
        "An AI harness for orchestrating and running autonomous agent workflows. Currently building the core runtime, tooling, and execution pipeline.",
      built: "",
      stack: ["Python", "AI Agents", "LLM Orchestration"],
      repo: "",
      demo: "",
    },
    {
      title: "Full Stack Password Manager",
      year: "",
      description:
        "Secure password management application with encrypted user credentials and hashed authentication. Features a React frontend and Python backend with PostgreSQL database integration.",
      built: "",
      stack: ["React", "Python", "PostgreSQL", "JavaScript", "HTML/CSS"],
      repo: "https://github.com/David-Fr-afk/Password-Manager",
      demo: "",
    },
    {
      title: "AI-Powered Dino Runner",
      year: "",
      description:
        "An AI that uses NEAT to play the Chrome Dino game on its own, applying neural networks and genetic algorithms to evolve its strategy.",
      built: "",
      stack: ["Python", "NEAT", "Machine Learning", "Neural Networks"],
      repo: "https://github.com/David-Fr-afk/Ai-plays-DINO",
      demo: "",
    },
  ] as Project[],
  // link labels used on every project
  projectLinks: { repo: "Code", demo: "Live demo" },

  skillsHeading: "Skills",
  // each group reads as one sentence: the group name, then its skills
  skills: [
    {
      group: "Languages",
      items: ["TypeScript", "Python", "JavaScript", "SQL"],
    },
    {
      group: "Frontend and web",
      items: ["React", "Next.js", "Three.js", "Angular", "HTML/CSS", "responsive design"],
    },
    {
      group: "Backend and tools",
      items: ["Node.js", "PostgreSQL", "Docker", "Git"],
    },
    {
      group: "AI and methods",
      items: ["machine learning", "reinforcement learning", "Agile development"],
    },
  ],

  // newest first
  experienceHeading: "Experience",
  experience: [
    {
      role: "Systems Analyst",
      place: "Magna International",
      period: "March 2026 – present",
      summary:
        "Work on the company's MES (Manufacturing Execution System) and develop internal full-stack applications to support manufacturing operations, using Next.js, SQL Server, C#/.NET, OPC Router and Ignition SCADA.",
    },
    {
      role: "Software Developer, intern",
      place: "Data Solutions Group",
      period: "Sep – Dec 2025",
      summary:
        "Developed an internal CRM feature to track and display customer contract renewals, with React, TypeScript, Next.js and PostgreSQL, while also providing IT support using Azure AD and ServiceNow.",
    },
    {
      role: "Full Stack Developer, intern",
      place: "Rocket Studio Innovation",
      period: "Summer 2024",
      summary:
        "Developed and enhanced a company-wide interview scheduling application, refactored code to reduce technical debt, and resolved front-end and back-end issues to improve responsiveness and reliability.",
    },
  ],

  contact: {
    heading: "Contact",
    blurb: "Let's connect and discuss opportunities.",
    email: "dvdshabo@gmail.com",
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
    notes:
      "The intro is a real-time WebGL scene built with Next.js and three.js. The sun is a custom shader, the bow’s limbs bend from a small beam solver driven by the string, and the sky and materials are photo scans from Poly Haven (CC0).",
    // a text link at the end of the note that plays the intro again
    replay: "Replay the intro",
  },
};
