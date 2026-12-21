import { generateText } from '@xsai/text'
import { expect, it, vi } from 'vitest'

import { getGenerationProvider } from '../../../types'
import { providerOpenCodeGo } from './index'

it('keeps the Go session on chat requests and accepts a conversation-specific override', async () => {
  const requests: Request[] = []
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    requests.push(request)
    if (request.url.endsWith('/models')) {
      return Response.json({ data: [
        { id: 'chat-model', type: 'chat', modalities: { input: ['text', 'image/png'] } },
        { id: 'embed-model', type: 'embedding' },
      ] })
    }
    const chunk = {
      id: 'response',
      object: 'chat.completion.chunk',
      created: 1,
      model: 'chat-model',
      choices: [{ index: 0, delta: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }],
    }
    return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, {
      headers: { 'Content-Type': 'text/event-stream' },
    })
  })
  try {
    const config = { apiKey: 'test', baseUrl: 'https://example.test/v1/' }
    const instance = await providerOpenCodeGo.createProvider(config)
    const models = await providerOpenCodeGo.extraMethods?.listModels?.(config, instance)
    expect(models).toMatchObject([{ id: 'chat-model', inputModalities: ['text', 'image'] }])
    const provider = getGenerationProvider(instance)
    if (!provider)
      throw new Error('Expected a generation provider')
    for (const session of [undefined, undefined, 'ses_conversation']) {
      await generateText(provider.generation('chat-model').model, {
        input: 'ping',
        headers: session ? { 'x-opencode-session': session } : {},
      })
    }
    const sessions = requests.map(request => request.headers.get('x-opencode-session'))
    expect(sessions).toEqual([null, expect.stringMatching(/^ses_.+/), sessions[1], 'ses_conversation'])
    expect(requests.every(request => request.headers.get('authorization') === 'Bearer test')).toBe(true)
  }
  finally {
    vi.unstubAllGlobals()
  }
})
