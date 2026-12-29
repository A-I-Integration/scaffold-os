import Link from 'next/link'

export default function LandingFuss() {
  return (
      <footer className="mt-auto border-t border-black/5 pt-10 pb-16 text-center text-sm text-[#86868b]">
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 mb-4 px-4 text-[13px]">
          <Link href="/wechseln" className="hover:text-[#1d1d1f] transition-colors">Softwarewechsel</Link>
          <span className="text-black/10">·</span>
          <Link href="/impressum" className="hover:text-[#1d1d1f] transition-colors">Impressum</Link>
          <span className="text-black/10">·</span>
          <Link href="/datenschutz" className="hover:text-[#1d1d1f] transition-colors">Datenschutz</Link>
          <span className="text-black/10">·</span>
          <Link href="/agb" className="hover:text-[#1d1d1f] transition-colors">AGB</Link>
          <span className="text-black/10">·</span>
          <Link href="/open-source" className="hover:text-[#1d1d1f] transition-colors">Open Source</Link>
        </div>
        <span className="font-semibold text-[#6e6e73]">SCAFFOLD OS GmbH i. G.</span>
      </footer>
  )
}
