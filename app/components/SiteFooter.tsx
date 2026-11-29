const GROUPS: [string, [string, string][]][] = [
  ["Study", [["Resources", "/resources"], ["Study AI", "/ai"], ["Opportunities", "/opportunities"], ["Scholarships", "/scholarships"]]],
  ["Get help", [["Support", "/support"], ["Helpdesk", "/support/helpdesk"], ["Grievances", "/support/grievance"], ["Updates", "/updates"]]],
  ["Initiatives", [["Aashraya", "/aashraya"], ["Sahayi", "/sahayi"], ["Samskara", "/samskara"], ["Search", "/search"]]],
];

export default function SiteFooter() {
  return (
    <footer className="footer">
      <div className="shell footergrid">
        <div>
          <strong>SFI CUSAT Student Platform</strong>
          <p>Notes, support, opportunities and campus initiatives for CUSAT students, in one place.</p>
          <p>Run by SFI CUSAT. This is not an official website of Cochin University of Science and Technology. Official notices and decisions remain with CUSAT.</p>
        </div>
        <div className="footer-cols">
          {GROUPS.map(([title, links]) => (
            <nav aria-label={`Footer: ${title}`} key={title}>
              <h2 className="footer-heading">{title}</h2>
              <div className="footer-links">{links.map(([label, href]) => <a key={href} href={href}>{label}</a>)}</div>
            </nav>
          ))}
        </div>
      </div>
      <div className="shell footerbottom"><span>© {new Date().getFullYear()} SFI CUSAT</span><span lang="ml">English · മലയാളം</span></div>
    </footer>
  );
}
