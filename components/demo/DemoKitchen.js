'use client'

import { CheckCircle2, ChefHat, Info, Timer } from 'lucide-react'
import styles from './demo.module.css'

/**
 * Layar dapur demo. Tiket berasal dari state yang sama dengan Kasir, jadi
 * transaksi yang baru dibayar muncul di kolom "Sedang dibuat" dengan nomor
 * antrean berikutnya.
 */
export default function DemoKitchen({ tickets, onDone, onGoTo }) {
  const pending = tickets.filter((ticket) => ticket.status !== 'done')
  const done = tickets.filter((ticket) => ticket.status === 'done')

  return (
    <div className={styles.kitchen}>
      <div className={styles.dashHead}>
        <div>
          <h3 className={styles.panelTitle}>Layar Dapur</h3>
          <p className={styles.panelSub}>
            Pesanan dari kasir dan meja tampil di sini sebagai tiket antrean.
          </p>
        </div>
        <div className={styles.kitchenCounts}>
          <span className={styles.countPill}>{pending.length} aktif</span>
          <span className={styles.countPillDone}>{done.length} selesai</span>
        </div>
      </div>

      <div className={`alert alert-info ${styles.kdsNote}`}>
        <Info size={18} aria-hidden="true" />
        <span>
          Di aplikasi nyata, layar ini memperbarui pesanan otomatis setiap 3 detik dan
          membunyikan notifikasi saat ada pesanan baru.
        </span>
      </div>

      <section aria-labelledby="demo-kitchen-pending">
        <h4 id="demo-kitchen-pending" className={styles.cardTitle}>
          Sedang dibuat ({pending.length})
        </h4>
        {pending.length === 0 ? (
          <div className={styles.emptyState}>
            <ChefHat size={26} aria-hidden="true" />
            <p>Semua pesanan sudah selesai.</p>
            <span>
              Buat transaksi baru di tab Kasir untuk melihat tiketnya masuk ke antrean ini.
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onGoTo('kasir')}
            >
              Kembali ke Kasir
            </button>
          </div>
        ) : (
          <ul className={styles.ticketGrid}>
            {pending.map((ticket) => (
              <li
                key={ticket.id}
                className={`${styles.ticket} ${ticket.isFresh ? styles.ticketFresh : ''}`}
              >
                <div className={styles.ticketHead}>
                  <div className={styles.ticketNo}>
                    <span>Antrean</span>
                    <strong>{ticket.queueNo}</strong>
                  </div>
                  <div className={styles.ticketMeta}>
                    {ticket.isFresh && <span className={styles.newBadge}>Baru</span>}
                    <span>{ticket.source}</span>
                    <small>
                      <Timer size={13} aria-hidden="true" /> {ticket.time} WIB
                    </small>
                  </div>
                </div>
                <ul className={styles.ticketItems}>
                  {ticket.items.map((item, index) => (
                    <li key={`${ticket.id}-${index}`}>
                      <strong>{item.qty}×</strong> {item.name}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onDone(ticket.id)}
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  Tandai Selesai
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {done.length > 0 && (
        <section aria-labelledby="demo-kitchen-done">
          <h4 id="demo-kitchen-done" className={styles.cardTitle}>
            Selesai ({done.length})
          </h4>
          <ul className={styles.doneList}>
            {done.map((ticket) => (
              <li key={ticket.id} className={styles.doneCard}>
                <div>
                  <strong>{ticket.queueNo}</strong>
                  <span>
                    {ticket.items.map((item) => `${item.qty}× ${item.name}`).join(', ')}
                  </span>
                </div>
                <span className={styles.doneBadge}>
                  <CheckCircle2 size={14} aria-hidden="true" /> Selesai
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
