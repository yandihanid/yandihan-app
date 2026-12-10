import Link from 'next/link'
import SiteHeader from '@/components/landing/SiteHeader'
import SiteFooter from '@/components/landing/SiteFooter'
import { PRO_PRICE_IDR } from '@/lib/plan'
import { formatRupiah } from '@/lib/format'
import { SITE_NAME, SUPPORT_EMAIL, supportMailto, LEGAL_ENTITY, BUSINESS_ADDRESS, PAYMENT_GATEWAY, PSE_SCOPE, PSE_AUTHORITY, PSE_REGISTRATION_ID } from '@/lib/site'

/**
 * Syarat & Ketentuan.
 *
 * Dua alasan halaman ini ada, dan keduanya bukan formalitas:
 *   1. Penyedia pembayaran di Indonesia (termasuk Xendit) meminta tautan
 *      Syarat & Ketentuan dan Kebijakan Privasi yang bisa diakses publik saat
 *      verifikasi merchant. Tanpa keduanya, akun produksi tidak lolos review.
 *   2. Footer sudah menautkannya sejak landing page ditulis ulang, jadi tanpa
 *      file ini tautannya 404.
 *
 * Aturan yang saya pakai saat menulisnya: setiap kalimat yang menyebut perilaku
 * aplikasi harus cocok dengan kode yang menegakkannya. Badan hukum penyelenggara
 * kini sudah ditetapkan (LEGAL_ENTITY di lib/site.js) dan dicantumkan di bagian
 * "Tentang layanan ini".
 */
export const metadata = {
  title: 'Syarat & Ketentuan',
  description: `Syarat dan ketentuan penggunaan ${SITE_NAME}: akun, link kasir, paket berlangganan, pembayaran, dan batasan layanan.`,
  alternates: { canonical: '/terms' },
  // Halaman hukum tidak perlu muncul sebagai kartu preview di media sosial,
  // tapi tetap boleh diindeks -- calon pengguna dan reviewer merchant
  // memang perlu menemukannya.
  openGraph: {
    type: 'article',
    locale: 'id_ID',
    url: '/terms',
    siteName: SITE_NAME,
    title: `Syarat & Ketentuan | ${SITE_NAME}`,
    description: `Ketentuan penggunaan layanan ${SITE_NAME}.`,
  },
}

const LAST_UPDATED = '10 Oktober 2026'

