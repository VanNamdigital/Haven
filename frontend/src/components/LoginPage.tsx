import { useEffect, useState } from 'react';
import { DatabaseIcon, FileTextIcon, ShieldIcon, UsersIcon, WorkspaceIcon } from './icons';

type LoginPageProps = {
  onLogin: () => Promise<void>;
  initError?: boolean;
};

const features = [
  { title: 'Secure file storage & versioning', Icon: DatabaseIcon, key: 'storage' },
  { title: 'Role-based access control', Icon: ShieldIcon, key: 'access' },
  { title: 'Real-time collaboration', Icon: UsersIcon, key: 'collaboration' },
  { title: 'CAD, BIM & office previews', Icon: WorkspaceIcon, key: 'preview' },
];

function EngineeringCanvas(): JSX.Element {
  return (
    <svg className="login-blueprint" viewBox="0 0 1440 960" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="blueprint-dots" width="32" height="32" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.8" fill="currentColor" />
        </pattern>
        <linearGradient id="blueprint-fade" x1="0" x2="1" y1="0" y2="1">
          <stop stopColor="#b8d9f1" stopOpacity=".02" />
          <stop offset=".52" stopColor="#b8d9f1" stopOpacity=".4" />
          <stop offset="1" stopColor="#b8d9f1" stopOpacity=".04" />
        </linearGradient>
      </defs>
      <rect width="1440" height="960" fill="url(#blueprint-dots)" opacity=".16" />
      <g className="blueprint-far" fill="none" stroke="url(#blueprint-fade)" strokeWidth=".8">
        <path d="M0 212h248l68 68h166M1040 0v170l-80 80h-92M1320 960V754l-92-92h-126M0 762h154l94-94h122" />
        <path d="M36 246h164m-150 12h138M1240 720h150m-132 12h118M1112 54v92m12-80v68" />
        <path d="M68 96h132v92H68zM80 108h108v68H80zM1300 130h84v112h-84zM1312 142h60v88h-60z" />
        <circle cx="248" cy="280" r="3" /><circle cx="1228" cy="662" r="3" />
      </g>
      <g className="blueprint-storage" fill="none" stroke="currentColor" strokeWidth="1.15">
        <path d="M111 422v-18l17-15h42l18 15v18M111 422h77v48h-77zM123 434h53M123 446h37" />
        <path d="M107 398l-18-18v-40h50v19M201 403l22-20v-44h-50v20" />
        <path d="M188 446h72v-48h40M260 446v20h42v-68h-18" />
        <path d="M292 376c0-12 10-22 22-22 8-18 34-16 40 3 15-1 22 18 12 29h-58c-9 0-16-4-16-10z" />
        <path d="M332 386v-18m-7 11 7-7 7 7" />
        <path d="M220 383h34v-28h31" strokeDasharray="3 5" />
        <circle cx="252" cy="355" r="3" /><circle cx="302" cy="398" r="3" />
        <path d="M132 496v22h96m0 0h30m-30 0v-12m30 12v-8" />
        <circle cx="228" cy="518" r="3" /><circle cx="258" cy="518" r="3" /><circle cx="288" cy="518" r="3" />
        <path d="M222 536h74" strokeDasharray="2 4" />
      </g>
      <g className="blueprint-access" fill="none" stroke="currentColor" strokeWidth="1.1">
        <path d="M1120 370l52-20 52 20v45c0 39-31 65-52 76-21-11-52-37-52-76z" />
        <path d="M1151 413l14 14 29-33" />
        <path d="M1172 350v-34m0 145v44m-52-117h-45m149 0h45" strokeDasharray="3 5" />
        <circle cx="1172" cy="316" r="15" /><circle cx="1075" cy="388" r="14" /><circle cx="1269" cy="388" r="14" />
        <path d="M1056 420c4-20 34-20 38 0M1250 420c4-20 34-20 38 0" />
        <rect x="1147" y="480" width="50" height="40" rx="6" />
        <path d="M1158 480v-10a14 14 0 0128 0v10m-14 13v10" />
        <path d="M1130 460l-20 25h24M1215 460l20 25h-24" strokeDasharray="3 5" />
      </g>
      <g className="blueprint-collaboration" fill="none" stroke="currentColor" strokeWidth="1">
        <path d="M682 166h156v192H682zM698 184h124v152H698zM714 205h74m-74 16h60m-60 16h84" />
        <path d="M698 268h124M698 284h124M698 300h82" strokeDasharray="2 4" />
        <circle cx="698" cy="184" r="7" /><circle cx="822" cy="268" r="7" /><circle cx="782" cy="336" r="7" />
        <path d="M698 184l-84-56m208 140 78 60m-120 8-70 75" strokeDasharray="3 5" />
        <circle cx="614" cy="128" r="17" /><circle cx="900" cy="328" r="17" /><circle cx="710" cy="411" r="17" />
        <path d="M590 159c4-17 43-17 48 0m238 200c4-17 43-17 48 0m-190 76c4-17 43-17 48 0" />
        <path d="M638 216l-12 18 14-3-4 13 20-23-14 3 4-8zM808 244l-12 18 14-3-4 13 20-23-14 3 4-8z" fill="currentColor" />
        <path d="M610 192c-13-10-13-29 0-39m285 159c13 10 13 29 0 39" strokeDasharray="2 5" />
      </g>
      <g className="blueprint-architecture" fill="none" stroke="currentColor" strokeWidth="1.05">
        <path d="M920 650V392l116-68 116 68v258M920 650h232M946 650V408l90-53 90 53v242" />
        <path d="M920 392h232M1036 324v326M946 448h180M946 498h180M946 548h180M946 598h180" />
        <path d="M972 425h26v23h-26zm50 0h26v23h-26zm50 0h26v23h-26zm-100 50h26v23h-26zm50 0h26v23h-26zm50 0h26v23h-26z" />
        <path d="M892 650V374M884 374h16m-16 276h16M1168 650V392m-8 0h16m-16 258h16" strokeDasharray="2 4" />
        <path d="M900 368h260m-260-7 8 7-8 7m260-14-8 7 8 7" />
        <path d="M967 683h138m-138 8h138M984 650l-62 92h204l-62-92" strokeDasharray="3 5" />
        <path d="M1240 514h92v136h-92zM1252 526h68v112h-68zM1264 540h44m-44 12h44m-44 12h32m-32 18h44m-44 12h44" />
        <path d="M1240 670h92m-92 8h92" strokeDasharray="2 4" />
        <path d="M1018 365l18-10 18 10M1018 365v20h36v-20" />
      </g>
      <g className="blueprint-dimensions" fill="none" stroke="currentColor" strokeWidth=".8">
        <path d="M900 700h272m-272-8v16m272-16v16M930 302h212m-212-8v16m212-16v16" />
        <path d="M610 468h220v158H610zM628 486h184v122H628zM642 500h52v40h-52zm68 0h52v40h-52zm-68 58h120m-120 16h160m-160 16h92" />
        <path d="M588 626h266m-266-8v16m266-16v16M600 446h244m-244-8v16m244-16v16" />
        <circle cx="640" cy="350" r="4" /><circle cx="821" cy="190" r="3" /><circle cx="934" cy="294" r="3" />
      </g>
      <path className="blueprint-scan" d="M880 286h318" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function LoginPage({ onLogin, initError = false }: LoginPageProps): JSX.Element {
  const [activeFeature, setActiveFeature] = useState<string | null>(null);
  const [loginPending, setLoginPending] = useState(false);
  const [loginError, setLoginError] = useState(initError);

  useEffect(() => {
    if (initError) {
      setLoginError(true);
    }
  }, [initError]);

  const handleLogin = async (): Promise<void> => {
    setLoginPending(true);
    setLoginError(false);
    try {
      await onLogin();
    } catch {
      setLoginError(true);
      setLoginPending(false);
    }
  };

  return (
    <main className="login-shell" data-active-feature={activeFeature ?? ''}>
      <div className="login-ambient" aria-hidden="true" />
      <EngineeringCanvas />
      <div className="login-orbit login-orbit-one" aria-hidden="true" />
      <div className="login-orbit login-orbit-two" aria-hidden="true" />

      <section className="login-panel" aria-labelledby="login-brand">
        <div className="login-brand-side">
          <header className="login-brand-header">
            <span className="login-mark"><WorkspaceIcon size={24} /></span>
            <span className="login-brand-kicker">HAVEN / WORKSPACE</span>
          </header>

          <div className="login-intro">
            <p className="login-eyebrow"><span /> ENTERPRISE CLOUD PLATFORM</p>
            <h1 id="login-brand">HAVEN</h1>
            <p className="login-subtitle">Enterprise Document Management</p>
            <p className="login-description">
              A secure home for your company’s confidential files, contracts and most important records.
            </p>
          </div>

          <ul className="login-features" aria-label="Workspace capabilities">
            {features.map(({ title, Icon, key }, index) => (
              <li
                key={key}
                className="login-feature"
                onMouseEnter={() => setActiveFeature(key)}
                onMouseLeave={() => setActiveFeature(null)}
              >
                <span className="login-feature-icon"><Icon size={19} /></span>
                <span className="login-feature-copy">
                  <span className="login-feature-index">0{index + 1} / 04</span>
                  <span className="login-feature-title">{title}</span>
                </span>
                <span className="login-feature-indicator" aria-hidden="true" />
              </li>
            ))}
          </ul>

          <div className="login-blueprint-caption" aria-hidden="true">
            <span>DOCUMENT ECOSYSTEM</span>
            <span className="login-caption-rule" />
            <span>01 — 04</span>
          </div>
        </div>

        <div className="login-auth-side">
          <div className="login-auth-topline"><span>SECURE ACCESS</span><span>01 / 01</span></div>
          <div className="login-auth-content">
            <span className="login-auth-icon"><FileTextIcon size={21} /></span>
            <p className="login-auth-eyebrow">YOUR WORKSPACE, CONNECTED</p>
            <h2>Sign in</h2>
            <p className="login-auth-description">Access your HAVEN workspace</p>
            <div className="login-auth-divider"><span>CONTINUE SECURELY</span></div>
            <button
              type="button"
              onClick={() => void handleLogin()}
              disabled={loginPending}
              className="login-submit"
            >
              <span>{loginPending ? 'Connecting…' : 'Sign in'}</span>
              <span className="login-submit-arrow" aria-hidden="true">↗</span>
            </button>
            {loginError && <p role="alert">Sign-in could not be started. Please try again.</p>}
            <p className="login-auth-hint">You’ll be redirected to your organization’s secure sign-in.</p>
          </div>
          <div className="login-security">
            <span className="login-security-icon"><ShieldIcon size={15} /></span>
            <span>Secured with OpenID Connect <span className="login-security-separator">·</span> TLS 1.3</span>
            <span className="login-security-status" aria-label="Connection secure" />
          </div>
        </div>
      </section>

      <footer className="login-footer"><span>A SECURE HOME FOR WHAT MATTERS.</span><span>HAVEN · ENTERPRISE DOCUMENTS</span></footer>
    </main>
  );
}

