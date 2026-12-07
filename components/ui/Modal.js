'use client'

import { useEffect, useId, useRef, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

// Portal hanya boleh dirender setelah hidrasi. Snapshot server `false` membuat
// markup awal sama dengan server (tidak ada <dialog>), lalu React merender
// portal ke document.body setelah mount.
const subscribePortal = () => () => {}
const getClientSnapshot = () => true
const getServerSnapshot = () => false

/**
 * Dialog di atas <dialog> native + showModal().
 *
 * Alasan memakai elemen native, bukan div + overlay sendiri: browser yang
 * mengurus focus trap, Esc, `inert` pada konten di belakang, dan pengembalian
 * fokus ke elemen pemicu saat ditutup. Menulis itu sendiri berarti empat
 * kesempatan untuk salah, dan dialog yang salah dalam hal fokus tidak bisa
 * dioperasikan tanpa mouse.
 *
 * showModal() dipanggil di efek (bukan lewat atribut `open`) karena hanya
 * showModal() yang menghasilkan ::backdrop dan perilaku modal; atribut `open`
 * membuat dialog non-modal yang tidak menahan fokus.
 */
export default function Modal({ open, onClose, title, children, actions, labelledBy }) {
  const ref = useRef(null)
  const autoId = useId()
  const titleId = labelledBy ?? `${autoId}-title`
  const mounted = useSyncExternalStore(subscribePortal, getClientSnapshot, getServerSnapshot)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])

  // Esc dan klik tombol close browser memicu 'cancel'/'close' langsung di
  // elemen, tanpa lewat React. Tanpa menyambungkannya, state `open` milik
  // pemanggil jadi tidak sinkron dan dialog tidak bisa dibuka lagi.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const handleClose = () => onClose?.()
    el.addEventListener('close', handleClose)
    return () => el.removeEventListener('close', handleClose)
  }, [onClose])

  if (!mounted) return null

  return createPortal(
    <dialog ref={ref} className="modal" aria-labelledby={title ? titleId : undefined}>
      <div className="modal-body">
        {title && (
          <h2 className="modal-title" id={titleId}>
            {title}
          </h2>
        )}
        {children}
      </div>
      {actions && <div className="modal-actions">{actions}</div>}
    </dialog>,
    document.body
  )
}
