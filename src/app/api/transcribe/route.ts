import { NextResponse } from 'next/server'
import { transcribe } from 'ai7'
import { defaultModelId, resolveModelId } from '@/lib/gateway/catalog'
import { describeGatewayError, mediaGateway } from '@/lib/gateway/server'
import { checkCredit } from '@/lib/credits'
import { readStoredFile, storedPathFromUrl } from '@/lib/storage/uploads'

/**
 * POST /api/transcribe
 *
 * Receives an audio recording (multipart/form-data, field `audio`, optional
 * `model` and `language`) from the in-chat dictation button and returns a
 * plain-text transcript, using a speech-to-text model on the Vercel AI
 * Gateway (default GPT-4o mini Transcribe). Browsers record webm/opus
 * (Chromium), mp4 (Safari) or ogg (Firefox); the gateway accepts all three.
 */
export const runtime = 'nodejs'
export const maxDuration = 60

export async function POST(req: Request) {
  const gate = await checkCredit()
  if (gate.blocked) return gate.blocked
  try {
    // Long recordings are uploaded to storage first (request bodies over
    // 4.5 MB are refused by the platform) and sent as { url } JSON.
    let audio: Uint8Array
    let requested: unknown
    let language: unknown
    if ((req.headers.get('content-type') ?? '').includes('application/json')) {
      const body = await req.json().catch(() => ({}))
      const path = typeof body.url === 'string' ? storedPathFromUrl(body.url) : null
      if (!path || !path.startsWith(`${gate.caller.userId}/`)) {
        return NextResponse.json({ error: 'Recording not found.' }, { status: 404 })
      }
      const file = await readStoredFile(path)
      if (!file) return NextResponse.json({ error: 'Recording not found.' }, { status: 404 })
      audio = new Uint8Array(file.buf)
      requested = body.model
      language = body.language
    } else {
      const form = await req.formData()
      const blob = form.get('audio')
      if (!(blob instanceof Blob)) {
        return NextResponse.json({ error: 'Missing `audio` blob.' }, { status: 400 })
      }
      audio = new Uint8Array(await blob.arrayBuffer())
      requested = form.get('model')
      language = form.get('language')
    }
    if (audio.byteLength === 0) {
      return NextResponse.json({ error: 'Empty recording.' }, { status: 400 })
    }
    // 25 MB is the provider ceiling and far above a dictation clip.
    if (audio.byteLength > 25 * 1024 * 1024) {
      return NextResponse.json({ error: 'Recording too long.' }, { status: 413 })
    }

    const modelId = typeof requested === 'string'
      ? resolveModelId(requested, 'transcription')
      : defaultModelId('transcription')

    const gateway = await mediaGateway()
    const result = await transcribe({
      model: gateway.transcriptionModel(modelId),
      audio,
      maxRetries: 1,
      ...(typeof language === 'string' && language
        ? { providerOptions: { openai: { language } } }
        : {}),
    })

    return NextResponse.json({ text: result.text.trim(), language: result.language, model: modelId })
  } catch (err) {
    const { message, status } = describeGatewayError(err)
    console.error('[v0] /api/transcribe failed', message)
    return NextResponse.json({ error: message }, { status })
  }
}
