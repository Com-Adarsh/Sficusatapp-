const LINKS: [string, string][] = [
  ["Resources", "/resources"], ["Opportunities", "/opportunities"], ["Support", "/support"],
  ["Aashraya", "/aashraya"], ["Sahayi", "/sahayi"], ["Samskara", "/samskara"], ["Updates", "/updates"],
];

export default function SiteFooter() {
  return (
    <footer className="footer">
      <div className="shell footergrid">
        <div>
          <strong>SFI CUSAT · Digital Student Platform</strong>
          <p>Student services, academic resources, opportunities, support and culture in one place.</p>
          <nav aria-label="Footer" className="footer-links">{LINKS.map(([l, h]) => <a key={h} href={h}>{l}</a>)}</nav>
        </div>
        <div>
          <strong>Important</strong>
          <p>Run by SFI CUSAT. Not an official website of Cochin University of Science and Technology. Official notices and decisions remain with CUSAT.</p>
        </div>
      </div>
      <div className="shell footerbottom"><span>© {new Date().getFullYear()} SFI CUSAT</span><span>English · മലയാളം</span></div>
    </footer>
  );
}
