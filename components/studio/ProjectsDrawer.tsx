'use client';

import { useEffect, useState } from 'react';
import {
  deleteWorldFromDb,
  duplicateWorldInDb,
  listSavedWorlds,
  loadWorldThumbnail,
} from '@terra/serialization';
import { ENGINE_VERSION, type World } from '@terra/world-config';

interface ProjectsDrawerProps {
  open: boolean;
  activeWorldId: string | null;
  onClose: () => void;
  onOpenWorld: (worldId: string) => void;
  onNewWorld: () => void;
  onNotice: (message: string) => void;
}

export function ProjectsDrawer({
  open,
  activeWorldId,
  onClose,
  onOpenWorld,
  onNewWorld,
  onNotice,
}: ProjectsDrawerProps) {
  const [worlds, setWorlds] = useState<World[]>([]);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const objectUrls: string[] = [];

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const items = await listSavedWorlds();
        if (!active) return;
        setWorlds(items);

        const nextThumbs: Record<string, string> = {};
        for (const item of items) {
          const blob = await loadWorldThumbnail(item.id);
          if (!active) break;
          if (blob) {
            const url = URL.createObjectURL(blob);
            objectUrls.push(url);
            nextThumbs[item.id] = url;
          }
        }
        if (active) setThumbs(nextThumbs);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to read local archive.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();

    return () => {
      active = false;
      for (const url of objectUrls) {
        URL.revokeObjectURL(url);
      }
    };
  }, [open]);

  if (!open) return null;

  const handleDuplicate = async (id: string) => {
    try {
      const copy = await duplicateWorldInDb(id);
      if (copy) {
        const items = await listSavedWorlds();
        setWorlds(items);
        onNotice(`Duplicated “${copy.name}”.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to duplicate world.');
    }
  };

  const handleDelete = async (world: World) => {
    try {
      await deleteWorldFromDb(world.id);
      setWorlds((prev) => prev.filter((w) => w.id !== world.id));
      onNotice(`Removed “${world.name}” from archive.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete world.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[var(--terra-java-deep)]/45 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="World Archive"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-[var(--terra-java)]/15 bg-[var(--terra-cream)] text-[var(--terra-java)] shadow-2xl">
        <div className="flex items-baseline justify-between border-b border-[var(--terra-java)]/12 px-8 py-6">
          <div>
            <p className="text-[9px] tracking-[0.28em] text-[var(--terra-sceptre)] uppercase">
              Local Archive
            </p>
            <h2 className="font-editorial mt-1 text-3xl font-light">Saved Worlds</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex cursor-pointer items-center gap-2 text-[9px] tracking-[0.22em] uppercase opacity-65 hover:opacity-100"
          >
            Close
            <span className="flex h-5 w-5 items-center justify-center rounded-full border border-[var(--terra-java)]/25 text-[11px]">
              ×
            </span>
          </button>
        </div>

        <div className="flex items-center justify-between border-b border-[var(--terra-java)]/12 bg-[var(--terra-cream-soft)] px-8 py-3.5">
          <span className="font-telemetry text-[10px] text-[var(--terra-ink-muted)] uppercase">
            {worlds.length} {worlds.length === 1 ? 'Study' : 'Studies'}
          </span>
          <button
            type="button"
            onClick={() => {
              onNewWorld();
              onClose();
            }}
            className="cursor-pointer rounded-full bg-[var(--terra-sceptre)] px-4 py-1.5 text-[10px] tracking-[0.18em] text-[var(--terra-cream)] uppercase transition-opacity hover:opacity-90"
          >
            + New World
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-8 py-6">
          {error && (
            <div className="mb-5 bg-[var(--terra-sceptre)] p-3.5 text-xs text-[var(--terra-cream)]">
              {error}
            </div>
          )}

          {loading ? (
            <p className="font-editorial text-lg italic opacity-60">Opening archive…</p>
          ) : worlds.length === 0 ? (
            <div className="border border-[var(--terra-java)]/14 bg-[var(--terra-cream-soft)] p-8 text-center">
              <p className="font-editorial text-2xl font-light">Your archive is empty</p>
              <p className="mt-2 text-xs leading-relaxed text-[var(--terra-ink-muted)]">
                Select Save in the Studio header to preserve worlds and sculpted terrain locally.
              </p>
            </div>
          ) : (
            <ul className="space-y-6">
              {worlds.map((world) => {
                const isActive = world.id === activeWorldId;
                const versionMismatch = world.generationVersion !== ENGINE_VERSION;
                const thumbUrl = thumbs[world.id];

                return (
                  <li
                    key={world.id}
                    className={`border bg-[var(--terra-cream-soft)] transition-colors ${
                      isActive
                        ? 'border-[var(--terra-sceptre)]'
                        : 'border-[var(--terra-java)]/14 hover:border-[var(--terra-java)]/35'
                    }`}
                  >
                    {thumbUrl && (
                      <div className="aspect-[16/8] w-full overflow-hidden border-b border-[var(--terra-java)]/12 bg-[var(--terra-cerulean)]/25">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={thumbUrl}
                          alt={world.name}
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )}

                    <div className="p-5">
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-editorial text-2xl font-light italic">{world.name}</h3>
                        <span className="font-telemetry text-[10px] text-[var(--terra-sceptre)]">
                          {world.config.general.resolution}²
                        </span>
                      </div>

                      <div className="font-telemetry mt-1.5 flex flex-wrap items-center gap-3 text-[10px] text-[var(--terra-ink-muted)]">
                        <span>{world.config.general.seed}</span>
                        <span>v{world.generationVersion}</span>
                        <span>{new Date(world.updatedAt).toLocaleDateString()}</span>
                      </div>

                      {versionMismatch && (
                        <p className="mt-2.5 border-l-2 border-[var(--terra-sceptre)] pl-2.5 text-[11px] text-[var(--terra-ink-muted)]">
                          Created with v{world.generationVersion}; will regenerate with v
                          {ENGINE_VERSION}.
                        </p>
                      )}

                      <div className="mt-4 flex items-center gap-3 border-t border-[var(--terra-java)]/10 pt-3.5">
                        <button
                          type="button"
                          onClick={() => {
                            onOpenWorld(world.id);
                            onClose();
                          }}
                          className="cursor-pointer rounded-full bg-[var(--terra-java)] px-4 py-1.5 text-[10px] tracking-[0.18em] text-[var(--terra-cream)] uppercase transition-colors hover:bg-[var(--terra-sceptre)]"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicate(world.id)}
                          className="cursor-pointer text-[10px] tracking-[0.16em] uppercase opacity-65 hover:opacity-100"
                        >
                          Duplicate
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(world)}
                          className="ml-auto cursor-pointer text-[10px] tracking-[0.16em] text-[var(--terra-sceptre)] uppercase opacity-70 hover:opacity-100"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
