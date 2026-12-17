'use client';

export default function SecondaryButton({ children }: { children: React.ReactNode }) {
  return (
    <button
      className="inline-flex cursor-pointer items-center gap-2 rounded-xl px-7 py-3.5 text-base font-semibold"
      onMouseEnter={(e) => {
        const el = e.currentTarget;
        el.style.background = 'rgba(255,255,255,0.09)';
        el.style.borderColor = 'rgba(255,255,255,0.16)';
      }}
      onMouseLeave={(e) => {
        const el = e.currentTarget;
        el.style.background = 'rgba(255,255,255,0.05)';
        el.style.borderColor = 'rgba(255,255,255,0.08)';
      }}
      style={{
        background: 'rgba(255,255,255,0.05)',
        border: '1px solid rgba(255,255,255,0.08)',
        color: '#F8FAFC',
        transition: 'background 160ms ease-out, border-color 160ms ease-out',
      }}
      type="button"
    >
      {children}
    </button>
  );
}
