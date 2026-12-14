import { createClient } from '@/utils/supabase/server'
import { createServiceClient } from '@/utils/supabase/service'
import { receiptDisplayUrls } from '@/lib/receipts'
import { verifySession, getMyStore, getOnboardingState } from '@/lib/dal'
import { planTier, hasOnTableFeature, hasInventoryFeature, isTrialActive, hasTrialEnded, trialDaysLeft } from '@/lib/plan'
import { wibDayRange, wibRangeFor } from '@/lib/time'
import Badge from '@/components/ui/Badge'
import OnboardingChecklist from './OnboardingChecklist'
import RealtimeTransactions from './RealtimeTransactions'
import UpgradeBanner from './UpgradeBanner'

export const dynamic = 'force-dynamic'

// Nilai dari query string tidak dipercaya apa adanya: keduanya ikut masuk ke
// query PostgREST, dan `time` yang tidak dikenal dulu diam-diam berarti
// "semua waktu".
const PAYMENT_FILTERS = new Set(['ALL', 'CASH', 'QRIS/TF'])
const TIME_FILTERS = new Set(['TODAY', 'THIS_MONTH', 'ALL_TIME'])

// "Semua waktu" tidak boleh menarik seluruh riwayat transaksi ke dalam satu
// respons. Daftar dibatasi, sedangkan total dihitung lewat RPC agregat yang
// sudah ada (report_daily_totals) supaya angkanya tetap utuh.
const ALL_TIME_LIST_LIMIT = 200
const ALL_TIME_START = '1970-01-01T00:00:00+07:00'

