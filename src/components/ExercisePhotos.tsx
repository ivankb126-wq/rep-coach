import { useEffect, useState } from 'preact/hooks';
import { DATASET_PAGE, imageUrl } from '../lib/dataset';
import { IconClose, IconImage } from './icons';

// Photos from the open free-exercise-db dataset (spec 4). Hotlinked, never copied into the repo.
const LABELS = ['Start position', 'End position'];

/**
 * Start and end photos side by side. Tapping opens them full screen (swipe between them),
 * or, when onOpen is given (on the workout screen), opens the exercise guide instead.
 */
export function ExercisePhotos({ datasetId, name, onOpen }: { datasetId: string; name: string; onOpen?: () => void }) {
  const [failedId, setFailedId] = useState<string | null>(null);
  const [viewer, setViewer] = useState<number | null>(null);
  // Try again when the signal comes back.
  useEffect(() => {
    const retry = () => setFailedId(null);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, []);

  if (failedId === datasetId) {
    return (
      <a class="photo-fallback" href={`${DATASET_PAGE}/${datasetId}`} target="_blank" rel="noopener">
        <IconImage />
        Open in exercise library
      </a>
    );
  }

  return (
    <>
      <div class="photos">
        {[0, 1].map((i) => (
          <button
            type="button"
            class="photo"
            aria-label={onOpen ? `How to do ${name}` : `${LABELS[i]}, full screen`}
            onClick={() => (onOpen ? onOpen() : setViewer(i))}
          >
            <img src={imageUrl(datasetId, i)} alt={`${name}: ${LABELS[i]?.toLowerCase()}`} loading="lazy" onError={() => setFailedId(datasetId)} />
          </button>
        ))}
      </div>
      <div class="photo-credit">
        {onOpen ? 'Tap the photos for the how-to guide. ' : ''}Photos: free-exercise-db (public domain)
      </div>
      {viewer !== null && (
        <div class="viewer" role="dialog" aria-modal="true" aria-label={`${name} photos`}>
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
                <img src={imageUrl(datasetId, i)} alt={`${name}: ${LABELS[i]?.toLowerCase()}`} />
                <figcaption>{LABELS[i]}. Swipe for the other one.</figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