export default function TermsPage() {
  const mailto = supportMailto('Pertanyaan Syarat & Ketentuan')

  return (
    <>
      <SiteHeader />

      <main className="lp-prose">
        <h1>Syarat &amp; Ketentuan</h1>
        <p className="lp-prose-updated">Terakhir diperbarui: {LAST_UPDATED}</p>

        <div className="lp-prose-summary">
          <p>
            Ringkasnya: {SITE_NAME} adalah aplikasi kasir dan laporan penjualan. Anda
            memakainya untuk usaha Anda sendiri, Anda yang bertanggung jawab atas data
            yang Anda masukkan dan atas siapa saja yang Anda beri link kasir. Toko baru
            mendapat uji coba semua fitur PRO selama 30 hari. Paket PRO dibayar per bulan
            dan tidak memperpanjang sendiri tanpa Anda bayar lagi.
          </p>
        </div>

        <h2>1. Tentang layanan ini</h2>
        <p>
          {SITE_NAME} adalah layanan berbasis web untuk mencatat penjualan, mengelola
          stok produk, dan melihat laporan penjualan usaha kecil. Layanan ini merupakan
          produk yang dimiliki dan dioperasikan oleh <strong>{LEGAL_ENTITY}</strong>.
          Dengan membuat akun atau memakai layanan ini, Anda setuju dengan ketentuan di
          halaman ini. Kalau Anda tidak setuju, jangan memakai layanan ini.
        </p>
        <p>
          Layanan ini ditujukan untuk pemakaian usaha. Anda menyatakan bahwa Anda cukup
          umur dan berwenang mengikatkan diri pada ketentuan ini, atas nama diri sendiri
          atau atas nama usaha yang Anda wakili.
        </p>
        <p>
          <strong>yandihan.my.id</strong> terdaftar sebagai Penyelenggara Sistem
          Elektronik (PSE) {PSE_SCOPE} pada {PSE_AUTHORITY}
          {PSE_REGISTRATION_ID ? ` dengan Nomor Tanda Daftar PSE ${PSE_REGISTRATION_ID}` : ''}.
        </p>

        <h2>2. Akun Anda</h2>
        <p>
          Satu akun dibuat dengan email dan kata sandi. Anda bertanggung jawab menjaga
          kerahasiaan kata sandi dan atas semua aktivitas yang terjadi lewat akun Anda.
          Beri tahu kami lewat alamat kontak di bawah kalau Anda menduga akun Anda
          dipakai orang lain.
        </p>
        <p>
          Data yang Anda masukkan ke dalam layanan ini tetap milik Anda. Kami tidak
          mengklaim kepemilikan atas nama produk, harga, catatan transaksi, atau data
          pelanggan Anda.
        </p>

        <h2>3. Link kasir</h2>
        <p>
          Setiap kasir punya akun sendiri (username dan kata sandi) yang Anda buat
          di dashboard, dan semua kasir membuka layar yang sama lewat satu tautan
          toko. Tautan itu hanya alamat layarnya: tanpa login akun kasir yang sah,
          tautan saja tidak bisa dipakai mencatat penjualan. Karena itu:
        </p>
        <ul>
          <li>Bagikan tautan dan akun kasir hanya kepada orang yang Anda percaya.</li>
          <li>
            Kasir wajib login dengan username dan kata sandi akunnya di tautan itu.
            Tanpa login yang sah, tautan saja tidak bisa dipakai mencatat penjualan.
          </li>
          <li>
            Kalau tautan atau akun kasir bocor, atau perangkat kasir hilang, atur
            ulang kata sandi atau hapus akun kasir itu dari dashboard — sesi
            loginnya langsung dicabut. Ganti tautan lewat &ldquo;Ganti link&rdquo; di
            Pengaturan bila tautan lamanya mungkin sudah tersebar.
          </li>
        </ul>
        <p>
          Transaksi yang tercatat dengan akun kasir toko Anda dianggap sebagai
          transaksi toko Anda, termasuk bila kredensial akun itu dipakai orang lain
          karena dibagikan oleh kasir Anda sendiri.
        </p>

        <h2>4. Paket dan pembayaran</h2>
        <p>
          Toko baru mendapat uji coba gratis selama 30 hari dengan semua fitur PRO
          terbuka. Setelah uji coba berakhir tanpa berlangganan, akun tetap bisa
          dipakai untuk transaksi dengan satu slot kasir; fitur premium seperti kasir
          tambahan, program loyalitas, laporan lanjutan, dan On the Table terkunci.
          Paket PRO berbiaya {formatRupiah(PRO_PRICE_IDR)} per 30 hari dan membuka
          semuanya kembali. Rincian per paket ada di <Link href="/pricing">halaman harga</Link>.
        </p>
        <ul>
          <li>
            <strong>Tidak ada penagihan otomatis.</strong> Masa aktif PRO tidak
            diperpanjang sendiri. Setiap perpanjangan adalah pembayaran baru yang Anda
            lakukan sendiri dari dashboard, jadi tidak ada tagihan yang muncul tanpa Anda
            tekan tombolnya.
          </li>
          <li>
            Perpanjangan sebelum masa aktif habis <strong>menambah</strong> 30 hari di
            atas sisa hari yang belum terpakai, bukan menggantinya.
          </li>
          <li>
            Pembayaran diproses oleh {PAYMENT_GATEWAY}. Data kartu, rekening, atau dompet
            digital Anda tidak pernah melewati server kami.
          </li>
          <li>
            Saat masa aktif PRO atau uji coba 30 hari berakhir, akun Anda turun ke
            batas satu kasir. Data Anda tidak dihapus, dan tautan kasir yang sudah ada
            tetap berfungsi; yang berhenti adalah diskon loyalitas dan kemampuan
            menambah kasir baru.
          </li>
        </ul>
        <p>
          Pembayaran yang sudah dikonfirmasi pada dasarnya tidak dapat dikembalikan,
          karena masa aktifnya langsung berjalan. Kalau terjadi penagihan ganda atau
          kesalahan teknis dari sisi kami, hubungi kami dan kami perbaiki.
        </p>

        <h2>5. Yang tidak boleh dilakukan</h2>
        <p>Saat memakai layanan ini, Anda tidak boleh:</p>
        <ul>
          <li>memakainya untuk memperjualbelikan barang atau jasa yang melanggar hukum;</li>
          <li>
            mencoba mengakses data toko lain, akun lain, atau bagian sistem yang bukan
            hak Anda;
          </li>
          <li>
            mengirim permintaan otomatis dalam jumlah tidak wajar. Layanan ini punya
            batas laju permintaan, dan permintaan yang melewati batas akan ditolak
            sementara;
          </li>
          <li>
            mengunggah berkas yang bukan bukti pembayaran, atau berkas yang berisi
            program berbahaya;
          </li>
          <li>menjual kembali atau menyewakan akses layanan ini kepada pihak lain.</li>
        </ul>

        <h2>6. Ketersediaan layanan</h2>
        <p>
          Kami berusaha menjaga layanan ini tetap berjalan, tetapi layanan disediakan
          apa adanya, tanpa jaminan bahwa ia akan selalu tersedia, bebas gangguan, atau
          bebas kesalahan. Layanan ini bergantung pada penyedia pihak ketiga (basis data,
          hosting, penyedia pembayaran) yang bisa mengalami gangguan di luar kendali
          kami.
        </p>
        <p>
          Halaman kasir menyimpan transaksi di perangkat ketika internet terputus dan
          mengirimkannya kembali saat sambungan pulih. Fitur ini membantu, tetapi bukan
          jaminan: perangkat yang datanya dibersihkan atau aplikasinya ditutup sebelum
          antrean terkirim bisa kehilangan transaksi yang belum tersimpan di server.
          Untuk transaksi bernilai besar, pastikan struknya sudah muncul.
        </p>
        <p>
          Kami tidak bertanggung jawab atas kerugian tidak langsung, kehilangan
          keuntungan, atau kehilangan data yang timbul dari pemakaian layanan ini,
          sejauh diizinkan oleh hukum yang berlaku. Anda tetap bertanggung jawab
          menyimpan catatan usaha Anda sendiri sesuai kewajiban pembukuan dan pajak yang
          berlaku bagi usaha Anda.
        </p>

        <h2>7. Penghentian</h2>
        <p>
          Anda bisa berhenti memakai layanan ini kapan saja. Kalau Anda ingin akun dan
          seluruh data toko dihapus, kirim permintaan dari alamat email akun Anda ke
          alamat kontak di bawah.
        </p>
        <p>
          Kami dapat menangguhkan atau menghentikan akun yang dipakai melanggar bagian 5,
          atau yang membahayakan keamanan pengguna lain. Kecuali dalam keadaan yang
          mendesak, kami akan memberi tahu Anda lebih dahulu lewat email akun Anda.
        </p>

        <h2>8. Perubahan ketentuan</h2>
        <p>
          Ketentuan ini bisa berubah seiring layanan berkembang. Tanggal perubahan
          terakhir selalu tertulis di bagian atas halaman ini. Perubahan yang berdampak
          besar bagi pengguna berbayar akan kami beri tahukan lewat email sebelum
          berlaku. Meneruskan pemakaian setelah perubahan berlaku berarti Anda menerima
          ketentuan yang baru.
        </p>

        <h2>9. Hukum yang berlaku</h2>
        <p>
          Ketentuan ini tunduk pada hukum Republik Indonesia. Kalau ada perselisihan,
          kami mengutamakan penyelesaian secara musyawarah lebih dahulu; hubungi kami
          sebelum menempuh jalur lain.
        </p>

        <h2>10. Kebijakan privasi</h2>
        <p>
          Cara kami memperlakukan data Anda dan data pelanggan Anda dijelaskan terpisah
          di <Link href="/privacy">Kebijakan Privasi</Link>, yang merupakan bagian dari
          ketentuan ini.
        </p>

        <h2>11. Menghubungi kami</h2>
        <p>
          Layanan ini diselenggarakan oleh <strong>{LEGAL_ENTITY}</strong>, beralamat di{' '}
          {BUSINESS_ADDRESS}.
        </p>
        {mailto ? (
          <p>
            Pertanyaan tentang ketentuan ini bisa dikirim ke{' '}
            <a href={mailto}>{SUPPORT_EMAIL}</a>.
          </p>
        ) : (
          <p>
            Pertanyaan tentang ketentuan ini bisa dikirim lewat kanal kontak yang tertera
            di halaman utama.
          </p>
        )}
      </main>

      <SiteFooter />
    </>
  )
}
