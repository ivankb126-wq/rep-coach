import { useState } from 'preact/hooks';
import type { Exercise } from '../lib/types';
import { IconClose, IconImage } from './icons';

// Photos from the open free-exercise-db dataset (spec 4). Hotlinked, never copied into the repo.
const RAW = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises';
const PAGE = 'https://github.com/yuhonas/free-exercise-db/tree/main/exercises';

export function datasetIdFor(ex: Exercise, smith: boolean): string {
  return smith && ex.altDatasetIds?.[0] ? ex.altDatasetIds[0] : ex.datasetId;
}

export function ExercisePhotos({ ex, smith }: { ex: Exercise; smith: boolean }) {
  const id = datasetIdFor(ex, smith);
  const [failed, setFailed] = useState(false);
  const [viewer, setViewer] = useState<number | null>(null);
  const labels = ['Start position', 'End position'];

  if (failed) {
    return (
      <a class="photo-fallback" href={`${PAGE}/${id}`} target="_blank" rel="noopener">
        <IconImage />
        Open in exercise library
      </a>
    );
  }

  return (
    <>
      <div class="photos">
        {[0, 1].map((i) => (
          <button type="button" class="photo" aria-label={`${labels[i]}, full screen`} onClick={() => setViewer(i)}>
            <img src={`${RAW}/${id}/${i}.jpg`} alt={`${ex.name}: ${labels[i]?.toLowerCase()}`} loading="lazy" onError={() => setFailed(true)} />
          </button>
        ))}
      </div>
      <div class="photo-credit">Photos: free-exercise-db (public domain)</div>
      {viewer !== null && (
        <div class="viewer" role="dialog" aria-modal="true" aria-label={`${ex.name} photos`}>
          <button type="button" class="icon-btn viewer-close" aria-label="Close" onClick={() => setViewer(null)}>
            <IconClose />
          </button>
          <div
            class="viewer-track"
            ref={(el) => {
              if (el && viewer === 1) el.scrollLeft = el.clientWidth;
            }}
          >
            {[0, 1].map((i) => (
              <figure class="viewer-slide">
                <img src={`${RAW}/${id}/${i}.jpg`} alt={`${ex.name}: ${labels[i]?.toLowerCase()}`} />
                <figcaption>{labels[i]}. Swipe for the other one.</figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
