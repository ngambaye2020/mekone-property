export function TopNav() {
  return (
    <nav className="site-nav site-nav-top" aria-label="MEKONE">
      <div className="site-nav-inner" style={{ fontFamily: 'Fahkwang' }}>
        <a className="site-brand" href="/">
          &nbsp;
          <img
            src="/mek.JPG"
            alt="REZOSOCIO - LIFE STYLE"
            style={{ width: 40, height: 40, borderRadius: '50%', objectFit: 'cover' }}
            className="site-logo"
          />
          &nbsp; <span style={{ fontSize: '16px', fontFamily: 'Fahkwang' }}>MEKONE, PROPERTY MANAGEMENT</span>
        </a>
      </div>
    </nav>
  );
}

export function BottomNav({ visitors }: { visitors: number | null }) {
  return (
    <nav className="site-nav site-nav-bottom" aria-label="Footer">
      <div className="site-nav-inner flex items-center justify-between gap-4">
        <a className="site-brand" href="/">
          &nbsp;
          <img
            src="/mek.JPG"
            alt="REZOSOCIO - LIFE STYLE"
            style={{ width: 40, height: 40, borderRadius: '50%', objectFit: 'cover' }}
            className="site-logo"
          />
          &nbsp; <span style={{ fontSize: '16px', fontFamily: 'Fahkwang' }}>CLEAN RENTAL WORKFLOW</span>
        </a>
        {visitors !== null && (
          <span
            role="img"
            aria-label={`${visitors.toLocaleString('en-US')} unique visitors`}
            title="Unique visitors"
            style={{ fontSize: '16px', fontFamily: 'Fahkwang' }}
          >
            {visitors.toLocaleString('en-US')}
          </span>
        )}
      </div>
    </nav>
  );
}
