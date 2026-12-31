'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { generateWorld } from '@terra/core';
import type {
  GeneratedWorldData,
  GenerationStage,
  GenerationWorkerRequest,
  GenerationWorkerResponse,
  WorldConfig,
  WorldMetadata,
} from '@terra/world-config';

export interface GenerationProgressState {
  stage: GenerationStage;
  stageIndex: number;
  totalStages: number;
  progress: number;
}

export interface UseWorldGeneratorState {
  worldData: GeneratedWorldData | null;
  metadata: WorldMetadata | null;
  isGenerating: boolean;
  progress: GenerationProgressState | null;
  error: string | null;
  generate: (config: WorldConfig) => void;
  hydrate: (data: GeneratedWorldData, metadata: WorldMetadata) => void;
  cancel: () => void;
}

/**
 * Manages asynchronous Web Worker world generation with monotonic jobId correlation
 * and zero-copy typed-array transfers. Falls back safely to main-thread execution
 * only if Web Workers are unavailable.
 */
export function useWorldGenerator(): UseWorldGeneratorState {
  const workerRef = useRef<Worker | null>(null);
  const jobIdRef = useRef(0);

  const [worldData, setWorldData] = useState<GeneratedWorldData | null>(null);
  const [metadata, setMetadata] = useState<WorldMetadata | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState<GenerationProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof Worker === 'undefined') {
      return;
    }

    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('../workers/generation.worker.ts', import.meta.url), {
        type: 'module',
      });
      workerRef.current = worker;

      worker.onmessage = (event: MessageEvent<GenerationWorkerResponse>) => {
        const msg = event.data;
        // Discard stale responses from superseded jobs
        if (msg.jobId !== jobIdRef.current) return;

        if (msg.type === 'GENERATION_PROGRESS') {
          setProgress({
            stage: msg.stage,
            stageIndex: msg.stageIndex,
            totalStages: msg.totalStages,
            progress: msg.progress,
          });
        } else if (msg.type === 'GENERATION_COMPLETE') {
          setWorldData(msg.data);
          setMetadata(msg.metadata);
          setIsGenerating(false);
          setProgress(null);
          setError(null);
        } else if (msg.type === 'GENERATION_ERROR') {
          setError(msg.message);
          setIsGenerating(false);
          setProgress(null);
        } else if (msg.type === 'GENERATION_CANCELLED') {
          setIsGenerating(false);
          setProgress(null);
        }
      };

      worker.onerror = (err) => {
        setError(err.message || 'World generation worker encountered an error.');
        setIsGenerating(false);
        setProgress(null);
      };
    } catch {
      workerRef.current = null;
    }

    return () => {
      worker?.terminate();
      workerRef.current = null;
    };
  }, []);

  const cancel = useCallback(() => {
    const activeJob = jobIdRef.current;
    if (workerRef.current && activeJob > 0) {
      const req: GenerationWorkerRequest = {
        type: 'CANCEL_GENERATION',
        jobId: activeJob,
      };
      workerRef.current.postMessage(req);
    }
    jobIdRef.current += 1;
    setIsGenerating(false);
    setProgress(null);
  }, []);

  const generate = useCallback((config: WorldConfig) => {
    const nextJobId = jobIdRef.current + 1;
    jobIdRef.current = nextJobId;
    setIsGenerating(true);
    setError(null);
    setProgress({
      stage: 'seed-init',
      stageIndex: 0,
      totalStages: 7,
      progress: 0.08,
    });

    const worker = workerRef.current;
    if (worker) {
      const req: GenerationWorkerRequest = {
        type: 'START_GENERATION',
        jobId: nextJobId,
        config,
      };
      worker.postMessage(req);
      return;
    }

    // Fallback when Worker API is unavailable
    try {
      const result = generateWorld(config);
      if (jobIdRef.current === nextJobId) {
        setWorldData(result.data);
        setMetadata(result.metadata);
        setIsGenerating(false);
        setProgress(null);
      }
    } catch (err) {
      if (jobIdRef.current === nextJobId) {
        setError(err instanceof Error ? err.message : 'World generation failed.');
        setIsGenerating(false);
        setProgress(null);
      }
    }
  }, []);

  const hydrate = useCallback((data: GeneratedWorldData, meta: WorldMetadata) => {
    jobIdRef.current += 1;
    setWorldData(data);
    setMetadata(meta);
    setIsGenerating(false);
    setProgress(null);
    setError(null);
  }, []);

  return {
    worldData,
    metadata,
    isGenerating,
    progress,
    error,
    generate,
    hydrate,
    cancel,
  };
}