export default async function Dashboard({ searchParams }) {
  const params = (await searchParams) || {}
  const filter = PAYMENT_FILTERS.has(params.filter) ? params.filter : 'ALL'
  const timeFilter = TIME_FILTERS.has(params.time) ? params.time : 'TODAY'

  await verifySession('/dashboard')

  // getMyStore() memakai maybeSingle() + order/limit. Sebelumnya .single() di
  // sini membuat pemilik dengan lebih dari satu toko kena PGRST116 dan
  // terlempar bolak-balik ke /dashboard/settings (temuan C11).
  const store = await getMyStore()

  // Belum punya toko: dulu redirect('/dashboard/settings') tanpa penjelasan
  // apa pun (temuan K5). Sekarang halaman ini tetap jadi tempat pertama yang
  // dilihat pengguna baru, dan checklist-nya yang mengantar ke settings.
  if (!store) {
    return (
      <div className="animate-fade-in flex flex-col gap-4">
        <OnboardingChecklist store={null} />
      </div>
    )
  }

  const onboardingPromise = getOnboardingState(store.id)

  // Batas hari dihitung SEKALI di server menurut WIB, lalu diturunkan sebagai
  // prop ke komponen realtime. Dulu server memakai zona waktu mesinnya (UTC di
  // Vercel) sementara RealtimeTransactions menghitungnya lagi di browser (WIB),
  // jadi daftar hasil render server dan baris realtime memakai dua batas hari
  // yang berbeda (temuan C5). Rentangnya setengah-terbuka, sehingga detik
  // terakhir tiap hari tidak lagi hilang.
  const range = wibRangeFor(timeFilter)

  const supabase = await createClient()
  // Hanya kolom yang dipakai tabel. `select('*')` ikut mengirim kolom besar
  // (mis. payload/receipt) yang tidak pernah dirender dan membuat respons
  // makin berat seiring riwayat transaksi bertambah.
  const TRANSACTION_COLUMNS =
    'id, created_at, product_name, customer_name, customer_phone, payment_method, amount, discount_percent, receipt_url, receipt_path, promo_discount, status, cashiers(name)'
  const TRANSACTION_COLUMNS_LEGACY =
    'id, created_at, product_name, customer_name, customer_phone, payment_method, amount, discount_percent, receipt_url, status, cashiers(name)'

  const buildTransactionQuery = (columns) => {
    let q = supabase
      .from('transactions')
      .select(columns)
      .eq('store_id', store.id)
      .order('created_at', { ascending: false })
    if (filter !== 'ALL') q = q.eq('payment_method', filter)
    if (range) q = q.gte('created_at', range.start).lt('created_at', range.end)
    if (timeFilter === 'ALL_TIME') q = q.limit(ALL_TIME_LIST_LIMIT)
    return q
  }

  // Migrasi 0030 (receipt_path/promo_discount) belum dijalankan -> ulangi
  // dengan daftar kolom lama. Tanpa fallback ini dashboard kosong hanya
  // karena satu kolom belum ada.
  const loadTransactions = async () => {
    const current = await buildTransactionQuery(TRANSACTION_COLUMNS)
    if (!current.error) return current.data || []
    const legacy = await buildTransactionQuery(TRANSACTION_COLUMNS_LEGACY)
    return legacy.data || []
  }

  // Total untuk "Semua waktu" dihitung di database, bukan dengan menarik
  // seluruh baris transaksi. RPC ini sudah dipakai halaman laporan dan tetap
  // memeriksa kepemilikan toko lewat auth.uid().
  const summaryPromise = timeFilter === 'ALL_TIME'
    ? supabase.rpc('report_daily_totals', {
        p_store_id: store.id,
        p_from: ALL_TIME_START,
        p_to: wibDayRange().end,
        p_payment_method: filter === 'ALL' ? null : filter,
      })
    : Promise.resolve({ data: null, error: null })

  // Checklist onboarding, daftar transaksi, dan ringkasan tidak saling
  // bergantung, jadi jalankan bersamaan alih-alih menunggu satu per satu.
  const [onboarding, transactionRows, summary] = await Promise.all([
    onboardingPromise,
    loadTransactions(),
    summaryPromise,
  ])

  // Bukti pembayaran ada di bucket privat: URL ditandatangani di server
  // (service client) hanya untuk baris yang query RLS di atas sudah
  // memfilter kepemilikan tokonya. Baris dari event realtime tidak punya
  // URL ini — komponen menampilkan penanda "Terlampir" sampai muat ulang.
  const receiptUrls = await receiptDisplayUrls(createServiceClient(), transactionRows)
  const transactionList = transactionRows.map((tx) => ({
    ...tx,
    receipt_display_url: receiptUrls.get(tx.id) ?? null,
  }))
  // Refunded tetap tampil di daftar (dengan badge), tapi tidak masuk total.
  const countedList = transactionList.filter((tx) => tx.status !== 'refunded')
  let totalIncome = countedList.reduce((sum, tx) => sum + Number(tx.amount || 0), 0)
  let transactionCount = countedList.length
  let totalPartial = false

  if (timeFilter === 'ALL_TIME') {
    if (!summary?.error && Array.isArray(summary?.data)) {
      totalIncome = summary.data.reduce((sum, row) => sum + Number(row.gross_total || 0), 0)
      transactionCount = summary.data.reduce((sum, row) => sum + Number(row.transaction_count || 0), 0)
    } else {
      // Migrasi 0006 belum terpasang: jangan tampilkan angka yang seolah-olah
      // total penuh. Komponen memberi tahu bahwa total hanya dari daftar.
      totalPartial = true
    }
  }

  const isOnboarding = onboarding.transactionCount === 0

  // planTier(), bukan store.subscription_tier mentah: PRO yang masa aktifnya
  // sudah lewat kini dihitung GRATIS di seluruh aplikasi (temuan C9). Selama
  // uji coba tier-nya PRO, jadi semua fitur PRO ikut aktif.
  const tier = planTier(store)
  const trialActive = isTrialActive(store)

  return (
    <div className="animate-fade-in flex flex-col gap-4">
      {/* Judul halaman selalu muncul lebih dulu. Sebelumnya banner upgrade
          dirender di atas judul, sehingga pengguna baru disambut tawaran
          berbayar sebelum tahu halaman apa yang sedang dibuka. */}
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <h2 className="dashboard-page-title">Ringkasan Toko</h2>
          <Badge variant={tier === 'PRO' ? 'info' : 'neutral'}>
            {trialActive ? 'PRO · Uji Coba' : tier}
          </Badge>
        </div>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9375rem', margin: '0.25rem 0 0' }}>
          {store.name} · Pantau pemasukan dan transaksi terbaru.
        </p>
      </div>

      <UpgradeBanner
        storeId={store.id}
        subscriptionTier={tier}
        subscriptionEndDate={store.subscription_end_date}
        trialEndDate={trialActive ? store.trial_ends_at : null}
        trialDaysLeft={trialActive ? trialDaysLeft(store) : 0}
        trialEnded={hasTrialEnded(store)}
        onTableEnabled={hasOnTableFeature(store)}
        onTableUntil={store.on_table_until || null}
        inventoryEnabled={hasInventoryFeature(store)}
        inventoryUntil={store.inventory_until || null}
      />

      {/* Checklist bertahan sampai transaksi pertama masuk, bukan hanya sampai
          toko dibuat: toko yang ada tapi tanpa produk/kasir sama saja belum
          bisa dipakai. Begitu ada satu transaksi, blok ini hilang sendiri. */}
      {isOnboarding && <OnboardingChecklist store={store} {...onboarding} />}

      {/* key: ganti filter = komponen baru, jadi state daftar ikut reset tanpa
          perlu useEffect yang menulis state saat render (aturan
          react-hooks/set-state-in-effect). */}
      <RealtimeTransactions
        key={`${filter}|${timeFilter}`}
        initialTransactions={transactionList}
        initialTotal={totalIncome}
        initialCount={transactionCount}
        totalPartial={totalPartial}
        listLimit={timeFilter === 'ALL_TIME' ? ALL_TIME_LIST_LIMIT : null}
        storeId={store.id}
        filter={filter}
        timeFilter={timeFilter}
        rangeStart={range?.start ?? null}
        rangeEnd={range?.end ?? null}
      />
    </div>
  )
}
