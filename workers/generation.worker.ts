/// <reference lib="webworker" />

import { generateWorld } from '@terra/core';
import type {
  GenerationWorkerRequest,
  GenerationWorkerResponse,
} from '@terra/world-config';

let activeJobId = 0;

self.onmessage = (event: MessageEvent<GenerationWorkerRequest>) => {
  const message = event.data;

  if (message.type === 'CANCEL_GENERATION') {
    if (message.jobId === activeJobId) {
      activeJobId = -1;
    }
    const cancelled: GenerationWorkerResponse = {
      type: 'GENERATION_CANCELLED',
      jobId: message.jobId,
    };
    self.postMessage(cancelled);
    return;
  }

  if (message.type !== 'START_GENERATION') return;

  const { jobId, config } = message;
  activeJobId = jobId;

  try {
    const result = generateWorld(config, {
      isCancelled: () => activeJobId !== jobId,
      onProgress: (p) => {
        const progressMsg: GenerationWorkerResponse = {
          type: 'GENERATION_PROGRESS',
          jobId,
          stage: p.stage,
          stageIndex: p.stageIndex,
          totalStages: p.totalStages,
          progress: p.progress,
        };
        self.postMessage(progressMsg);
      },
    });

    if (activeJobId !== jobId) {
      const cancelled: GenerationWorkerResponse = {
        type: 'GENERATION_CANCELLED',
        jobId,
      };
      self.postMessage(cancelled);
      return;
    }

    const completeMsg: GenerationWorkerResponse = {
      type: 'GENERATION_COMPLETE',
      jobId,
      metadata: result.metadata,
      data: result.data,
    };

    // Zero-copy transfer of typed-array backing buffers back to main thread
    const transferables: Transferable[] = [
      result.data.heightmap.buffer,
      result.data.waterMask.buffer,
      result.data.temperatureMap.buffer,
      result.data.moistureMap.buffer,
      result.data.biomeMap.buffer,
    ];

    self.postMessage(completeMsg, transferables);
  } catch (error) {
    if (error instanceof Error && error.message === 'GENERATION_CANCELLED') {
      const cancelled: GenerationWorkerResponse = {
        type: 'GENERATION_CANCELLED',
        jobId,
      };
      self.postMessage(cancelled);
      return;
    }

    const errorMsg: GenerationWorkerResponse = {
      type: 'GENERATION_ERROR',
      jobId,
      errorCode: 'GENERATION_FAILED',
      message: error instanceof Error ? error.message : 'Unknown generation error',
    };
    self.postMessage(errorMsg);
  }
};
