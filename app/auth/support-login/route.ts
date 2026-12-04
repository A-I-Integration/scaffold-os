import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// ============================================================
// SCAFFOLD OS – Support-Login (Einlösen des einmaligen Links)
//
// Der Master-Admin erzeugt im Kunden-Projekt einen einmaligen
// Login-Schlüssel (token_hash). Diese Route löst ihn serverseitig
// ein; die Sitzung wird als Cookie gesetzt (wie beim normalen
// Login). Danach geht es immer zum Dashboard – kein frei
// wählbares Weiterleitungsziel.
// ============================================================
export async function GET(req: NextRequest) {
  const tokenHash = req.nextUrl.searchParams.get('token_hash');
  if (!tokenHash) {
    return NextResponse.redirect(new URL('/login', req.url));
  }
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
    if (error) {
      console.error('[support-login]', error.message);
      return NextResponse.redirect(new URL('/login', req.url));
    }
  } catch (e) {
    console.error('[support-login]', e);
    return NextResponse.redirect(new URL('/login', req.url));
  }
  return NextResponse.redirect(new URL('/dashboard', req.url));
}
