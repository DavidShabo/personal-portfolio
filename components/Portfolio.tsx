import { site } from "@/content/site";
import ReplayButton from "./ReplayButton";

/**
 * The portfolio: a wall of marble with a name cut into it.
 * One 12-column grid runs through every section, but each section uses it
 * differently: About pairs the introduction with facts and skills, the
 * project index puts the work on the left and stack and links on the right,
 * and Experience keeps its dates in the margin.
 */
export default function Portfolio() {
  const { about, projects, skills, experience, contact, nav, footer, profiles } = site;
  const mail = `mailto:${contact.email}`;

  // Resume and profile links, shown once, under the name
  const quickLinks = [
    ...(site.resumeUrl ? [{ label: site.resumeLabel, href: site.resumeUrl }] : []),
    ...profiles.filter((p) => p.href),
  ];

  return (
    <div className="site">
      <a className="skip-link" href="#content">
        Skip to content
      </a>

      <header className="masthead wrap">
        <a className="masthead-name" href="#top">
          {site.name}
        </a>
        <nav aria-label="Sections">
          <ul className="masthead-links">
            <li><a href="#about">{nav.about}</a></li>
            <li><a href="#projects">{nav.projects}</a></li>
            <li><a href="#skills">{nav.skills}</a></li>
            <li><a href="#experience">{nav.experience}</a></li>
            <li><a href="#contact">{nav.contact}</a></li>
          </ul>
        </nav>
      </header>

      <main id="content" tabIndex={-1}>
        <section id="top" className="hero wrap" aria-labelledby="hero-name">
          <h1 id="hero-name" className="hero-name carved">
            {site.name}
          </h1>
          <p className="hero-role">{site.tagline}</p>
          {quickLinks.length > 0 && (
            <ul className="hero-links" aria-label="Resume and profiles">
              {quickLinks.map((link) => (
                <li key={link.label}>
                  <a className="text-link" href={link.href}>
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="wrap" aria-hidden="true">
          <div className="meander" />
        </div>

        <section id="about" className="section about wrap" aria-labelledby="about-h">
          <h2 id="about-h" className="section-head">
            {about.heading}
          </h2>
          <div className="about-text">
            {about.paragraphs.map((p, i) => (
              <p key={i} className={i === 0 ? "standfirst" : "body-text"}>
                {p}
              </p>
            ))}
          </div>
          <div className="about-side">
            {about.facts.length > 0 && (
              <dl className="facts">
                {about.facts.map((fact) => (
                  <div key={fact.label} className="fact">
                    <dt>{fact.label}</dt>
                    <dd>{fact.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <section id="skills" className="skills" aria-labelledby="skills-h">
              <h3 id="skills-h" className="sub-head">
                {site.skillsHeading}
              </h3>
              {skills.map((skill) => (
                <p key={skill.group} className="skill">
                  <span className="skill-group">{skill.group}.</span> {skill.items.join(", ")}.
                </p>
              ))}
            </section>
          </div>
        </section>

        <section id="projects" className="section wrap" aria-labelledby="projects-h">
          <h2 id="projects-h" className="section-head">
            {site.projectsHeading}
          </h2>
          <ol className="rows">
            {projects.map((project, i) => (
              <li key={i} className="row project">
                <div className="project-main">
                  <h3 className="project-title">
                    {project.title}
                    {project.year && <span className="project-year">{project.year}</span>}
                  </h3>
                  <p className="body-text">{project.description}</p>
                  {project.built && <p className="body-text project-built">{project.built}</p>}
                </div>
                <div className="project-side">
                  {project.stack.length > 0 && (
                    <p className="project-stack">
                      <span className="visually-hidden">Built with: </span>
                      {project.stack.join(", ")}
                    </p>
                  )}
                  {(project.repo || project.demo) && (
                    <p className="project-links">
                      {project.repo && (
                        <a className="text-link" href={project.repo}>
                          {site.projectLinks.repo}
                          <span className="visually-hidden"> for {project.title}</span>
                        </a>
                      )}
                      {project.demo && (
                        <a className="text-link" href={project.demo}>
                          {site.projectLinks.demo}
                          <span className="visually-hidden"> of {project.title}</span>
                        </a>
                      )}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section id="experience" className="section wrap" aria-labelledby="experience-h">
          <h2 id="experience-h" className="section-head">
            {site.experienceHeading}
          </h2>
          <ol className="rows">
            {experience.map((job, i) => (
              <li key={i} className="row job">
                <p className="job-period">{job.period}</p>
                <div className="job-main">
                  <h3 className="job-role">{job.role}</h3>
                  <p className="job-place">{job.place}</p>
                  <p className="body-text">{job.summary}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section id="contact" className="section contact wrap" aria-labelledby="contact-h">
          <h2 id="contact-h" className="section-head">
            {contact.heading}
          </h2>
          <div className="contact-main">
            <p className="body-text">{contact.blurb}</p>
            <p className="contact-email">
              <a className="text-link" href={mail}>
                {contact.email}
              </a>
            </p>
          </div>
        </section>
      </main>

      <footer className="colophon wrap">
        <div className="colophon-body">
          <h2 className="sub-head">{footer.notesHeading}</h2>
          <p className="body-text">
            {footer.notes} <ReplayButton label={footer.replay} />
          </p>
        </div>
      </footer>
    </div>
  );
}
