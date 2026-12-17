import SecondaryButton from './components/SecondaryButton';

export default function Home() {
  const commands = [
    {
      cmd: '/part-time',
      title: '파트타임 기록',
      desc: '프로젝트, 날짜, 장소, 태스크 코드를 선택해 근무 시간을 빠르게 입력합니다.',
      icon: (
        <svg
          aria-hidden="true"
          fill="none"
          height="22"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
          viewBox="0 0 24 24"
          width="22"
        >
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      ),
      color: '#10B981',
    },
    {
      cmd: '/part-time edit',
      title: '기록 수정',
      desc: '이미 제출한 파트타임 근무 기록을 선택해 내용을 수정하거나 삭제합니다.',
      icon: (
        <svg
          aria-hidden="true"
          fill="none"
          height="22"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
          viewBox="0 0 24 24"
          width="22"
        >
          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
        </svg>
      ),
      color: '#34D399',
    },
    {
      cmd: '/part-time my-hour',
      title: '내 근무 현황',
      desc: '이번 달 파트타임 근무 기록 전체를 테이블 형태로 슬랙에서 바로 확인합니다.',
      icon: (
        <svg
          aria-hidden="true"
          fill="none"
          height="22"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
          viewBox="0 0 24 24"
          width="22"
        >
          <rect height="18" rx="2" ry="2" width="18" x="3" y="3" />
          <line x1="3" x2="21" y1="9" y2="9" />
          <line x1="3" x2="21" y1="15" y2="15" />
          <line x1="9" x2="9" y1="9" y2="21" />
        </svg>
      ),
      color: '#6EE7B7',
    },
    {
      cmd: '/request-overtime',
      title: '초과근무 신청',
      desc: '야근·주말 근무 시간과 사유를 입력해 초과근무 승인 요청을 즉시 전송합니다.',
      icon: (
        <svg
          aria-hidden="true"
          fill="none"
          height="22"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
          viewBox="0 0 24 24"
          width="22"
        >
          <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
        </svg>
      ),
      color: '#F97316',
    },
  ];

  const steps = [
    {
      num: '01',
      title: '슬랙에 앱 추가',
      desc: '워크스페이스에 팀민트 Slack 앱을 설치합니다. 별도 로그인 없이 바로 사용 가능합니다.',
    },
    {
      num: '02',
      title: '명령어로 시간 입력',
      desc: '슬랙 메시지 창에 명령어를 입력하면 모달이 열립니다. 프로젝트와 시간을 선택하세요.',
    },
    {
      num: '03',
      title: 'Google Sheets 자동 동기화',
      desc: '제출 즉시 Google Sheets에 기록됩니다. 팀 관리자는 실시간으로 현황을 확인할 수 있습니다.',
    },
  ];

  const projects = ['Craver', 'LG', 'Encar', 'GlobalTeam'];

  return (
    <div
      className="relative min-h-screen overflow-hidden"
      style={{ background: 'var(--bg-primary)', fontFamily: 'var(--font-jakarta), system-ui, sans-serif' }}
    >
      {/* Background glows */}
      <div
        className="glow-blob"
        style={{
          width: 600,
          height: 600,
          background: '#10B981',
          top: -200,
          right: -100,
        }}
      />
      <div
        className="glow-blob"
        style={{
          width: 400,
          height: 400,
          background: '#F97316',
          bottom: 200,
          left: -150,
          opacity: 0.08,
        }}
      />

      {/* Nav */}
      <header className="relative z-10 mx-auto flex items-center justify-between px-6 py-5" style={{ maxWidth: 1120 }}>
        <div className="flex items-center gap-3">
          <div
            className="flex h-8 w-8 items-center justify-center rounded-lg"
            style={{ background: 'var(--color-mint)', boxShadow: '0 0 16px rgba(16,185,129,0.4)' }}
          >
            <svg aria-hidden="true" fill="white" height="16" viewBox="0 0 24 24" width="16">
              <path d="M5 3l3.057-3 11.943 12-11.943 12-3.057-3 9-9z" />
            </svg>
          </div>
          <span
            style={{ color: 'var(--text-primary)', fontWeight: 700, fontSize: '0.95rem', letterSpacing: '-0.01em' }}
          >
            팀민트 Global Team
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="badge-mint font-600 hidden items-center gap-1.5 px-3 py-1 text-xs sm:inline-flex">
            <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: 'var(--color-mint)' }} />
            Slack App
          </span>
        </div>
      </header>

      {/* Hero */}
      <section className="relative z-10 mx-auto px-6 pt-16 pb-24 text-center" style={{ maxWidth: 760 }}>
        <div className="fade-up fade-up-1 mb-6 flex justify-center">
          <span className="badge-mint font-500 inline-flex items-center gap-2 px-4 py-1.5 text-sm">
            <svg
              aria-hidden="true"
              fill="none"
              height="14"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              viewBox="0 0 24 24"
              width="14"
            >
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.85 13a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 3.77 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l.91-.91a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 17.18v-.26z" />
            </svg>
            Slack으로 바로 사용하세요
          </span>
        </div>

        <h1
          className="fade-up fade-up-2"
          style={{
            fontSize: 'clamp(2.4rem, 6vw, 3.8rem)',
            fontWeight: 800,
            lineHeight: 1.15,
            letterSpacing: '-0.03em',
            textWrap: 'balance',
            color: 'var(--text-primary)',
            marginBottom: '1.5rem',
          }}
        >
          팀민트 Global Team <span className="text-gradient">(VN)</span>
        </h1>

        <p
          className="fade-up fade-up-3"
          style={{
            fontSize: '1.15rem',
            lineHeight: 1.75,
            color: 'var(--text-muted)',
            maxWidth: 560,
            margin: '0 auto 2.5rem',
            textWrap: 'pretty',
          }}
        >
          초과근무 및 파트타임 근무 시간을 쉽게 기록하고 관리할 수 있는 슬랙 앱입니다.
        </p>

        <div className="fade-up fade-up-4 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <button
            className="btn-cta inline-flex cursor-pointer items-center gap-2.5 px-7 py-3.5 text-base"
            type="button"
          >
            <svg aria-hidden="true" fill="white" height="20" viewBox="0 0 122.8 122.8" width="20">
              <path d="M25.8 77.6c0 7.1-5.8 12.9-12.9 12.9S0 84.7 0 77.6s5.8-12.9 12.9-12.9h12.9v12.9zm6.5 0c0-7.1 5.8-12.9 12.9-12.9s12.9 5.8 12.9 12.9v32.3c0 7.1-5.8 12.9-12.9 12.9s-12.9-5.8-12.9-12.9V77.6zM45.2 25.8c-7.1 0-12.9-5.8-12.9-12.9S38.1 0 45.2 0s12.9 5.8 12.9 12.9v12.9H45.2zm0 6.5c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9H12.9C5.8 58.1 0 52.3 0 45.2s5.8-12.9 12.9-12.9h32.3zM97 45.2c0-7.1 5.8-12.9 12.9-12.9s12.9 5.8 12.9 12.9-5.8 12.9-12.9 12.9H97V45.2zm-6.5 0c0 7.1-5.8 12.9-12.9 12.9s-12.9-5.8-12.9-12.9V12.9C64.7 5.8 70.5 0 77.6 0s12.9 5.8 12.9 12.9v32.3zM77.6 97c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9-12.9-5.8-12.9-12.9V97h12.9zm0-6.5c-7.1 0-12.9-5.8-12.9-12.9s5.8-12.9 12.9-12.9h32.3c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9H77.6z" />
            </svg>
            슬랙에 추가하기
          </button>
          <SecondaryButton>
            명령어 보기
            <svg
              aria-hidden="true"
              fill="none"
              height="16"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              viewBox="0 0 24 24"
              width="16"
            >
              <line x1="5" x2="19" y1="12" y2="12" />
              <polyline points="12 5 19 12 12 19" />
            </svg>
          </SecondaryButton>
        </div>

        {/* Supported projects */}
        <div className="fade-up fade-up-4 mt-10 flex flex-wrap items-center justify-center gap-2">
          <span style={{ color: 'var(--text-dim)', fontSize: '0.8rem' }}>지원 프로젝트:</span>
          {projects.map((p) => (
            <span
              className="font-500 rounded-md px-2.5 py-0.5 text-xs"
              key={p}
              style={{
                background: 'rgba(255,255,255,0.05)',
                border: '1px solid var(--border)',
                color: 'var(--text-muted)',
              }}
            >
              {p}
            </span>
          ))}
        </div>
      </section>

      {/* Commands grid */}
      <section className="relative z-10 mx-auto px-6 pb-24" id="commands" style={{ maxWidth: 1120 }}>
        <div className="mb-12 text-center">
          <h2
            style={{
              fontSize: 'clamp(1.6rem, 3.5vw, 2.2rem)',
              fontWeight: 700,
              letterSpacing: '-0.025em',
              color: 'var(--text-primary)',
              textWrap: 'balance',
            }}
          >
            네 가지 명령어로 충분합니다
          </h2>
          <p style={{ color: 'var(--text-muted)', marginTop: '0.75rem', fontSize: '1rem' }}>
            슬랙을 벗어나지 않고 모든 근무 기록을 처리하세요.
          </p>
        </div>

        <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
          {commands.map((c, i) => (
            <div className="cmd-card p-6" key={c.cmd} style={{ animationDelay: `${i * 0.05 + 0.1}s` }}>
              <div className="mb-4 flex items-start justify-between">
                <div
                  className="flex h-11 w-11 items-center justify-center rounded-xl"
                  style={{
                    background: `${c.color}18`,
                    border: `1px solid ${c.color}30`,
                    color: c.color,
                  }}
                >
                  {c.icon}
                </div>
                <span className="code-chip px-2.5 py-1">{c.cmd}</span>
              </div>
              <h3
                style={{
                  fontWeight: 700,
                  fontSize: '1.05rem',
                  color: 'var(--text-primary)',
                  marginBottom: '0.5rem',
                  letterSpacing: '-0.01em',
                }}
              >
                {c.title}
              </h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.65 }}>{c.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="relative z-10 mx-auto px-6 pb-24" style={{ maxWidth: 1120 }}>
        <hr className="divider mb-24" />

        <div className="mb-16 text-center">
          <h2
            style={{
              fontSize: 'clamp(1.6rem, 3.5vw, 2.2rem)',
              fontWeight: 700,
              letterSpacing: '-0.025em',
              color: 'var(--text-primary)',
              textWrap: 'balance',
            }}
          >
            3단계로 시작하기
          </h2>
        </div>

        <div className="grid gap-8" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
          {steps.map((s, i) => (
            <div className="relative" key={s.num}>
              {/* Connector line */}
              {i < steps.length - 1 && (
                <div
                  className="absolute top-5 left-full hidden h-px w-full lg:block"
                  style={{
                    background: 'linear-gradient(90deg, var(--border-mint), transparent)',
                    width: 'calc(100% - 2.5rem)',
                    left: 'calc(100% - 1rem)',
                    zIndex: 0,
                  }}
                />
              )}
              <div className="relative z-10">
                <div className="mb-4 flex items-center gap-4">
                  <div
                    className="step-dot font-700 flex h-10 w-10 items-center justify-center rounded-full text-sm"
                    style={{
                      background: 'rgba(16, 185, 129, 0.15)',
                      border: '1px solid var(--border-mint)',
                      color: 'var(--color-mint)',
                      flexShrink: 0,
                    }}
                  >
                    {s.num}
                  </div>
                  <h3
                    style={{
                      fontWeight: 700,
                      fontSize: '1.05rem',
                      color: 'var(--text-primary)',
                      letterSpacing: '-0.01em',
                    }}
                  >
                    {s.title}
                  </h3>
                </div>
                <p
                  style={{
                    color: 'var(--text-muted)',
                    fontSize: '0.9rem',
                    lineHeight: 1.7,
                    paddingLeft: '3.5rem',
                  }}
                >
                  {s.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* CTA banner */}
      <section className="relative z-10 mx-auto px-6 pb-24" style={{ maxWidth: 1120 }}>
        <div
          className="relative overflow-hidden rounded-2xl p-10 text-center"
          style={{
            background: 'linear-gradient(135deg, rgba(16,185,129,0.12) 0%, rgba(16,185,129,0.04) 100%)',
            border: '1px solid var(--border-mint)',
          }}
        >
          {/* Inner glow */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: 'radial-gradient(ellipse 60% 50% at 50% 0%, rgba(16,185,129,0.12) 0%, transparent 70%)',
            }}
          />
          <div className="relative z-10">
            <h2
              style={{
                fontSize: 'clamp(1.5rem, 3vw, 2rem)',
                fontWeight: 800,
                letterSpacing: '-0.025em',
                color: 'var(--text-primary)',
                marginBottom: '0.75rem',
                textWrap: 'balance',
              }}
            >
              지금 바로 팀에 추가하세요
            </h2>
            <p
              style={{
                color: 'var(--text-muted)',
                marginBottom: '2rem',
                fontSize: '0.95rem',
              }}
            >
              설치 후 30초 안에 첫 번째 근무 기록을 남길 수 있습니다.
            </p>
            <button
              className="btn-cta inline-flex cursor-pointer items-center gap-2.5 px-8 py-3.5 text-base"
              type="button"
            >
              <svg aria-hidden="true" fill="white" height="20" viewBox="0 0 122.8 122.8" width="20">
                <path d="M25.8 77.6c0 7.1-5.8 12.9-12.9 12.9S0 84.7 0 77.6s5.8-12.9 12.9-12.9h12.9v12.9zm6.5 0c0-7.1 5.8-12.9 12.9-12.9s12.9 5.8 12.9 12.9v32.3c0 7.1-5.8 12.9-12.9 12.9s-12.9-5.8-12.9-12.9V77.6zM45.2 25.8c-7.1 0-12.9-5.8-12.9-12.9S38.1 0 45.2 0s12.9 5.8 12.9 12.9v12.9H45.2zm0 6.5c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9H12.9C5.8 58.1 0 52.3 0 45.2s5.8-12.9 12.9-12.9h32.3zM97 45.2c0-7.1 5.8-12.9 12.9-12.9s12.9 5.8 12.9 12.9-5.8 12.9-12.9 12.9H97V45.2zm-6.5 0c0 7.1-5.8 12.9-12.9 12.9s-12.9-5.8-12.9-12.9V12.9C64.7 5.8 70.5 0 77.6 0s12.9 5.8 12.9 12.9v32.3zM77.6 97c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9-12.9-5.8-12.9-12.9V97h12.9zm0-6.5c-7.1 0-12.9-5.8-12.9-12.9s5.8-12.9 12.9-12.9h32.3c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9H77.6z" />
              </svg>
              슬랙에 추가하기
            </button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer
        className="relative z-10 mx-auto px-6 py-8"
        style={{
          maxWidth: 1120,
          borderTop: '1px solid var(--border)',
        }}
      >
        <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-6 w-6 items-center justify-center rounded-md"
              style={{ background: 'var(--color-mint)' }}
            >
              <svg aria-hidden="true" fill="white" height="12" viewBox="0 0 24 24" width="12">
                <path d="M5 3l3.057-3 11.943 12-11.943 12-3.057-3 9-9z" />
              </svg>
            </div>
            <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>팀민트 Global Team (VN)</span>
          </div>
          <p style={{ color: 'var(--text-dim)', fontSize: '0.8rem' }}>
            Built with Slack Bolt · Google Sheets integration
          </p>
        </div>
      </footer>
    </div>
  );
}
