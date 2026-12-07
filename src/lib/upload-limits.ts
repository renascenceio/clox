/** Largest file a person can attach or upload. Files go straight from the
 *  browser to storage, so this isn't bound by the 4.5 MB request limit of
 *  the hosting platform; storage itself allows 50 MB per file. */
export const MAX_UPLOAD_BYTES = 30 * 1024 * 1024
export const MAX_UPLOAD_LABEL = '30 MB'

/** Below this a file can still ride inside a request as a data URL —
 *  used only when the direct upload fails. */
export const INLINE_FALLBACK_BYTES = 3 * 1024 * 1024
