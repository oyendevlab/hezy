/**
 * Notifikasi Web Push dihentikan sementara: stor Blob langganan digantung kerana melebihi
 * kuota pelan Hobby Vercel. Bila `true`, tetapan menyorok togol langganan, cron semakan
 * dilangkau dan API langganan/ujian memulangkan 503 tanpa menyentuh storan.
 * Tukar kepada `false` untuk menghidupkan semula selepas storan dipulihkan.
 */
export const PUSH_PAUSED = true;

export const PUSH_PAUSED_RESPONSE = {
  error: "Notifikasi dihentikan buat sementara.",
  paused: true,
} as const;
