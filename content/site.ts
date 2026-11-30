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
  tagline: "Software engineer, working across full-stack applications and AI",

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
      { label: "Focus", value: "Full-stack development, local LLMs and reinforcement learning" },
      {
        label: "Education",
        value: "Bachelor of Computer Science, Artificial Intelligence specialization, University of Windsor",
      },
    ],
  },

  projectsHeading: "Selected projects",
  // each project is one row in the index
  // `built` is one line on what you built yourself and what was hard about it.
  projects: [
    {
      title: "Thinker",
      year: "In progress",
      description:
        "An inference-time reasoning controller for local LLMs: a plug-in that cuts wasted thinking tokens in local reasoning models while leaving the base weights untouched. Prototyped on a 27B Qwen-based model running through llama.cpp across two Intel Arc GPUs.",
      built:
        "Implemented a DEER-style early-exit loop that forces trial answers during thinking, reads confidence from token probabilities, and stops reasoning after three consecutive matching answers. Checks are placed on a budget schedule from a predicted thinking length, with peek history kept in a chained tree.",
      stack: ["Python", "llama.cpp", "GGUF", "Intel Arc (SYCL/Vulkan)"],
      repo: "",
      demo: "",
    },
    {
      title: "Multi-Agent Traffic Simulation",
      year: "",
      description:
        "A multi-intersection traffic simulation where cooperative car and traffic light agents learn driving policies and intersection timing through reinforcement learning.",
      built:
        "Designed custom reward structures and RLlib/Gym-compatible pipelines for scalable training, logging, and tuning.",
      stack: ["Python", "RLlib", "MetaDrive", "Multi-Agent RL"],
      repo: "https://github.com/DavidShabo/MARL-Traffic-System",
      demo: "",
    },
    {
      title: "Local LLM Deployment and Agent Integration",
      year: "",
      description:
        "Pre-trained open-weight models deployed locally with llama.cpp and served through an OpenAI-compatible API on an Intel Arc Pro B60 GPU, with a pipeline and agent harness that lets a large agentic model delegate tasks to the local model.",
      built:
        "Implemented speculative decoding with a DFlash2 draft model paired with Qwen3.8-27B, and tuned GPU layer offloading, context length and batch size to raise throughput from 8 to 44 tokens/sec (5.5x). The harness handles request routing, structured output parsing, and error handling.",
      stack: ["Python", "llama.cpp", "Speculative Decoding", "PowerShell"],
      repo: "",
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
      items: ["TypeScript", "SQL", "Python", "JavaScript", "HTML/CSS", "Java", "C", "C#"],
    },
    {
      group: "Frameworks and libraries",
      items: ["React", "Next.js", "Three.js", "Angular", "NEAT", ".NET"],
    },
    {
      group: "AI/ML",
      items: ["RLlib", "LLM APIs (OpenAI, Anthropic)", "reinforcement learning", "multi-agent RL (MARL)"],
    },
    {
      group: "Data and integration",
      items: ["SQL Server", "OPC Router", "PostgreSQL", "REST APIs", "JSON", "Ignition"],
    },
    {
      group: "Tools and methods",
      items: ["Git", "VS Code", "Agile", "OOP", "MVC"],
    },
  ],

  // newest first
  experienceHeading: "Experience",
  experience: [
    {
      role: "Systems Analyst",
      place: "Magna International · Windsor, ON",
      period: "Mar 2026 – present",
      summary:
        "Build full-stack internal tooling for manufacturing operations, including a real-time tank monitoring dashboard in Next.js, and maintain the SQL Server databases and stored procedures behind MES and SAP production workflows. Implemented OPC Router integrations connecting plant-floor systems to internal services over REST APIs, added JWT-based authentication with httpOnly cookies and custom HMAC middleware, and rewrote an external auto scheduler as an internal application, saving the company $10,000 annually.",
    },
    {
      role: "Software Developer, intern",
      place: "Data Solutions Group · Chesterfield, MO (remote)",
      period: "Sep – Dec 2025",
      summary:
        "Built backend queries and logic surfacing customer services approaching renewal in an internal sales CRM, and standardized contract data so renewal dates and service details stayed consistent. Updated frontend views to show upcoming renewals in filtered tables and dashboards, validated against real data.",
    },
    {
      role: "Full Stack Developer, intern",
      place: "Rocket Studio Innovation · Windsor, ON",
      period: "Summer 2024",
      summary:
        "Developed and enhanced a company-wide interview scheduling application, adding status-based color coding, chronological ordering, and calendar-based lookup.",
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
