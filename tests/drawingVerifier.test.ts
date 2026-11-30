import { describe, expect, it, vi } from 'vitest';
import {
  generateVerifiedMasterDrawing,
  sanitizeCritique,
} from '../src/services/drawingVerifier';
import { getDemoVectorBlueprint } from '../src/engine/vectorDrawingEngine';

function mockGeminiJsonResponse(payload: unknown) {
  return {
    ok: true,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify(payload) }],
          },
        },
      ],
    }),
  };
}

describe('drawingVerifier (Vision-in-the-Loop)', () => {
  it('sanitizes critique score bounds and enforces recognizability threshold', () => {
    const low = sanitizeCritique({ isRecognizable: true, score: 4, defects: ['detached tail'] });
    expect(low.score).toBe(4);
    expect(low.isRecognizable).toBe(false);

    const high = sanitizeCritique({ isRecognizable: true, score: 9, defects: [] });
    expect(high.score).toBe(9);
    expect(high.isRecognizable).toBe(true);
  });

  it('auto-repairs a low-scoring drawing via Gemini Vision and stops as soon as likeness passes', async () => {
    const draftBp = getDemoVectorBlueprint('cute cat');
    const fixedBp = getDemoVectorBlueprint('kawaii boba');

    const mockFetch = vi
      .fn()
      // Call 1: initial master drawing
      .mockResolvedValueOnce(
        mockGeminiJsonResponse({
          englishSubject: 'cute kawaii mermaid',
          blueprint: draftBp,
        })
      )
      // Call 2: Vision critique round 1 -> FAIL (score 4/10)
      .mockResolvedValueOnce(
        mockGeminiJsonResponse({
          isRecognizable: false,
          score: 4,
          defects: ['Missing mermaid fishtail fin', 'Needs flowing hair behind head'],
          fixInstructions: 'Add sweeping curved fishtail path and long purple hair.',
        })
      )
      // Call 3: Vision-guided repair -> returns improved blueprint
      .mockResolvedValueOnce(
        mockGeminiJsonResponse({
          blueprint: fixedBp,
        })
      )
      // Call 4: Vision critique round 2 -> PASS (score 9/10)
      .mockResolvedValueOnce(
        mockGeminiJsonResponse({
          isRecognizable: true,
          score: 9,
          defects: [],
          fixInstructions: '',
        })
      );

    const statuses: string[] = [];
    const result = await generateVerifiedMasterDrawing('putri duyung', {
      maxRounds: 3,
      minPassScore: 7,
      renderPngFn: () => 'FAKE_PNG_BASE64',
      fetchImpl: mockFetch as unknown as typeof fetch,
      onStatus: (msg) => statuses.push(msg),
    });

    expect(result.englishSubject).toBe('cute kawaii mermaid');
    expect(result.attemptsUsed).toBe(2);
    expect(result.verification.isRecognizable).toBe(true);
    expect(result.verification.score).toBe(9);
    expect(mockFetch).toHaveBeenCalledTimes(4);
    expect(statuses.some((s) => s.includes('Memverifikasi'))).toBe(true);
    expect(statuses.some((s) => s.includes('Memperbaiki'))).toBe(true);
  });
});
