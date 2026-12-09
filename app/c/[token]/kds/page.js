// Alias route dapur lama: komponennya sama persis dengan
// /c/[token]/kitchen. Jangan duplikasi logika sesi/tampilan di sini —
// perubahan layar dapur kasir cukup dilakukan di ../kitchen/page.
export { default } from '../kitchen/page'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Kitchen Display', robots: { index: false, follow: false } }
